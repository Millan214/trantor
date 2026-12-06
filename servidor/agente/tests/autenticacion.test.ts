import { test } from "node:test";
import assert from "node:assert/strict";
import { autorizada } from "../src/autenticacion.js";

const SECRETO = "s".repeat(43);

test("el secreto exacto con Bearer pasa", () => {
  assert.equal(autorizada(`Bearer ${SECRETO}`, SECRETO), true);
});

for (const [descripcion, cabecera] of [
  ["sin cabecera", undefined],
  ["vacía", ""],
  ["solo Bearer", "Bearer "],
  ["con un prefijo del secreto", `Bearer ${SECRETO.slice(0, 42)}`],
  ["con un carácter de más", `Bearer ${SECRETO}x`],
  ["con otro esquema", `Basic ${SECRETO}`],
  ["con el esquema en minúsculas y otro secreto", `bearer ${"t".repeat(43)}`],
  ["con espacios de más", `Bearer  ${SECRETO}`],
] as const) {
  test(`una cabecera ${descripcion} no pasa`, () => {
    assert.equal(autorizada(cabecera, SECRETO), false);
  });
}

test("una cabecera repetida no pasa", () => {
  assert.equal(autorizada([`Bearer ${SECRETO}`, `Bearer ${SECRETO}`], SECRETO), false);
});
