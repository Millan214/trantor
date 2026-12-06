import type { Formato } from "../protocolo.js";

export interface DatosDeTurno {
  id: string;
  proyecto: string | null;
  formato: Formato;
  dispositivo: string;
}

export interface TurnoCompleto extends DatosDeTurno {
  audio: Buffer;
  duracionMs: number;
}

export type ManejadorDeTurno = (turno: TurnoCompleto) => Promise<string>;

export class Turno {
  private readonly trozos: Buffer[] = [];
  private bytes = 0;

  constructor(
    private readonly datos: DatosDeTurno,
    private readonly inicio: number,
    private readonly maximoBytes: number,
  ) {}

  get id(): string {
    return this.datos.id;
  }

  agregar(trozo: Buffer): boolean {
    if (this.bytes + trozo.length > this.maximoBytes) return false;
    this.trozos.push(trozo);
    this.bytes += trozo.length;
    return true;
  }

  completar(ahora: number): TurnoCompleto {
    return { ...this.datos, audio: Buffer.concat(this.trozos), duracionMs: Math.max(0, ahora - this.inicio) };
  }
}
