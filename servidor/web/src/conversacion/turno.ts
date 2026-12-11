import type { AvisoDeBoveda, CodigoDeErrorDeTurno, Formato, PreferenciaDeVoz } from "../protocolo.js";

export interface DatosDeTurno {
  id: string;
  proyecto: string | null;
  formato: Formato;
  dispositivo: string;
  voz: PreferenciaDeVoz;
}

export interface TurnoCompleto extends DatosDeTurno {
  audio: Buffer;
  duracionMs: number;
}

export interface PeticionDeTurno {
  id: string;
  proyecto: string | null;
  dispositivo: string;
  texto: string;
  origen: "voz" | "texto";
}

export interface RespuestaDelTurno {
  texto: string;
  archivos: string[];
  aviso: AvisoDeBoveda | null;
}

export type ManejadorDeTurno = (peticion: PeticionDeTurno, cancelacion: AbortSignal) => Promise<RespuestaDelTurno>;

export class ErrorDeTurno extends Error {
  constructor(readonly codigo: CodigoDeErrorDeTurno) {
    super(codigo);
  }
}

export class Turno {
  private readonly trozos: Buffer[] = [];
  private bytes = 0;

  constructor(
    private readonly datos: DatosDeTurno,
    private readonly inicio: number,
    private readonly maximoBytes: number,
    private readonly maximoTrozos: number,
  ) {}

  get id(): string {
    return this.datos.id;
  }

  agregar(trozo: Buffer): boolean {
    if (this.bytes + trozo.length > this.maximoBytes || this.trozos.length >= this.maximoTrozos) return false;
    this.trozos.push(trozo);
    this.bytes += trozo.length;
    return true;
  }

  completar(ahora: number): TurnoCompleto {
    return { ...this.datos, audio: Buffer.concat(this.trozos), duracionMs: Math.max(0, ahora - this.inicio) };
  }
}
