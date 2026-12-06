import { afterEach, test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import WebSocket from "ws";
import type { ManejadorDeTurno, TurnoCompleto } from "../src/conversacion/turno.js";
import type { LimitesDeConversacion } from "../src/conversacion/socket.js";
import { INACTIVIDAD_MS } from "../src/acceso/tokens.js";
import { INICIO, ORIGEN_DE_PRUEBA, USUARIO_DE_PRUEBA, emparejarPrimero, pedir, prepararEntorno } from "./apoyo.js";
import type { Entorno } from "./apoyo.js";

const ID = "3f1c2a9e-8b7d-4c6e-9a5b-1d2e3f4a5b6c";
const OTRO = "9e8d7c6b-5a4f-4e3d-8c2b-1a0f9e8d7c6b";
let entorno: Entorno;
let url: string;
let token: string;
let turnos: TurnoCompleto[];
let abiertos: WebSocket[];

interface Preparacion {
  limites?: Partial<LimitesDeConversacion>;
  manejador?: ManejadorDeTurno;
}

async function preparar(preparacion: Preparacion = {}): Promise<void> {
  turnos = [];
  abiertos = [];
  entorno = await prepararEntorno({
    manejadorDeTurno:
      preparacion.manejador ??
      (async (turno) => {
        turnos.push(turno);
        return `recibido ${turno.audio.length}`;
      }),
    ...(preparacion.limites === undefined ? {} : { limitesDeConversacion: preparacion.limites }),
  });
  token = await emparejarPrimero(entorno);
  await entorno.aplicacion.listen({ host: "127.0.0.1", port: 0 });
  url = `ws://127.0.0.1:${(entorno.aplicacion.server.address() as AddressInfo).port}/ws`;
}

afterEach(async () => {
  for (const socket of abiertos) socket.terminate();
  await entorno.cerrar();
});

function cabeceras(cambios: Record<string, string | undefined> = {}): Record<string, string> {
  const base: Record<string, string | undefined> = {
    origin: ORIGEN_DE_PRUEBA,
    cookie: `__Host-sesion=${token}`,
    "tailscale-user-login": USUARIO_DE_PRUEBA,
    ...cambios,
  };
  return Object.fromEntries(Object.entries(base).filter((par): par is [string, string] => par[1] !== undefined));
}

function abrir(cambios: Record<string, string | undefined> = {}, opciones: { autoPong?: boolean; direccion?: string } = {}): Promise<WebSocket> {
  const socket = new WebSocket(opciones.direccion ?? url, { headers: cabeceras(cambios), autoPong: opciones.autoPong ?? true });
  abiertos.push(socket);
  return new Promise((resolver, rechazar) => {
    socket.once("open", () => resolver(socket));
    socket.once("unexpected-response", (_peticion, respuesta) => rechazar(new Error(String(respuesta.statusCode))));
    socket.once("error", rechazar);
  });
}

async function rechazo(cambios: Record<string, string | undefined>, direccion?: string): Promise<string> {
  try {
    await abrir(cambios, direccion === undefined ? {} : { direccion });
    return "abierto";
  } catch (error) {
    return (error as Error).message;
  }
}

type Mensaje = Record<string, unknown>;

function lector(socket: WebSocket): () => Promise<Mensaje> {
  const cola: Mensaje[] = [];
  const esperas: ((mensaje: Mensaje) => void)[] = [];
  socket.on("message", (datos: Buffer) => {
    const mensaje = JSON.parse(datos.toString("utf8")) as Mensaje;
    const espera = esperas.shift();
    if (espera === undefined) cola.push(mensaje);
    else espera(mensaje);
  });
  return () => {
    const siguiente = cola.shift();
    if (siguiente !== undefined) return Promise.resolve(siguiente);
    return new Promise((resolver) => esperas.push(resolver));
  };
}

async function cierre(socket: WebSocket): Promise<number> {
  if (socket.readyState === WebSocket.CLOSED) throw new Error("ya estaba cerrado");
  const [codigo] = (await once(socket, "close")) as [number];
  return codigo;
}

function inicio(socket: WebSocket, cambios: Record<string, unknown> = {}): void {
  socket.send(JSON.stringify({ tipo: "inicio", id: ID, proyecto: null, formato: "audio/webm;codecs=opus", ...cambios }));
}

test("sin identidad, sin origen o con otro origen no se abre", async () => {
  await preparar();
  assert.equal(await rechazo({ "tailscale-user-login": undefined }), "403");
  assert.equal(await rechazo({ "tailscale-user-login": "otra@example.com" }), "403");
  assert.equal(await rechazo({ origin: undefined }), "403");
  assert.equal(await rechazo({ origin: "https://otra.example.com" }), "403");
});

test("sin cookie no se abre, ni con el token en la URL", async () => {
  await preparar();
  assert.equal(await rechazo({ cookie: undefined }), "401");
  assert.equal(await rechazo({ cookie: undefined }, `${url}?token=${token}`), "401");
  assert.equal(await rechazo({ cookie: "__Host-sesion=basura" }), "401");
});

test("un turno completo: recibiendo, pensando y la respuesta del manejador", async () => {
  await preparar();
  const socket = await abrir();
  const leer = lector(socket);
  inicio(socket);
  assert.deepEqual(await leer(), { tipo: "estado", id: ID, estado: "recibiendo" });
  socket.send(Buffer.from("hola "));
  socket.send(Buffer.from("mundo"));
  socket.send(JSON.stringify({ tipo: "fin", id: ID }));
  assert.deepEqual(await leer(), { tipo: "estado", id: ID, estado: "pensando" });
  assert.deepEqual(await leer(), { tipo: "respuesta", id: ID, texto: "recibido 10" });
  assert.equal(turnos[0]?.audio.toString(), "hola mundo");
  assert.equal(turnos[0]?.proyecto, null);
  assert.equal(turnos[0]?.formato, "audio/webm;codecs=opus");
});

test("con el manejador provisional responde en texto", async () => {
  turnos = [];
  abiertos = [];
  entorno = await prepararEntorno();
  token = await emparejarPrimero(entorno);
  await entorno.aplicacion.listen({ host: "127.0.0.1", port: 0 });
  url = `ws://127.0.0.1:${(entorno.aplicacion.server.address() as AddressInfo).port}/ws`;
  const socket = await abrir();
  const leer = lector(socket);
  inicio(socket);
  await leer();
  socket.send(JSON.stringify({ tipo: "fin", id: ID }));
  await leer();
  const respuesta = await leer();
  assert.match(String(respuesta.texto), /^He recibido \d+,\d s de audio para «Inbox»\. La transcripción llega en F2\.3\.$/);
});

test("un proyecto de la lista vale y uno que no está, no", async () => {
  await preparar();
  const socket = await abrir();
  const leer = lector(socket);
  inicio(socket, { proyecto: "noexiste" });
  assert.deepEqual(await leer(), { tipo: "error", id: ID, codigo: "proyecto-desconocido", mensaje: "Ese proyecto ya no existe. Elige otro." });
  inicio(socket, { proyecto: "agua" });
  assert.equal((await leer()).estado, "recibiendo");
  socket.send(JSON.stringify({ tipo: "fin", id: ID }));
  await leer();
  await leer();
  assert.equal(turnos[0]?.proyecto, "agua");
});

test("mensajes no válidos, turno doble y audio sin turno dan errores de la tabla", async () => {
  await preparar();
  const socket = await abrir();
  const leer = lector(socket);
  socket.send("{");
  assert.deepEqual(await leer(), { tipo: "error", id: null, codigo: "mensaje-invalido", mensaje: "No he entendido el mensaje." });
  inicio(socket, { formato: "audio/wav" });
  assert.equal((await leer()).codigo, "mensaje-invalido");
  socket.send(Buffer.from("x"));
  assert.equal((await leer()).codigo, "sin-turno");
  inicio(socket);
  await leer();
  inicio(socket, { id: OTRO });
  assert.deepEqual(await leer(), { tipo: "error", id: OTRO, codigo: "turno-abierto", mensaje: "Ya hay un turno en marcha." });
  socket.send(JSON.stringify({ tipo: "fin", id: OTRO }));
  assert.equal((await leer()).codigo, "sin-turno");
});

test("cancelar descarta el turno", async () => {
  await preparar();
  const socket = await abrir();
  const leer = lector(socket);
  inicio(socket);
  await leer();
  socket.send(Buffer.from("x"));
  socket.send(JSON.stringify({ tipo: "cancelar", id: ID }));
  socket.send(JSON.stringify({ tipo: "fin", id: ID }));
  assert.equal((await leer()).codigo, "sin-turno");
  inicio(socket, { id: OTRO });
  assert.equal((await leer()).estado, "recibiendo");
  assert.deepEqual(turnos, []);
});

test("mientras piensa no admite otro turno", async () => {
  let soltar: (texto: string) => void = () => undefined;
  await preparar({ manejador: () => new Promise((resolver) => (soltar = resolver)) });
  const socket = await abrir();
  const leer = lector(socket);
  inicio(socket);
  await leer();
  socket.send(JSON.stringify({ tipo: "fin", id: ID }));
  await leer();
  inicio(socket, { id: OTRO });
  assert.equal((await leer()).codigo, "turno-abierto");
  soltar("listo");
  assert.deepEqual(await leer(), { tipo: "respuesta", id: ID, texto: "listo" });
});

test("si el manejador falla, error interno sin detalles", async () => {
  await preparar({
    manejador: async () => {
      throw new Error("detalle secreto");
    },
  });
  const socket = await abrir();
  const leer = lector(socket);
  inicio(socket);
  await leer();
  socket.send(JSON.stringify({ tipo: "fin", id: ID }));
  await leer();
  const error = await leer();
  assert.equal(error.codigo, "interno");
  assert.equal(JSON.stringify(error).includes("secreto"), false);
});

test("una trama de más de 64 KiB cierra el socket", async () => {
  await preparar();
  const socket = await abrir();
  inicio(socket);
  socket.send(Buffer.alloc(64 * 1024 + 1));
  assert.equal(await cierre(socket), 1009);
});

test("un turno que pasa del límite de bytes se descarta y lo que sigue de ese turno se ignora", async () => {
  await preparar({ limites: { bytesPorTurno: 10 } });
  const socket = await abrir();
  const leer = lector(socket);
  inicio(socket);
  await leer();
  socket.send(Buffer.alloc(6));
  socket.send(Buffer.alloc(6));
  assert.equal((await leer()).codigo, "demasiado-grande");
  socket.send(Buffer.alloc(6));
  socket.send(JSON.stringify({ tipo: "fin", id: ID }));
  inicio(socket, { id: OTRO });
  assert.deepEqual(await leer(), { tipo: "estado", id: OTRO, estado: "recibiendo" });
  assert.deepEqual(turnos, []);
});

test("sin audio durante el silencio máximo, el turno se descarta", async () => {
  await preparar({ limites: { silencioMs: 100 } });
  const socket = await abrir();
  const leer = lector(socket);
  inicio(socket);
  await leer();
  assert.equal((await leer()).codigo, "silencio");
});

test("un turno que dura demasiado se descarta", async () => {
  await preparar({ limites: { duracionMs: 200, silencioMs: 1000, margenMs: 0 } });
  const socket = await abrir();
  const leer = lector(socket);
  inicio(socket);
  await leer();
  const goteo = setInterval(() => socket.send(Buffer.from("x")), 30);
  const error = await leer();
  clearInterval(goteo);
  assert.equal(error.codigo, "demasiado-largo");
});

test("como mucho N turnos por minuto", async () => {
  await preparar({ limites: { turnosPorMinuto: 2 } });
  const socket = await abrir();
  const leer = lector(socket);
  for (const id of [ID, OTRO]) {
    inicio(socket, { id });
    await leer();
    socket.send(JSON.stringify({ tipo: "cancelar", id }));
  }
  inicio(socket);
  assert.equal((await leer()).codigo, "demasiados-turnos");
});

test("como mucho 3 sockets por dispositivo", async () => {
  await preparar();
  for (let indice = 0; indice < 3; indice += 1) await abrir();
  assert.equal(await rechazo({}), "429");
});

test("al revocar el dispositivo, sus sockets se cierran con 4001", async () => {
  await preparar();
  const socket = await abrir();
  const id = (await pedir(entorno.aplicacion, { url: "/api/sesion", sesion: token })).json().dispositivo.id;
  const cerrado = cierre(socket);
  await pedir(entorno.aplicacion, { url: "/api/dispositivos/revocar", cuerpo: { id }, sesion: token });
  assert.equal(await cerrado, 4001);
});

test("un token revocado por otra vía se detecta en el siguiente mensaje", async () => {
  await preparar();
  const socket = await abrir();
  const [dispositivo] = entorno.almacen.activos(INICIO);
  assert.ok(dispositivo !== undefined);
  await entorno.almacen.darDeBaja(dispositivo.id, "revocado", INICIO);
  const cerrado = cierre(socket);
  inicio(socket);
  assert.equal(await cerrado, 4001);
});

test("un token caducado cierra con 4002 en el siguiente mensaje y queda registrado", async () => {
  await preparar();
  const socket = await abrir();
  entorno.reloj.ahora = INICIO + INACTIVIDAD_MS;
  const cerrado = cierre(socket);
  inicio(socket);
  assert.equal(await cerrado, 4002);
  assert.ok(entorno.registro.ultimos().some((suceso) => suceso.evento === "caducado"));
});

test("un token caducado cierra con 4002 aunque no lleguen mensajes", async () => {
  await preparar({ limites: { pingMs: 50 } });
  const socket = await abrir();
  const cerrado = cierre(socket);
  entorno.reloj.ahora = INICIO + INACTIVIDAD_MS;
  assert.equal(await cerrado, 4002);
});

test("con ping, un cliente que responde sigue abierto y uno que no, se corta", async () => {
  await preparar({ limites: { pingMs: 50 } });
  const vivo = await abrir();
  const mudo = await abrir({}, { autoPong: false });
  const cortado = cierre(mudo);
  assert.equal(await cortado, 1006);
  assert.equal(vivo.readyState, WebSocket.OPEN);
});

test("GET /ws sin upgrade no responde nada útil", async () => {
  await preparar();
  const respuesta = await pedir(entorno.aplicacion, { url: "/ws", sesion: token, cabeceras: { origin: ORIGEN_DE_PRUEBA } });
  assert.equal(respuesta.statusCode, 404);
});

test("las tramas vacías no cuentan como audio ni mantienen vivo el turno", async () => {
  await preparar({ limites: { silencioMs: 150 } });
  const socket = await abrir();
  const leer = lector(socket);
  inicio(socket);
  await leer();
  const goteo = setInterval(() => socket.send(Buffer.alloc(0)), 20);
  const error = await leer();
  clearInterval(goteo);
  assert.equal(error.codigo, "silencio");
});

test("un turno con demasiadas tramas se descarta aunque sean pequeñas", async () => {
  await preparar({ limites: { trozosPorTurno: 3 } });
  const socket = await abrir();
  const leer = lector(socket);
  inicio(socket);
  await leer();
  for (let indice = 0; indice < 4; indice += 1) socket.send(Buffer.from("x"));
  assert.equal((await leer()).codigo, "demasiado-grande");
});

test("si se acumulan demasiados mensajes sin procesar, se cierra", async () => {
  await preparar({ limites: { mensajesEnCola: 5 } });
  entorno.cliente.respuesta = () => new Promise(() => undefined);
  const socket = await abrir();
  const cerrado = cierre(socket);
  inicio(socket, { proyecto: "agua" });
  for (let indice = 0; indice < 10; indice += 1) socket.send(Buffer.from("x"));
  assert.equal(await cerrado, 1008);
});

test("muchos errores seguidos del cliente cierran el socket", async () => {
  await preparar();
  const socket = await abrir();
  const cerrado = cierre(socket);
  for (let indice = 0; indice < 25; indice += 1) socket.send("{");
  assert.equal(await cerrado, 1008);
});

test("si el manejador tarda demasiado, error y se puede seguir", async () => {
  let cancelado = false;
  await preparar({
    limites: { pensarMs: 100 },
    manejador: (_turno, cancelacion) =>
      new Promise(() => {
        cancelacion.addEventListener("abort", () => {
          cancelado = true;
        });
      }),
  });
  const socket = await abrir();
  const leer = lector(socket);
  inicio(socket);
  await leer();
  socket.send(JSON.stringify({ tipo: "fin", id: ID }));
  await leer();
  assert.deepEqual(await leer(), { tipo: "error", id: ID, codigo: "sin-respuesta", mensaje: "El asistente ha tardado demasiado en responder." });
  assert.equal(cancelado, true);
  inicio(socket, { id: OTRO });
  assert.equal((await leer()).estado, "recibiendo");
});

test("al cerrarse el socket se cancela el manejador en marcha", async () => {
  let cancelado = false;
  await preparar({
    manejador: (_turno, cancelacion) =>
      new Promise(() => {
        cancelacion.addEventListener("abort", () => {
          cancelado = true;
        });
      }),
  });
  const socket = await abrir();
  const leer = lector(socket);
  inicio(socket);
  await leer();
  socket.send(JSON.stringify({ tipo: "fin", id: ID }));
  await leer();
  socket.close();
  await once(socket, "close");
  await new Promise((resolver) => setTimeout(resolver, 50));
  assert.equal(cancelado, true);
});

test("si falla el disco al caducar en un latido, el socket se cierra y el proceso sigue", async () => {
  await preparar({ limites: { pingMs: 50 } });
  const socket = await abrir();
  const { mkdir, rm: borrar } = await import("node:fs/promises");
  const { join } = await import("node:path");
  await borrar(join(entorno.carpeta, "dispositivos.json"));
  await mkdir(join(entorno.carpeta, "dispositivos.json"));
  const cerrado = cierre(socket);
  entorno.reloj.ahora = INICIO + INACTIVIDAD_MS;
  assert.equal(await cerrado, 1011);
});
