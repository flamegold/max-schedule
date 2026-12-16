// Разработано Нижневартовским государственным университетом (НВГУ).

import dotenv from "dotenv";
import http from "http";
import { promises as fs } from "fs";
import path from "path";
import { fileURLToPath } from "url";

import {
    deleteUserGroup,
    deleteUserLecturer,
    deleteUserSavedGroup,
    deleteUserSavedLecturer,
    initDB,
    getUserGroup,
    getUserLecturer,
    getUserAuditorium,
    listUserSavedGroups,
    listUserSavedLecturers,
    listWarmupTargets,
    saveUserGroup,
    saveUserLecturer,
    saveUserAuditorium,
    saveUserSavedGroup,
    saveUserSavedLecturer,
} from "../db.mjs";
import { getAuditoriums, getFaculties, getGroups, getLecturers, getLessons, getRuzBaseUrl, pingScheduleService, weekLabel, weekRange } from "./schedule.js";
import { validateWebAppInitData } from "./webapp-auth.js";
import { createLessonsCache } from "./lessons-cache.js";
import { warmLessons } from "./lessons-warmup.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.join(__dirname, "..", ".env") });
getRuzBaseUrl();
const WEBAPP_DIR = path.join(__dirname, "dist");
const lessonsCache = createLessonsCache({ dir: path.join(__dirname, ".cache", "lessons") });

const PORT = Number(process.env.PORT || 3000);
const BOT_TOKEN = String(process.env.BOT_TOKEN || "").trim();
const HOST = process.env.HOST || "127.0.0.1";
const DEV_ALLOW_NO_INITDATA = process.env.WEBAPP_DEV_ALLOW_NO_INITDATA === "1" && HOST === "127.0.0.1" && process.env.NODE_ENV !== "production";
if (!BOT_TOKEN && !DEV_ALLOW_NO_INITDATA) throw new Error("BOT_TOKEN не задан");

const CACHE_TTL_MS = (() => {
    const fromEnv = Number(process.env.RUZ_LISTS_CACHE_TTL_MS || 0);
    if (Number.isFinite(fromEnv) && fromEnv > 0) return fromEnv;
    return 6 * 60 * 60 * 1000;
})();
const CACHE_VERSION = 1;
const CACHE_FILE = (() => {
    const fromEnv = String(process.env.RUZ_LISTS_CACHE_FILE || "").trim();
    if (fromEnv) return path.isAbsolute(fromEnv) ? fromEnv : path.join(__dirname, fromEnv);
    return path.join(__dirname, ".cache", "ruz-lists.json");
})();

const cache = {
    faculties: { ts: 0, data: null },
    groups: { ts: 0, data: null },
    lecturers: { ts: 0, data: null },
    auditoriums: { ts: 0, data: null },
};

const inflight = new Map();
let persistQueue = Promise.resolve();

async function loadCacheFromDisk() {
    try {
        const raw = await fs.readFile(CACHE_FILE, "utf-8");
        const parsed = JSON.parse(raw);
        if (!parsed || parsed.version !== CACHE_VERSION || typeof parsed.cache !== "object") return;
        for (const [key, entry] of Object.entries(parsed.cache)) {
            if (!cache[key]) continue;
            const ts = Number(entry?.ts || 0);
            const data = entry?.data ?? null;
            if (!Number.isFinite(ts) || ts <= 0 || data === null) continue;
            cache[key] = { ts, data };
        }
    } catch {
        // ignore: no cache yet / broken file
    }
}

async function persistCacheToDisk() {
    const dir = path.dirname(CACHE_FILE);
    const tmp = `${CACHE_FILE}.tmp`;
    const payload = {
        version: CACHE_VERSION,
        savedAt: new Date().toISOString(),
        cache,
    };

    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(tmp, JSON.stringify(payload), "utf-8");
    await fs.rename(tmp, CACHE_FILE);
}

