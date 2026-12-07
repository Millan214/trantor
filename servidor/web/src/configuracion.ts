import type { KeyObject } from "node:crypto";
import { FORMATO_LOGIN } from "./acceso/identidad.js";
import { ErrorDeClavePrivada, leerClavePrivada } from "./clave-privada.js";

export class ErrorDeConfiguracion extends Error {}

export interface Escucha {
  direccion: "127.0.0.1";
  puerto: number;
}

export interface Configuracion {
  escucha: Escucha;
  clavePrivada: KeyObject;
  urlAgente: string;
  usuarioTailscale: string;
  origenWeb: string;
  emparejamientoLibreHasta: number | null;
  transcripcion: AjustesDeTranscripcion;
  sintesis: AjustesDeSintesis;
}

export interface AjustesDeSintesis {
  clave: string | null;
  voz: string | null;
  caracteresDiarios: number;
}

export interface AjustesDeTranscripcion {
  clave: string | null;
  minutosDiarios: number;
}

const ESCUCHA: Escucha = { direccion: "127.0.0.1", puerto: 8080 };
const MAXIMO_LIBRE_MS = 60 * 60_000;
const URL_AGENTE = /^http:\/\/(?:[a-z][a-z0-9-]{0,62}\.railway\.internal|127\.0\.0\.1|localhost):([1-9]\d{0,4})$/;
const ORIGEN = /^(?:https:\/\/[a-z0-9-]{1,63}(?:\.[a-z0-9-]{1,63})+|http:\/\/(?:localhost|127\.0\.0\.1):[1-9]\d{0,4})$/;
const FECHA = /^\d{4}-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,3})?)?(?:Z|[+-](\d{2}):(\d{2}))$/;
const CLAVE_STT = /^[A-Za-z0-9_-]{20,200}$/;
const MINUTOS = /^[1-9]\d{0,2}$/;
const VOZ = /^[A-Za-z0-9]{16,40}$/;
const CARACTERES = /^[1-9]\d{2,4}$/;
const CARACTERES_POR_DEFECTO = 3000;
const MINIMO_CARACTERES = 100;
const MAXIMO_CARACTERES = 20_000;
const MINUTOS_POR_DEFECTO = 10;
const MAXIMO_MINUTOS = 120;
const PROHIBIDAS = ["SECRETO_AGENTE", "CLAVE_PUBLICA_WEB", "CLAUDE_CODE_OAUTH_TOKEN", "ANTHROPIC_API_KEY", "GH_TOKEN", "TS_AUTHKEY"];

function obligatoria(entorno: Record<string, string | undefined>, variable: string, explicacion: string): string {
  const valor = entorno[variable] ?? "";
  if (valor === "") throw new ErrorDeConfiguracion(`falta ${variable}; ${explicacion}`);
  return valor;
}

function comprobarProhibidas(entorno: Record<string, string | undefined>): void {
  for (const [variable, valor] of Object.entries(entorno)) {
    if ((valor ?? "") === "") continue;
    if (PROHIBIDAS.includes(variable) || variable.startsWith("GITHUB_TOKEN")) {
      throw new ErrorDeConfiguracion(`${variable} no puede estar en el servicio web; bórrala de sus variables`);
    }
  }
}

function leerClave(entorno: Record<string, string | undefined>): KeyObject {
  const texto = obligatoria(entorno, "CLAVE_PRIVADA_WEB", "genera el par con clave-en-linea --generar y pásala por una tubería");
  try {
    return leerClavePrivada(texto);
  } catch (error) {
    if (error instanceof ErrorDeClavePrivada) {
      throw new ErrorDeConfiguracion(`CLAVE_PRIVADA_WEB no es válida: ${error.message}; debe ser PKCS8 DER de Ed25519 en base64url y en una línea`);
    }
    throw error;
  }
}

function leerUrlAgente(entorno: Record<string, string | undefined>): string {
  const url = obligatoria(entorno, "URL_AGENTE", "en Railway es http://trantor.railway.internal:8090");
  const puerto = URL_AGENTE.exec(url)?.[1];
  if (puerto === undefined || Number(puerto) > 65_535) {
    throw new ErrorDeConfiguracion("URL_AGENTE debe ser http://<servicio>.railway.internal:<puerto>, o 127.0.0.1 o localhost en local, sin ruta");
  }
  return url;
}

function leerUsuario(entorno: Record<string, string | undefined>): string {
  const usuario = obligatoria(entorno, "USUARIO_TAILSCALE", "es el login de Tailscale de la persona");
  if (!FORMATO_LOGIN.test(usuario)) throw new ErrorDeConfiguracion("USUARIO_TAILSCALE debe ser un login de Tailscale, como nombre@dominio, sin espacios ni comas");
  return usuario;
}

function leerOrigen(entorno: Record<string, string | undefined>): string {
  const origen = obligatoria(entorno, "ORIGEN_WEB", "arrancar-red.sh la deriva del DNSName del nodo");
  if (!ORIGEN.test(origen)) throw new ErrorDeConfiguracion("ORIGEN_WEB debe ser https://<nombre> en minúsculas y sin ruta, o http://localhost:<puerto> en local");
  return origen;
}

