import fastifyRateLimit from "@fastify/rate-limit";
import type { FastifyReply } from "fastify";
import type { Aplicacion } from "../aplicacion.js";
import { responderError } from "../errores.js";
import type { AlmacenDeDispositivos, Dispositivo } from "./almacen.js";
import { COOKIE_SESION, borrarCookie, crearGuardia, ponerCookie, vidaRestanteEnSegundos } from "./guardia.js";
import type { Guardia, OpcionesDeGuardia } from "./guardia.js";
import type { Registro } from "./registro.js";
import { VIDA_MS } from "./tokens.js";

export interface OpcionesDeAcceso extends OpcionesDeGuardia {
  emparejamientoLibreHasta: number | null;
  alRevocar: (id: string) => void;
}

const HORA_MS = 60 * 60 * 1000;
const EMPAREJAMIENTOS_POR_HORA = 5;

const CUERPO_NOMBRE = {
  type: "object",
  required: ["nombre"],
  additionalProperties: false,
  properties: { nombre: { type: "string", maxLength: 80 } },
} as const;

const CUERPO_ID = {
  type: "object",
  required: ["id"],
  additionalProperties: false,
  properties: { id: { type: "string", pattern: "^[A-Za-z0-9_-]{22}$" } },
} as const;

export interface DispositivoPublico {
  id: string;
  nombre: string;
  creado: string;
  ultimoUso: string;
  caduca: string;
  actual: boolean;
}

export function dispositivoPublico(dispositivo: Dispositivo, actual: boolean): DispositivoPublico {
  return {
    id: dispositivo.id,
    nombre: dispositivo.nombre,
    creado: new Date(dispositivo.creado).toISOString(),
    ultimoUso: new Date(dispositivo.ultimoUso).toISOString(),
    caduca: new Date(dispositivo.creado + VIDA_MS).toISOString(),
    actual,
  };
}


export async function entregarSesion(
  respuesta: FastifyReply,
  creado: { dispositivo: Dispositivo; token: string },
  ahora: number,
): Promise<FastifyReply> {
  ponerCookie(respuesta, creado.token, vidaRestanteEnSegundos(creado.dispositivo, ahora));
  return respuesta.code(201).send({ dispositivo: dispositivoPublico(creado.dispositivo, true) });
}

export async function instalarAcceso(aplicacion: Aplicacion, opciones: OpcionesDeAcceso): Promise<Guardia> {
  const { almacen, registro } = opciones;
  const guardia = crearGuardia(opciones);
  aplicacion.decorateRequest("dispositivo", null);
  aplicacion.decorateRequest("tokenDeSesion", null);
  aplicacion.addHook("onRequest", guardia.vigilar);
  await aplicacion.register(fastifyRateLimit, {
    global: false,
    errorResponseBuilder: () => ({ statusCode: 429, error: "demasiadas-peticiones" }),
  });

  aplicacion.post<{ Body: { nombre: string } }>(
    "/api/emparejar",
    {
      schema: { body: CUERPO_NOMBRE },
      config: { rateLimit: { max: EMPAREJAMIENTOS_POR_HORA, timeWindow: HORA_MS, keyGenerator: () => "emparejar" } },
    },
    async (peticion, respuesta) => {
      const ahora = opciones.ahora();
      if (almacen.comprobar(peticion.cookies[COOKIE_SESION], ahora).estado === "valido") return responderError(respuesta, "ya-emparejado");
      const libre = opciones.emparejamientoLibreHasta !== null && ahora < opciones.emparejamientoLibreHasta;
      const primero = await almacen.crearPrimero(peticion.body.nombre, ahora);
      if (primero !== null) {
        await registro.anotar("emparejado", { dispositivo: primero.dispositivo.id, nombre: primero.dispositivo.nombre, detalle: "primero" }, ahora);
        return entregarSesion(respuesta, primero, ahora);
      }
      if (!libre) return responderError(respuesta, "aprobacion-necesaria");
      const creado = await almacen.crear(peticion.body.nombre, ahora);
      if (creado === null) return responderError(respuesta, "demasiados-dispositivos");
      await registro.anotar("emparejado", { dispositivo: creado.dispositivo.id, nombre: creado.dispositivo.nombre, detalle: "libre" }, ahora);
      return entregarSesion(respuesta, creado, ahora);
    },
  );

  aplicacion.get("/api/sesion", { onRequest: guardia.exigirSesion }, async (peticion) => {
    const dispositivo = peticion.dispositivo as Dispositivo;
    return { dispositivo: dispositivoPublico(dispositivo, true) };
  });

  aplicacion.get("/api/dispositivos", { onRequest: guardia.exigirSesion }, async (peticion) => {
    const actual = (peticion.dispositivo as Dispositivo).id;
    return { dispositivos: almacen.activos(opciones.ahora()).map((dispositivo) => dispositivoPublico(dispositivo, dispositivo.id === actual)) };
  });

  aplicacion.post<{ Body: { id: string } }>(
    "/api/dispositivos/revocar",
    { schema: { body: CUERPO_ID }, onRequest: guardia.exigirSesion },
    async (peticion, respuesta) => {
      const ahora = opciones.ahora();
      const revocado = await almacen.darDeBaja(peticion.body.id, "revocado", ahora);
      if (revocado === null) return responderError(respuesta, "dispositivo-desconocido");
      const propio = revocado.id === (peticion.dispositivo as Dispositivo).id;
      await registro.anotar("revocado", { dispositivo: revocado.id, nombre: revocado.nombre, detalle: propio ? "propio" : "otro" }, ahora);
      opciones.alRevocar(revocado.id);
      if (propio) borrarCookie(respuesta);
      return { revocado: revocado.id };
    },
  );

  aplicacion.get("/api/registro", { onRequest: guardia.exigirSesion }, async () => ({ registro: registro.ultimos() }));

  return guardia;
}
