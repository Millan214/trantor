import { test } from "node:test";
import assert from "node:assert/strict";
import { sanearNombre } from "../src/acceso/nombres.js";

for (const [entrada, salida] of [
  ["Móvil de Millán", "Móvil de Millán"],
  ["  iPhone   15  ", "iPhone 15"],
  ["Pixel‮gnp.exe", "Pixelgnp.exe"],
  ["linea\nnueva\tcon\u0000control", "linea nueva con control"],
  ["<script>alert(1)</script>", "scriptalert1script"],
  ["a".repeat(80), "a".repeat(40)],
  ["​​", "dispositivo"],
  ["", "dispositivo"],
  ["Ñandú", "Ñandú"],
] as [string, string][]) {
  test(`sanea ${JSON.stringify(entrada.slice(0, 20))}`, () => {
    assert.equal(sanearNombre(entrada), salida);
  });
}
