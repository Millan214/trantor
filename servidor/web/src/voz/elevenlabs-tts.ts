import { MAXIMO_VOZ } from "../protocolo.js";
import { ErrorDeSintesis } from "./sintetizador.js";
import type { AudioSintetizado, FalloDeSintesis, Sintetizador } from "./sintetizador.js";

export interface OpcionesDeElevenLabs {
  clave: string;
  voz: string;
  fetch?: typeof fetch;
  plazoMs?: number;
}

const URL_BASE = "https://api.elevenlabs.io/v1/text-to-speech";
const SALIDA = "mp3_44100_64";
const MODELO = "eleven_flash_v2_5";
const IDIOMA = "es";
const PLAZO_MS = 20_000;
const COSTE = /^\d{1,9}$/;

function falloPorEstado(estado: number): FalloDeSintesis {
  if (estado === 401 || estado === 402) return "sin-creditos";
  if (estado === 429) return "limitada";
  if (estado >= 500) return "no-disponible";
  return "respuesta";
}

function leerCoste(valor: string | null): number | null {
  return valor !== null && COSTE.test(valor) ? Number(valor) : null;
}

export function crearSintetizadorElevenLabs(opciones: OpcionesDeElevenLabs): Sintetizador {
  const pedir = opciones.fetch ?? fetch;
  const plazoMs = opciones.plazoMs ?? PLAZO_MS;
  const url = `${URL_BASE}/${encodeURIComponent(opciones.voz)}/stream?output_format=${SALIDA}`;

  return {
    formato: "audio/mpeg",
    sintetizar(texto, señal) {
      const estado: { creditos: number | null } = { creditos: null };
      const flujo = emitir(texto, señal, estado);
      const sintetizado: AudioSintetizado = {
        get creditos() {
          return estado.creditos;
        },
        [Symbol.asyncIterator]: () => flujo,
      };
      return sintetizado;
    },
  };

  async function* emitir(texto: string, señal: AbortSignal, estado: { creditos: number | null }): AsyncGenerator<Uint8Array> {
    const plazo = new AbortController();
    const reloj = setTimeout(() => plazo.abort(), plazoMs);
    const corte = (): ErrorDeSintesis => new ErrorDeSintesis(plazo.signal.aborted ? "tiempo" : "no-disponible");
    try {
      let respuesta: Response;
      try {
        respuesta = await pedir(url, {
          method: "POST",
          headers: { "xi-api-key": opciones.clave, "content-type": "application/json", accept: "audio/mpeg" },
          body: JSON.stringify({ text: texto, model_id: MODELO, language_code: IDIOMA }),
          redirect: "error",
          signal: AbortSignal.any([señal, plazo.signal]),
        });
      } catch {
        throw corte();
      }
      const tipo = (respuesta.headers.get("content-type") ?? "").toLowerCase().split(";")[0]?.trim();
      const anunciado = Number(respuesta.headers.get("content-length") ?? "0");
      const correcta = respuesta.status >= 200 && respuesta.status <= 299;
      if (!correcta || tipo !== "audio/mpeg" || anunciado > MAXIMO_VOZ || respuesta.body === null) {
        await respuesta.body?.cancel().catch(() => undefined);
        throw new ErrorDeSintesis(correcta ? "respuesta" : falloPorEstado(respuesta.status));
      }
      const lector = respuesta.body.getReader();
      estado.creditos = leerCoste(respuesta.headers.get("character-cost"));
      let bytes = 0;
      try {
        for (;;) {
          let leido: ReadableStreamReadResult<Uint8Array>;
          try {
            leido = await lector.read();
          } catch {
            throw corte();
          }
          if (leido.done) break;
          bytes += leido.value.byteLength;
          if (bytes > MAXIMO_VOZ) throw new ErrorDeSintesis("respuesta");
          if (leido.value.byteLength > 0) yield leido.value;
        }
      } finally {
        await lector.cancel().catch(() => undefined);
      }
      if (bytes === 0) throw new ErrorDeSintesis("respuesta");
    } finally {
      clearTimeout(reloj);
    }
  }
}
