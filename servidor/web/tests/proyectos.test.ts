import { afterEach, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { ErrorDelAgente } from "../src/cliente-agente.js";
import { crearCatalogo } from "../src/catalogo.js";
import { INICIO, emparejarPrimero, pedir, prepararEntorno } from "./apoyo.js";
import type { Entorno } from "./apoyo.js";

let entorno: Entorno;
let token: string;

beforeEach(async () => {
  entorno = await prepararEntorno();
  token = await emparejarPrimero(entorno);
});

afterEach(async () => {
  await entorno.cerrar();
});

test("pide sesión", async () => {
  assert.equal((await pedir(entorno.aplicacion, { url: "/api/proyectos" })).statusCode, 401);
  assert.equal(entorno.cliente.llamadas, 0);
});

test("devuelve la lista del agente", async () => {
  const respuesta = await pedir(entorno.aplicacion, { url: "/api/proyectos", sesion: token });
  assert.equal(respuesta.statusCode, 200);
  assert.deepEqual(respuesta.json(), { proyectos: ["agua", "Trantor"], truncada: false, disponible: true });
});

test("guarda la lista 60 s", async () => {
  await pedir(entorno.aplicacion, { url: "/api/proyectos", sesion: token });
  entorno.reloj.ahora = INICIO + 59_999;
  await pedir(entorno.aplicacion, { url: "/api/proyectos", sesion: token });
  assert.equal(entorno.cliente.llamadas, 1);
  entorno.reloj.ahora = INICIO + 60_000;
  await pedir(entorno.aplicacion, { url: "/api/proyectos", sesion: token });
  assert.equal(entorno.cliente.llamadas, 2);
});

for (const fallo of ["ausente", "no-disponible", "tiempo"] as const) {
  test(`si el agente falla con «${fallo}», lista vacía y no disponible`, async () => {
    entorno.cliente.respuesta = async () => {
      throw new ErrorDelAgente(fallo);
    };
    const respuesta = await pedir(entorno.aplicacion, { url: "/api/proyectos", sesion: token });
    assert.equal(respuesta.statusCode, 200);
    assert.deepEqual(respuesta.json(), { proyectos: [], truncada: false, disponible: false });
  });
}

for (const fallo of ["no-autorizada", "respuesta", "demasiado-grande"] as const) {
  test(`si el agente falla con «${fallo}», 502 sin detalles`, async () => {
    entorno.cliente.respuesta = async () => {
      throw new ErrorDelAgente(fallo);
    };
    const respuesta = await pedir(entorno.aplicacion, { url: "/api/proyectos", sesion: token });
    assert.equal(respuesta.statusCode, 502);
    assert.deepEqual(respuesta.json(), { error: "agente", mensaje: "El asistente no responde bien ahora mismo." });
  });
}

test("el catálogo dice si un proyecto existe; Inbox siempre", async () => {
  const catalogo = crearCatalogo(entorno.cliente, () => INICIO);
  assert.equal(await catalogo.existe("agua"), true);
  assert.equal(await catalogo.existe("../agua"), false);
  assert.equal(await catalogo.existe(null), true);
});

test("el catálogo junta peticiones simultáneas en una", async () => {
  const catalogo = crearCatalogo(entorno.cliente, () => INICIO);
  await Promise.all([catalogo.listar(), catalogo.listar(), catalogo.listar()]);
  assert.equal(entorno.cliente.llamadas, 1);
});

test("un fallo no se guarda en caché", async () => {
  const catalogo = crearCatalogo(entorno.cliente, () => INICIO);
  const original = entorno.cliente.respuesta;
  entorno.cliente.respuesta = async () => {
    throw new ErrorDelAgente("no-disponible");
  };
  assert.equal((await catalogo.listar()).disponible, false);
  entorno.cliente.respuesta = original;
  assert.equal((await catalogo.listar()).disponible, true);
});
