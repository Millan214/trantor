import { test } from "node:test";
import assert from "node:assert/strict";
import { identidadValida } from "../src/acceso/identidad.js";

const USUARIO = "persona@example.com";

test("acepta la cabecera exacta", () => {
  assert.equal(identidadValida({ "tailscale-user-login": USUARIO }, USUARIO), true);
});

test("no distingue mayúsculas", () => {
  assert.equal(identidadValida({ "tailscale-user-login": "Persona@Example.COM" }, USUARIO), true);
});

for (const [descripcion, valor] of [
  ["ausente", undefined],
  ["vacía", ""],
  ["de otra persona", "otra@example.com"],
  ["duplicada", `${USUARIO}, ${USUARIO}`],
  ["con espacios", ` ${USUARIO}`],
  ["con caracteres no ASCII", "persona@exámple.com"],
  ["en forma de lista", [USUARIO, USUARIO]],
  ["con un prefijo", `x${USUARIO}`],
] as [string, string | string[] | undefined][]) {
  test(`rechaza la cabecera ${descripcion}`, () => {
    assert.equal(identidadValida({ "tailscale-user-login": valor }, USUARIO), false);
  });
}
