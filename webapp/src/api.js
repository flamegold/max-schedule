import { DEV_USER_ID, INIT_DATA } from "./webapp.js";

function buildApiPath(pathname, params = {}) {
    const url = new URL(pathname, window.location.origin);

    if (!INIT_DATA && DEV_USER_ID) {
        url.searchParams.set("devUserId", DEV_USER_ID);
    }

    for (const [k, v] of Object.entries(params)) {
        if (v === undefined || v === null || v === "") continue;
        url.searchParams.set(k, String(v));
    }

    return url.pathname + url.search;
}

export async function api(pathname, { method = "GET", body, params, signal } = {}) {
    const headers = {};
    if (INIT_DATA) headers["X-WebApp-InitData"] = INIT_DATA;
    if (body !== undefined) headers["Content-Type"] = "application/json; charset=utf-8";

    let res;
    try {
        res = await fetch(buildApiPath(pathname, params), {
            method,
            headers,
            body: body !== undefined ? JSON.stringify(body) : undefined,
            signal,
        });
    } catch (err) {
        const e = new Error("Не удалось подключиться к серверу");
        e.code = "NETWORK";
        e.status = 0;
        e.cause = err;
        throw e;
    }

    const json = await res.json().catch(() => null);
    if (!res.ok) {
        const msg = json?.error || `HTTP ${res.status}`;
        const e = new Error(msg);
        e.status = res.status;
        e.payload = json;
        throw e;
    }
    return json;
}
