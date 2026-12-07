import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { FORMATO_TOKEN, INACTIVIDAD_MS, VIDA_MS, generarId, generarToken, hashDeToken } from "../src/acceso/tokens.js";

test("el token lleva prefijo de versión y 32 bytes aleatorios en base64url", () => {
  const token = generarToken();
  assert.match(token, /^s1\.[A-Za-z0-9_-]{43}$/);
  assert.equal(Buffer.from(token.slice(3), "base64url").length, 32);
  assert.notEqual(generarToken(), token);
  assert.ok(FORMATO_TOKEN.test(token));
});

test("el hash es el sha256 del token", () => {
  const token = generarToken();
  assert.equal(hashDeToken(token), createHash("sha256").update(token).digest("hex"));
});

for (const malo of [undefined, 42, "", "s1.corto", `s2.${"A".repeat(43)}`, `s1.${"A".repeat(43)}=`, ` s1.${"A".repeat(43)}`, `s1.${"A".repeat(44)}`]) {
  test(`un token con formato malo no se llega a resumir (${JSON.stringify(malo)})`, () => {
    assert.equal(hashDeToken(malo), null);
  });
}

test("caducidades: 30 días absoluta y 7 por inactividad", () => {
  assert.equal(VIDA_MS, 30 * 24 * 60 * 60 * 1000);
  assert.equal(INACTIVIDAD_MS, 7 * 24 * 60 * 60 * 1000);
});

test("los identificadores son 16 bytes en base64url", () => {
  assert.match(generarId(), /^[A-Za-z0-9_-]{22}$/);
});
