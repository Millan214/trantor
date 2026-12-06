import type { KeyObject } from "node:crypto";
import { FORMATO_LOGIN } from "./acceso/identidad.js";
import { ErrorDeClavePrivada, leerClavePrivada } from "./clave-privada.js";

export class ErrorDeConfiguracion extends Error {}

export type Escucha = { tipo: "socket"; ruta: string } | { tipo: "tcp"; direccion: "127.0.0.1"; puerto: number };

export interface Configuracion {
  escucha: Escucha;
  clavePrivada: KeyObject;
  urlAgente: string;
  usuarioTailscale: string;
  origenWeb: string;
  emparejamientoLibreHasta: number | null;
}

const DIRECCION = "127.0.0.1";
const PUERTO = 8080;
const MAXIMO_LIBRE_MS = 60 * 60_000;
const MAXIMO_SOCKET = 100;
const SOCKET = /^(\/[A-Za-z0-9._-]+)+$/;
const URL_AGENTE = /^http:\/\/(?:[a-z][a-z0-9-]{0,62}\.railway\.internal|127\.0\.0\.1|localhost):([1-9]\d{0,4})$/;
const ORIGEN = /^(?:https:\/\/[a-z0-9-]{1,63}(?:\.[a-z0-9-]{1,63})+|http:\/\/(?:localhost|127\.0\.0\.1):[1-9]\d{0,4})$/;
const FECHA = /^\d{4}-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,3})?)?(?:Z|[+-](\d{2}):(\d{2}))$/;
const RAILWAY = ["RAILWAY_ENVIRONMENT", "RAILWAY_ENVIRONMENT_NAME", "RAILWAY_PROJECT_ID", "RAILWAY_SERVICE_ID"];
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

function enRailway(entorno: Record<string, string | undefined>): boolean {
  return RAILWAY.some((variable) => (entorno[variable] ?? "") !== "");
}

function leerEscucha(entorno: Record<string, string | undefined>): Escucha {
  const ruta = entorno.SOCKET_WEB ?? "";
  if (ruta === "" && enRailway(entorno)) {
    throw new ErrorDeConfiguracion("en Railway la web solo escucha en un socket Unix: falta SOCKET_WEB");
  }
  if (ruta === "") return { tipo: "tcp", direccion: DIRECCION, puerto: PUERTO };
  const segmentos = ruta.split("/").slice(1);
  if (ruta.length > MAXIMO_SOCKET || !SOCKET.test(ruta) || segmentos.some((segmento) => segmento === "." || segmento === "..")) {
    throw new ErrorDeConfiguracion("SOCKET_WEB debe ser una ruta absoluta de como mucho 100 caracteres, sin espacios, «.» ni «..»");
  }
  return { tipo: "socket", ruta };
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

export function leerConfiguracion(entorno: Record<string, string | undefined>, ahora: number): Configuracion {
  comprobarProhibidas(entorno);
  return {
    escucha: leerEscucha(entorno),
    clavePrivada: leerClave(entorno),
    urlAgente: leerUrlAgente(entorno),
    usuarioTailscale: leerUsuario(entorno),
    origenWeb: leerOrigen(entorno),
    emparejamientoLibreHasta: leerLibre(entorno, ahora),
  };
}
