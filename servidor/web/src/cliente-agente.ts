import { request } from "node:http";
import type { KeyObject } from "node:crypto";
import type { IncomingMessage } from "node:http";
import { firmarPeticion } from "../../agente/src/firma.js";
import { MAXIMO_BYTES, MAXIMO_PROYECTOS, nombreDeProyectoValido } from "../../agente/src/proyectos.js";
import type { ListaDeProyectos } from "../../agente/src/proyectos.js";

export type FalloDelAgente = "no-disponible" | "tiempo" | "ausente" | "no-autorizada" | "respuesta" | "demasiado-grande";

export class ErrorDelAgente extends Error {
  constructor(readonly fallo: FalloDelAgente) {
    super(`el agente no respondió como se esperaba: ${fallo}`);
  }
}

export interface ClienteAgente {
  salud: () => Promise<void>;
  proyectos: () => Promise<ListaDeProyectos>;
}

export interface OpcionesDelCliente {
  url: string;
  clavePrivada: KeyObject;
  plazoMs?: number;
}

interface Recibida {
  codigo: number;
  tipo: string;
  cuerpo: Buffer;
}

const PLAZO_MS = 5_000;
const CODIGOS: ReadonlyMap<number, FalloDelAgente> = new Map([
  [401, "no-autorizada"],
  [404, "ausente"],
  [503, "no-disponible"],
]);

function pedir(opciones: OpcionesDelCliente, ruta: string): Promise<Recibida> {
  const base = new URL(opciones.url);
  return new Promise((resolver, rechazar) => {
    let terminado = false;
    let reloj: NodeJS.Timeout | undefined;
    const acabar = (): boolean => {
      if (terminado) return false;
      terminado = true;
      clearTimeout(reloj);
      return true;
    };
    const peticion = request(
      {
        host: base.hostname,
        port: base.port,
        method: "GET",
        path: ruta,
        agent: false,
        headers: { ...firmarPeticion(opciones.clavePrivada, { metodo: "GET", ruta }), accept: "application/json" },
      },
      (respuesta: IncomingMessage) => {
        const longitud = respuesta.headers["content-length"];
        if (longitud !== undefined && !(/^\d+$/.test(longitud) && Number(longitud) <= MAXIMO_BYTES)) {
          fallar("demasiado-grande");
          return;
        }
        const trozos: Buffer[] = [];
        let total = 0;
        respuesta.on("data", (trozo: Buffer) => {
          total += trozo.length;
          if (total > MAXIMO_BYTES) fallar("demasiado-grande");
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
    reloj = setTimeout(() => fallar("tiempo"), opciones.plazoMs ?? PLAZO_MS);
    peticion.on("error", () => fallar("no-disponible"));
    peticion.end();
  });
}

function exigirCodigo(recibida: Recibida, esperado: number): void {
  if (recibida.codigo !== esperado) throw new ErrorDelAgente(CODIGOS.get(recibida.codigo) ?? "respuesta");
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

export function crearClienteAgente(opciones: OpcionesDelCliente): ClienteAgente {
  return {
    salud: async () => {
      exigirCodigo(await pedir(opciones, "/salud"), 204);
    },
    proyectos: async () => {
      const recibida = await pedir(opciones, "/proyectos");
      exigirCodigo(recibida, 200);
      if (!recibida.tipo.toLowerCase().startsWith("application/json")) throw new ErrorDelAgente("respuesta");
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
  };
}
