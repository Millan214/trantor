import type { FastifyReply, FastifyRequest } from "fastify";
import type { RawData, WebSocket } from "ws";
import type { Dispositivo } from "../acceso/almacen.js";
import type { Guardia } from "../acceso/guardia.js";
import type { Aplicacion } from "../aplicacion.js";
import type { Catalogo } from "../catalogo.js";
import { responderError } from "../errores.js";
import { CIERRES, FORMATO_DE_VOZ, LIMITES, MAXIMO_ARCHIVOS_GUARDADOS, MENSAJES_DE_ERROR, TRAMA_DE_VOZ, analizarMensajeCliente, largoParaVoz, prepararTextoParaVoz } from "../protocolo.js";
import type { CodigoDeErrorDeTurno, MensajeCliente, MensajeServidor, MotivoSinVoz, PreferenciaDeVoz } from "../protocolo.js";
import type { Conexion, RegistroDeConexiones } from "./conexiones.js";
import { ErrorDeTurno, Turno } from "./turno.js";
import type { ManejadorDeTurno, PeticionDeTurno, RespuestaDelTurno } from "./turno.js";
import type { Reserva } from "../voz/cupo.js";
import type { MotivoDeRechazo, MotivoSinHablar, RegistroDeVoz, UsoDeSintesis, UsoDeVoz } from "../voz/registro-voz.js";
import { ErrorDeSintesis } from "../voz/sintetizador.js";
import type { Sintetizador } from "../voz/sintetizador.js";
import type { EstadoDeCreditos } from "../voz/vigia.js";
import { ErrorDeTranscripcion } from "../voz/transcriptor.js";
import type { Transcriptor } from "../voz/transcriptor.js";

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

export interface Cupo {
  reservar(segundos: number, ahora: number): Promise<Reserva>;
  hoy(ahora: number): number;
}

export interface Transcripcion {
  transcriptor: Transcriptor;
  cupo: Cupo;
}

export interface Vigia {
  estado(): EstadoDeCreditos;
  marcarAgotado(): void;
}

export interface Sintesis {
  sintetizador: Sintetizador;
  cupo: Cupo;
  vigia: Vigia;
}

export interface OpcionesDeConversacion {
  guardia: Guardia;
  catalogo: Catalogo;
  conexiones: RegistroDeConexiones;
  manejador: ManejadorDeTurno;
  transcripcion: Transcripcion | null;
  sintesis: Sintesis | null;
  registroDeVoz: RegistroDeVoz;
  ahora: () => number;
  limites: LimitesDeConversacion;
}

const INCUMPLE_LAS_NORMAS = 1008;
const DEMASIADOS_DATOS = 1009;
const FALLO_INTERNO = 1011;
const ERRORES_DEL_CLIENTE: ReadonlySet<CodigoDeErrorDeTurno> = new Set(["mensaje-invalido", "sin-turno"]);
const MINIMO_DE_VOZ_MS = 500;
const BYTES_POR_SEGUNDO_MINIMOS = 16_000 / 8;
const VOZ_POR_DEFECTO: PreferenciaDeVoz = "elevenlabs";

