export interface Dispositivo {
  id: string;
  nombre: string;
  creado: string;
  ultimoUso: string;
  caduca: string;
  actual: boolean;
}

export interface SolicitudPendiente {
  id: string;
  nombre: string;
  creada: string;
  caduca: string;
}

export interface Suceso {
  fecha: string;
  evento: string;
  dispositivo?: string;
  nombre?: string;
  detalle?: string;
  suprimidos?: number;
}

export interface ListaDeProyectos {
  proyectos: string[];
  truncada: boolean;
  disponible: boolean;
}

export type ResultadoDeEmparejar =
  | { tipo: "emparejado"; dispositivo: Dispositivo }
  | { tipo: "pendiente"; solicitud: string; codigo: string; caduca: string };

export type EstadoDeSolicitud =
  | { estado: "pendiente" }
  | { estado: "rechazada" }
  | { estado: "caducada" }
  | { estado: "aprobada"; dispositivo: Dispositivo };

export type Decision = "aprobar" | "rechazar";

const MENSAJES_POR_CODIGO: Readonly<Record<string, string>> = {
  red: "No hay conexión con el servidor.",
  respuesta: "El servidor ha respondido algo que no entiendo.",
  "peticion-invalida": "La petición no es válida.",
  sesion: "Este dispositivo no está emparejado.",
  "sesion-caducada": "La sesión de este dispositivo ha caducado. Vuelve a emparejarlo.",
  identidad: "Esta web solo es para su dueño.",
  origen: "La petición no viene de esta web.",
  "codigo-incorrecto": "El código no coincide.",
  "no-encontrada": "No existe.",
  "dispositivo-desconocido": "Ese dispositivo no está emparejado.",
  "solicitud-desconocida": "Esa solicitud ya no existe.",
  "ya-emparejado": "Este dispositivo ya está emparejado.",
  "demasiados-dispositivos": "Hay demasiados dispositivos emparejados. Revoca alguno antes.",
  "demasiado-grande": "La petición es demasiado grande.",
  "tipo-de-contenido": "La petición debe ser JSON.",
  "demasiadas-peticiones": "Demasiados intentos. Espera un poco.",
  "demasiadas-conexiones": "Hay demasiadas conexiones abiertas desde este dispositivo.",
  "solicitudes-llenas": "Hay demasiadas solicitudes pendientes. Espera unos minutos.",
  interno: "Algo ha fallado en el servidor.",
  agente: "El asistente no responde bien ahora mismo.",
};

function mensajePorEstado(estado: number): string {
  if (estado === 401) return "Este dispositivo no está emparejado.";
  if (estado === 403) return "No tienes permiso para esto.";
  if (estado === 429) return MENSAJES_POR_CODIGO["demasiadas-peticiones"] as string;
  return "Algo ha fallado en el servidor.";
}

export class ErrorDeApi extends Error {
  constructor(
    readonly estado: number,
    readonly codigo: string,
    mensaje: string,
  ) {
    super(mensaje);
    this.name = "ErrorDeApi";
  }
}

export function esSinSesion(error: unknown): boolean {
  return error instanceof ErrorDeApi && error.estado === 401;
}

export function mensajeDeError(error: unknown): string {
  return error instanceof ErrorDeApi ? error.message : "Algo ha fallado.";
}

function objeto(valor: unknown): Record<string, unknown> {
  return typeof valor === "object" && valor !== null && !Array.isArray(valor) ? (valor as Record<string, unknown>) : {};
}

function errorDeRespuesta(estado: number, cuerpo: unknown): ErrorDeApi {
  const { error } = objeto(cuerpo);
  const codigo = typeof error === "string" ? error : "desconocido";
  const texto = Object.hasOwn(MENSAJES_POR_CODIGO, codigo) ? (MENSAJES_POR_CODIGO[codigo] as string) : mensajePorEstado(estado);
  return new ErrorDeApi(estado, codigo, texto);
}

async function pedir(ruta: string, cuerpo?: unknown): Promise<{ estado: number; datos: Record<string, unknown> }> {
  const cabeceras: Record<string, string> = { accept: "application/json" };
  const opciones: RequestInit = { method: cuerpo === undefined ? "GET" : "POST", credentials: "same-origin", cache: "no-store", headers: cabeceras };
  if (cuerpo !== undefined) {
    cabeceras["content-type"] = "application/json";
    opciones.body = JSON.stringify(cuerpo);
  }
  let respuesta: Response;
  try {
    respuesta = await fetch(ruta, opciones);
  } catch {
    throw new ErrorDeApi(0, "red", MENSAJES_POR_CODIGO.red as string);
  }
  let datos: unknown = null;
  try {
    datos = await respuesta.json();
  } catch {
    datos = null;
  }
  if (!respuesta.ok) throw errorDeRespuesta(respuesta.status, datos);
  return { estado: respuesta.status, datos: objeto(datos) };
}

