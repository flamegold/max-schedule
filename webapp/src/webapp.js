export const WebApp = window.WebApp || null;

export function getInitData() {
    if (WebApp?.initData) return WebApp.initData;
    const sp = new URLSearchParams(window.location.search);
    return sp.get("WebAppData") || sp.get("initData") || "";
}

export const INIT_DATA = getInitData();

export function getDevUserId() {
    const sp = new URLSearchParams(window.location.search);
    return sp.get("devUserId") || "";
}

export const DEV_USER_ID = getDevUserId();

export function buildStartAppLink(payload = "") {
    const p = String(payload || "").trim();
    const explicit = import.meta.env?.VITE_WEBAPP_LINK;
    if (explicit) return p ? `${explicit}=${p}` : String(explicit);

    const botName = import.meta.env?.VITE_BOT_NAME;
    if (!botName) return "";
    const base = `https://max.ru/${botName}?startapp`;
    return p ? `${base}=${p}` : base;
}

export function getStartParamRaw() {
    const v = WebApp?.initDataUnsafe?.start_param;
    if (typeof v === "string") return v;
    if (!v || typeof v !== "object") return "";

    for (const key of ["value", "param", "start_param", "raw", "payload"]) {
        if (typeof v?.[key] === "string") return v[key];
    }
    return "";
}

export function parseStartParam(raw) {
    const s = typeof raw === "string" ? raw.trim() : "";
    if (!s) return null;
    if (s.startsWith("g_")) return { mode: "group", groupOid: Number(s.slice(2)) };
    if (s.startsWith("l_")) return { mode: "lecturer", lecturerOid: Number(s.slice(2)) };
    if (s.startsWith("a_")) return { mode: "auditorium", auditoriumOid: Number(s.slice(2)) };
    return null;
}