type ObtenerTexto = (señal: AbortSignal, vigente: () => boolean) => Promise<string>;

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
  let ocupado = false;
  let vivo = true;
  let pendientes = 0;
  let enCola = 0;
  let erroresSeguidos = 0;
  let enCurso: AbortController | null = null;
  let plazo: NodeJS.Timeout | undefined;
  let cola: Promise<void> = Promise.resolve();
  let silencio: NodeJS.Timeout | undefined;
  let duracion: NodeJS.Timeout | undefined;
  let voz: AbortController | null = null;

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
  const enviarAudio = (trozo: Uint8Array): Promise<void> =>
    new Promise((resolver) => {
      if (!abierto()) {
        resolver();
        return;
      }
      if (socket.bufferedAmount > limites.salidaMaxima) {
        socket.terminate();
        resolver();
        return;
      }
      socket.send(trozo, { binary: true }, () => resolver());
    });
  const callar = (): void => {
    voz?.abort();
    voz = null;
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

  async function admitirTurno(id: string, proyecto: string | null, descartarSiFalta: boolean): Promise<boolean> {
    if (turno !== null || ocupado) {
      fallar(id, "turno-abierto");
      return false;
    }
    if (!opciones.conexiones.permitirTurno(dispositivo.id, ahora())) {
      fallar(id, "demasiados-turnos");
      return false;
    }
    let existe: boolean;
    try {
      existe = await opciones.catalogo.existe(proyecto);
    } catch {
      fallar(id, "interno");
      return false;
    }
    if (!abierto()) return false;
    if (!existe) {
      if (descartarSiFalta) descartado = id;
      fallar(id, "proyecto-desconocido");
      return false;
    }
    return true;
  }

  async function empezar(mensaje: Extract<MensajeCliente, { tipo: "inicio" }>): Promise<void> {
    if (!(await admitirTurno(mensaje.id, mensaje.proyecto, true))) return;
    const id = mensaje.id;
    descartado = null;
    turno = new Turno(
      { id, proyecto: mensaje.proyecto, formato: mensaje.formato, dispositivo: dispositivo.id, voz: mensaje.voz ?? VOZ_POR_DEFECTO },
      ahora(),
      limites.bytesPorTurno,
      limites.trozosPorTurno,
    );
    duracion = setTimeout(() => descartar(id, "demasiado-largo"), limites.duracionMs + limites.margenMs);
    vigilarSilencio(id);
    enviar({ tipo: "estado", id, estado: "recibiendo" });
  }

  async function recibirTexto(mensaje: Extract<MensajeCliente, { tipo: "texto" }>): Promise<void> {
    if (!(await admitirTurno(mensaje.id, mensaje.proyecto, false))) return;
    responder({ id: mensaje.id, proyecto: mensaje.proyecto, origen: "texto" }, mensaje.voz ?? VOZ_POR_DEFECTO, async () => mensaje.texto);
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

  function responder(datos: Pick<PeticionDeTurno, "id" | "proyecto" | "origen">, preferencia: PreferenciaDeVoz, obtenerTexto: ObtenerTexto): void {
    const { id } = datos;
    ocupado = true;
    const control = new AbortController();
    enCurso = control;
    const vigente = (): boolean => enCurso === control;
    const acabar = (): boolean => {
      if (!vigente()) return false;
      clearTimeout(plazo);
      enCurso = null;
      ocupado = false;
      return true;
    };
    plazo = setTimeout(() => {
      if (!acabar()) return;
      control.abort();
      fallar(id, "sin-respuesta");
    }, limites.pensarMs);
    Promise.resolve()
      .then(() => obtenerTexto(control.signal, vigente))
      .then((texto) => {
        if (!vigente()) return null;
        enviar({ tipo: "estado", id, estado: "pensando" });
        return opciones.manejador({ ...datos, dispositivo: dispositivo.id, texto }, control.signal);
      })
      .then(
        (respuesta: RespuestaDelTurno | null) => {
          if (respuesta === null || !acabar()) return;
          const { texto, archivos, aviso } = respuesta;
          if (archivos.length > 0 || aviso !== null) enviar({ tipo: "boveda", id, archivos: archivos.slice(0, MAXIMO_ARCHIVOS_GUARDADOS), aviso });
          enviar({ tipo: "respuesta", id, texto });
          hablar(id, texto, preferencia);
        },
        (error: unknown) => {
          if (acabar()) fallar(id, error instanceof ErrorDeTurno ? error.codigo : "interno");
        },
      );
  }

  function hablar(id: string, respuesta: string, preferencia: PreferenciaDeVoz): void {
    const sintesis = opciones.sintesis;
    if (preferencia !== "elevenlabs") {
      const texto = prepararTextoParaVoz(respuesta);
      if (texto === "") return;
      opciones.registroDeVoz({
        evento: "sin-hablar",
        motivo: "preferencia",
        dispositivo: dispositivo.id,
        caracteres: largoParaVoz(texto),
        creditos: null,
        bytes: 0,
        ms: 0,
        hoy: sintesis?.cupo.hoy(ahora()) ?? 0,
      });
      return;
    }
    if (sintesis === null) {
      enviar({ tipo: "voz-no", id, motivo: "sin-sintetizador" });
      return;
    }
    const texto = prepararTextoParaVoz(respuesta);
    if (texto === "") return;
    callar();
    const control = new AbortController();
    voz = control;
    void decir(id, texto, sintesis, control)
      .catch(() => undefined)
      .finally(() => {
        if (voz === control) voz = null;
      });
  }

  async function decir(id: string, texto: string, sintesis: Sintesis, control: AbortController): Promise<void> {
    const señal = control.signal;
    const caracteres = largoParaVoz(texto);
    const inicio = performance.now();
    let bytes = 0;
    let creditos: number | null = null;
    const registrar = (evento: UsoDeSintesis["evento"], motivo: MotivoSinHablar | null): void => {
      const ms = Math.round(performance.now() - inicio);
      opciones.registroDeVoz({ evento, motivo, dispositivo: dispositivo.id, caracteres, creditos, bytes, ms, hoy: sintesis.cupo.hoy(ahora()) });
    };
    const negar = (motivo: MotivoSinHablar, aviso: MotivoSinVoz): void => {
      if (señal.aborted) {
        registrar("sin-hablar", "cancelada");
        return;
      }
      registrar("sin-hablar", motivo);
      enviar({ tipo: "voz-no", id, motivo: aviso });
    };
    if (sintesis.vigia.estado() === "agotado") {
      negar("creditos-agotados", "sin-creditos");
      return;
    }
    let reserva;
    try {
      reserva = await sintesis.cupo.reservar(caracteres, ahora());
    } catch {
      negar("interno", "fallida");
      return;
    }
    if (reserva !== "ok") {
      negar(reserva, "tope-diario");
      return;
    }
    if (señal.aborted) {
      registrar("sin-hablar", "cancelada");
      return;
    }
    const audio = sintesis.sintetizador.sintetizar(texto, señal);
    try {
      for await (const trozo of audio) {
        if (señal.aborted) break;
        if (bytes === 0) enviar({ tipo: "voz", id, formato: FORMATO_DE_VOZ });
        for (let desde = 0; desde < trozo.byteLength && !señal.aborted; desde += TRAMA_DE_VOZ) {
          await enviarAudio(trozo.subarray(desde, desde + TRAMA_DE_VOZ));
        }
        bytes += trozo.byteLength;
      }
    } catch (error) {
      creditos = audio.creditos;
      if (error instanceof ErrorDeSintesis) {
        if (error.fallo === "sin-creditos" && !señal.aborted) sintesis.vigia.marcarAgotado();
        negar(error.fallo, error.fallo === "sin-creditos" ? "sin-creditos" : "fallida");
        return;
      }
      negar("interno", "fallida");
      return;
    }
    creditos = audio.creditos;
    if (señal.aborted) {
      registrar("sin-hablar", "cancelada");
      return;
    }
    if (bytes === 0) {
      negar("respuesta", "fallida");
      return;
    }
    registrar("hablada", null);
    enviar({ tipo: "voz-fin", id, bytes });
  }

  function terminar(id: string): void {
    if (turno === null || turno.id !== id) {
      if (id === descartado) descartado = null;
      else fallar(id, "sin-turno");
      return;
    }
    const completo = turno.completar(ahora());
    soltarTurno();
    const transcripcion = opciones.transcripcion;
    const segundos = Math.max(Math.ceil(completo.duracionMs / 1000), Math.ceil(completo.audio.length / BYTES_POR_SEGUNDO_MINIMOS));
    const registrar = (evento: UsoDeVoz["evento"], motivo: MotivoDeRechazo | null, ms = 0): void => {
      opciones.registroDeVoz({ evento, motivo, dispositivo: dispositivo.id, segundos, ms, hoy: transcripcion?.cupo.hoy(ahora()) ?? 0 });
    };
    const rechazar = (motivo: MotivoDeRechazo, codigo: CodigoDeErrorDeTurno): void => {
      registrar("rechazada", motivo);
      fallar(id, codigo);
    };
    if (completo.duracionMs < MINIMO_DE_VOZ_MS || completo.audio.length === 0) {
      rechazar("sin-voz", "sin-voz");
      return;
    }
    if (transcripcion === null) {
      rechazar("sin-transcriptor", "sin-transcriptor");
      return;
    }
    responder({ id, proyecto: completo.proyecto, origen: "voz" }, completo.voz, async (señal, vigente) => {
      if (señal.aborted) {
        registrar("rechazada", "cancelada");
        throw new ErrorDeTurno("interno");
      }
      const reserva = await transcripcion.cupo.reservar(segundos, ahora());
      if (reserva !== "ok") {
        registrar("rechazada", reserva);
        throw new ErrorDeTurno("tope-diario");
      }
      if (vigente()) enviar({ tipo: "estado", id, estado: "transcribiendo" });
      const inicio = performance.now();
      const transcurrido = (): number => Math.round(performance.now() - inicio);
      let texto: string;
      try {
        texto = await transcripcion.transcriptor.transcribir(completo.audio, completo.formato, señal);
      } catch (error) {
        if (señal.aborted) registrar("rechazada", "cancelada", transcurrido());
        else if (error instanceof ErrorDeTranscripcion) registrar("rechazada", error.fallo, transcurrido());
        else registrar("rechazada", "interno", transcurrido());
        if (error instanceof ErrorDeTranscripcion) throw new ErrorDeTurno(error.fallo === "sin-creditos" ? "sin-creditos" : "transcripcion-fallida");
        throw error;
      }
      if (texto === "") {
        registrar("rechazada", "sin-voz", transcurrido());
        throw new ErrorDeTurno("sin-voz");
      }
      registrar("transcrita", null, transcurrido());
      if (vigente()) enviar({ tipo: "transcripcion", id, texto });
      return texto;
    });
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
    if (mensaje.tipo !== "fin") callar();
    if (mensaje.tipo === "inicio") await empezar(mensaje);
    else if (mensaje.tipo === "texto") await recibirTexto(mensaje);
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
    callar();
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