async function cached(key, loader) {
    if (!cache[key]) throw new Error(`unknown cache key: ${key}`);
    const now = Date.now();
    const entry = cache[key];
    if (entry?.data && now - entry.ts < CACHE_TTL_MS) return entry.data;

    if (inflight.has(key)) return inflight.get(key);

    const p = (async () => {
        try {
            const data = await loader();
            cache[key] = { ts: now, data };
            persistQueue = persistQueue
                .then(() => persistCacheToDisk())
                // eslint-disable-next-line no-console
                .catch((err) => console.error("persistCacheToDisk error:", err?.message || err));
            return data;
        } catch (err) {
            if (entry?.data) return entry.data;
            throw err;
        } finally {
            inflight.delete(key);
        }
    })();

    inflight.set(key, p);
    return p;
}

function contentType(filePath) {
    const ext = path.extname(filePath).toLowerCase();
    switch (ext) {
        case ".html":
            return "text/html; charset=utf-8";
        case ".css":
            return "text/css; charset=utf-8";
        case ".js":
            return "text/javascript; charset=utf-8";
        case ".json":
            return "application/json; charset=utf-8";
        case ".map":
            return "application/json; charset=utf-8";
        case ".png":
            return "image/png";
        case ".svg":
            return "image/svg+xml";
        case ".ico":
            return "image/x-icon";
        default:
            return "application/octet-stream";
    }
}

function sendJson(res, status, body) {
    const payload = JSON.stringify(body);
    res.writeHead(status, {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
    });
    res.end(payload);
}

function sendText(res, status, body) {
    res.writeHead(status, {
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "no-store",
    });
    res.end(body);
}

function isAxiosError(err) {
    return Boolean(err?.isAxiosError);
}

function sendScheduleUnavailable(res) {
    sendJson(res, 503, { ok: false, error: "Сервер расписания сейчас недоступен. Попробуйте позднее." });
}

async function readJson(req, limitBytes = 64 * 1024) {
    const chunks = [];
    let total = 0;
    for await (const chunk of req) {
        total += chunk.length;
        if (total > limitBytes) throw new Error("payload too large");
        chunks.push(chunk);
    }
    if (!chunks.length) return null;
    const text = Buffer.concat(chunks).toString("utf-8");
    return JSON.parse(text);
}

function groupTitle(g) {
    const spec = g?.speciality || "";
    if (g?.number && spec) return `${g.number} — ${spec}`;
    return g?.number || spec || "Без названия";
}

function auditoriumTitle(a) {
    const building = String(a?.building || "").trim();
    const number = String(a?.number || a?.name || "").trim();
    if (building && number) return `${building} — ${number}`;
    return number || building || "Без названия";
}

function lecturerTitle(l) {
    return (l?.shortFIO || l?.fio || "Без имени").trim();
}

function cleanAuditorium(aud) {
    if (!aud) return "";
    return String(aud).replace(/не ставить/gi, "").replace(/\s+/g, " ").trim();
}

function lessonGroup(l) {
    if (l?.group) return String(l.group).trim();
    if (Array.isArray(l?.listGroups) && l.listGroups.length) {
        const g = l.listGroups[0]?.group;
        if (g) return String(g).trim();
    }
    return "";
}

function formatRuDateLabel(dateStr) {
    const [year, month, day] = dateStr.split(".");
    const months = [
        "января",
        "февраля",
        "марта",
        "апреля",
        "мая",
        "июня",
        "июля",
        "августа",
        "сентября",
        "октября",
        "ноября",
        "декабря",
    ];
    const weekdays = [
        "воскресенье",
        "понедельник",
        "вторник",
        "среда",
        "четверг",
        "пятница",
        "суббота",
    ];
    const mIndex = Number(month) - 1;
    const dayNum = Number(day);
    const monthName = months[mIndex] || month;
    const d = new Date(`${year}-${month}-${day}`);
    const weekday = weekdays[d.getDay()] || "";
    return `${dayNum} ${monthName}${weekday ? ` (${weekday})` : ""}`;
}

