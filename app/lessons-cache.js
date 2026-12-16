// Дисковый кэш пар РУЗ по неделям: если источник расписания недоступен, отдаём последнюю
// сохранённую версию с отметкой, когда она получена.
import { promises as fs } from "fs";
import path from "path";

export function lessonsCacheKey(target, fromDate) {
    const t = typeof target === "object" && target !== null ? target : { groupOid: target };
    const kind = t.groupOid ? "g" : t.lecturerOid ? "l" : t.auditoriumOid ? "a" : "x";
    const oid = Number(t.groupOid || t.lecturerOid || t.auditoriumOid || 0);
    return `${kind}${oid}_${String(fromDate).replace(/[^0-9.]/g, "")}`;
}

// Сетевые сбои и ошибки tm (axios): только их закрываем кэшем.
function isUpstreamError(err) {
    return Boolean(err?.isAxiosError);
}

export function createLessonsCache({ dir, now = () => Date.now(), maxAgeMs = 60 * 86400_000 }) {
    const fileFor = (target, fromDate) => path.join(dir, `${lessonsCacheKey(target, fromDate)}.json`);

    async function read(file) {
        try {
            const parsed = JSON.parse(await fs.readFile(file, "utf-8"));
            if (!Array.isArray(parsed?.lessons) || typeof parsed?.cachedAt !== "string") return null;
            return parsed;
        } catch {
            return null;
        }
    }

    async function write(file, lessons) {
        await fs.mkdir(dir, { recursive: true });
        const tmp = `${file}.${process.pid}.tmp`;
        await fs.writeFile(tmp, JSON.stringify({ cachedAt: new Date(now()).toISOString(), lessons }), "utf-8");
        await fs.rename(tmp, file);
    }

    /**
     * @returns {Promise<{ lessons: any[], stale: null | { cachedAt: string } }>}
     */
    async function get(target, fromDate, toDate, fetchLessons) {
        const file = fileFor(target, fromDate);
        let lessons;
        try {
            lessons = await fetchLessons(target, fromDate, toDate);
        } catch (err) {
            if (!isUpstreamError(err)) throw err;
            const saved = await read(file);
            if (!saved) throw err;
            return { lessons: saved.lessons, stale: { cachedAt: saved.cachedAt } };
        }
        try {
            await write(file, lessons);
        } catch (err) {
            // eslint-disable-next-line no-console
            console.error("lessons cache write error:", err?.message || err);
        }
        return { lessons, stale: null };
    }

    async function prune() {
        let removed = 0;
        let names = [];
        try {
            names = await fs.readdir(dir);
        } catch {
            return 0;
        }
        for (const name of names) {
            const file = path.join(dir, name);
            try {
                const st = await fs.stat(file);
                if (now() - st.mtimeMs > maxAgeMs) {
                    await fs.unlink(file);
                    removed += 1;
                }
            } catch {
                // файл мог исчезнуть параллельно
            }
        }
        return removed;
    }

    return { get, prune };
}
