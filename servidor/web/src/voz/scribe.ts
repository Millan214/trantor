import { MAXIMO_TEXTO, quitarInvisibles } from "../protocolo.js";
import type { Formato } from "../protocolo.js";
import { ErrorDeTranscripcion } from "./transcriptor.js";
import type { FalloDeTranscripcion, Transcriptor } from "./transcriptor.js";

export interface OpcionesDeScribe {
  clave: string;
  fetch?: typeof fetch;
  plazoMs?: number;
}

const URL_SCRIBE = "https://api.elevenlabs.io/v1/speech-to-text";
const MODELO = "scribe_v2";
const IDIOMA = "spa";
const PLAZO_MS = 30_000;
const MAXIMO_RESPUESTA = 256 * 1024;
const CONTROL_SALVO_SALTO = /[\u0000-\u0009\u000b-\u001f\u007f-\u009f]/gu;
const NOMBRES: Readonly<Record<Formato, string>> = { "audio/webm;codecs=opus": "turno.webm", "audio/mp4": "turno.mp4" };

function falloPorEstado(estado: number): FalloDeTranscripcion {
  if (estado === 401 || estado === 402) return "sin-creditos";
  if (estado === 429) return "limitada";
  if (estado >= 500) return "no-disponible";
  return "respuesta";
}

export function limpiarTranscripcion(texto: string): string {
  const limpio = quitarInvisibles(texto.replace(CONTROL_SALVO_SALTO, "")).trim();
  return Array.from(limpio).slice(0, MAXIMO_TEXTO).join("").trim();
}

async function leerLimitado(respuesta: Response): Promise<string> {
  const anunciado = Number(respuesta.headers.get("content-length") ?? "0");
  if (anunciado > MAXIMO_RESPUESTA) throw new ErrorDeTranscripcion("respuesta");
  const lector = respuesta.body?.getReader();
  if (lector === undefined) throw new ErrorDeTranscripcion("respuesta");
  const trozos: Uint8Array[] = [];
  let bytes = 0;
  for (;;) {
    const { done, value } = await lector.read();
    if (done) break;
    bytes += value.byteLength;
    if (bytes > MAXIMO_RESPUESTA) {
      await lector.cancel().catch(() => undefined);
      throw new ErrorDeTranscripcion("respuesta");
    }
    trozos.push(value);
  }
  return Buffer.concat(trozos).toString("utf8");
}

function textoDe(cuerpo: string): string {
  let datos: unknown;
  try {
    datos = JSON.parse(cuerpo);
  } catch {
    throw new ErrorDeTranscripcion("respuesta");
  }
  if (typeof datos !== "object" || datos === null || Array.isArray(datos)) throw new ErrorDeTranscripcion("respuesta");
  const { text } = datos as Record<string, unknown>;
  if (typeof text !== "string") throw new ErrorDeTranscripcion("respuesta");
  return text;
}

export function crearTranscriptorScribe(opciones: OpcionesDeScribe): Transcriptor {
  const pedir = opciones.fetch ?? fetch;
  const plazoMs = opciones.plazoMs ?? PLAZO_MS;

  return {
    async transcribir(audio, formato, señal) {
      const plazo = new AbortController();
      const reloj = setTimeout(() => plazo.abort(), plazoMs);
      try {
        return await enviar(audio, formato, AbortSignal.any([señal, plazo.signal]), () => plazo.signal.aborted);
      } finally {
        clearTimeout(reloj);
      }
    },
  };

  async function enviar(audio: Buffer, formato: Formato, combinada: AbortSignal, agotado: () => boolean): Promise<string> {
    const formulario = new FormData();
    formulario.append("model_id", MODELO);
    formulario.append("language_code", IDIOMA);
    formulario.append("tag_audio_events", "false");
    formulario.append("diarize", "false");
    formulario.append("file", new Blob([new Uint8Array(audio)], { type: formato }), NOMBRES[formato]);
    const fallarPorCorte = (): never => {
      throw new ErrorDeTranscripcion(agotado() ? "tiempo" : "no-disponible");
    };
    let respuesta: Response;
    try {
      respuesta = await pedir(URL_SCRIBE, {
        method: "POST",
        headers: { "xi-api-key": opciones.clave, accept: "application/json" },
        body: formulario,
        redirect: "error",
        signal: combinada,
      });
    } catch {
      return fallarPorCorte();
    }
    if (respuesta.status < 200 || respuesta.status > 299) {
      await respuesta.body?.cancel().catch(() => undefined);
      throw new ErrorDeTranscripcion(falloPorEstado(respuesta.status));
    }
    if (!(respuesta.headers.get("content-type") ?? "").toLowerCase().startsWith("application/json")) {
      await respuesta.body?.cancel().catch(() => undefined);
      throw new ErrorDeTranscripcion("respuesta");
    }
    let cuerpo: string;
    try {
      cuerpo = await leerLimitado(respuesta);
    } catch (error) {
      if (error instanceof ErrorDeTranscripcion) throw error;
      return fallarPorCorte();
    }
    return limpiarTranscripcion(textoDe(cuerpo));
  }
}