function mapLesson(l, groupNumberToOid) {
    const placeParts = [];
    if (l.building) placeParts.push(l.building);
    const aud = cleanAuditorium(l.auditorium);
    if (aud) placeParts.push(aud);

    const normalizeCsv = (s) => String(s || "")
        .split(",")
        .map(x => x.trim())
        .filter(Boolean)
        .join(", ");

    const auditoriumOid = Number(l?.auditoriumOid || 0);
    const building = String(l?.building || "").trim();
    const auditoriumLabel = aud || String(l?.auditorium || "").trim();
    const auditorium = auditoriumOid
        ? { auditoriumOid, label: auditoriumLabel || String(auditoriumOid) }
        : null;

    const collectGroupObjects = (lesson) => {
        const result = [];
        const seen = new Set();
        const add = (number, groupOid, kind = "group") => {
            const n = String(number || "").trim();
            const oid = Number(groupOid || 0);
            if (!n || n === "0") return;
            const key = oid ? `${kind}:oid:${oid}` : `${kind}:n:${n}`;
            if (seen.has(key)) return;
            seen.add(key);
            result.push({ groupOid: oid || undefined, number: n, kind });
        };

        add(lesson?.group, lesson?.groupOid, "group");
        if (Array.isArray(lesson?.listGroups)) {
            for (const g of lesson.listGroups) add(g?.group, g?.groupOid, "group");
        }

        if (Array.isArray(lesson?.listSubGroups)) {
            for (const sg of lesson.listSubGroups) {
                const raw = String(sg?.subgroup || "").trim();
                const base = raw ? raw.split("/")[0]?.trim() : "";
                const oid = Number(sg?.subgroup_groupOid || 0);
                add(base || raw, oid, "subgroup");
            }
        }

        const streamNums = normalizeCsv(lesson?.stream);
        if (streamNums) {
            for (const n of streamNums.split(",").map(x => x.trim()).filter(Boolean)) {
                const oid = groupNumberToOid?.get?.(n) || 0;
                add(n, oid, "group");
            }
        }

        return result;
    };

    const groups = collectGroupObjects(l);
    const lecturer = String(l?.lecturer || "").trim();
    const lecturerOid = Number(l?.lecturerOid || l?.listOfLecturers?.[0]?.lecturerOid || 0);

    return {
        begin: l.beginLesson,
        end: l.endLesson,
        discipline: l.discipline,
        kind: l.kindOfWork || "",
        place: placeParts.join(", "),
        building: building || undefined,
        auditorium: auditorium || undefined,
        ...(groups.length ? { groups } : {}),
        ...(lecturer ? { lecturer } : {}),
        ...(lecturerOid ? { lecturerOid } : {}),
    };
}

function requireAuth(req, url) {
    const header = req.headers["x-webapp-initdata"];
    const rawInitData = header || "";

    if (!rawInitData && DEV_ALLOW_NO_INITDATA) {
        const devUserId = Number(url.searchParams.get("devUserId") || 1);
        return {
            user: { id: devUserId, first_name: "Dev", last_name: "", username: null, language_code: "ru" },
            params: new URLSearchParams(),
            initData: "",
        };
    }

    const auth = validateWebAppInitData(rawInitData, BOT_TOKEN);
    if (!/^\d+$/.test(String(auth.user?.id)) || !Number.isSafeInteger(Number(auth.user.id)) || Number(auth.user.id) <= 0) throw new Error("Некорректный пользователь MAX");
    return auth;
}

function requireAuthSafe(req, res, url) {
    try {
        return requireAuth(req, url);
    } catch (err) {
        sendJson(res, 401, { ok: false, error: err?.message || "unauthorized" });
        return null;
    }
}

