import { vi } from "vitest";

export interface Llamada {
  ruta: string;
  metodo: string;
  cuerpo: unknown;
  cabeceras: Record<string, string>;
  credenciales: RequestCredentials | undefined;
}

export type Respuesta = { estado: number; cuerpo?: unknown } | Error;
export type Rutas = Record<string, Respuesta | Respuesta[] | ((cuerpo: unknown) => Respuesta)>;

export function simularRed(rutas: Rutas): Llamada[] {
  const llamadas: Llamada[] = [];
  const pendientes = new Map<string, Respuesta[]>();
  vi.stubGlobal(
    "fetch",
    vi.fn(async (ruta: string, opciones: RequestInit = {}) => {
      const metodo = opciones.method ?? "GET";
      const cuerpo = typeof opciones.body === "string" ? JSON.parse(opciones.body) : undefined;
      llamadas.push({ ruta, metodo, cuerpo, cabeceras: { ...(opciones.headers as Record<string, string>) }, credenciales: opciones.credentials });
      const clave = `${metodo} ${ruta}`;
      const definida = rutas[clave];
      let respuesta: Respuesta | undefined;
      if (Array.isArray(definida)) {
        const cola = pendientes.get(clave) ?? [...definida];
        respuesta = cola.length > 1 ? cola.shift() : cola[0];
        pendientes.set(clave, cola);
      } else if (typeof definida === "function") {
        respuesta = definida(cuerpo);
      } else {
        respuesta = definida;
      }
      if (respuesta === undefined) return new Response(JSON.stringify({ error: "no-encontrada", mensaje: "No existe." }), { status: 404 });
      if (respuesta instanceof Error) throw respuesta;
      const texto = respuesta.cuerpo === undefined ? null : JSON.stringify(respuesta.cuerpo);
      return new Response(texto, { status: respuesta.estado, headers: { "content-type": "application/json" } });
    }),
  );
  return llamadas;
}

export function dispositivo(datos: Partial<{ id: string; nombre: string; actual: boolean }> = {}) {
  return {
    id: datos.id ?? "AAAAAAAAAAAAAAAAAAAAAA",
    nombre: datos.nombre ?? "Móvil",
    creado: "2026-12-06T10:00:00.000Z",
    ultimoUso: "2026-12-06T11:00:00.000Z",
    caduca: "2027-01-05T10:00:00.000Z",
    actual: datos.actual ?? true,
  };
}
