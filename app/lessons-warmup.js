// Прогрев кэша пар: текущая и следующая неделя для всех сохранённых групп и
// преподавателей, чтобы при падении tm было что показать даже тем, кто давно не заходил.
// Идём по одному запросу с паузой, чтобы не нагружать tm.

const MAX_CONSECUTIVE_FAILS = 5;

/**
 * @param {object} deps
 * @param {() => Promise<any>} deps.ping              бросает, если tm недоступен
 * @param {() => Promise<object[]>} deps.listTargets  [{ groupOid } | { lecturerOid }]
 * @param {(offset: number) => [string, string]} deps.weekRange
 * @param {(target, from, to) => Promise<{ stale: any }>} deps.fetchWeek
 * @param {(ms: number) => Promise<void>} deps.sleep
 * @param {(...args) => void} deps.log
 * @param {number} [deps.pauseMs]
 */
export async function warmLessons({ ping, listTargets, weekRange, fetchWeek, sleep, log, pauseMs = 300 }) {
    try {
        await ping();
    } catch {
        log("lessons warmup: tm недоступен, пропуск");
        return { skipped: true, ok: 0, failed: 0, aborted: false };
    }

    const targets = await listTargets();
    let ok = 0;
    let failed = 0;
    let streak = 0;

    for (const offset of [0, 1]) {
        const [from, to] = weekRange(offset);
        for (const target of targets) {
            let good = false;
            try {
                const r = await fetchWeek(target, from, to);
                good = !r?.stale;
            } catch {
                good = false;
            }
            if (good) {
                ok += 1;
                streak = 0;
            } else {
                failed += 1;
                streak += 1;
                if (streak >= MAX_CONSECUTIVE_FAILS) {
                    log(`lessons warmup: tm перестал отвечать, остановка (ok ${ok}, сбоев ${failed})`);
                    return { skipped: false, ok, failed, aborted: true };
                }
            }
            await sleep(pauseMs);
        }
    }

    log(`lessons warmup: готово (ok ${ok}, сбоев ${failed}, целей ${targets.length})`);
    return { skipped: false, ok, failed, aborted: false };
}