async function buildWeekSchedule(target, offset) {
    const [from, to] = weekRange(offset);
    const { lessons, stale } = await lessonsCache.get(target, from, to, getLessons);
    const allGroups = await cached("groups", getGroups);
    const groupNumberToOid = new Map(
        (allGroups || [])
            .map(g => [String(g?.number || "").trim(), Number(g?.groupOid || 0)])
            .filter(([n, oid]) => n && oid),
    );

    const dates = [];
    const start = new Date(from.replace(/\./g, "-"));
    const end = new Date(to.replace(/\./g, "-"));
    for (let d = start; d <= end; d.setUTCDate(d.getUTCDate() + 1)) {
        dates.push(d.toISOString().slice(0, 10).replace(/-/g, "."));
    }

    const byDate = new Map();
    for (const l of lessons) {
        if (!l?.date) continue;
        const list = byDate.get(l.date) || [];
        list.push(l);
        byDate.set(l.date, list);
    }

    const days = dates.map(date => {
        const list = byDate.get(date) || [];
        list.sort((a, b) => String(a.beginLesson || "").localeCompare(String(b.beginLesson || "")));
        return {
            date,
            label: formatRuDateLabel(date),
            lessons: list.map((l) => mapLesson(l, groupNumberToOid)),
        };
    });

    return {
        from,
        to,
        label: weekLabel(offset),
        offset,
        days,
        // null — свежие данные; { cachedAt } — tm недоступен, показана сохранённая версия.
        stale,
    };
}

async function serveStatic(req, res, url) {
    const pathname = url.pathname === "/" ? "/index.html" : url.pathname;
    const rel = pathname.replace(/^\/+/, "");
    const safeRel = rel.replace(/\\/g, "/");
    const filePath = path.join(WEBAPP_DIR, safeRel);
    if (!filePath.startsWith(WEBAPP_DIR + path.sep)) {
        sendText(res, 400, "bad path");
        return;
    }

    try {
        const stat = await fs.stat(filePath);
        if (!stat.isFile()) {
            sendText(res, 404, "not found");
            return;
        }
        const buf = await fs.readFile(filePath);
        res.writeHead(200, {
            "Content-Type": contentType(filePath),
            "Cache-Control": "no-store",
        });
        res.end(buf);
    } catch {
        if (pathname === "/index.html") {
            sendText(res, 500, "WebApp не собран. Запустите: npm run webapp:build");
            return;
        }
        sendText(res, 404, "not found");
    }
}

