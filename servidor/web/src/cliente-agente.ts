import { request } from "node:http";
import type { KeyObject } from "node:crypto";
import type { IncomingMessage } from "node:http";
import { firmarPeticion } from "../../agente/src/firma.js";
import { MAXIMO_BYTES, MAXIMO_PROYECTOS, nombreDeProyectoValido } from "../../agente/src/proyectos.js";
import type { ListaDeProyectos } from "../../agente/src/proyectos.js";
import { MAXIMO_RESPUESTA, RUTA_TURNO, analizarRespuestaDeTurno } from "../../agente/src/turno/protocolo.js";
import type { PeticionDeTurno, RespuestaDeTurno } from "../../agente/src/turno/protocolo.js";

export type FalloDelAgente =
  | "no-disponible"
  | "tiempo"
  | "ausente"
  | "no-autorizada"
  | "respuesta"
  | "demasiado-grande"
  | "ocupado"
  | "invalida"
  | "tope"
  | "fallo"
  | "cancelado";

export class ErrorDelAgente extends Error {
  constructor(readonly fallo: FalloDelAgente) {
    super(`el agente no respondió como se esperaba: ${fallo}`);
  }
}

export interface ClienteAgente {
  salud: () => Promise<void>;
  proyectos: () => Promise<ListaDeProyectos>;
  turno: (peticion: PeticionDeTurno, senal: AbortSignal) => Promise<RespuestaDeTurno>;
}

export interface OpcionesDelCliente {
  url: string;
  clavePrivada: KeyObject;
  plazoMs?: number;
  plazoTurnoMs?: number;
}

interface Envio {
  metodo: "GET" | "POST";
  ruta: string;
  cuerpo?: Buffer;
  plazoMs: number;
  maximo: number;
  senal?: AbortSignal;
}

interface Recibida {
  codigo: number;
  tipo: string;
  cuerpo: Buffer;
}

const PLAZO_MS = 5_000;
const PLAZO_TURNO_MS = 175_000;
const CODIGOS: ReadonlyMap<number, FalloDelAgente> = new Map([
  [401, "no-autorizada"],
  [404, "ausente"],
  [409, "ocupado"],
  [422, "invalida"],
  [429, "tope"],
  [502, "fallo"],
  [503, "no-disponible"],
  [504, "tiempo"],
]);

function pedir(opciones: OpcionesDelCliente, envio: Envio): Promise<Recibida> {
  if (envio.senal?.aborted === true) return Promise.reject(new ErrorDelAgente("cancelado"));
  const base = new URL(opciones.url);
  const cuerpo = envio.cuerpo ?? Buffer.alloc(0);
  const cabecerasDelCuerpo: Record<string, string> =
    envio.cuerpo === undefined ? {} : { "content-type": "application/json; charset=utf-8", "content-length": String(cuerpo.length) };
  return new Promise((resolver, rechazar) => {
    let terminado = false;
    let reloj: NodeJS.Timeout | undefined;
    const alCancelar = (): void => fallar("cancelado");
    const acabar = (): boolean => {
      if (terminado) return false;
      terminado = true;
      clearTimeout(reloj);
      envio.senal?.removeEventListener("abort", alCancelar);
      return true;
    };
    const peticion = request(
      {
        host: base.hostname,
        port: base.port,
        method: envio.metodo,
        path: envio.ruta,
        agent: false,
        headers: {
          ...firmarPeticion(opciones.clavePrivada, { metodo: envio.metodo, ruta: envio.ruta, cuerpo }),
          ...cabecerasDelCuerpo,
          accept: "application/json",
        },
      },
      (respuesta: IncomingMessage) => {
        const longitud = respuesta.headers["content-length"];
        if (longitud !== undefined && !(/^\d+$/.test(longitud) && Number(longitud) <= envio.maximo)) {
          fallar("demasiado-grande");
          return;
        }
        const trozos: Buffer[] = [];
        let total = 0;
        respuesta.on("data", (trozo: Buffer) => {
          total += trozo.length;
          if (total > envio.maximo) fallar("demasiado-grande");
          else trozos.push(trozo);
        });
        respuesta.on("end", () => {
          if (acabar()) resolver({ codigo: respuesta.statusCode ?? 0, tipo: respuesta.headers["content-type"] ?? "", cuerpo: Buffer.concat(trozos) });
        });
        respuesta.on("error", () => fallar("no-disponible"));
      },
    );
    function fallar(fallo: FalloDelAgente): void {
      if (!acabar()) return;
      peticion.destroy();
      rechazar(new ErrorDelAgente(fallo));
    }
    reloj = setTimeout(() => fallar("tiempo"), envio.plazoMs);
    envio.senal?.addEventListener("abort", alCancelar, { once: true });
    peticion.on("error", () => fallar("no-disponible"));
    peticion.end(cuerpo);
  });
}

