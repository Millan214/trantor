import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { LightMyRequestResponse } from "fastify";
import { crearAplicacion } from "../src/aplicacion.js";
import type { Aplicacion, OpcionesDeAplicacion } from "../src/aplicacion.js";
import { AlmacenDeDispositivos } from "../src/acceso/almacen.js";
import { Registro } from "../src/acceso/registro.js";
import { crearCatalogo } from "../src/catalogo.js";
import type { ClienteAgente } from "../src/cliente-agente.js";
import type { ListaDeProyectos } from "../../agente/src/proyectos.js";

export const ORIGEN_DE_PRUEBA = "https://giskard.tailnet-abc.ts.net";
export const USUARIO_DE_PRUEBA = "persona@example.com";
export const INICIO = Date.parse("2026-12-06T12:00:00Z");

export interface ClienteFalso extends ClienteAgente {
  respuesta: () => Promise<ListaDeProyectos>;
  llamadas: number;
}

export interface Entorno {
  carpeta: string;
  almacen: AlmacenDeDispositivos;
  registro: Registro;
  salida: string[];
  reloj: { ahora: number };
  cliente: ClienteFalso;
  opciones: OpcionesDeAplicacion;
  aplicacion: Aplicacion;
  cerrar: () => Promise<void>;
}

export async function prepararEntorno(cambios: Partial<OpcionesDeAplicacion> = {}): Promise<Entorno> {
  const carpeta = await mkdtemp(join(tmpdir(), "web-entorno-"));
  const salida: string[] = [];
  const reloj = { ahora: INICIO };
  const almacen = await AlmacenDeDispositivos.abrir(carpeta);
  const registro = await Registro.abrir(carpeta, { salida: (linea) => salida.push(linea) });
  const cliente: ClienteFalso = {
    llamadas: 0,
    respuesta: async () => ({ proyectos: ["agua", "Trantor"], truncada: false }),
    salud: async () => undefined,
    proyectos: async () => {
      cliente.llamadas += 1;
      return cliente.respuesta();
    },
    turno: async () => ({ texto: "listo", archivos: [], aviso: null }),
  };
  const opciones: OpcionesDeAplicacion = {
    origenWeb: ORIGEN_DE_PRUEBA,
    usuarioTailscale: USUARIO_DE_PRUEBA,
    emparejamientoLibreHasta: null,
    almacen,
    registro,
    catalogo: crearCatalogo(cliente, () => reloj.ahora),
    manejadorDeTurno: async () => ({ texto: "listo", archivos: [], aviso: null }),
    ahora: () => reloj.ahora,
    ...cambios,
  };
  const aplicacion = await crearAplicacion(opciones);
  return {
    carpeta,
    almacen,
    registro,
    salida,
    reloj,
    cliente,
    opciones,
    aplicacion,
    cerrar: async () => {
      await aplicacion.close();
      await rm(carpeta, { recursive: true, force: true });
    },
  };
}

export interface Peticion {
  metodo?: "GET" | "POST" | "PUT" | "DELETE";
  url: string;
  sesion?: string;
  cuerpo?: unknown;
  cabeceras?: Record<string, string | undefined>;
}

export function pedir(aplicacion: Aplicacion, peticion: Peticion): Promise<LightMyRequestResponse> {
  const metodo = peticion.metodo ?? (peticion.cuerpo === undefined ? "GET" : "POST");
  const cabeceras: Record<string, string> = { "tailscale-user-login": USUARIO_DE_PRUEBA };
  if (metodo !== "GET") {
    cabeceras.origin = ORIGEN_DE_PRUEBA;
    cabeceras["content-type"] = "application/json";
  }
  if (peticion.sesion !== undefined) cabeceras.cookie = `__Host-sesion=${peticion.sesion}`;
  for (const [nombre, valor] of Object.entries(peticion.cabeceras ?? {})) {
    if (valor === undefined) delete cabeceras[nombre];
    else cabeceras[nombre] = valor;
  }
  return aplicacion.inject({
    method: metodo,
    url: peticion.url,
    headers: cabeceras,
    ...(peticion.cuerpo === undefined ? {} : { payload: typeof peticion.cuerpo === "string" ? peticion.cuerpo : JSON.stringify(peticion.cuerpo) }),
  });
}

export function tokenDe(respuesta: LightMyRequestResponse): string {
  const cookie = [respuesta.headers["set-cookie"] ?? []].flat().find((valor) => valor.startsWith("__Host-sesion="));
  const token = /^__Host-sesion=([^;]*)/.exec(cookie ?? "")?.[1];
  if (token === undefined || token === "") throw new Error("la respuesta no trae cookie de sesión");
  return token;
}

export async function emparejarPrimero(entorno: Entorno, nombre = "Primero"): Promise<string> {
  const respuesta = await pedir(entorno.aplicacion, { url: "/api/emparejar", cuerpo: { nombre } });
  if (respuesta.statusCode !== 201) throw new Error(`emparejar respondió ${respuesta.statusCode}`);
  return tokenDe(respuesta);
}
