import { test } from "node:test";
import assert from "node:assert/strict";
import { crearTranscriptorScribe } from "../src/voz/scribe.js";
import { ErrorDeTranscripcion } from "../src/voz/transcriptor.js";
import type { FalloDeTranscripcion } from "../src/voz/transcriptor.js";

const CLAVE = "sk_zqxwClaveSecretaDePrueba0123456789";
const AUDIO = Buffer.from("audio de prueba");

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

function json(cuerpo: unknown, estado = 200, cabeceras: Record<string, string> = {}): Response {
  return new Response(typeof cuerpo === "string" ? cuerpo : JSON.stringify(cuerpo), {
    status: estado,
    headers: { "content-type": "application/json", ...cabeceras },
  });
}

async function fallo(promesa: Promise<unknown>): Promise<ErrorDeTranscripcion> {
  try {
    await promesa;
  } catch (error) {
    assert.ok(error instanceof ErrorDeTranscripcion, String(error));
    assert.equal(String(error.message).includes(CLAVE), false);
    assert.equal(String(error.stack).includes(CLAVE), false);
    assert.equal(JSON.stringify(error).includes(CLAVE), false);
    assert.equal((error as Error & { cause?: unknown }).cause, undefined);
    return error;
  }
  throw new Error("se esperaba un fallo");
}

const señal = (): AbortSignal => new AbortController().signal;

test("manda el audio a Scribe v2 con la clave en la cabecera y devuelve el texto", async () => {
  const { fetch, llamadas } = fetchFalso(() => json({ language_code: "spa", text: "  Hola, Giskard.  " }));
  const transcriptor = crearTranscriptorScribe({ clave: CLAVE, fetch });
  assert.equal(await transcriptor.transcribir(AUDIO, "audio/webm;codecs=opus", señal()), "Hola, Giskard.");
  const [llamada] = llamadas;
  assert.ok(llamada !== undefined);
  assert.equal(llamada.url, "https://api.elevenlabs.io/v1/speech-to-text");
  assert.equal(llamada.init.method, "POST");
  assert.equal(llamada.init.redirect, "error");
  assert.equal(new Headers(llamada.init.headers).get("xi-api-key"), CLAVE);
  assert.equal(llamada.url.includes(CLAVE), false);
  const cuerpo = llamada.init.body as FormData;
  assert.equal(cuerpo.get("model_id"), "scribe_v2");
  assert.equal(cuerpo.get("language_code"), "spa");
  assert.equal(cuerpo.get("tag_audio_events"), "false");
  assert.equal(cuerpo.get("diarize"), "false");
  const archivo = cuerpo.get("file") as File;
  assert.equal(archivo.name, "turno.webm");
  assert.equal(archivo.type, "audio/webm;codecs=opus");
  assert.equal(Buffer.from(await archivo.arrayBuffer()).toString(), "audio de prueba");
});

test("el audio de Safari va como turno.mp4", async () => {
  const { fetch, llamadas } = fetchFalso(() => json({ text: "hola" }));
  await crearTranscriptorScribe({ clave: CLAVE, fetch }).transcribir(AUDIO, "audio/mp4", señal());
  const archivo = (llamadas[0]?.init.body as FormData).get("file") as File;
  assert.equal(archivo.name, "turno.mp4");
  assert.equal(archivo.type, "audio/mp4");
});

test("quita los caracteres de control y corta a 2000 caracteres", async () => {
  const { fetch } = fetchFalso(() => json({ text: `a\u0007b\u001b[31mc\u0085d ${"ñ".repeat(3000)}` }));
  const texto = await crearTranscriptorScribe({ clave: CLAVE, fetch }).transcribir(AUDIO, "audio/mp4", señal());
  assert.ok(texto.startsWith("ab[31mcd ñ"));
  assert.equal(Array.from(texto).length, 2000);
});

test("quita los caracteres de formato invisibles y normaliza a NFC", async () => {
  const { fetch } = fetchFalso(() => json({ text: "borra\u202e todo\u200b cafe\u0301\ufeff" }));
  assert.equal(await crearTranscriptorScribe({ clave: CLAVE, fetch }).transcribir(AUDIO, "audio/mp4", señal()), "borra todo café");
});

test("una transcripción vacía o solo con espacios devuelve texto vacío", async () => {
  const { fetch } = fetchFalso(() => json({ text: " \n\t " }));
  assert.equal(await crearTranscriptorScribe({ clave: CLAVE, fetch }).transcribir(AUDIO, "audio/mp4", señal()), "");
});

for (const [estado, esperado] of [
  [401, "sin-creditos"],
  [402, "sin-creditos"],
  [429, "limitada"],
  [500, "no-disponible"],
  [503, "no-disponible"],
  [422, "respuesta"],
  [302, "respuesta"],
] as [number, FalloDeTranscripcion][]) {
  test(`un ${estado} de ElevenLabs es ${esperado} y no enseña la clave`, async () => {
    const { fetch } = fetchFalso(() => json({ detail: { message: `invalid key ${CLAVE}` } }, estado));
    const error = await fallo(crearTranscriptorScribe({ clave: CLAVE, fetch }).transcribir(AUDIO, "audio/mp4", señal()));
    assert.equal(error.fallo, esperado);
  });
}

test("un fallo de red es no-disponible y no arrastra el error original", async () => {
  const { fetch } = fetchFalso(() => {
    throw new TypeError(`fetch failed for ${CLAVE}`);
  });
  const error = await fallo(crearTranscriptorScribe({ clave: CLAVE, fetch }).transcribir(AUDIO, "audio/mp4", señal()));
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
  const error = await fallo(crearTranscriptorScribe({ clave: CLAVE, fetch, plazoMs: 30 }).transcribir(AUDIO, "audio/mp4", señal()));
  assert.equal(error.fallo, "tiempo");
  assert.equal(cancelada, true);
});

test("cancelar el turno cancela la petición", async () => {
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
  const promesa = crearTranscriptorScribe({ clave: CLAVE, fetch }).transcribir(AUDIO, "audio/mp4", control.signal);
  control.abort();
  await fallo(promesa);
  assert.equal(cancelada, true);
});

for (const [descripcion, respuesta] of [
  ["que no es JSON", () => json("<html>")],
  ["sin text", () => json({ transcripts: [] })],
  ["con text que no es texto", () => json({ text: 3 })],
  ["que es una lista", () => json([])],
  ["que no dice ser JSON", () => new Response(JSON.stringify({ text: "hola" }), { status: 200, headers: { "content-type": "text/html" } })],
  ["de más de 256 KiB", () => json({ text: "a".repeat(300 * 1024) })],
  ["que anuncia más de 256 KiB", () => json({ text: "a" }, 200, { "content-length": String(300 * 1024) })],
] as [string, () => Response][]) {
  test(`una respuesta ${descripcion} es un fallo de respuesta`, async () => {
    const { fetch } = fetchFalso(respuesta);
    const error = await fallo(crearTranscriptorScribe({ clave: CLAVE, fetch }).transcribir(AUDIO, "audio/mp4", señal()));
    assert.equal(error.fallo, "respuesta");
  });
}