async function handleApi(req, res, url) {
    if (url.pathname === "/api/health") {
        sendJson(res, 200, { ok: true });
        return;
    }

    if (url.pathname === "/api/schedule/health" && req.method === "GET") {
        try {
            await pingScheduleService(3000);
            sendJson(res, 200, { ok: true });
            return;
        } catch (err) {
            if (isAxiosError(err)) {
                sendScheduleUnavailable(res);
                return;
            }
            throw err;
        }
    }

    if (url.pathname === "/api/faculties" && req.method === "GET") {
        try {
            const faculties = await cached("faculties", getFaculties);
            sendJson(res, 200, faculties);
            return;
        } catch (err) {
            if (isAxiosError(err)) {
                sendScheduleUnavailable(res);
                return;
            }
            throw err;
        }
    }

    if (url.pathname === "/api/search/groups" && req.method === "GET") {
        const q = (url.searchParams.get("q") || "").trim().toLowerCase();
        const limit = Math.max(1, Math.min(50, Number(url.searchParams.get("limit") || 20)));
        let groups;
        try {
            groups = await cached("groups", getGroups);
        } catch (err) {
            if (isAxiosError(err)) {
                sendScheduleUnavailable(res);
                return;
            }
            throw err;
        }

        const filtered = q
            ? groups.filter(g => {
                const number = String(g.number || "").toLowerCase();
                const spec = String(g.speciality || "").toLowerCase();
                return number.includes(q) || spec.includes(q);
            })
            : groups;

        const items = filtered
            .slice(0, limit)
            .map(g => ({
                groupOid: g.groupOid,
                number: g.number,
                speciality: g.speciality,
                facultyOid: g.facultyOid,
                title: groupTitle(g),
            }));

        sendJson(res, 200, items);
        return;
    }

    if (url.pathname === "/api/search/lecturers" && req.method === "GET") {
        const q = (url.searchParams.get("q") || "").trim().toLowerCase();
        const limit = Math.max(1, Math.min(50, Number(url.searchParams.get("limit") || 20)));
        let lecturers;
        try {
            lecturers = await cached("lecturers", getLecturers);
        } catch (err) {
            if (isAxiosError(err)) {
                sendScheduleUnavailable(res);
                return;
            }
            throw err;
        }

        const normalize = (s) => String(s || "").toLowerCase().replace(/\s+/g, " ").trim();
        const filtered = q
            ? lecturers.filter(l => {
                const fio = normalize(l.fio);
                const short = normalize(l.shortFIO);
                return fio.includes(q) || short.includes(q);
            })
            : lecturers;

        const items = filtered
            .slice(0, limit)
            .map(l => ({
                lecturerOid: l.lecturerOid,
                fio: l.fio,
                shortFIO: l.shortFIO,
                title: lecturerTitle(l),
            }));

        sendJson(res, 200, items);
        return;
    }

    if (url.pathname === "/api/search/auditoriums" && req.method === "GET") {
        const q = (url.searchParams.get("q") || "").trim().toLowerCase();
        const limit = Math.max(1, Math.min(50, Number(url.searchParams.get("limit") || 20)));
        let auditoriums;
        try {
            auditoriums = await cached("auditoriums", getAuditoriums);
        } catch (err) {
            if (isAxiosError(err)) {
                sendScheduleUnavailable(res);
                return;
            }
            throw err;
        }

        const normalize = (s) => String(s || "").toLowerCase().replace(/\s+/g, " ").trim();
        const filtered = q
            ? auditoriums.filter(a => {
                const building = normalize(a.building);
                const name = normalize(a.name);
                const number = normalize(a.number);
                return building.includes(q) || name.includes(q) || number.includes(q);
            })
            : auditoriums;

        const items = filtered
            .slice(0, limit)
            .map(a => ({
                auditoriumOid: a.auditoriumOid,
                auditoriumGUID: a.auditoriumGUID,
                building: a.building,
                name: a.name,
                number: a.number,
                title: auditoriumTitle(a),
            }));

        sendJson(res, 200, items);
        return;
    }

    if (url.pathname === "/api/me" && req.method === "GET") {
        const auth = requireAuthSafe(req, res, url);
        if (!auth) return;
        const userId = Number(auth?.user?.id);
        if (!userId) {
            sendJson(res, 401, { ok: false, error: "no user id" });
            return;
        }

        const [group, lecturer, auditorium, groups, lecturers] = await Promise.all([
            getUserGroup(userId),
            getUserLecturer(userId),
            getUserAuditorium(userId),
            listUserSavedGroups(userId),
            listUserSavedLecturers(userId),
        ]);
        sendJson(res, 200, {
            ok: true,
            user: auth.user,
            saved: {
                group: group
                    ? { groupOid: group.group_oid, groupName: group.group_name, facultyOid: group.faculty_oid }
                    : null,
                lecturer: lecturer
                    ? { lecturerOid: lecturer.lecturer_oid, lecturerName: lecturer.lecturer_name }
                    : null,
                auditorium: auditorium
                    ? { auditoriumOid: auditorium.auditorium_oid, auditoriumName: auditorium.auditorium_name }
                    : null,
                groups: (groups || []).map(g => ({
                    groupOid: g.group_oid,
                    groupName: g.group_name,
                    facultyOid: g.faculty_oid,
                })),
                lecturers: (lecturers || []).map(l => ({
                    lecturerOid: l.lecturer_oid,
                    lecturerName: l.lecturer_name,
                })),
            },
        });
        return;
    }

    if (url.pathname === "/api/user/group" && req.method === "POST") {
        const auth = requireAuthSafe(req, res, url);
        if (!auth) return;
        const userId = Number(auth?.user?.id);
        if (!userId) {
            sendJson(res, 401, { ok: false, error: "no user id" });
            return;
        }

        const body = await readJson(req);
        const groupOid = Number(body?.groupOid);
        if (!groupOid) {
            sendJson(res, 400, { ok: false, error: "groupOid required" });
            return;
        }

        const groups = await cached("groups", getGroups);
        const g = groups.find(x => x.groupOid === groupOid);
        if (!g) {
            sendJson(res, 404, { ok: false, error: "group not found" });
            return;
        }

        const title = groupTitle(g);
        await saveUserGroup(userId, groupOid, title, g.facultyOid);
        await saveUserSavedGroup(userId, groupOid, title, g.facultyOid);
        sendJson(res, 200, { ok: true, group: { groupOid, title } });
        return;
    }

    if (url.pathname === "/api/user/group/delete" && req.method === "POST") {
        const auth = requireAuthSafe(req, res, url);
        if (!auth) return;
        const userId = Number(auth?.user?.id);
        if (!userId) {
            sendJson(res, 401, { ok: false, error: "no user id" });
            return;
        }

        const body = await readJson(req);
        const groupOid = Number(body?.groupOid);
        if (!groupOid) {
            sendJson(res, 400, { ok: false, error: "groupOid required" });
            return;
        }

        const current = await getUserGroup(userId);
        if (Number(current?.group_oid || 0) === groupOid) await deleteUserGroup(userId);
        await deleteUserSavedGroup(userId, groupOid);
        sendJson(res, 200, { ok: true });
        return;
    }

    if (url.pathname === "/api/user/lecturer" && req.method === "POST") {
        const auth = requireAuthSafe(req, res, url);
        if (!auth) return;
        const userId = Number(auth?.user?.id);
        if (!userId) {
            sendJson(res, 401, { ok: false, error: "no user id" });
            return;
        }

        const body = await readJson(req);
        const lecturerOid = Number(body?.lecturerOid);
        if (!lecturerOid) {
            sendJson(res, 400, { ok: false, error: "lecturerOid required" });
            return;
        }

        const lecturers = await cached("lecturers", getLecturers);
        const l = lecturers.find(x => x.lecturerOid === lecturerOid);
        if (!l) {
            sendJson(res, 404, { ok: false, error: "lecturer not found" });
            return;
        }

        const title = lecturerTitle(l);
        await saveUserLecturer(userId, lecturerOid, title);
        await saveUserSavedLecturer(userId, lecturerOid, title);
        sendJson(res, 200, { ok: true, lecturer: { lecturerOid, title } });
        return;
    }

    if (url.pathname === "/api/user/lecturer/delete" && req.method === "POST") {
        const auth = requireAuthSafe(req, res, url);
        if (!auth) return;
        const userId = Number(auth?.user?.id);
        if (!userId) {
            sendJson(res, 401, { ok: false, error: "no user id" });
            return;
        }

        const body = await readJson(req);
        const lecturerOid = Number(body?.lecturerOid);
        if (!lecturerOid) {
            sendJson(res, 400, { ok: false, error: "lecturerOid required" });
            return;
        }

        const current = await getUserLecturer(userId);
        if (Number(current?.lecturer_oid || 0) === lecturerOid) await deleteUserLecturer(userId);
        await deleteUserSavedLecturer(userId, lecturerOid);
        sendJson(res, 200, { ok: true });
        return;
    }

    if (url.pathname === "/api/user/auditorium" && req.method === "POST") {
        const auth = requireAuthSafe(req, res, url);
        if (!auth) return;
        const userId = Number(auth?.user?.id);
        if (!userId) {
            sendJson(res, 401, { ok: false, error: "no user id" });
            return;
        }

        const body = await readJson(req);
        const auditoriumOid = Number(body?.auditoriumOid);
        if (!auditoriumOid) {
            sendJson(res, 400, { ok: false, error: "auditoriumOid required" });
            return;
        }

        const auditoriums = await cached("auditoriums", getAuditoriums);
        const a = auditoriums.find(x => x.auditoriumOid === auditoriumOid);
        if (!a) {
            sendJson(res, 404, { ok: false, error: "auditorium not found" });
            return;
        }

        const title = auditoriumTitle(a);
        await saveUserAuditorium(userId, auditoriumOid, title);
        sendJson(res, 200, { ok: true, auditorium: { auditoriumOid, title } });
        return;
    }

    if (url.pathname === "/api/schedule/week" && req.method === "GET") {
        const auth = requireAuthSafe(req, res, url);
        if (!auth) return;
        const userId = Number(auth?.user?.id);
        if (!userId) {
            sendJson(res, 401, { ok: false, error: "no user id" });
            return;
        }

        const offset = Number(url.searchParams.get("offset") || 0);
        if (Number.isNaN(offset) || Math.abs(offset) > 52) {
            sendJson(res, 400, { ok: false, error: "bad offset" });
            return;
        }

        const groupOidParam = Number(url.searchParams.get("groupOid") || 0);
        const lecturerOidParam = Number(url.searchParams.get("lecturerOid") || 0);
        const auditoriumOidParam = Number(url.searchParams.get("auditoriumOid") || 0);

        const passed = [groupOidParam, lecturerOidParam, auditoriumOidParam].filter(Boolean).length;
        if (passed > 1) {
            sendJson(res, 400, { ok: false, error: "choose one: groupOid, lecturerOid or auditoriumOid" });
            return;
        }

        if (groupOidParam) {
            try {
                const groups = await cached("groups", getGroups);
                const g = groups.find(x => x.groupOid === groupOidParam);
                const result = await buildWeekSchedule(groupOidParam, offset);
                sendJson(res, 200, {
                    ok: true,
                    mode: "group",
                    target: { groupOid: groupOidParam, title: g ? groupTitle(g) : String(groupOidParam) },
                    ...result,
                });
                return;
            } catch (err) {
                if (isAxiosError(err)) {
                    sendScheduleUnavailable(res);
                    return;
                }
                throw err;
            }
        }

        if (lecturerOidParam) {
            try {
                const lecturers = await cached("lecturers", getLecturers);
                const l = lecturers.find(x => x.lecturerOid === lecturerOidParam);
                const result = await buildWeekSchedule({ lecturerOid: lecturerOidParam }, offset);
                sendJson(res, 200, {
                    ok: true,
                    mode: "lecturer",
                    target: { lecturerOid: lecturerOidParam, title: l ? lecturerTitle(l) : String(lecturerOidParam) },
                    ...result,
                });
                return;
            } catch (err) {
                if (isAxiosError(err)) {
                    sendScheduleUnavailable(res);
                    return;
                }
                throw err;
            }
        }

        if (auditoriumOidParam) {
            try {
                const auditoriums = await cached("auditoriums", getAuditoriums);
                const a = auditoriums.find(x => x.auditoriumOid === auditoriumOidParam);
                const result = await buildWeekSchedule({ auditoriumOid: auditoriumOidParam }, offset);
                sendJson(res, 200, {
                    ok: true,
                    mode: "auditorium",
                    target: { auditoriumOid: auditoriumOidParam, title: a ? auditoriumTitle(a) : String(auditoriumOidParam) },
                    ...result,
                });
                return;
            } catch (err) {
                if (isAxiosError(err)) {
                    sendScheduleUnavailable(res);
                    return;
                }
                throw err;
            }
        }

        const savedGroup = await getUserGroup(userId);
        if (savedGroup?.group_oid) {
            try {
                const result = await buildWeekSchedule(savedGroup.group_oid, offset);
                sendJson(res, 200, {
                    ok: true,
                    mode: "group",
                    target: { groupOid: savedGroup.group_oid, title: savedGroup.group_name },
                    ...result,
                });
                return;
            } catch (err) {
                if (isAxiosError(err)) {
                    sendScheduleUnavailable(res);
                    return;
                }
                throw err;
            }
        }

        const savedLecturer = await getUserLecturer(userId);
        if (savedLecturer?.lecturer_oid) {
            try {
                const result = await buildWeekSchedule({ lecturerOid: savedLecturer.lecturer_oid }, offset);
                sendJson(res, 200, {
                    ok: true,
                    mode: "lecturer",
                    target: { lecturerOid: savedLecturer.lecturer_oid, title: savedLecturer.lecturer_name },
                    ...result,
                });
                return;
            } catch (err) {
                if (isAxiosError(err)) {
                    sendScheduleUnavailable(res);
                    return;
                }
                throw err;
            }
        }

        const savedAuditorium = await getUserAuditorium(userId);
        if (savedAuditorium?.auditorium_oid) {
            try {
                const result = await buildWeekSchedule({ auditoriumOid: savedAuditorium.auditorium_oid }, offset);
                sendJson(res, 200, {
                    ok: true,
                    mode: "auditorium",
                    target: { auditoriumOid: savedAuditorium.auditorium_oid, title: savedAuditorium.auditorium_name },
                    ...result,
                });
                return;
            } catch (err) {
                if (isAxiosError(err)) {
                    sendScheduleUnavailable(res);
                    return;
                }
                throw err;
            }
        }

        sendJson(res, 400, { ok: false, error: "no saved group/lecturer/auditorium; pass groupOid, lecturerOid or auditoriumOid" });
        return;
    }

    sendJson(res, 404, { ok: false, error: "not found" });
}

