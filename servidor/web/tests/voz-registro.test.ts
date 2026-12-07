import { test } from "node:test";
import assert from "node:assert/strict";
import { crearRegistroDeVoz } from "../src/voz/registro-voz.js";

test("una línea por uso con los campos fijos y nada más", () => {
  const lineas: string[] = [];
  const registrar = crearRegistroDeVoz((linea) => lineas.push(linea));
  registrar({ evento: "transcrita", motivo: null, dispositivo: "d1", segundos: 4, ms: 1630, hoy: 64 });
  registrar({ evento: "rechazada", motivo: "tope-diario", dispositivo: "d2", segundos: 12, ms: 0, hoy: 600 });
  assert.deepEqual(lineas, [
    'voz: {"evento":"transcrita","motivo":null,"dispositivo":"d1","segundos":4,"ms":1630,"hoy":64}\n',
    'voz: {"evento":"rechazada","motivo":"tope-diario","dispositivo":"d2","segundos":12,"ms":0,"hoy":600}\n',
  ]);
});

test("no escribe campos de más aunque se los pasen, como el texto o la clave", () => {
  const lineas: string[] = [];
  const registrar = crearRegistroDeVoz((linea) => lineas.push(linea));
  const uso = { evento: "transcrita", motivo: null, dispositivo: "d1", segundos: 1, ms: 2, hoy: 3, texto: "mi contraseña es zqxw", clave: "sk_zqxw" } as const;
  registrar(uso);
  assert.equal(lineas.length, 1);
  assert.equal(lineas[0]?.includes("zqxw"), false);
  assert.deepEqual(Object.keys(JSON.parse(lineas[0]?.slice("voz: ".length) ?? "{}")), ["evento", "motivo", "dispositivo", "segundos", "ms", "hoy"]);
});
