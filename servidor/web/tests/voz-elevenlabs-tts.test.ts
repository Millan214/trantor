import { test } from "node:test";
import assert from "node:assert/strict";
import { crearSintetizadorElevenLabs } from "../src/voz/elevenlabs-tts.js";
import { ErrorDeSintesis } from "../src/voz/sintetizador.js";
import type { AudioSintetizado, FalloDeSintesis } from "../src/voz/sintetizador.js";

const CLAVE = "sk_zqxwClaveDeVozDePrueba0123456789";
const VOZ = "21m00Tcm4TlvDq8ikWAM";

interface Llamada {
  url: string;
  init: RequestInit;
}

function fetchFalso(responder: (llamada: Llamada) => Promise<Response> | Response): { fetch: typeof fetch; llamadas: Llamada[] } {
  const llamadas: Llamada[] = [];
  const falso = (async (url: string | URL | Request, init?: RequestInit) => {
    const llamada = { url: String(url), init: init ?? {} };
    llamadas.push(llamada);
    return responder(llamada);
  }) as typeof fetch;
  return { fetch: falso, llamadas };
}

function trozos(partes: Uint8Array[]): ReadableStream<Uint8Array> {
  return new ReadableStream({
    start(control) {
      for (const parte of partes) control.enqueue(parte);
      control.close();
    },
  });
}

function audio(partes: Uint8Array[], estado = 200, cabeceras: Record<string, string> = {}): Response {
  return new Response(trozos(partes), { status: estado, headers: { "content-type": "audio/mpeg", ...cabeceras } });
}

async function leerTodo(sintetizado: AudioSintetizado): Promise<Uint8Array[]> {
  const leidos: Uint8Array[] = [];
  for await (const trozo of sintetizado) leidos.push(trozo);
  return leidos;
}

async function fallo(promesa: Promise<unknown>): Promise<ErrorDeSintesis> {
  try {
    await promesa;
  } catch (error) {
    assert.ok(error instanceof ErrorDeSintesis, String(error));
    assert.equal(String(error.message).includes(CLAVE), false);
    assert.equal(String(error.stack).includes(CLAVE), false);
    assert.equal(JSON.stringify(error).includes(CLAVE), false);
    assert.equal((error as Error & { cause?: unknown }).cause, undefined);
    return error;
  }
  throw new Error("se esperaba un fallo");
}

const señal = (): AbortSignal => new AbortController().signal;

test("pide Flash v2.5 en español con la clave en la cabecera y pasa el audio tal cual", async () => {
  const { fetch, llamadas } = fetchFalso(() => audio([new Uint8Array([1, 2, 3]), new Uint8Array([4, 5])], 200, { "character-cost": "12" }));
  const sintetizador = crearSintetizadorElevenLabs({ clave: CLAVE, voz: VOZ, fetch });
  assert.equal(sintetizador.formato, "audio/mpeg");
  const sintetizado = sintetizador.sintetizar("Hola, persona.", señal());
  assert.deepEqual(await leerTodo(sintetizado), [new Uint8Array([1, 2, 3]), new Uint8Array([4, 5])]);
  assert.equal(sintetizado.creditos, 12);
  const [llamada] = llamadas;
  assert.ok(llamada !== undefined);
  assert.equal(llamada.url, `https://api.elevenlabs.io/v1/text-to-speech/${VOZ}/stream?output_format=mp3_44100_64`);
  assert.equal(llamada.init.method, "POST");
  assert.equal(llamada.init.redirect, "error");
  const cabeceras = new Headers(llamada.init.headers);
  assert.equal(cabeceras.get("xi-api-key"), CLAVE);
  assert.equal(cabeceras.get("content-type"), "application/json");
  assert.equal(cabeceras.get("accept"), "audio/mpeg");
  assert.equal(llamada.url.includes(CLAVE), false);
  assert.equal(llamada.init.body, JSON.stringify({ text: "Hola, persona.", model_id: "eleven_flash_v2_5", language_code: "es" }));
});

test("sin la cabecera character-cost, o con una que no es un número, los créditos son null", async () => {
  for (const cabeceras of [{}, { "character-cost": "doce" }, { "character-cost": "-1" }]) {
    const { fetch } = fetchFalso(() => audio([new Uint8Array([1])], 200, cabeceras));
    const sintetizado = crearSintetizadorElevenLabs({ clave: CLAVE, voz: VOZ, fetch }).sintetizar("hola", señal());
    await leerTodo(sintetizado);
    assert.equal(sintetizado.creditos, null);
  }
});

test("no llama a ElevenLabs hasta que se empieza a leer", async () => {
  const { fetch, llamadas } = fetchFalso(() => audio([new Uint8Array([1])]));
  const sintetizado = crearSintetizadorElevenLabs({ clave: CLAVE, voz: VOZ, fetch }).sintetizar("hola", señal());
  assert.equal(llamadas.length, 0);
  await leerTodo(sintetizado);
  assert.equal(llamadas.length, 1);
});

