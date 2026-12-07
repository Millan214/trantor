import { afterEach, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { MAXIMO_ACTIVOS } from "../src/acceso/almacen.js";
import { MAXIMO_FALLOS, MAXIMO_PENDIENTES, VIDA_SOLICITUD_MS } from "../src/acceso/solicitudes.js";
import { INICIO, emparejarPrimero, pedir, prepararEntorno, tokenDe } from "./apoyo.js";
import type { Entorno } from "./apoyo.js";

let entorno: Entorno;
let primero: string;

beforeEach(async () => {
  entorno = await prepararEntorno();
  primero = await emparejarPrimero(entorno, "Primero");
});

afterEach(async () => {
  await entorno.cerrar();
});

interface Solicitada {
  solicitud: string;
  codigo: string;
}

function eventos(): string[] {
  return entorno.registro.ultimos().map((suceso) => `${suceso.evento}${suceso.detalle === undefined ? "" : `:${suceso.detalle}`}`).reverse();
}

async function solicitar(nombre = "Tableta"): Promise<Solicitada> {
  const respuesta = await pedir(entorno.aplicacion, { url: "/api/emparejar", cuerpo: { nombre } });
  assert.equal(respuesta.statusCode, 202);
  assert.equal(respuesta.headers["set-cookie"], undefined);
  return respuesta.json() as Solicitada;
}

async function pendientes(): Promise<{ id: string; nombre: string }[]> {
  const respuesta = await pedir(entorno.aplicacion, { url: "/api/emparejamientos", sesion: primero });
  assert.equal(respuesta.statusCode, 200);
  return respuesta.json().solicitudes;
}

async function primeraPendiente(): Promise<string> {
  const [primera] = await pendientes();
  assert.ok(primera !== undefined);
  return primera.id;
}

function estado(solicitud: string) {
  return pedir(entorno.aplicacion, { url: "/api/emparejar/estado", cuerpo: { solicitud } });
}

function decidir(cuerpo: Record<string, string>, sesion: string | null = primero) {
  return pedir(entorno.aplicacion, { url: "/api/emparejamientos/decidir", cuerpo, ...(sesion === null ? {} : { sesion }) });
}

function otroCodigo(codigo: string): string {
  return String((Number(codigo) + 1) % 1_000_000).padStart(6, "0");
}

test("con un dispositivo activo, el nuevo recibe un código y queda pendiente", async () => {
  const { solicitud, codigo } = await solicitar();
  assert.match(solicitud, /^[A-Za-z0-9_-]{43}$/);
  assert.match(codigo, /^\d{6}$/);
  assert.deepEqual((await estado(solicitud)).json(), { estado: "pendiente" });
  assert.deepEqual(eventos(), ["emparejado:primero", "solicitado"]);
});

test("el emparejado ve la solicitud sin el código ni el secreto", async () => {
  const { solicitud, codigo } = await solicitar();
  const respuesta = await pedir(entorno.aplicacion, { url: "/api/emparejamientos", sesion: primero });
  assert.equal(respuesta.body.includes(codigo), false);
  assert.equal(respuesta.body.includes(solicitud), false);
  const [unica] = respuesta.json().solicitudes;
  assert.deepEqual(Object.keys(unica).sort(), ["caduca", "creada", "id", "nombre"]);
  assert.equal(unica.nombre, "Tableta");
});

test("aprobada con el código, el nuevo recibe su cookie al consultar y queda registrado", async () => {
  const { solicitud, codigo } = await solicitar();
  const id = await primeraPendiente();
  const decision = await decidir({ id, decision: "aprobar", codigo });
  assert.equal(decision.statusCode, 200);
  assert.deepEqual(decision.json(), { estado: "aprobada" });
  const respuesta = await estado(solicitud);
  assert.equal(respuesta.statusCode, 201);
  assert.equal(respuesta.json().estado, "aprobada");
  assert.equal(respuesta.json().dispositivo.nombre, "Tableta");
  const token = tokenDe(respuesta);
  assert.equal((await pedir(entorno.aplicacion, { url: "/api/sesion", sesion: token })).statusCode, 200);
  assert.deepEqual((await estado(solicitud)).json(), { estado: "caducada" });
  assert.deepEqual(eventos(), ["emparejado:primero", "solicitado", "aprobado", "emparejado:aprobado"]);
});

test("con un código malo, 403 y sigue pendiente", async () => {
  const { solicitud, codigo } = await solicitar();
  const id = await primeraPendiente();
  const respuesta = await decidir({ id, decision: "aprobar", codigo: otroCodigo(codigo) });
  assert.equal(respuesta.statusCode, 403);
  assert.deepEqual(respuesta.json(), { error: "codigo-incorrecto", mensaje: "El código no coincide." });
  assert.deepEqual((await estado(solicitud)).json(), { estado: "pendiente" });
});

test(`con ${MAXIMO_FALLOS} códigos malos se rechaza y queda registrado`, async () => {
  const { solicitud, codigo } = await solicitar();
  const id = await primeraPendiente();
  for (let intento = 0; intento < MAXIMO_FALLOS; intento += 1) await decidir({ id, decision: "aprobar", codigo: otroCodigo(codigo) });
  assert.deepEqual((await estado(solicitud)).json(), { estado: "rechazada" });
  assert.ok(eventos().includes("rechazado:codigo"));
});

test("rechazada, el nuevo lo sabe y queda registrado", async () => {
  const { solicitud } = await solicitar();
  const id = await primeraPendiente();
  assert.deepEqual((await decidir({ id, decision: "rechazar" })).json(), { estado: "rechazada" });
  const respuesta = await estado(solicitud);
  assert.deepEqual(respuesta.json(), { estado: "rechazada" });
  assert.equal(respuesta.headers["set-cookie"], undefined);
  assert.ok(eventos().includes("rechazado:decision"));
});

test(`como mucho ${MAXIMO_PENDIENTES} solicitudes pendientes`, async () => {
  for (let indice = 0; indice < MAXIMO_PENDIENTES; indice += 1) await solicitar(`d${indice}`);
  const respuesta = await pedir(entorno.aplicacion, { url: "/api/emparejar", cuerpo: { nombre: "otra" } });
  assert.equal(respuesta.statusCode, 429);
  assert.equal(respuesta.json().error, "solicitudes-llenas");
});

test("a los 5 minutos ya no se puede aprobar", async () => {
  const { solicitud, codigo } = await solicitar();
  const id = await primeraPendiente();
  entorno.reloj.ahora = INICIO + VIDA_SOLICITUD_MS;
  const respuesta = await decidir({ id, decision: "aprobar", codigo });
  assert.equal(respuesta.statusCode, 404);
  assert.equal(respuesta.json().error, "solicitud-desconocida");
  assert.deepEqual((await estado(solicitud)).json(), { estado: "caducada" });
});

test("decidir pide sesión", async () => {
  const { codigo } = await solicitar();
  const id = await primeraPendiente();
  assert.equal((await decidir({ id, decision: "aprobar", codigo }, null)).statusCode, 401);
});

test("decidir pide el origen de la web", async () => {
  const { codigo } = await solicitar();
  const id = await primeraPendiente();
  const respuesta = await pedir(entorno.aplicacion, {
    url: "/api/emparejamientos/decidir",
    cuerpo: { id, decision: "aprobar", codigo },
    sesion: primero,
    cabeceras: { origin: "https://otra.example.com" },
  });
  assert.equal(respuesta.statusCode, 403);
});

test("consultar el estado pide la identidad de Tailscale", async () => {
  const { solicitud } = await solicitar();
  const respuesta = await pedir(entorno.aplicacion, { url: "/api/emparejar/estado", cuerpo: { solicitud }, cabeceras: { "tailscale-user-login": undefined } });
  assert.equal(respuesta.statusCode, 403);
});

for (const [descripcion, cuerpo] of [
  ["sin decisión", { id: "A".repeat(22) }],
  ["con una decisión desconocida", { id: "A".repeat(22), decision: "quizas" }],
  ["con un código que no son 6 dígitos", { id: "A".repeat(22), decision: "aprobar", codigo: "12345a" }],
  ["con el id mal formado", { id: "corto", decision: "rechazar" }],
] as [string, Record<string, string>][]) {
  test(`decidir ${descripcion} da 400`, async () => {
    assert.equal((await decidir(cuerpo)).statusCode, 400);
  });
}

test("el estado no se consulta por la URL", async () => {
  const { solicitud } = await solicitar();
  const respuesta = await pedir(entorno.aplicacion, { url: `/api/emparejar/estado?solicitud=${solicitud}` });
  assert.equal(respuesta.statusCode, 404);
});

test(`si al reclamar ya hay ${MAXIMO_ACTIVOS} activos, 409`, async () => {
  const { solicitud, codigo } = await solicitar();
  const id = await primeraPendiente();
  await decidir({ id, decision: "aprobar", codigo });
  for (let indice = 1; indice < MAXIMO_ACTIVOS; indice += 1) await entorno.almacen.crear(`d${indice}`, INICIO);
  const respuesta = await estado(solicitud);
  assert.equal(respuesta.statusCode, 409);
  assert.equal(respuesta.json().error, "demasiados-dispositivos");
});
