import { afterEach, test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import WebSocket from "ws";
import type { Cupo, Sintesis } from "../src/conversacion/socket.js";
import type { ManejadorDeTurno } from "../src/conversacion/turno.js";
import type { Reserva } from "../src/voz/cupo.js";
import type { UsoDeSintesis, UsoDeVoz } from "../src/voz/registro-voz.js";
import { ErrorDeSintesis } from "../src/voz/sintetizador.js";
import type { AudioSintetizado, Sintetizador } from "../src/voz/sintetizador.js";
import type { EstadoDeCreditos } from "../src/voz/vigia.js";
import { ORIGEN_DE_PRUEBA, USUARIO_DE_PRUEBA, emparejarPrimero, prepararEntorno } from "./apoyo.js";
import type { Entorno } from "./apoyo.js";

const ID = "3f1c2a9e-8b7d-4c6e-9a5b-1d2e3f4a5b6c";
const OTRO = "9e8d7c6b-5a4f-4e3d-8c2b-1a0f9e8d7c6b";

type Mensaje = Record<string, unknown>;
type Salida = { binario: Buffer } | Mensaje;

interface Llamada {
  texto: string;
  señal: AbortSignal;
}

interface Preparacion {
  sintesis?: "ninguna";
  manejador?: ManejadorDeTurno;
  reserva?: Reserva;
  creditos?: EstadoDeCreditos;
  audio?: (llamada: Llamada) => AsyncGenerator<Uint8Array>;
  coste?: number | null;
}

let entorno: Entorno;
let url: string;
let token: string;
let abiertos: WebSocket[];
let llamadas: Llamada[];
let reservas: number[];
let usos: (UsoDeVoz | UsoDeSintesis)[];
let agotados: number;

async function* trozos(...partes: Uint8Array[]): AsyncGenerator<Uint8Array> {
  for (const parte of partes) yield parte;
}

function sintetizadorFalso(preparacion: Preparacion): Sintetizador {
  return {
    formato: "audio/mpeg",
    sintetizar(texto, señal): AudioSintetizado {
      const llamada = { texto, señal };
      llamadas.push(llamada);
      const flujo = (preparacion.audio ?? (() => trozos(Buffer.from("ID3"), Buffer.from("audio"))))(llamada);
      return { creditos: preparacion.coste === undefined ? 7 : preparacion.coste, [Symbol.asyncIterator]: () => flujo };
    },
  };
}

async function preparar(preparacion: Preparacion = {}): Promise<void> {
  abiertos = [];
  llamadas = [];
  reservas = [];
  usos = [];
  agotados = 0;
  const cupo: Cupo = {
    reservar: async (caracteres) => {
      reservas.push(caracteres);
      return preparacion.reserva ?? "ok";
    },
    hoy: () => reservas.reduce((total, caracteres) => total + caracteres, 0),
  };
  const sintesis: Sintesis = {
    sintetizador: sintetizadorFalso(preparacion),
    cupo,
    vigia: {
      estado: () => preparacion.creditos ?? "disponible",
      marcarAgotado: () => {
        agotados += 1;
      },
    },
  };
  entorno = await prepararEntorno({
    manejadorDeTurno: preparacion.manejador ?? (async (peticion) => ({ texto: `  Has dicho ${peticion.texto}.  `, archivos: [], aviso: null })),
    sintesis: preparacion.sintesis === "ninguna" ? null : sintesis,
    registroDeVoz: (uso) => usos.push(uso),
  });
  token = await emparejarPrimero(entorno);
  await entorno.aplicacion.listen({ host: "127.0.0.1", port: 0 });
  url = `ws://127.0.0.1:${(entorno.aplicacion.server.address() as AddressInfo).port}/ws`;
}

afterEach(async () => {
  for (const socket of abiertos) socket.terminate();
  await entorno.cerrar();
});

function abrir(): Promise<WebSocket> {
  const socket = new WebSocket(url, { headers: { origin: ORIGEN_DE_PRUEBA, cookie: `__Host-sesion=${token}`, "tailscale-user-login": USUARIO_DE_PRUEBA } });
  abiertos.push(socket);
  return new Promise((resolver, rechazar) => {
    socket.once("open", () => resolver(socket));
    socket.once("error", rechazar);
  });
}

function lector(socket: WebSocket): { leer: () => Promise<Salida>; todo: Salida[] } {
  const cola: Salida[] = [];
  const todo: Salida[] = [];
  const esperas: ((salida: Salida) => void)[] = [];
  socket.on("message", (datos: Buffer, esBinario: boolean) => {
    const salida: Salida = esBinario ? { binario: Buffer.from(datos) } : (JSON.parse(datos.toString("utf8")) as Mensaje);
    todo.push(salida);
    const espera = esperas.shift();
    if (espera === undefined) cola.push(salida);
    else espera(salida);
  });
  return {
    todo,
    leer: () => {
      const siguiente = cola.shift();
      if (siguiente !== undefined) return Promise.resolve(siguiente);
      return new Promise((resolver) => esperas.push(resolver));
    },
  };
}

function escribir(socket: WebSocket, id = ID, texto = "hola"): void {
  socket.send(JSON.stringify({ tipo: "texto", id, proyecto: null, texto }));
}

async function hastaRespuesta(leer: () => Promise<Salida>, id = ID): Promise<Mensaje> {
  assert.deepEqual(await leer(), { tipo: "estado", id, estado: "pensando" });
  const respuesta = (await leer()) as Mensaje;
  assert.equal(respuesta.tipo, "respuesta");
  return respuesta;
}

const espera = (ms: number): Promise<void> => new Promise((resolver) => setTimeout(resolver, ms));

function soloSintesis(): UsoDeSintesis[] {
  return usos.filter((uso): uso is UsoDeSintesis => "caracteres" in uso);
}

test("tras la respuesta llegan la cabecera de voz, el audio en binario y el fin, y solo se manda el texto recortado", async () => {
  await preparar();
  const socket = await abrir();
  const { leer } = lector(socket);
  escribir(socket);
  assert.deepEqual(await hastaRespuesta(leer), { tipo: "respuesta", id: ID, texto: "  Has dicho hola.  " });
  assert.deepEqual(await leer(), { tipo: "voz", id: ID, formato: "audio/mpeg" });
  assert.deepEqual(await leer(), { binario: Buffer.from("ID3") });
  assert.deepEqual(await leer(), { binario: Buffer.from("audio") });
  assert.deepEqual(await leer(), { tipo: "voz-fin", id: ID, bytes: 8 });
  assert.deepEqual(llamadas.map((llamada) => llamada.texto), ["Has dicho hola."]);
  assert.deepEqual(reservas, ["Has dicho hola.".length]);
  const [uso] = soloSintesis();
  assert.ok(uso !== undefined);
  assert.deepEqual({ ...uso, ms: 0, dispositivo: "" }, { evento: "hablada", motivo: null, dispositivo: "", caracteres: 15, creditos: 7, bytes: 8, ms: 0, hoy: 15 });
});

test("un audio grande va en tramas de 16 KiB como mucho y llega entero", async () => {
  const grande = Buffer.alloc(40 * 1024 + 5, 7);
  await preparar({ audio: () => trozos(grande) });
  const socket = await abrir();
  const { leer } = lector(socket);
  escribir(socket);
  await hastaRespuesta(leer);
  assert.equal(((await leer()) as Mensaje).tipo, "voz");
  const recibidos: Buffer[] = [];
  for (;;) {
    const salida = await leer();
    if (!("binario" in salida)) {
      assert.deepEqual(salida, { tipo: "voz-fin", id: ID, bytes: grande.length });
      break;
    }
    assert.ok((salida.binario as Buffer).length <= 16 * 1024);
    recibidos.push(salida.binario as Buffer);
  }
  assert.equal(recibidos.length, 3);
  assert.deepEqual(Buffer.concat(recibidos), grande);
});

test("sin sintetizador, cada respuesta lleva voz-no sin-sintetizador y nada más", async () => {
  await preparar({ sintesis: "ninguna" });
  const socket = await abrir();
  const { leer } = lector(socket);
  escribir(socket);
  await hastaRespuesta(leer);
  assert.deepEqual(await leer(), { tipo: "voz-no", id: ID, motivo: "sin-sintetizador" });
  assert.deepEqual(usos, []);
});

test("con los créditos agotados no llama a ElevenLabs ni gasta cupo", async () => {
  await preparar({ creditos: "agotado" });
  const socket = await abrir();
  const { leer } = lector(socket);
  escribir(socket);
  await hastaRespuesta(leer);
  assert.deepEqual(await leer(), { tipo: "voz-no", id: ID, motivo: "sin-creditos" });
  assert.deepEqual(llamadas, []);
  assert.deepEqual(reservas, []);
  assert.equal(soloSintesis()[0]?.motivo, "creditos-agotados");
});

test("con los créditos desconocidos sí habla", async () => {
  await preparar({ creditos: "desconocido" });
  const socket = await abrir();
  const { leer } = lector(socket);
  escribir(socket);
  await hastaRespuesta(leer);
  assert.equal(((await leer()) as Mensaje).tipo, "voz");
});

for (const reserva of ["tope-diario", "cupo-ilegible"] as const) {
  test(`con el cupo de voz en ${reserva} responde tope-diario sin llamar a ElevenLabs`, async () => {
    await preparar({ reserva });
    const socket = await abrir();
    const { leer } = lector(socket);
    escribir(socket);
    await hastaRespuesta(leer);
    assert.deepEqual(await leer(), { tipo: "voz-no", id: ID, motivo: "tope-diario" });
    assert.deepEqual(llamadas, []);
    assert.equal(soloSintesis()[0]?.motivo, reserva);
  });
}

test("un 402 de ElevenLabs es sin-creditos y avisa al vigía", async () => {
  await preparar({
    coste: null,
    audio: async function* () {
      yield* [];
      throw new ErrorDeSintesis("sin-creditos");
    },
  });
  const socket = await abrir();
  const { leer } = lector(socket);
  escribir(socket);
  await hastaRespuesta(leer);
  assert.deepEqual(await leer(), { tipo: "voz-no", id: ID, motivo: "sin-creditos" });
  assert.equal(agotados, 1);
  assert.deepEqual({ ...soloSintesis()[0], ms: 0, dispositivo: "" }, { evento: "sin-hablar", motivo: "sin-creditos", dispositivo: "", caracteres: 15, creditos: null, bytes: 0, ms: 0, hoy: 15 });
});

for (const fallo of ["limitada", "no-disponible", "tiempo", "respuesta"] as const) {
  test(`un fallo ${fallo} de la síntesis es voz-no fallida y no toca el vigía`, async () => {
    await preparar({
      audio: async function* () {
        yield* [];
        throw new ErrorDeSintesis(fallo);
      },
    });
    const socket = await abrir();
    const { leer } = lector(socket);
    escribir(socket);
    await hastaRespuesta(leer);
    assert.deepEqual(await leer(), { tipo: "voz-no", id: ID, motivo: "fallida" });
    assert.equal(agotados, 0);
    assert.equal(soloSintesis()[0]?.motivo, fallo);
  });
}

test("si se corta a mitad, tras el audio llega voz-no fallida en lugar de voz-fin", async () => {
  await preparar({
    audio: async function* () {
      yield Buffer.from("ID3");
      throw new ErrorDeSintesis("tiempo");
    },
  });
  const socket = await abrir();
  const { leer } = lector(socket);
  escribir(socket);
  await hastaRespuesta(leer);
  assert.equal(((await leer()) as Mensaje).tipo, "voz");
  assert.deepEqual(await leer(), { binario: Buffer.from("ID3") });
  assert.deepEqual(await leer(), { tipo: "voz-no", id: ID, motivo: "fallida" });
});

function audioQueEspera(): (llamada: Llamada) => AsyncGenerator<Uint8Array> {
  return async function* ({ señal }) {
    yield Buffer.from("primero");
    await new Promise<void>((resolver) => {
      if (señal.aborted) resolver();
      señal.addEventListener("abort", () => resolver());
    });
    yield Buffer.from("tarde");
  };
}

test("un turno nuevo corta la voz: no llegan más tramas ni el fin de la anterior", async () => {
  await preparar({ audio: audioQueEspera() });
  const socket = await abrir();
  const { leer, todo } = lector(socket);
  escribir(socket);
  await hastaRespuesta(leer);
  assert.equal(((await leer()) as Mensaje).tipo, "voz");
  assert.deepEqual(await leer(), { binario: Buffer.from("primero") });
  escribir(socket, OTRO, "otra");
  await hastaRespuesta(leer, OTRO);
  assert.equal(llamadas[0]?.señal.aborted, true);
  assert.deepEqual(await leer(), { tipo: "voz", id: OTRO, formato: "audio/mpeg" });
  assert.deepEqual(await leer(), { binario: Buffer.from("primero") });
  await espera(50);
  const deLaPrimera = todo.filter((salida) => (salida as Mensaje).id === ID && ["voz-fin", "voz-no"].includes(String((salida as Mensaje).tipo)));
  assert.deepEqual(deLaPrimera, []);
  assert.equal(todo.filter((salida) => "binario" in salida && (salida.binario as Buffer).toString() === "tarde").length, 0);
  assert.equal(soloSintesis()[0]?.motivo, "cancelada");
});

test("empezar a grabar o cancelar también corta la voz", async () => {
  for (const mensaje of [
    { tipo: "inicio", id: OTRO, proyecto: null, formato: "audio/webm;codecs=opus" },
    { tipo: "cancelar", id: OTRO },
  ]) {
    await preparar({ audio: audioQueEspera() });
    const socket = await abrir();
    const { leer } = lector(socket);
    escribir(socket);
    await hastaRespuesta(leer);
    await leer();
    await leer();
    socket.send(JSON.stringify(mensaje));
    await espera(50);
    assert.equal(llamadas[0]?.señal.aborted, true, String(mensaje.tipo));
    socket.terminate();
    await entorno.cerrar();
  }
  await preparar();
});

test("cerrar el socket corta la voz", async () => {
  await preparar({ audio: audioQueEspera() });
  const socket = await abrir();
  const { leer } = lector(socket);
  escribir(socket);
  await hastaRespuesta(leer);
  await leer();
  await leer();
  socket.close();
  await once(socket, "close");
  await espera(50);
  assert.equal(llamadas[0]?.señal.aborted, true);
});

test("una respuesta que solo tiene marcas no se habla ni se registra", async () => {
  await preparar({ manejador: async () => ({ texto: "** __ ``", archivos: [], aviso: null }) });
  const socket = await abrir();
  const { leer, todo } = lector(socket);
  escribir(socket);
  await hastaRespuesta(leer);
  await espera(50);
  assert.equal(todo.length, 2);
  assert.deepEqual(llamadas, []);
  assert.deepEqual(usos, []);
});

test("el registro de la síntesis no lleva el texto", async () => {
  await preparar({ manejador: async () => ({ texto: "mi contraseña es zqxw", archivos: [], aviso: null }) });
  const socket = await abrir();
  const { leer } = lector(socket);
  escribir(socket);
  await hastaRespuesta(leer);
  await leer();
  await leer();
  await leer();
  await leer();
  assert.equal(JSON.stringify(usos).includes("zqxw"), false);
});

function escribirConVoz(socket: WebSocket, voz: unknown, id = ID): void {
  socket.send(JSON.stringify({ tipo: "texto", id, proyecto: null, texto: "hola", voz }));
}

test("con la preferencia elevenlabs habla como siempre", async () => {
  await preparar();
  const socket = await abrir();
  const { leer } = lector(socket);
  escribirConVoz(socket, "elevenlabs");
  await hastaRespuesta(leer);
  assert.deepEqual(await leer(), { tipo: "voz", id: ID, formato: "audio/mpeg" });
  assert.deepEqual(llamadas.map((llamada) => llamada.texto), ["Has dicho hola."]);
});

for (const voz of ["local", "callada"] as const) {
  test(`con la preferencia ${voz} no llama a ElevenLabs, no gasta cupo y tras la respuesta no manda nada más`, async () => {
    await preparar();
    const socket = await abrir();
    const { leer, todo } = lector(socket);
    escribirConVoz(socket, voz);
    await hastaRespuesta(leer);
    await espera(50);
    assert.equal(todo.length, 2);
    assert.deepEqual(llamadas, []);
    assert.deepEqual(reservas, []);
    const [uso] = soloSintesis();
    assert.ok(uso !== undefined);
    assert.deepEqual({ ...uso, dispositivo: "" }, { evento: "sin-hablar", motivo: "preferencia", dispositivo: "", caracteres: 15, creditos: null, bytes: 0, ms: 0, hoy: 0 });
  });

  test(`con la preferencia ${voz} y sin sintetizador tampoco manda voz-no`, async () => {
    await preparar({ sintesis: "ninguna" });
    const socket = await abrir();
    const { leer, todo } = lector(socket);
    escribirConVoz(socket, voz);
    await hastaRespuesta(leer);
    await espera(50);
    assert.equal(todo.length, 2);
  });
}

test("la preferencia es de cada turno: el siguiente sin preferencia vuelve a ElevenLabs", async () => {
  await preparar();
  const socket = await abrir();
  const { leer } = lector(socket);
  escribirConVoz(socket, "local");
  await hastaRespuesta(leer);
  escribir(socket, OTRO);
  await hastaRespuesta(leer, OTRO);
  assert.deepEqual(await leer(), { tipo: "voz", id: OTRO, formato: "audio/mpeg" });
  assert.equal(llamadas.length, 1);
});

test("una preferencia de voz desconocida es un mensaje inválido", async () => {
  await preparar();
  const socket = await abrir();
  const { leer } = lector(socket);
  escribirConVoz(socket, "google");
  assert.deepEqual(await leer(), { tipo: "error", id: null, codigo: "mensaje-invalido", mensaje: "No he entendido el mensaje." });
  assert.deepEqual(llamadas, []);
});
