import { afterEach, test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import WebSocket from "ws";
import { ErrorDeTurno } from "../src/conversacion/turno.js";
import type { ManejadorDeTurno, PeticionDeTurno, RespuestaDelTurno } from "../src/conversacion/turno.js";
import type { Cupo, LimitesDeConversacion } from "../src/conversacion/socket.js";
import type { Reserva } from "../src/voz/cupo.js";
import type { UsoDeSintesis, UsoDeVoz } from "../src/voz/registro-voz.js";
import { ErrorDeTranscripcion } from "../src/voz/transcriptor.js";
import type { Transcriptor } from "../src/voz/transcriptor.js";
import { INACTIVIDAD_MS } from "../src/acceso/tokens.js";
import { INICIO, ORIGEN_DE_PRUEBA, USUARIO_DE_PRUEBA, emparejarPrimero, pedir, prepararEntorno } from "./apoyo.js";
import type { Entorno } from "./apoyo.js";

const ID = "3f1c2a9e-8b7d-4c6e-9a5b-1d2e3f4a5b6c";
const OTRO = "9e8d7c6b-5a4f-4e3d-8c2b-1a0f9e8d7c6b";
let entorno: Entorno;
let url: string;
let token: string;
let turnos: PeticionDeTurno[];
let audios: { audio: string; formato: string }[];
let reservas: number[];
let usos: (UsoDeVoz | UsoDeSintesis)[];
let abiertos: WebSocket[];

function soloTexto(texto: string): RespuestaDelTurno {
  return { texto, archivos: [], aviso: null };
}

interface Preparacion {
  limites?: Partial<LimitesDeConversacion>;
  manejador?: ManejadorDeTurno;
  transcriptor?: Transcriptor | null;
  reserva?: Reserva;
}

function transcriptorFalso(): Transcriptor {
  return {
    transcribir: async (audio, formato) => {
      audios.push({ audio: audio.toString(), formato });
      return `dicho ${audio.toString()}`;
    },
  };
}

async function preparar(preparacion: Preparacion = {}): Promise<void> {
  turnos = [];
  audios = [];
  reservas = [];
  usos = [];
  abiertos = [];
  const cupo: Cupo = {
    reservar: async (segundos) => {
      reservas.push(segundos);
      return preparacion.reserva ?? "ok";
    },
    hoy: () => reservas.reduce((total, segundos) => total + segundos, 0),
  };
  const transcriptor = preparacion.transcriptor === undefined ? transcriptorFalso() : preparacion.transcriptor;
  entorno = await prepararEntorno({
    manejadorDeTurno:
      preparacion.manejador ??
      (async (peticion) => {
        turnos.push(peticion);
        return soloTexto(`recibido ${peticion.texto}`);
      }),
    transcripcion: transcriptor === null ? null : { transcriptor, cupo },
    registroDeVoz: (uso) => usos.push(uso),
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

function fin(socket: WebSocket, id = ID, ms = 1000): void {
  entorno.reloj.ahora += ms;
  socket.send(JSON.stringify({ tipo: "fin", id }));
}

function escribir(socket: WebSocket, cambios: Record<string, unknown> = {}): void {
  socket.send(JSON.stringify({ tipo: "texto", id: ID, proyecto: null, texto: "hola", ...cambios }));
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

test("un turno de voz: recibiendo, transcribiendo, transcripción, pensando y la respuesta", async () => {
  await preparar();
  const socket = await abrir();
  const leer = lector(socket);
  inicio(socket);
  assert.deepEqual(await leer(), { tipo: "estado", id: ID, estado: "recibiendo" });
  socket.send(Buffer.from("hola "));
  socket.send(Buffer.from("mundo"));
  fin(socket, ID, 2300);
  assert.deepEqual(await leer(), { tipo: "estado", id: ID, estado: "transcribiendo" });
  assert.deepEqual(await leer(), { tipo: "transcripcion", id: ID, texto: "dicho hola mundo" });
  assert.deepEqual(await leer(), { tipo: "estado", id: ID, estado: "pensando" });
  assert.deepEqual(await leer(), { tipo: "respuesta", id: ID, texto: "recibido dicho hola mundo" });
  assert.deepEqual(audios, [{ audio: "hola mundo", formato: "audio/webm;codecs=opus" }]);
  assert.deepEqual(reservas, [3]);
  assert.equal(turnos.length, 1);
  assert.deepEqual({ ...turnos[0], dispositivo: undefined }, { id: ID, proyecto: null, texto: "dicho hola mundo", origen: "voz", dispositivo: undefined });
  assert.equal(typeof turnos[0]?.dispositivo, "string");
  assert.equal(usos.length, 1);
  assert.deepEqual({ ...usos[0], ms: 0 }, { evento: "transcrita", motivo: null, dispositivo: turnos[0]?.dispositivo, segundos: 3, ms: 0, hoy: 3 });
});

test("si el agente guarda archivos o avisa, manda boveda antes de la respuesta", async () => {
  await preparar({ manejador: async () => ({ texto: "Apuntado.", archivos: ["00 Inbox/idea.md"], aviso: "sin-sincronizar" }) });
  const socket = await abrir();
  const leer = lector(socket);
  escribir(socket);
  assert.deepEqual(await leer(), { tipo: "estado", id: ID, estado: "pensando" });
  assert.deepEqual(await leer(), { tipo: "boveda", id: ID, archivos: ["00 Inbox/idea.md"], aviso: "sin-sincronizar" });
  assert.deepEqual(await leer(), { tipo: "respuesta", id: ID, texto: "Apuntado." });
});

test("sin archivos ni aviso no manda boveda", async () => {
  await preparar({ manejador: async () => soloTexto("Nada que guardar.") });
  const socket = await abrir();
  const leer = lector(socket);
  escribir(socket);
  await leer();
  assert.deepEqual(await leer(), { tipo: "respuesta", id: ID, texto: "Nada que guardar." });
});

test("boveda lleva como mucho diez archivos", async () => {
  const archivos = Array.from({ length: 12 }, (_, indice) => `00 Inbox/${indice}.md`);
  await preparar({ manejador: async () => ({ texto: "Muchos.", archivos, aviso: null }) });
  const socket = await abrir();
  const leer = lector(socket);
  escribir(socket);
  await leer();
  const boveda = await leer();
  assert.equal(boveda.tipo, "boveda");
  assert.deepEqual(boveda.archivos, archivos.slice(0, 10));
});

for (const [codigo, mensaje] of [
  ["agente-ocupado", "Estoy con otra petición. Prueba en un momento."],
  ["agente-no-disponible", "El asistente no está disponible ahora mismo."],
  ["agente-fallido", "El asistente no ha podido terminar la petición."],
  ["tope-de-turnos", "Hoy ya he atendido todas las peticiones permitidas."],
] as const) {
  test(`un ${codigo} del agente llega a la PWA con su mensaje y se puede seguir`, async () => {
    await preparar({
      manejador: async () => {
        throw new ErrorDeTurno(codigo);
      },
    });
    const socket = await abrir();
    const leer = lector(socket);
    escribir(socket);
    await leer();
    assert.deepEqual(await leer(), { tipo: "error", id: ID, codigo, mensaje });
    inicio(socket, { id: OTRO });
    assert.equal((await leer()).estado, "recibiendo");
  });
}

test("sin transcriptor, un turno de voz responde sin-transcriptor y el servidor sigue con texto", async () => {
  await preparar({ transcriptor: null });
  const socket = await abrir();
  const leer = lector(socket);
  inicio(socket);
  await leer();
  socket.send(Buffer.from("audio"));
  fin(socket);
  assert.deepEqual(await leer(), { tipo: "error", id: ID, codigo: "sin-transcriptor", mensaje: "La transcripción de voz no está activada. Escríbelo, por favor." });
  assert.equal(usos[0]?.motivo, "sin-transcriptor");
  escribir(socket, { id: OTRO });
  assert.equal((await leer()).estado, "pensando");
  assert.deepEqual(await leer(), { tipo: "respuesta", id: OTRO, texto: "recibido hola" });
});

test("muchos bytes en poco tiempo reservan los segundos que podrían durar a 16 kbps", async () => {
  await preparar();
  const socket = await abrir();
  const leer = lector(socket);
  inicio(socket);
  await leer();
  for (let indice = 0; indice < 4; indice += 1) socket.send(Buffer.alloc(50_000));
  fin(socket, ID, 1000);
  await leer();
  assert.deepEqual(reservas, [100]);
  assert.equal((usos[0] as UsoDeVoz | undefined)?.segundos, 100);
});

test("un cupo ilegible responde tope-diario pero queda registrado aparte", async () => {
  await preparar({ reserva: "cupo-ilegible" });
  const socket = await abrir();
  const leer = lector(socket);
  inicio(socket);
  await leer();
  socket.send(Buffer.from("audio"));
  fin(socket);
  assert.equal((await leer()).codigo, "tope-diario");
  assert.deepEqual(audios, []);
  assert.equal(usos[0]?.motivo, "cupo-ilegible");
});

test("menos de medio segundo de audio es sin-voz y no gasta cupo", async () => {
  await preparar();
  const socket = await abrir();
  const leer = lector(socket);
  inicio(socket);
  await leer();
  socket.send(Buffer.from("audio"));
  fin(socket, ID, 499);
  assert.equal((await leer()).codigo, "sin-voz");
  assert.deepEqual(reservas, []);
  assert.deepEqual(audios, []);
  assert.equal(usos[0]?.motivo, "sin-voz");
});

test("una transcripción vacía es sin-voz y no llega al manejador", async () => {
  await preparar({ transcriptor: { transcribir: async () => "" } });
  const socket = await abrir();
  const leer = lector(socket);
  inicio(socket);
  await leer();
  socket.send(Buffer.from("audio"));
  fin(socket);
  assert.equal((await leer()).estado, "transcribiendo");
  assert.equal((await leer()).codigo, "sin-voz");
  assert.deepEqual(turnos, []);
  assert.deepEqual(reservas, [1]);
});

test("con el cupo agotado responde tope-diario sin llamar al transcriptor", async () => {
  await preparar({ reserva: "tope-diario" });
  const socket = await abrir();
  const leer = lector(socket);
  inicio(socket);
  await leer();
  socket.send(Buffer.from("audio"));
  fin(socket);
  assert.deepEqual(await leer(), { tipo: "error", id: ID, codigo: "tope-diario", mensaje: "Hoy ya he transcrito todos los minutos permitidos. Escríbelo, por favor." });
  assert.deepEqual(audios, []);
  assert.equal(usos[0]?.motivo, "tope-diario");
});

for (const [fallo, codigo] of [
  ["sin-creditos", "sin-creditos"],
  ["limitada", "transcripcion-fallida"],
  ["no-disponible", "transcripcion-fallida"],
  ["tiempo", "transcripcion-fallida"],
  ["respuesta", "transcripcion-fallida"],
] as const) {
  test(`un fallo ${fallo} del transcriptor es ${codigo}, queda registrado y se puede seguir escribiendo`, async () => {
    await preparar({
      transcriptor: {
        transcribir: async () => {
          throw new ErrorDeTranscripcion(fallo);
        },
      },
    });
    const socket = await abrir();
    const leer = lector(socket);
    inicio(socket);
    await leer();
    socket.send(Buffer.from("audio"));
    fin(socket);
    assert.equal((await leer()).estado, "transcribiendo");
    assert.equal((await leer()).codigo, codigo);
    assert.deepEqual(turnos, []);
    assert.equal(usos[0]?.evento, "rechazada");
    assert.equal(usos[0]?.motivo, fallo);
    escribir(socket, { id: OTRO });
    assert.equal((await leer()).estado, "pensando");
  });
}

test("el registro de voz nunca lleva el texto dicho", async () => {
  await preparar({ transcriptor: { transcribir: async () => "mi clave es zqxw" } });
  const socket = await abrir();
  const leer = lector(socket);
  inicio(socket);
  await leer();
  socket.send(Buffer.from("audio"));
  fin(socket);
  await leer();
  await leer();
  await leer();
  await leer();
  assert.equal(JSON.stringify(usos).includes("zqxw"), false);
  assert.equal(entorno.salida.join("").includes("zqxw"), false);
});

test("un turno escrito comprueba el proyecto, el turno abierto y los turnos por minuto", async () => {
  await preparar({ limites: { turnosPorMinuto: 2 } });
  const socket = await abrir();
  const leer = lector(socket);
  escribir(socket, { proyecto: "noexiste" });
  assert.equal((await leer()).codigo, "proyecto-desconocido");
  inicio(socket, { id: OTRO });
  await leer();
  escribir(socket);
  assert.equal((await leer()).codigo, "turno-abierto");
  socket.send(JSON.stringify({ tipo: "cancelar", id: OTRO }));
  escribir(socket, { proyecto: "agua" });
  assert.equal((await leer()).codigo, "demasiados-turnos");
  assert.deepEqual(turnos, []);
});

test("un turno escrito llega al manejador con su proyecto y origen texto", async () => {
  await preparar();
  const socket = await abrir();
  const leer = lector(socket);
  escribir(socket, { proyecto: "agua", texto: "línea uno\nlínea dos" });
  assert.deepEqual(await leer(), { tipo: "estado", id: ID, estado: "pensando" });
  assert.deepEqual(await leer(), { tipo: "respuesta", id: ID, texto: "recibido línea uno\nlínea dos" });
  assert.equal(turnos[0]?.origen, "texto");
  assert.equal(turnos[0]?.proyecto, "agua");
  assert.deepEqual(reservas, []);
  assert.deepEqual(usos, []);
});

test("mientras transcribe no admite otro turno, y cerrar el socket cancela la transcripción", async () => {
  let cancelada = false;
  await preparar({
    transcriptor: {
      transcribir: (_audio, _formato, señal) =>
        new Promise(() => {
          señal.addEventListener("abort", () => {
            cancelada = true;
          });
        }),
    },
  });
  const socket = await abrir();
  const leer = lector(socket);
  inicio(socket);
  await leer();
  socket.send(Buffer.from("audio"));
  fin(socket);
  assert.equal((await leer()).estado, "transcribiendo");
  escribir(socket, { id: OTRO });
  assert.equal((await leer()).codigo, "turno-abierto");
  socket.close();
  await once(socket, "close");
  await new Promise((resolver) => setTimeout(resolver, 50));
  assert.equal(cancelada, true);
});

test("el plazo de pensar cubre también la transcripción", async () => {
  await preparar({ limites: { pensarMs: 100 }, transcriptor: { transcribir: () => new Promise(() => undefined) } });
  const socket = await abrir();
  const leer = lector(socket);
  inicio(socket);
  await leer();
  socket.send(Buffer.from("audio"));
  fin(socket);
  await leer();
  assert.equal((await leer()).codigo, "sin-respuesta");
});

test("un proyecto de la lista vale y uno que no está, no", async () => {
  await preparar();
  const socket = await abrir();
  const leer = lector(socket);
  inicio(socket, { proyecto: "noexiste" });
  assert.deepEqual(await leer(), { tipo: "error", id: ID, codigo: "proyecto-desconocido", mensaje: "Ese proyecto ya no existe. Elige otro." });
  inicio(socket, { proyecto: "agua" });
  assert.equal((await leer()).estado, "recibiendo");
  socket.send(Buffer.from("x"));
  fin(socket);
  await leer();
  await leer();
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
  let soltar: (respuesta: RespuestaDelTurno) => void = () => undefined;
  await preparar({ manejador: () => new Promise((resolver) => (soltar = resolver)) });
  const socket = await abrir();
  const leer = lector(socket);
  inicio(socket);
  await leer();
  socket.send(Buffer.from("x"));
  fin(socket);
  await leer();
  await leer();
  await leer();
  inicio(socket, { id: OTRO });
  assert.equal((await leer()).codigo, "turno-abierto");
  soltar(soloTexto("listo"));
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
  escribir(socket);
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
  escribir(socket);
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
  escribir(socket);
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

test("un turno de voz con la preferencia local no recibe voz-no aunque no haya sintetizador", async () => {
  await preparar();
  const socket = await abrir();
  const leer = lector(socket);
  inicio(socket, { voz: "local" });
  assert.deepEqual(await leer(), { tipo: "estado", id: ID, estado: "recibiendo" });
  socket.send(Buffer.from("hola"));
  fin(socket, ID, 2300);
  assert.deepEqual(await leer(), { tipo: "estado", id: ID, estado: "transcribiendo" });
  assert.deepEqual(await leer(), { tipo: "transcripcion", id: ID, texto: "dicho hola" });
  assert.deepEqual(await leer(), { tipo: "estado", id: ID, estado: "pensando" });
  assert.deepEqual(await leer(), { tipo: "respuesta", id: ID, texto: "recibido dicho hola" });
  escribir(socket, { id: OTRO });
  assert.deepEqual(await leer(), { tipo: "estado", id: OTRO, estado: "pensando" });
});

test("un turno de voz sin preferencia sigue recibiendo voz-no si no hay sintetizador", async () => {
  await preparar();
  const socket = await abrir();
  const leer = lector(socket);
  inicio(socket);
  assert.deepEqual(await leer(), { tipo: "estado", id: ID, estado: "recibiendo" });
  socket.send(Buffer.from("hola"));
  fin(socket, ID, 2300);
  await leer();
  await leer();
  await leer();
  assert.deepEqual(await leer(), { tipo: "respuesta", id: ID, texto: "recibido dicho hola" });
  assert.deepEqual(await leer(), { tipo: "voz-no", id: ID, motivo: "sin-sintetizador" });
});