function leerLibre(entorno: Record<string, string | undefined>, ahora: number): number | null {
  const texto = entorno.EMPAREJAMIENTO_LIBRE_HASTA ?? "";
  if (texto === "") return null;
  const partes = FECHA.exec(texto);
  const hasta = Date.parse(texto);
  const [mes, dia, hora, minuto, segundo, zonaHora, zonaMinuto] = (partes?.slice(1) ?? []).map((parte) => Number(parte ?? 0));
  const correcta =
    partes !== null && !Number.isNaN(hasta) && mes !== undefined && mes >= 1 && mes <= 12 && dia !== undefined && dia >= 1 && dia <= 31 &&
    (hora ?? 99) < 24 && (minuto ?? 99) < 60 && (segundo ?? 99) < 60 && (zonaHora ?? 99) < 24 && (zonaMinuto ?? 99) < 60;
  if (!correcta) throw new ErrorDeConfiguracion("EMPAREJAMIENTO_LIBRE_HASTA debe ser una fecha ISO con zona horaria, como 2026-12-06T12:30:00Z");
  if (hasta - ahora > MAXIMO_LIBRE_MS) throw new ErrorDeConfiguracion("EMPAREJAMIENTO_LIBRE_HASTA debe estar a menos de 60 minutos del arranque");
  return hasta > ahora ? hasta : null;
}

function leerTranscripcion(entorno: Record<string, string | undefined>): AjustesDeTranscripcion {
  const clave = entorno.CLAVE_ELEVENLABS_STT ?? "";
  if (clave !== "" && !CLAVE_STT.test(clave)) {
    throw new ErrorDeConfiguracion("CLAVE_ELEVENLABS_STT no es válida: debe tener de 20 a 200 caracteres A-Z, a-z, 0-9, _ o -, en una línea y sin comillas");
  }
  const texto = entorno.MINUTOS_STT_DIARIOS ?? "";
  const minutos = texto === "" ? MINUTOS_POR_DEFECTO : Number(texto);
  if (texto !== "" && (!MINUTOS.test(texto) || minutos > MAXIMO_MINUTOS)) {
    throw new ErrorDeConfiguracion(`MINUTOS_STT_DIARIOS debe ser un número entero de 1 a ${MAXIMO_MINUTOS}`);
  }
  return { clave: clave === "" ? null : clave, minutosDiarios: minutos };
}

function leerSintesis(entorno: Record<string, string | undefined>): AjustesDeSintesis {
  const clave = entorno.CLAVE_ELEVENLABS_TTS ?? "";
  const voz = entorno.VOZ_ELEVENLABS ?? "";
  if (clave !== "" && !CLAVE_STT.test(clave)) {
    throw new ErrorDeConfiguracion("CLAVE_ELEVENLABS_TTS no es válida: debe tener de 20 a 200 caracteres A-Z, a-z, 0-9, _ o -, en una línea y sin comillas");
  }
  if (clave !== "" && clave === (entorno.CLAVE_ELEVENLABS_STT ?? "")) {
    throw new ErrorDeConfiguracion("CLAVE_ELEVENLABS_TTS no puede ser la misma que CLAVE_ELEVENLABS_STT; crea una clave solo con Text to Speech y User");
  }
  if (clave !== "" && voz === "") throw new ErrorDeConfiguracion("falta VOZ_ELEVENLABS; es el identificador de la voz de ElevenLabs que usa CLAVE_ELEVENLABS_TTS");
  if (voz !== "" && !VOZ.test(voz)) throw new ErrorDeConfiguracion("VOZ_ELEVENLABS no es válida: debe tener de 16 a 40 letras o números, sin espacios ni comillas");
  const texto = entorno.CARACTERES_TTS_DIARIOS ?? "";
  const caracteres = texto === "" ? CARACTERES_POR_DEFECTO : Number(texto);
  if (texto !== "" && (!CARACTERES.test(texto) || caracteres < MINIMO_CARACTERES || caracteres > MAXIMO_CARACTERES)) {
    throw new ErrorDeConfiguracion(`CARACTERES_TTS_DIARIOS debe ser un número entero de ${MINIMO_CARACTERES} a ${MAXIMO_CARACTERES}`);
  }
  return clave === "" ? { clave: null, voz: null, caracteresDiarios: caracteres } : { clave, voz, caracteresDiarios: caracteres };
}

export function leerConfiguracion(entorno: Record<string, string | undefined>, ahora: number): Configuracion {
  comprobarProhibidas(entorno);
  return {
    escucha: { ...ESCUCHA },
    clavePrivada: leerClave(entorno),
    urlAgente: leerUrlAgente(entorno),
    usuarioTailscale: leerUsuario(entorno),
    origenWeb: leerOrigen(entorno),
    emparejamientoLibreHasta: leerLibre(entorno, ahora),
    transcripcion: leerTranscripcion(entorno),
    sintesis: leerSintesis(entorno),
  };
}