for (const [estado, esperado] of [
  [401, "sin-creditos"],
  [402, "sin-creditos"],
  [429, "limitada"],
  [500, "no-disponible"],
  [503, "no-disponible"],
  [422, "respuesta"],
  [302, "respuesta"],
] as [number, FalloDeSintesis][]) {
  test(`un ${estado} de ElevenLabs es ${esperado} y no enseña la clave`, async () => {
    const { fetch } = fetchFalso(() => new Response(JSON.stringify({ detail: { message: `bad key ${CLAVE}` } }), { status: estado, headers: { "content-type": "application/json" } }));
    const error = await fallo(leerTodo(crearSintetizadorElevenLabs({ clave: CLAVE, voz: VOZ, fetch }).sintetizar("hola", señal())));
    assert.equal(error.fallo, esperado);
  });
}

test("un fallo de red es no-disponible y no arrastra el error original", async () => {
  const { fetch } = fetchFalso(() => {
    throw new TypeError(`fetch failed for ${CLAVE}`);
  });
  const error = await fallo(leerTodo(crearSintetizadorElevenLabs({ clave: CLAVE, voz: VOZ, fetch }).sintetizar("hola", señal())));
  assert.equal(error.fallo, "no-disponible");
});

test("si ElevenLabs tarda más del plazo, tiempo, y la petición se cancela", async () => {
  let cancelada = false;
  const { fetch } = fetchFalso(
    ({ init }) =>
      new Promise((_resolver, rechazar) => {
        init.signal?.addEventListener("abort", () => {
          cancelada = true;
          rechazar(init.signal?.reason);
        });
      }),
  );
  const error = await fallo(leerTodo(crearSintetizadorElevenLabs({ clave: CLAVE, voz: VOZ, fetch, plazoMs: 30 }).sintetizar("hola", señal())));
  assert.equal(error.fallo, "tiempo");
  assert.equal(cancelada, true);
});

test("el plazo cubre también la lectura del audio", async () => {
  const { fetch } = fetchFalso(({ init }) => {
    const cuerpo = new ReadableStream<Uint8Array>({
      start(control) {
        control.enqueue(new Uint8Array([1]));
        init.signal?.addEventListener("abort", () => control.error(init.signal?.reason));
      },
    });
    return new Response(cuerpo, { status: 200, headers: { "content-type": "audio/mpeg" } });
  });
  const error = await fallo(leerTodo(crearSintetizadorElevenLabs({ clave: CLAVE, voz: VOZ, fetch, plazoMs: 30 }).sintetizar("hola", señal())));
  assert.equal(error.fallo, "tiempo");
});

test("cancelar la señal cancela la petición", async () => {
  let cancelada = false;
  const { fetch } = fetchFalso(
    ({ init }) =>
      new Promise((_resolver, rechazar) => {
        init.signal?.addEventListener("abort", () => {
          cancelada = true;
          rechazar(init.signal?.reason);
        });
      }),
  );
  const control = new AbortController();
  const promesa = leerTodo(crearSintetizadorElevenLabs({ clave: CLAVE, voz: VOZ, fetch }).sintetizar("hola", control.signal));
  setTimeout(() => control.abort(), 5);
  await fallo(promesa);
  assert.equal(cancelada, true);
});

test("dejar de leer a mitad cancela el cuerpo de la respuesta", async () => {
  let cancelado = false;
  const { fetch } = fetchFalso(() => {
    const cuerpo = new ReadableStream<Uint8Array>({
      pull(control) {
        control.enqueue(new Uint8Array([1]));
      },
      cancel() {
        cancelado = true;
      },
    });
    return new Response(cuerpo, { status: 200, headers: { "content-type": "audio/mpeg" } });
  });
  for await (const trozo of crearSintetizadorElevenLabs({ clave: CLAVE, voz: VOZ, fetch }).sintetizar("hola", señal())) {
    assert.equal(trozo.byteLength, 1);
    break;
  }
  assert.equal(cancelado, true);
});

for (const [descripcion, respuesta] of [
  ["que no es audio/mpeg", () => new Response(trozos([new Uint8Array([1])]), { status: 200, headers: { "content-type": "text/html" } })],
  ["sin tipo", () => new Response(trozos([new Uint8Array([1])]), { status: 200 })],
  ["vacía", () => audio([])],
  ["de más de 1 MiB", () => audio([new Uint8Array(600 * 1024), new Uint8Array(600 * 1024)])],
  ["que anuncia más de 1 MiB", () => audio([new Uint8Array([1])], 200, { "content-length": String(2 * 1024 * 1024) })],
] as [string, () => Response][]) {
  test(`una respuesta ${descripcion} es un fallo de respuesta`, async () => {
    const { fetch } = fetchFalso(respuesta);
    const error = await fallo(leerTodo(crearSintetizadorElevenLabs({ clave: CLAVE, voz: VOZ, fetch }).sintetizar("hola", señal())));
    assert.equal(error.fallo, "respuesta");
  });
}
