const FECHA_Y_HORA = new Intl.DateTimeFormat("es-ES", { dateStyle: "short", timeStyle: "short" });
const HORA = new Intl.DateTimeFormat("es-ES", { timeStyle: "short" });

function leer(iso: string): Date | null {
  const fecha = new Date(iso);
  return Number.isNaN(fecha.getTime()) ? null : fecha;
}

export function fechaYHora(iso: string): string {
  const fecha = leer(iso);
  return fecha === null ? "fecha desconocida" : FECHA_Y_HORA.format(fecha);
}

export function hora(iso: string): string {
  const fecha = leer(iso);
  return fecha === null ? "hora desconocida" : HORA.format(fecha);
}
