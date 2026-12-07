import { afterEach, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { request } from "node:http";
import type { Aplicacion } from "../src/aplicacion.js";
import { escuchar } from "../src/escucha.js";
import { prepararEntorno } from "./apoyo.js";
import type { Entorno } from "./apoyo.js";

let aplicacion: Aplicacion;
let entorno: Entorno;

beforeEach(async () => {
  entorno = await prepararEntorno();
  aplicacion = entorno.aplicacion;
});

afterEach(async () => {
  await entorno.cerrar();
});

test("escucha solo en 127.0.0.1 y responde allí", async () => {
  await escuchar(aplicacion, { direccion: "127.0.0.1", puerto: 0 });
  const direccion = aplicacion.server.address();
  assert.ok(direccion !== null && typeof direccion === "object");
  assert.equal(direccion.address, "127.0.0.1");
  assert.equal(direccion.family, "IPv4");
  const estado = await new Promise<number>((resolver, rechazar) => {
    const peticion = request({ host: "127.0.0.1", port: direccion.port, path: "/no-existe" }, (respuesta) => {
      respuesta.resume();
      resolver(respuesta.statusCode ?? 0);
    });
    peticion.on("error", rechazar);
    peticion.end();
  });
  assert.equal(estado, 404);
});
