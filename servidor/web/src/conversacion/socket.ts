import type { FastifyReply, FastifyRequest } from "fastify";
import type { RawData, WebSocket } from "ws";
import type { Dispositivo } from "../acceso/almacen.js";
import type { Guardia } from "../acceso/guardia.js";
import type { Aplicacion } from "../aplicacion.js";
import type { Catalogo } from "../catalogo.js";
import { responderError } from "../errores.js";
import { CIERRES, LIMITES, MENSAJES_DE_ERROR, analizarMensajeCliente } from "../protocolo.js";
import type { CodigoDeErrorDeTurno, MensajeCliente, MensajeServidor } from "../protocolo.js";
import type { Conexion, RegistroDeConexiones } from "./conexiones.js";
import { Turno } from "./turno.js";
import type { ManejadorDeTurno } from "./turno.js";

export type LimitesDeConversacion = { [clave in keyof typeof LIMITES]: number } & {
  margenMs: number;
  trozosPorTurno: number;
  mensajesEnCola: number;
  erroresSeguidos: number;
  pensarMs: number;
  salidaMaxima: number;
};

export const LIMITES_POR_DEFECTO: LimitesDeConversacion = {
  ...LIMITES,
  margenMs: 5_000,
  trozosPorTurno: 4_096,
  mensajesEnCola: 64,
  erroresSeguidos: 20,
  pensarMs: 180_000,
  salidaMaxima: 256 * 1024,
};

export interface OpcionesDeConversacion {
  guardia: Guardia;
  catalogo: Catalogo;
  conexiones: RegistroDeConexiones;
  manejador: ManejadorDeTurno;
  ahora: () => number;
  limites: LimitesDeConversacion;
}

const INCUMPLE_LAS_NORMAS = 1008;
const DEMASIADOS_DATOS = 1009;
const FALLO_INTERNO = 1011;
const ERRORES_DEL_CLIENTE: ReadonlySet<CodigoDeErrorDeTurno> = new Set(["mensaje-invalido", "sin-turno"]);

function comoBuffer(datos: RawData): Buffer {
  if (Buffer.isBuffer(datos)) return datos;
  if (Array.isArray(datos)) return Buffer.concat(datos);
  return Buffer.from(datos);
}

