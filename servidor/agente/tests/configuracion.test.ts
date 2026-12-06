import { test } from "node:test";
import assert from "node:assert/strict";
import { ErrorDeConfiguracion, leerConfiguracion } from "../src/configuracion.js";

const SECRETO_VALIDO = "a".repeat(21) + "_-" + "Z9".repeat(10);

test("con un secreto válido devuelve el puerto fijo y escucha en todas las direcciones", () => {
  const configuracion = leerConfiguracion({ SECRETO_AGENTE: SECRETO_VALIDO, PORT: "3000" });
  assert.deepEqual(configuracion, { secreto: SECRETO_VALIDO, puerto: 8090, direccion: "::" });
});

test("sin secreto se niega a arrancar", () => {
  assert.throws(() => leerConfiguracion({}), (error: unknown) => {
    return error instanceof ErrorDeConfiguracion && error.message.includes("SECRETO_AGENTE");
  });
});

test("un secreto vacío cuenta como no puesto", () => {
  assert.throws(() => leerConfiguracion({ SECRETO_AGENTE: "" }), ErrorDeConfiguracion);
});

for (const [descripcion, malo] of [
  ["corto", "zqxw".repeat(10)],
  ["con espacios", "zqxw ".repeat(10)],
  ["con comillas", `"${"zqxw".repeat(11)}"`],
  ["con salto de línea", `${"zqxw".repeat(11)}\n`],
  ["con caracteres fuera del juego", `${"zqxw".repeat(11)}+/=`],
]) {
  test(`un secreto ${descripcion} se rechaza sin enseñar su valor`, () => {
    assert.throws(() => leerConfiguracion({ SECRETO_AGENTE: malo }), (error: unknown) => {
      return (
        error instanceof ErrorDeConfiguracion &&
        error.message.includes("SECRETO_AGENTE") &&
        !error.message.includes("zqxw")
      );
    });
  });
}
