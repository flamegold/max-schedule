import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { validateWebAppInitData } from "../app/webapp-auth.js";
import { getRuzBaseUrl, weekRange } from "../app/schedule.js";

function signedData(date) {
    const fields = new URLSearchParams({ auth_date: String(date), user: JSON.stringify({ id: 1001 }) });
    const check = [...fields].map(([key, value]) => `${key}=${value}`).sort().join("\n");
    const secret = createHmac("sha256", "WebAppData").update("test-token").digest();
    fields.set("hash", createHmac("sha256", secret).update(check).digest("hex"));
    return fields;
}

test("принимает корректную подпись MAX", () => {
    assert.equal(validateWebAppInitData(signedData(Math.floor(Date.now() / 1000)), "test-token").user.id, 1001);
});

test("отклоняет запрос без данных, с другим токеном и истёкший запрос", () => {
    assert.throws(() => validateWebAppInitData("", "test-token"));
    assert.throws(() => validateWebAppInitData(signedData(Math.floor(Date.now() / 1000)), "other-token"));
    assert.throws(() => validateWebAppInitData(signedData(1), "test-token"));
});

test("неделя начинается в понедельник по Москве", () => {
    assert.deepEqual(weekRange(0, new Date("2026-12-13T21:15:00Z")), ["2026.12.14", "2026.12.19"]);
});


test("РУЗ настраивается явно, без адреса по умолчанию", () => {
    assert.throws(() => getRuzBaseUrl(""), /Укажите RUZ_BASE_URL/);
    assert.throws(() => getRuzBaseUrl("file:///notes"), /HTTP/);
    assert.equal(getRuzBaseUrl("https://example.test/ruz/"), "https://example.test/ruz");
});
