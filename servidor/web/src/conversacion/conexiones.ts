export interface Conexion {
  cerrar: (codigo: number) => void;
}

export interface LimitesDeConexiones {
  socketsPorDispositivo: number;
  turnosPorMinuto: number;
}

const MINUTO_MS = 60_000;

export class RegistroDeConexiones {
  private readonly porDispositivo = new Map<string, Set<Conexion>>();
  private readonly turnos = new Map<string, number[]>();

  constructor(private readonly limites: LimitesDeConexiones) {}

  cuantas(dispositivo: string): number {
    return this.porDispositivo.get(dispositivo)?.size ?? 0;
  }

  agregar(dispositivo: string, conexion: Conexion): boolean {
    const conexiones = this.porDispositivo.get(dispositivo) ?? new Set<Conexion>();
    if (conexiones.size >= this.limites.socketsPorDispositivo) return false;
    conexiones.add(conexion);
    this.porDispositivo.set(dispositivo, conexiones);
    return true;
  }

  quitar(dispositivo: string, conexion: Conexion): void {
    const conexiones = this.porDispositivo.get(dispositivo);
    if (conexiones === undefined) return;
    conexiones.delete(conexion);
    if (conexiones.size === 0) this.porDispositivo.delete(dispositivo);
  }

  cerrarDispositivo(dispositivo: string, codigo: number): void {
    const conexiones = this.porDispositivo.get(dispositivo);
    this.porDispositivo.delete(dispositivo);
    for (const conexion of conexiones ?? []) conexion.cerrar(codigo);
  }

  permitirTurno(dispositivo: string, ahora: number): boolean {
    const recientes = (this.turnos.get(dispositivo) ?? []).filter((momento) => ahora - momento < MINUTO_MS);
    const permitido = recientes.length < this.limites.turnosPorMinuto;
    if (permitido) recientes.push(ahora);
    this.turnos.set(dispositivo, recientes);
    return permitido;
  }
}