function texto(valor: unknown): string {
  if (typeof valor !== "string") throw new ErrorDeApi(0, "respuesta", MENSAJES_POR_CODIGO.respuesta as string);
  return valor;
}

function lista(valor: unknown): unknown[] {
  if (!Array.isArray(valor)) throw new ErrorDeApi(0, "respuesta", MENSAJES_POR_CODIGO.respuesta as string);
  return valor;
}

function leerDispositivo(valor: unknown): Dispositivo {
  const datos = objeto(valor);
  return {
    id: texto(datos.id),
    nombre: texto(datos.nombre),
    creado: texto(datos.creado),
    ultimoUso: texto(datos.ultimoUso),
    caduca: texto(datos.caduca),
    actual: datos.actual === true,
  };
}

function leerSolicitud(valor: unknown): SolicitudPendiente {
  const datos = objeto(valor);
  return { id: texto(datos.id), nombre: texto(datos.nombre), creada: texto(datos.creada), caduca: texto(datos.caduca) };
}

function leerSuceso(valor: unknown): Suceso {
  const datos = objeto(valor);
  const suceso: Suceso = { fecha: texto(datos.fecha), evento: texto(datos.evento) };
  if (typeof datos.dispositivo === "string") suceso.dispositivo = datos.dispositivo;
  if (typeof datos.nombre === "string") suceso.nombre = datos.nombre;
  if (typeof datos.detalle === "string") suceso.detalle = datos.detalle;
  if (typeof datos.suprimidos === "number") suceso.suprimidos = datos.suprimidos;
  return suceso;
}

export const api = {
  async sesion(): Promise<Dispositivo> {
    return leerDispositivo((await pedir("/api/sesion")).datos.dispositivo);
  },

  async emparejar(nombre: string): Promise<ResultadoDeEmparejar> {
    const { estado, datos } = await pedir("/api/emparejar", { nombre });
    if (estado === 202) return { tipo: "pendiente", solicitud: texto(datos.solicitud), codigo: texto(datos.codigo), caduca: texto(datos.caduca) };
    return { tipo: "emparejado", dispositivo: leerDispositivo(datos.dispositivo) };
  },

  async estadoDeSolicitud(solicitud: string): Promise<EstadoDeSolicitud> {
    const { datos } = await pedir("/api/emparejar/estado", { solicitud });
    if (datos.estado === "aprobada") return { estado: "aprobada", dispositivo: leerDispositivo(datos.dispositivo) };
    if (datos.estado === "pendiente" || datos.estado === "rechazada") return { estado: datos.estado };
    return { estado: "caducada" };
  },

  async solicitudes(): Promise<SolicitudPendiente[]> {
    return lista((await pedir("/api/emparejamientos")).datos.solicitudes).map(leerSolicitud);
  },

  async decidir(id: string, decision: Decision, codigo?: string): Promise<"aprobada" | "rechazada"> {
    const cuerpo = decision === "aprobar" && codigo !== undefined ? { id, decision, codigo } : { id, decision };
    const { datos } = await pedir("/api/emparejamientos/decidir", cuerpo);
    return datos.estado === "aprobada" ? "aprobada" : "rechazada";
  },

  async dispositivos(): Promise<Dispositivo[]> {
    return lista((await pedir("/api/dispositivos")).datos.dispositivos).map(leerDispositivo);
  },

  async revocar(id: string): Promise<void> {
    await pedir("/api/dispositivos/revocar", { id });
  },

  async registro(): Promise<Suceso[]> {
    return lista((await pedir("/api/registro")).datos.registro).map(leerSuceso);
  },

  async proyectos(): Promise<ListaDeProyectos> {
    const { datos } = await pedir("/api/proyectos");
    return {
      proyectos: lista(datos.proyectos).filter((nombre): nombre is string => typeof nombre === "string"),
      truncada: datos.truncada === true,
      disponible: datos.disponible === true,
    };
  },
};

export type Api = typeof api;
