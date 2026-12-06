import type { FastifyReply, FastifyRequest } from "fastify";
import { responderError } from "../errores.js";
import type { AlmacenDeDispositivos, Dispositivo } from "./almacen.js";
import { identidadValida } from "./identidad.js";
import type { Registro } from "./registro.js";
import { VIDA_MS } from "./tokens.js";

declare module "fastify" {
  interface FastifyRequest {
    dispositivo: Dispositivo | null;
    tokenDeSesion: string | null;
  }
}

export const COOKIE_SESION = "__Host-sesion";
const SEGUROS: ReadonlySet<string> = new Set(["GET", "HEAD"]);
const JSON_UTF8 = /^application\/json\s*(?:;\s*charset=utf-8\s*)?$/i;

export interface OpcionesDeGuardia {
  usuarioTailscale: string;
  origenWeb: string;
  almacen: AlmacenDeDispositivos;
  registro: Registro;
  ahora: () => number;
}

export type Gancho = (peticion: FastifyRequest, respuesta: FastifyReply) => Promise<FastifyReply | undefined>;

export type Validacion = { estado: "valido"; dispositivo: Dispositivo } | { estado: "caducado"; recien: boolean } | { estado: "revocado" };

export interface Guardia {
  vigilar: Gancho;
  exigirSesion: Gancho;
  validarSesion: (token: string | undefined, usar: boolean) => Promise<Validacion>;
}

export function rutaDe(url: string): string {
  return url.split("?")[0] ?? "";
}

function protegida(ruta: string): boolean {
  return ruta === "/api" || ruta.startsWith("/api/") || ruta === "/ws";
}

export function esRutaProtegida(peticion: FastifyRequest): boolean {
  return protegida(rutaDe(peticion.url)) || protegida(peticion.routeOptions.url ?? "");
}

export function vidaRestanteEnSegundos(dispositivo: Dispositivo, ahora: number): number {
  return Math.max(0, Math.floor((dispositivo.creado + VIDA_MS - ahora) / 1000));
}

export function ponerCookie(respuesta: FastifyReply, token: string, segundos: number): void {
  respuesta.setCookie(COOKIE_SESION, token, { httpOnly: true, secure: true, sameSite: "strict", path: "/", maxAge: segundos });
}

export function borrarCookie(respuesta: FastifyReply): void {
  respuesta.setCookie(COOKIE_SESION, "", { httpOnly: true, secure: true, sameSite: "strict", path: "/", maxAge: 0 });
}

export function crearGuardia(opciones: OpcionesDeGuardia): Guardia {
  const { almacen, registro } = opciones;

  async function vigilar(peticion: FastifyRequest, respuesta: FastifyReply): Promise<FastifyReply | undefined> {
    if (!esRutaProtegida(peticion)) return undefined;
    if (!identidadValida(peticion.headers, opciones.usuarioTailscale)) {
      await registro.anotar("identidad-rechazada", {}, opciones.ahora());
      return responderError(respuesta, "identidad");
    }
    const cambiaEstado = !SEGUROS.has(peticion.method);
    const esSocket = peticion.routeOptions.url === "/ws" || rutaDe(peticion.url) === "/ws";
    if ((cambiaEstado || esSocket) && peticion.headers.origin !== opciones.origenWeb) {
      await registro.anotar("origen-rechazado", {}, opciones.ahora());
      return responderError(respuesta, "origen");
    }
    if (cambiaEstado && !JSON_UTF8.test(peticion.headers["content-type"] ?? "")) return responderError(respuesta, "tipo-de-contenido");
    return undefined;
  }

  async function validarSesion(token: string | undefined, usar: boolean): Promise<Validacion> {
    const ahora = opciones.ahora();
    const comprobacion = almacen.comprobar(token, ahora);
    if (comprobacion.estado === "valido") {
      if (usar) await almacen.tocar(comprobacion.dispositivo.id, ahora);
      return { estado: "valido", dispositivo: comprobacion.dispositivo };
    }
    if (comprobacion.estado !== "caducado") return { estado: "revocado" };
    if (!comprobacion.pendiente) return { estado: "caducado", recien: false };
    const { id, nombre } = comprobacion.dispositivo;
    const recien = (await almacen.darDeBaja(id, "caducado", ahora)) !== null;
    if (recien) await registro.anotar("caducado", { dispositivo: id, nombre }, ahora);
    return { estado: "caducado", recien };
  }

  async function exigirSesion(peticion: FastifyRequest, respuesta: FastifyReply): Promise<FastifyReply | undefined> {
    const token = peticion.cookies[COOKIE_SESION];
    const validacion = await validarSesion(token, true);
    if (validacion.estado === "valido") {
      peticion.dispositivo = validacion.dispositivo;
      peticion.tokenDeSesion = token ?? null;
      return undefined;
    }
    if (validacion.estado === "caducado" && validacion.recien) {
      borrarCookie(respuesta);
      return responderError(respuesta, "sesion-caducada");
    }
    if (token !== undefined) borrarCookie(respuesta);
    return responderError(respuesta, "sesion");
  }

  return { vigilar, exigirSesion, validarSesion };
}