function atenderSocket(socket: WebSocket, dispositivo: Dispositivo, token: string, opciones: OpcionesDeConversacion): void {
  const { limites, ahora } = opciones;
  const conexion: Conexion = { cerrar: (codigo) => socket.close(codigo) };
  let turno: Turno | null = null;
  let descartado: string | null = null;
  let pensando = false;
  let vivo = true;
  let pendientes = 0;
  let enCola = 0;
  let erroresSeguidos = 0;
  let enCurso: AbortController | null = null;
  let plazo: NodeJS.Timeout | undefined;
  let cola: Promise<void> = Promise.resolve();
  let silencio: NodeJS.Timeout | undefined;
  let duracion: NodeJS.Timeout | undefined;

  if (!opciones.conexiones.agregar(dispositivo.id, conexion)) {
    socket.close(INCUMPLE_LAS_NORMAS);
    return;
  }

  const abierto = (): boolean => socket.readyState === socket.OPEN;
  const enviar = (mensaje: MensajeServidor): void => {
    if (!abierto()) return;
    if (socket.bufferedAmount > limites.salidaMaxima) {
      socket.terminate();
      return;
    }
    socket.send(JSON.stringify(mensaje));
  };
  const fallar = (id: string | null, codigo: CodigoDeErrorDeTurno): void => {
    if (ERRORES_DEL_CLIENTE.has(codigo)) {
      erroresSeguidos += 1;
      if (erroresSeguidos >= limites.erroresSeguidos) {
        socket.close(INCUMPLE_LAS_NORMAS);
        return;
      }
    }
    enviar({ tipo: "error", id, codigo, mensaje: MENSAJES_DE_ERROR[codigo] });
  };
  const soltarTurno = (): void => {
    clearTimeout(silencio);
    clearTimeout(duracion);
    turno = null;
  };
  const descartar = (id: string, codigo: CodigoDeErrorDeTurno): void => {
    if (turno?.id !== id) return;
    soltarTurno();
    descartado = id;
    fallar(id, codigo);
  };
  const vigilarSilencio = (id: string): void => {
    clearTimeout(silencio);
    silencio = setTimeout(() => descartar(id, "silencio"), limites.silencioMs);
  };

  async function sesionVigente(usar: boolean): Promise<boolean> {
    let validacion;
    try {
      validacion = await opciones.guardia.validarSesion(token, usar);
    } catch {
      socket.close(FALLO_INTERNO);
      return false;
    }
    if (validacion.estado === "valido") return abierto();
    socket.close(validacion.estado === "caducado" ? CIERRES.caducado : CIERRES.revocado);
    return false;
  }

  async function empezar(mensaje: Extract<MensajeCliente, { tipo: "inicio" }>): Promise<void> {
    if (turno !== null || pensando) {
      fallar(mensaje.id, "turno-abierto");
      return;
    }
    if (!opciones.conexiones.permitirTurno(dispositivo.id, ahora())) {
      fallar(mensaje.id, "demasiados-turnos");
      return;
    }
    let existe: boolean;
    try {
      existe = await opciones.catalogo.existe(mensaje.proyecto);
    } catch {
      fallar(mensaje.id, "interno");
      return;
    }
    if (!abierto()) return;
    if (!existe) {
      descartado = mensaje.id;
      fallar(mensaje.id, "proyecto-desconocido");
      return;
    }
    const id = mensaje.id;
    descartado = null;
    turno = new Turno(
      { id, proyecto: mensaje.proyecto, formato: mensaje.formato, dispositivo: dispositivo.id },
      ahora(),
      limites.bytesPorTurno,
      limites.trozosPorTurno,
    );
    duracion = setTimeout(() => descartar(id, "demasiado-largo"), limites.duracionMs + limites.margenMs);
    vigilarSilencio(id);
    enviar({ tipo: "estado", id, estado: "recibiendo" });
  }

  function recibirAudio(trozo: Buffer): void {
    if (trozo.length === 0) return;
    if (turno === null) {
      if (descartado === null) fallar(null, "sin-turno");
      return;
    }
    if (!turno.agregar(trozo)) {
      descartar(turno.id, "demasiado-grande");
      return;
    }
    vigilarSilencio(turno.id);
  }

  function terminar(id: string): void {
    if (turno === null || turno.id !== id) {
      if (id === descartado) descartado = null;
      else fallar(id, "sin-turno");
      return;
    }
    const completo = turno.completar(ahora());
    soltarTurno();
    pensando = true;
    const control = new AbortController();
    enCurso = control;
    enviar({ tipo: "estado", id, estado: "pensando" });
    const acabar = (): boolean => {
      if (enCurso !== control) return false;
      clearTimeout(plazo);
      enCurso = null;
      pensando = false;
      return true;
    };
    plazo = setTimeout(() => {
      if (!acabar()) return;
      control.abort();
      fallar(id, "sin-respuesta");
    }, limites.pensarMs);
    Promise.resolve()
      .then(() => opciones.manejador(completo, control.signal))
      .then(
        (texto) => {
          if (acabar()) enviar({ tipo: "respuesta", id, texto });
        },
        () => {
          if (acabar()) fallar(id, "interno");
        },
      );
  }

  function cancelar(id: string): void {
    if (turno?.id === id) soltarTurno();
    if (descartado === id) descartado = null;
  }

  async function procesar(datos: Buffer, esBinario: boolean): Promise<void> {
    if (!abierto() || !(await sesionVigente(true))) return;
    if (esBinario) {
      recibirAudio(datos);
      return;
    }
    const mensaje = analizarMensajeCliente(datos.toString("utf8"));
    if (mensaje === null) {
      fallar(null, "mensaje-invalido");
      return;
    }
    erroresSeguidos = 0;
    if (mensaje.tipo === "inicio") await empezar(mensaje);
    else if (mensaje.tipo === "fin") terminar(mensaje.id);
    else cancelar(mensaje.id);
  }

  const latido = setInterval(() => {
    sesionVigente(false).then(
      (vigente) => {
        if (!vigente) return;
        if (!vivo) {
          socket.terminate();
          return;
        }
        vivo = false;
        socket.ping();
      },
      () => socket.terminate(),
    );
  }, limites.pingMs);

  socket.on("error", () => undefined);

  socket.on("pong", () => {
    vivo = true;
  });

  socket.on("message", (crudo: RawData, esBinario: boolean) => {
    const datos = comoBuffer(crudo);
    pendientes += datos.length;
    enCola += 1;
    if (pendientes > limites.bytesPorTurno + limites.trama) {
      socket.close(DEMASIADOS_DATOS);
      return;
    }
    if (enCola > limites.mensajesEnCola) {
      socket.close(INCUMPLE_LAS_NORMAS);
      return;
    }
    cola = cola
      .then(() => procesar(datos, esBinario))
      .catch(() => fallar(null, "interno"))
      .finally(() => {
        pendientes -= datos.length;
        enCola -= 1;
      });
  });

  socket.on("close", () => {
    clearInterval(latido);
    soltarTurno();
    clearTimeout(plazo);
    enCurso?.abort();
    enCurso = null;
    opciones.conexiones.quitar(dispositivo.id, conexion);
  });
}

export function registrarConversacion(aplicacion: Aplicacion, opciones: OpcionesDeConversacion): void {
  async function comprobarHueco(peticion: FastifyRequest, respuesta: FastifyReply): Promise<FastifyReply | undefined> {
    const dispositivo = peticion.dispositivo;
    if (dispositivo === null) return responderError(respuesta, "sesion");
    if (opciones.conexiones.cuantas(dispositivo.id) >= opciones.limites.socketsPorDispositivo) {
      return responderError(respuesta, "demasiadas-conexiones");
    }
    return undefined;
  }

  aplicacion.get("/ws", { websocket: true, onRequest: [opciones.guardia.exigirSesion, comprobarHueco] }, (socket, peticion) => {
    atenderSocket(socket, peticion.dispositivo as Dispositivo, peticion.tokenDeSesion ?? "", opciones);
  });
}
