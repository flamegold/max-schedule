import crypto from "crypto";

function safeDecodeURIComponent(value) {
    try {
        return decodeURIComponent(value);
    } catch {
        return value;
    }
}

function extractInitData(raw) {
    if (!raw) return "";
    const trimmed = String(raw).trim();
    if (!trimmed) return "";

    const noLeadingQ = trimmed.startsWith("?") ? trimmed.slice(1) : trimmed;
    const outer = new URLSearchParams(noLeadingQ);
    const nested = outer.get("WebAppData");
    if (nested) return nested;

    return trimmed;
}

function parseInitData(raw) {
    const initDataRaw = extractInitData(raw);
    if (!initDataRaw) return { initData: "", params: new URLSearchParams() };

    const directParams = new URLSearchParams(initDataRaw);
    if (directParams.get("hash")) return { initData: initDataRaw, params: directParams };

    const decoded = safeDecodeURIComponent(initDataRaw);
    const decodedParams = new URLSearchParams(decoded);
    if (decodedParams.get("hash")) return { initData: decoded, params: decodedParams };

    return { initData: initDataRaw, params: directParams };
}

function constantTimeEqualHex(a, b) {
    if (typeof a !== "string" || typeof b !== "string") return false;
    const aNorm = a.trim().toLowerCase();
    const bNorm = b.trim().toLowerCase();
    if (!/^[0-9a-f]+$/.test(aNorm) || !/^[0-9a-f]+$/.test(bNorm)) return false;
    if (aNorm.length !== bNorm.length) return false;
    try {
        return crypto.timingSafeEqual(Buffer.from(aNorm, "hex"), Buffer.from(bNorm, "hex"));
    } catch {
        return false;
    }
}

export function validateWebAppInitData(rawInitData, botToken, options = {}) {
    const token = String(botToken || "").trim();
    if (!token) {
        throw new Error("BOT_TOKEN не задан: невозможно валидировать initData");
    }

    const { maxAgeMs = 24 * 60 * 60 * 1000 } = options;
    const { initData, params } = parseInitData(rawInitData);

    if (!initData) {
        throw new Error("initData отсутствует");
    }

    const hash = params.get("hash");
    if (!hash) throw new Error("initData без hash");

    const pairs = [];
    for (const [key, value] of params.entries()) {
        if (key === "hash") continue;
        pairs.push(`${key}=${value}`);
    }
    pairs.sort((a, b) => a.localeCompare(b));
    const dataCheckString = pairs.join("\n");

    const secretKey = crypto.createHmac("sha256", "WebAppData").update(token).digest();
    const computed = crypto.createHmac("sha256", secretKey).update(dataCheckString).digest("hex");

    if (!constantTimeEqualHex(computed, hash)) {
        throw new Error("initData: неверная подпись (hash)");
    }

    const authDateRaw = params.get("auth_date");
    if (authDateRaw) {
        const authDateNum = Number(authDateRaw);
        if (!Number.isNaN(authDateNum)) {
            const authDateMs = authDateNum > 1e12 ? authDateNum : authDateNum * 1000;
            if (Date.now() - authDateMs > maxAgeMs) {
                throw new Error("initData: истёк auth_date");
            }
        }
    }

    const userRaw = params.get("user");
    let user = null;
    if (userRaw) {
        try {
            user = JSON.parse(userRaw);
        } catch {
            user = null;
        }
    }

    return {
        initData,
        params,
        user,
    };
}
