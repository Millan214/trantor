import { test } from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync } from "node:crypto";
import { ErrorDeConfiguracion, leerConfiguracion } from "../src/configuracion.js";
import { clavePublicaEnTexto } from "../src/firma.js";

const CLAVE = clavePublicaEnTexto(generateKeyPairSync("ed25519").publicKey);

test("con una clave pública válida devuelve el puerto fijo y escucha en todas las direcciones", () => {
  const configuracion = leerConfiguracion({ CLAVE_PUBLICA_WEB: CLAVE, PORT: "3000" });
  assert.equal(configuracion.puerto, 8090);
  assert.equal(configuracion.direccion, "::");
  assert.equal(configuracion.clavePublica.asymmetricKeyType, "ed25519");
});

test("sin clave pública se niega a arrancar", () => {
  assert.throws(() => leerConfiguracion({}), (error: unknown) => {
    return error instanceof ErrorDeConfiguracion && error.message.includes("CLAVE_PUBLICA_WEB");
  });
});

test("una clave vacía cuenta como no puesta", () => {
  assert.throws(() => leerConfiguracion({ CLAVE_PUBLICA_WEB: "" }), ErrorDeConfiguracion);
});

for (const [descripcion, mala] of [
  ["corta", "zqxw".repeat(10)],
  ["con espacios", `zqxw ${"A".repeat(38)}`],
  ["con salto de línea", `${CLAVE}\n`],
  ["toda a ceros", "A".repeat(43)],
]) {
  test(`una clave ${descripcion} se rechaza sin enseñar su valor`, () => {
    assert.throws(() => leerConfiguracion({ CLAVE_PUBLICA_WEB: mala }), (error: unknown) => {
      return error instanceof ErrorDeConfiguracion && error.message.includes("CLAVE_PUBLICA_WEB") && !error.message.includes("zqxw");
    });
  });
}

for (const variable of ["SECRETO_AGENTE", "CLAVE_PRIVADA_WEB"]) {
  test(`se niega a arrancar si ${variable} está puesta, sin enseñar su valor`, () => {
    assert.throws(() => leerConfiguracion({ CLAVE_PUBLICA_WEB: CLAVE, [variable]: "zqxw".repeat(11) }), (error: unknown) => {
      return error instanceof ErrorDeConfiguracion && error.message.includes(variable) && !error.message.includes("zqxw");
    });
  });

  test(`${variable} vacía no impide arrancar`, () => {
    assert.doesNotThrow(() => leerConfiguracion({ CLAVE_PUBLICA_WEB: CLAVE, [variable]: "" }));
  });
}
