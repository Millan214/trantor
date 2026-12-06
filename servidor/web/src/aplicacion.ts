import Fastify from "fastify";
import type { FastifyError, FastifyInstance, FastifyServerOptions } from "fastify";
import fastifyCookie from "@fastify/cookie";
import fastifyStatic from "@fastify/static";
import type { Writable } from "node:stream";
import type { AlmacenDeDispositivos } from "./acceso/almacen.js";
import type { Registro } from "./acceso/registro.js";
import { esRutaProtegida } from "./acceso/guardia.js";
import { instalarAcceso } from "./acceso/rutas.js";
import { cabecerasDeSeguridad } from "./cabeceras.js";
import type { Catalogo } from "./catalogo.js";
import { codigoParaEstado, responderError } from "./errores.js";
import { registrarRutaDeProyectos } from "./rutas/proyectos.js";

export type Aplicacion = FastifyInstance;

export interface OpcionesDeAplicacion {
  origenWeb: string;
  usuarioTailscale: string;
  emparejamientoLibreHasta: number | null;
  almacen: AlmacenDeDispositivos;
  registro: Registro;
  catalogo: Catalogo;
  ahora?: () => number;
  carpetaPublica?: string;
  registroDePeticiones?: Writable;
}

const LIMITE_CUERPO = 4 * 1024;

function registroDePeticiones(destino: Writable | undefined): NonNullable<FastifyServerOptions["logger"]> {
  if (destino === undefined) return false;
  return {
    level: "info",
    stream: destino,
    serializers: {
      req: (peticion) => ({ metodo: peticion.method, ruta: (peticion.url ?? "").split("?")[0] }),
      res: (respuesta) => ({ codigo: respuesta.statusCode }),
    },
  };
}

export async function crearAplicacion(opciones: OpcionesDeAplicacion): Promise<Aplicacion> {
  const ajustes: FastifyServerOptions = {
    logger: registroDePeticiones(opciones.registroDePeticiones),
    bodyLimit: LIMITE_CUERPO,
    requestTimeout: 15_000,
    forceCloseConnections: true,
    return503OnClosing: true,
    trustProxy: false,
    ajv: { customOptions: { removeAdditional: false, coerceTypes: false, useDefaults: false } },
  };
  const aplicacion: Aplicacion = Fastify(ajustes);
  const ahora = opciones.ahora ?? Date.now;
  const cabeceras = cabecerasDeSeguridad(opciones.origenWeb);

  aplicacion.addHook("onSend", async (peticion, respuesta, cuerpo) => {
    respuesta.headers(cabeceras);
    if (esRutaProtegida(peticion)) respuesta.header("cache-control", "no-store");
    return cuerpo;
  });

  aplicacion.setNotFoundHandler((_peticion, respuesta) => responderError(respuesta, "no-encontrada"));

  aplicacion.setErrorHandler((error: FastifyError, _peticion, respuesta) => {
    const codigo = codigoParaEstado(error.statusCode ?? 500);
    if (codigo === "interno") aplicacion.log.error({ fallo: error.code ?? error.name }, "error interno");
    return responderError(respuesta, codigo);
  });

  await aplicacion.register(fastifyCookie);
  const guardia = await instalarAcceso(aplicacion, {
    origenWeb: opciones.origenWeb,
    usuarioTailscale: opciones.usuarioTailscale,
    emparejamientoLibreHasta: opciones.emparejamientoLibreHasta,
    almacen: opciones.almacen,
    registro: opciones.registro,
    ahora,
    alRevocar: () => undefined,
  });
  registrarRutaDeProyectos(aplicacion, opciones.catalogo, guardia.exigirSesion);

  if (opciones.carpetaPublica !== undefined) {
    await aplicacion.register(fastifyStatic, { root: opciones.carpetaPublica, wildcard: true, serveDotFiles: false, decorateReply: false });
  }
  return aplicacion;
}