function exigirCodigo(recibida: Recibida, esperado: number): void {
  if (recibida.codigo !== esperado) throw new ErrorDelAgente(CODIGOS.get(recibida.codigo) ?? "respuesta");
}

function exigirJson(recibida: Recibida): void {
  if (!recibida.tipo.toLowerCase().startsWith("application/json")) throw new ErrorDelAgente("respuesta");
}

function nombreListable(nombre: unknown): nombre is string {
  return typeof nombre === "string" && nombreDeProyectoValido(nombre) && !nombre.startsWith(".") && nombre.normalize("NFC") === nombre;
}

export function validarLista(datos: unknown): ListaDeProyectos | null {
  if (typeof datos !== "object" || datos === null || Array.isArray(datos)) return null;
  if (Object.keys(datos).sort().join(",") !== "proyectos,truncada") return null;
  const { proyectos, truncada } = datos as Record<string, unknown>;
  if (!Array.isArray(proyectos) || proyectos.length > MAXIMO_PROYECTOS || typeof truncada !== "boolean") return null;
  if (!proyectos.every(nombreListable) || new Set(proyectos).size !== proyectos.length) return null;
  return { proyectos: [...proyectos], truncada };
}

function cuerpoDeTurno(peticion: PeticionDeTurno): Buffer {
  const { id, dispositivo, proyecto, texto, origen } = peticion;
  return Buffer.from(JSON.stringify({ id, dispositivo, proyecto, texto, origen }), "utf8");
}

export function crearClienteAgente(opciones: OpcionesDelCliente): ClienteAgente {
  const consulta = (ruta: string): Envio => ({ metodo: "GET", ruta, plazoMs: opciones.plazoMs ?? PLAZO_MS, maximo: MAXIMO_BYTES });
  return {
    salud: async () => {
      exigirCodigo(await pedir(opciones, consulta("/salud")), 204);
    },
    proyectos: async () => {
      const recibida = await pedir(opciones, consulta("/proyectos"));
      exigirCodigo(recibida, 200);
      exigirJson(recibida);
      let datos: unknown;
      try {
        datos = JSON.parse(recibida.cuerpo.toString("utf8"));
      } catch {
        throw new ErrorDelAgente("respuesta");
      }
      const lista = validarLista(datos);
      if (lista === null) throw new ErrorDelAgente("respuesta");
      return lista;
    },
    turno: async (peticion, senal) => {
      const recibida = await pedir(opciones, {
        metodo: "POST",
        ruta: RUTA_TURNO,
        cuerpo: cuerpoDeTurno(peticion),
        plazoMs: opciones.plazoTurnoMs ?? PLAZO_TURNO_MS,
        maximo: MAXIMO_RESPUESTA,
        senal,
      });
      exigirCodigo(recibida, 200);
      exigirJson(recibida);
      const respuesta = analizarRespuestaDeTurno(recibida.cuerpo);
      if (respuesta === null) throw new ErrorDelAgente("respuesta");
      return respuesta;
    },
  };
}
