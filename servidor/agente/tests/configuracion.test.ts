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

test("sin TURNOS_DIARIOS el tope es 100 y sin clave de API no hay tope de coste", () => {
  const configuracion = leerConfiguracion({ CLAVE_PUBLICA_WEB: CLAVE, TURNOS_DIARIOS: "" });
  assert.equal(configuracion.turnosDiarios, 100);
  assert.equal(configuracion.topeCosteUsd, null);
});

for (const valido of ["1", "37", "500"]) {
  test(`TURNOS_DIARIOS=${valido} se acepta`, () => {
    assert.equal(leerConfiguracion({ CLAVE_PUBLICA_WEB: CLAVE, TURNOS_DIARIOS: valido }).turnosDiarios, Number(valido));
  });
}

for (const malo of ["0", "501", "05", "1.5", "-3", " 5", "muchos"]) {
  test(`TURNOS_DIARIOS=${JSON.stringify(malo)} se rechaza`, () => {
    assert.throws(() => leerConfiguracion({ CLAVE_PUBLICA_WEB: CLAVE, TURNOS_DIARIOS: malo }), (error: unknown) => {
      return error instanceof ErrorDeConfiguracion && error.message.includes("TURNOS_DIARIOS");
    });
  });
}

test("con la clave de API hay un tope de 2 USD al día", () => {
  assert.equal(leerConfiguracion({ CLAVE_PUBLICA_WEB: CLAVE, ANTHROPIC_API_KEY: "x" }).topeCosteUsd, 2);
});

test("la URL de la bóveda sale de REPOSITORIOS y ORIGEN_REPOSITORIOS", () => {
  const porDefecto = leerConfiguracion({ CLAVE_PUBLICA_WEB: CLAVE });
  assert.equal(porDefecto.urlBoveda, "https://github.com/Millan214/boveda.git");
  assert.deepEqual(porDefecto.protocolos, ["https"]);
  const deRepositorios = leerConfiguracion({ CLAVE_PUBLICA_WEB: CLAVE, REPOSITORIOS: "Otra/trantor Otra/boveda" });
  assert.equal(deRepositorios.urlBoveda, "https://github.com/Otra/boveda.git");
  const dePrueba = leerConfiguracion({ CLAVE_PUBLICA_WEB: CLAVE, ORIGEN_REPOSITORIOS: "file:///prueba" });
  assert.equal(dePrueba.urlBoveda, "file:///prueba/Millan214/boveda.git");
  assert.deepEqual(dePrueba.protocolos, ["file"]);
});
