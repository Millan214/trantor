import { randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { sanearNombre } from "./nombres.js";
import { generarId } from "./tokens.js";

export const MAXIMO_PENDIENTES = 3;
export const MAXIMO_FALLOS = 3;
export const VIDA_SOLICITUD_MS = 5 * 60_000;
const FORMATO_SECRETO = /^[A-Za-z0-9_-]{43}$/;

interface Solicitud {
  id: string;
  secreto: string;
  codigo: string;
  nombre: string;
  creada: number;
  caduca: number;
  estado: "pendiente" | "aprobada" | "rechazada";
  fallos: number;
}

export interface SolicitudNueva {
  id: string;
  secreto: string;
  codigo: string;
  caduca: number;
}

export interface SolicitudPublica {
  id: string;
  nombre: string;
  creada: number;
  caduca: number;
}

export type Decision = "aprobar" | "rechazar";

export type ResultadoDeDecision =
  | { resultado: "aprobada"; nombre: string }
  | { resultado: "rechazada"; nombre: string }
  | { resultado: "rechazada-por-codigo"; nombre: string }
  | { resultado: "codigo-incorrecto" }
  | { resultado: "desconocida" };

export type EstadoDeSolicitud = { estado: "pendiente" } | { estado: "aprobada"; nombre: string } | { estado: "rechazada" } | { estado: "caducada" };

function mismoCodigo(esperado: string, recibido: string | undefined): boolean {
  const a = Buffer.from(esperado, "utf8");
  const b = Buffer.from(recibido ?? "", "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}

export class Solicitudes {
  private solicitudes: Solicitud[] = [];

  crear(nombre: string, ahora: number): SolicitudNueva | null {
    this.purgar(ahora);
    if (this.solicitudes.filter((solicitud) => solicitud.estado === "pendiente").length >= MAXIMO_PENDIENTES) return null;
    const solicitud: Solicitud = {
      id: generarId(),
      secreto: randomBytes(32).toString("base64url"),
      codigo: String(randomInt(0, 1_000_000)).padStart(6, "0"),
      nombre: sanearNombre(nombre),
      creada: ahora,
      caduca: ahora + VIDA_SOLICITUD_MS,
      estado: "pendiente",
      fallos: 0,
    };
    this.solicitudes.push(solicitud);
    return { id: solicitud.id, secreto: solicitud.secreto, codigo: solicitud.codigo, caduca: solicitud.caduca };
  }

  pendientes(ahora: number): SolicitudPublica[] {
    this.purgar(ahora);
    return this.solicitudes
      .filter((solicitud) => solicitud.estado === "pendiente")
      .map(({ id, nombre, creada, caduca }) => ({ id, nombre, creada, caduca }));
  }

  decidir(id: string, decision: Decision, codigo: string | undefined, ahora: number): ResultadoDeDecision {
    this.purgar(ahora);
    const solicitud = this.solicitudes.find((candidata) => candidata.id === id && candidata.estado === "pendiente");
    if (solicitud === undefined) return { resultado: "desconocida" };
    if (decision === "rechazar") {
      solicitud.estado = "rechazada";
      return { resultado: "rechazada", nombre: solicitud.nombre };
    }
    if (!mismoCodigo(solicitud.codigo, codigo)) {
      solicitud.fallos += 1;
      if (solicitud.fallos < MAXIMO_FALLOS) return { resultado: "codigo-incorrecto" };
      solicitud.estado = "rechazada";
      return { resultado: "rechazada-por-codigo", nombre: solicitud.nombre };
    }
    solicitud.estado = "aprobada";
    return { resultado: "aprobada", nombre: solicitud.nombre };
  }

  reclamar(secreto: unknown, ahora: number): EstadoDeSolicitud {
    this.purgar(ahora);
    if (typeof secreto !== "string" || !FORMATO_SECRETO.test(secreto)) return { estado: "caducada" };
    const solicitud = this.solicitudes.find((candidata) => mismoCodigo(candidata.secreto, secreto));
    if (solicitud === undefined) return { estado: "caducada" };
    if (solicitud.estado === "pendiente") return { estado: "pendiente" };
    this.solicitudes = this.solicitudes.filter((candidata) => candidata !== solicitud);
    return solicitud.estado === "aprobada" ? { estado: "aprobada", nombre: solicitud.nombre } : { estado: "rechazada" };
  }

  private purgar(ahora: number): void {
    this.solicitudes = this.solicitudes.filter((solicitud) => ahora < solicitud.caduca);
  }
}
