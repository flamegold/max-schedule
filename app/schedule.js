import axios from "axios";

export function getRuzBaseUrl(value = process.env.RUZ_BASE_URL) {
    const raw = String(value ?? "").trim();
    if (!raw) throw new Error("Укажите RUZ_BASE_URL в .env");
    let url;
    try {
        url = new URL(raw);
    } catch {
        throw new Error("RUZ_BASE_URL должен быть полным HTTP(S)-адресом");
    }
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password || url.search || url.hash) {
        throw new Error("RUZ_BASE_URL должен быть HTTP(S)-адресом без логина, пароля и параметров");
    }
    return url.href.replace(/\/+$/, "");
}

// Без таймаута зависший tm подвешивает запросы мини-приложения. По таймауту axios
// бросает ошибку, и сервер отдаёт кэш (как при падении tm).
const LESSONS_TIMEOUT_MS = 10_000;
const LISTS_TIMEOUT_MS = 20_000;

export async function pingScheduleService(timeoutMs = 3000) {
    await axios.get(`${getRuzBaseUrl()}/faculties`, { timeout: timeoutMs });
    return true;
}

export async function getFaculties() {
    const r = await axios.get(`${getRuzBaseUrl()}/faculties`, { timeout: LISTS_TIMEOUT_MS });
    return r.data.filter(f => !f.name.startsWith("!"));
}

export async function getLecturers() {
    const r = await axios.get(`${getRuzBaseUrl()}/lecturers`, { timeout: LISTS_TIMEOUT_MS });
    return r.data.filter(l => {
        const name = (l.shortFIO || l.fio || "").trim();
        const chair = (l.chair || "").trim();
        const hasName = Boolean(name) && !name.startsWith("!");
        const isServiceChair = chair.startsWith("!");
        return hasName && !isServiceChair;
    });
}

export async function getAuditoriums() {
    const r = await axios.get(`${getRuzBaseUrl()}/auditoriums`, { timeout: LISTS_TIMEOUT_MS });
    return r.data.filter(a => {
        const name = String(a.name || "").trim();
        const number = String(a.number || "").trim();
        return !(name.startsWith("!") || number.startsWith("!"));
    });
}

export async function getGroups() {
    const r = await axios.get(`${getRuzBaseUrl()}/groups`, { timeout: LISTS_TIMEOUT_MS });
    const stripService = (s) => String(s || "").replace(/^!\s*/, "").trim();
    return r.data
        .filter(g => {
            const number = String(g.number || "").trim();
            const spec = String(g.speciality || "").trim();
            return !number.startsWith("!") && !spec.startsWith("!");
        })
        .map(g => ({
            ...g,
            number: stripService(g.number),
            speciality: stripService(g.speciality),
        }));
}

export async function getLessons(target, fromDate, toDate) {
    const { groupOid, lecturerOid, auditoriumOid } = typeof target === "object" && target !== null
        ? { groupOid: target.groupOid, lecturerOid: target.lecturerOid, auditoriumOid: target.auditoriumOid }
        : { groupOid: target };

    const params = { fromdate: fromDate, todate: toDate };
    if (groupOid) params.groupoid = groupOid;
    if (lecturerOid) params.lectureroid = lecturerOid;
    if (auditoriumOid) params.auditoriumoid = auditoriumOid;

    const r = await axios.get(`${getRuzBaseUrl()}/lessons`, { params, timeout: LESSONS_TIMEOUT_MS });
    // Пары с типом «КСР» в расписании не показываем.
    return (Array.isArray(r.data) ? r.data : []).filter(
        (l) => String(l?.kindOfWork || "").trim().toUpperCase() !== "КСР",
    );
}

// Москва — UTC+3 без перехода на летнее время. Считаем в «московских» UTC-полях,
// чтобы не зависеть от часового пояса сервера. Раньше даты брались через toISOString()
// (UTC), и с 00:00 до 03:00 МСК неделя начиналась с воскресенья.
const MSK_OFFSET_MS = 3 * 60 * 60 * 1000;

export function weekRange(offset = 0, now = new Date()) {
    const msk = new Date(now.getTime() + MSK_OFFSET_MS);
    const day = new Date(Date.UTC(msk.getUTCFullYear(), msk.getUTCMonth(), msk.getUTCDate()));
    day.setUTCDate(day.getUTCDate() + offset * 7);

    const dayOfWeek = day.getUTCDay();
    const mondayOffset = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;

    const monday = new Date(day);
    monday.setUTCDate(day.getUTCDate() + mondayOffset);

    const saturday = new Date(monday);
    saturday.setUTCDate(monday.getUTCDate() + 5);

    const fmt = d => d.toISOString().slice(0, 10).replace(/-/g, ".");
    return [fmt(monday), fmt(saturday)];
}

export function weekLabel(offset) {
    const [a, b] = weekRange(offset);
    const [y1, m1, dd1] = a.split(".").map(Number);
    const [y2, m2, dd2] = b.split(".").map(Number);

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

    const month1 = months[m1 - 1] || String(m1);
    const month2 = months[m2 - 1] || String(m2);

    if (y1 === y2 && m1 === m2) return `${dd1}–${dd2} ${month1}`;
    return `${dd1} ${month1} – ${dd2} ${month2}`;
}