await loadCacheFromDisk();

initDB();

// Прогрев кэша пар: через минуту после старта и раз в 6 часов.
const WARMUP_INTERVAL_MS = 6 * 60 * 60 * 1000;
let warmupRunning = false;
async function runLessonsWarmup() {
    if (warmupRunning) return;
    warmupRunning = true;
    try {
        await warmLessons({
            ping: () => pingScheduleService(5000),
            listTargets: listWarmupTargets,
            weekRange,
            fetchWeek: (target, from, to) => lessonsCache.get(target, from, to, getLessons),
            sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
            // eslint-disable-next-line no-console
            log: (...args) => console.log(`[${new Date().toISOString()}]`, ...args),
        });
        const removed = await lessonsCache.prune();
        // eslint-disable-next-line no-console
        if (removed) console.log(`lessons cache: удалено устаревших файлов: ${removed}`);
    } catch (err) {
        // eslint-disable-next-line no-console
        console.error("lessons warmup error:", err?.message || err);
    } finally {
        warmupRunning = false;
    }
}
if (process.env.LESSONS_WARMUP !== "0") {
    setTimeout(runLessonsWarmup, 60_000);
    setInterval(runLessonsWarmup, WARMUP_INTERVAL_MS);
}

const server = http.createServer(async (req, res) => {
    try {
        const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);

        if (url.pathname.startsWith("/api/")) {
            await handleApi(req, res, url);
            return;
        }

        await serveStatic(req, res, url);
    } catch (err) {
        // eslint-disable-next-line no-console
        console.error("webapp-server error:", err);
        sendJson(res, 500, { ok: false, error: "internal error" });
    }
});

server.listen(PORT, HOST, () => {
    // eslint-disable-next-line no-console
    console.log(`MAX WebApp server: http://localhost:${PORT}`);
    if (DEV_ALLOW_NO_INITDATA) {
        // eslint-disable-next-line no-console
        console.log("WEBAPP_DEV_ALLOW_NO_INITDATA=1 включён (только для локальной отладки)");
    }

    fs.stat(WEBAPP_DIR).catch(() => {
        // eslint-disable-next-line no-console
        console.log("WebApp build не найден (app/dist). Соберите фронтенд: npm run webapp:build");
    });
});
