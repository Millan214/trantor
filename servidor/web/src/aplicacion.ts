import Fastify from "fastify";
import type { FastifyError, FastifyInstance, FastifyServerOptions } from "fastify";
import fastifyStatic from "@fastify/static";
import type { Writable } from "node:stream";
import { cabecerasDeSeguridad } from "./cabeceras.js";
import { codigoParaEstado, responderError } from "./errores.js";

export type Aplicacion = FastifyInstance;

export interface OpcionesDeAplicacion {
  origenWeb: string;
  carpetaPublica?: string;
  registroDePeticiones?: Writable;
}

const LIMITE_CUERPO = 4 * 1024;

function registro(destino: Writable | undefined): NonNullable<FastifyServerOptions["logger"]> {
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
    logger: registro(opciones.registroDePeticiones),
    bodyLimit: LIMITE_CUERPO,
    requestTimeout: 15_000,
    forceCloseConnections: true,
    return503OnClosing: true,
    trustProxy: false,
  };
  const aplicacion: Aplicacion = Fastify(ajustes);
  const cabeceras = cabecerasDeSeguridad(opciones.origenWeb);

  aplicacion.addHook("onSend", async (peticion, respuesta, cuerpo) => {
    respuesta.headers(cabeceras);
    if (peticion.url.startsWith("/api/")) respuesta.header("cache-control", "no-store");
    return cuerpo;
  });

  aplicacion.setNotFoundHandler((_peticion, respuesta) => responderError(respuesta, "no-encontrada"));

  aplicacion.setErrorHandler((error: FastifyError, _peticion, respuesta) => {
    const codigo = codigoParaEstado(error.statusCode ?? 500);
    if (codigo === "interno") aplicacion.log.error({ fallo: error.code ?? error.name }, "error interno");
    return responderError(respuesta, codigo);
  });

  if (opciones.carpetaPublica !== undefined) {
    await aplicacion.register(fastifyStatic, { root: opciones.carpetaPublica, wildcard: true, serveDotFiles: false, decorateReply: false });
  }
  return aplicacion;
}
