import { test } from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync } from "node:crypto";
import {
  CABECERA_FECHA,
  CABECERA_FIRMA,
  CABECERA_NONCE,
  ErrorDeClave,
  clavePublicaEnTexto,
  firmarPeticion,
  leerClavePublica,
  verificarFirma,
} from "../src/firma.js";

const { privateKey: privada, publicKey: publica } = generateKeyPairSync("ed25519");
const FECHA = 1_765_000_000_000;
const NONCE = "AAAAAAAAAAAAAAAAAAAAAA";

function firmada(cambios: { metodo?: string; ruta?: string; cuerpo?: string } = {}) {
  const cabeceras = firmarPeticion(privada, { metodo: "POST", ruta: "/conversacion?x=1", cuerpo: "hola", fecha: FECHA, nonce: NONCE, ...cambios });
  return {
    metodo: "POST",
    ruta: "/conversacion?x=1",
    cuerpo: Buffer.from("hola"),
    fecha: Number(cabeceras[CABECERA_FECHA]),
    nonce: cabeceras[CABECERA_NONCE] ?? "",
    firma: cabeceras[CABECERA_FIRMA] ?? "",
  };
}

test("las cabeceras tienen el formato fijado", () => {
  const cabeceras = firmarPeticion(privada, { metodo: "GET", ruta: "/salud" });
  assert.match(cabeceras[CABECERA_FECHA] ?? "", /^\d{13}$/);
  assert.match(cabeceras[CABECERA_NONCE] ?? "", /^[A-Za-z0-9_-]{22}$/);
  assert.match(cabeceras[CABECERA_FIRMA] ?? "", /^[A-Za-z0-9_-]{86}$/);
});

test("cada firma lleva un nonce distinto", () => {
  const una = firmarPeticion(privada, { metodo: "GET", ruta: "/salud" });
  const otra = firmarPeticion(privada, { metodo: "GET", ruta: "/salud" });
  assert.notEqual(una[CABECERA_NONCE], otra[CABECERA_NONCE]);
});

test("una petición firmada se verifica", () => {
  assert.equal(verificarFirma(publica, firmada()), true);
});

for (const [descripcion, cambio] of [
  ["el método", { metodo: "GET" }],
  ["la ruta", { ruta: "/conversacion" }],
  ["la consulta", { ruta: "/conversacion?x=2" }],
  ["el cuerpo", { cuerpo: "hola!" }],
] as [string, Record<string, string>][]) {
  test(`no se verifica si cambia ${descripcion}`, () => {
    const original = firmada();
    const otra = firmada(cambio);
    assert.equal(verificarFirma(publica, { ...original, firma: otra.firma }), false);
  });
}

test("no se verifica si cambia la fecha o el nonce", () => {
  const original = firmada();
  assert.equal(verificarFirma(publica, { ...original, fecha: FECHA + 1 }), false);
  assert.equal(verificarFirma(publica, { ...original, nonce: "BAAAAAAAAAAAAAAAAAAAAA" }), false);
});

test("no se verifica con otra clave", () => {
  const otra = generateKeyPairSync("ed25519").publicKey;
  assert.equal(verificarFirma(otra, firmada()), false);
});

test("una firma mal formada no se verifica ni lanza", () => {
  assert.equal(verificarFirma(publica, { ...firmada(), firma: "x" }), false);
});

test("la clave pública en texto se vuelve a leer", () => {
  const texto = clavePublicaEnTexto(publica);
  assert.match(texto, /^[A-Za-z0-9_-]{43}$/);
  assert.equal(verificarFirma(leerClavePublica(texto), firmada()), true);
});

for (const [descripcion, mala] of [
  ["vacía", ""],
  ["corta", "zqxw".repeat(10)],
  ["con relleno", `${"A".repeat(42)}=`],
  ["con otro alfabeto", `${"A".repeat(42)}+`],
  ["no canónica", `${"A".repeat(42)}B`],
  ["toda a ceros", "A".repeat(43)],
] as [string, string][]) {
  test(`una clave pública ${descripcion} se rechaza`, () => {
    assert.throws(() => leerClavePublica(mala), ErrorDeClave);
  });
}
