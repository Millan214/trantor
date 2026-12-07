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

test("la síntesis deja su propia línea con caracteres, créditos y bytes", () => {
  const lineas: string[] = [];
  const registrar = crearRegistroDeVoz((linea) => lineas.push(linea));
  registrar({ evento: "hablada", motivo: null, dispositivo: "d1", caracteres: 42, creditos: 21, bytes: 30000, ms: 900, hoy: 142 });
  registrar({ evento: "sin-hablar", motivo: "creditos-agotados", dispositivo: "d1", caracteres: 42, creditos: null, bytes: 0, ms: 0, hoy: 142 });
  assert.deepEqual(lineas, [
    'voz: {"evento":"hablada","motivo":null,"dispositivo":"d1","caracteres":42,"creditos":21,"bytes":30000,"ms":900,"hoy":142}\n',
    'voz: {"evento":"sin-hablar","motivo":"creditos-agotados","dispositivo":"d1","caracteres":42,"creditos":null,"bytes":0,"ms":0,"hoy":142}\n',
  ]);
});

test("la línea de síntesis no lleva el texto ni la clave aunque se los pasen", () => {
  const lineas: string[] = [];
  const registrar = crearRegistroDeVoz((linea) => lineas.push(linea));
  const uso = { evento: "hablada", motivo: null, dispositivo: "d1", caracteres: 1, creditos: 1, bytes: 1, ms: 1, hoy: 1, texto: "secreto zqxw", clave: "sk_zqxw" } as const;
  registrar(uso);
  assert.equal(lineas[0]?.includes("zqxw"), false);
  assert.deepEqual(Object.keys(JSON.parse(lineas[0]?.slice("voz: ".length) ?? "{}")), ["evento", "motivo", "dispositivo", "caracteres", "creditos", "bytes", "ms", "hoy"]);
});
