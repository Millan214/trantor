import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import { quitarInvisibles } from "../protocolo";
import type { MensajeServidor } from "../protocolo";
import { crearAltavoz } from "./altavoz";
import type { Altavoz, OyentesDeAltavoz } from "./altavoz";
import { crearConexion } from "./conexion";
import type { Conexion, MotivoDeCierre, OyentesDeConexion } from "./conexion";
import { ErrorDeMicrofono, MENSAJES_DE_MICROFONO, abrirMicrofono } from "./grabadora";
import type { Microfono, MotivoDeFin } from "./grabadora";
import { ESTADO_INICIAL, transicion } from "./maquina";
import type { EstadoDeVoz } from "./maquina";

export interface DependenciasDeVoz {
  abrirMicrofono: () => Promise<Microfono>;
  crearConexion: (oyentes: OyentesDeConexion) => Conexion;
  nuevoId: () => string;
  crearAltavoz: (oyentes: OyentesDeAltavoz) => Altavoz;
}

export interface OpcionesDeVoz {
  proyecto: string | null;
  alSalir: (motivo: "revocado" | "caducado") => void;
  comprobarSesion: () => Promise<void>;
  alProyectoDesconocido: () => void;
  dependencias?: DependenciasDeVoz | undefined;
}

export interface Voz {
  estado: EstadoDeVoz;
  stream: MediaStream | null;
  pulsar: () => void;
  enviarTexto: (texto: string) => Promise<boolean>;
  alternarEscritura: () => void;
}

const DEPENDENCIAS: DependenciasDeVoz = {
  abrirMicrofono: () => abrirMicrofono(),
  crearConexion: (oyentes) => crearConexion(oyentes),
  nuevoId: () => crypto.randomUUID(),
  crearAltavoz: (oyentes) => crearAltavoz(oyentes),
};

const SIN_CONEXION = "No hay conexión con el servidor.";
const GRABACION_FALLIDA = "La grabación ha fallado.";
const SEGUNDO_PLANO = "He parado la grabación porque la app ha pasado a segundo plano.";
const SALTOS = /\r\n?/g;
const CONTROL_SALVO_SALTO = /[\u0000-\u0009\u000b-\u001f\u007f-\u009f]/g;

export function prepararTexto(texto: string): string {
  return quitarInvisibles(texto).replace(SALTOS, "\n").replace(CONTROL_SALVO_SALTO, " ").trim();
}

export function useVoz(opciones: OpcionesDeVoz): Voz {
  const [estado, despachar] = useReducer(transicion, ESTADO_INICIAL);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const dependencias = useRef(opciones.dependencias ?? DEPENDENCIAS).current;
  const ultimas = useRef(opciones);
  const actual = useRef(estado);
  const conexion = useRef<Conexion | null>(null);
  const microfono = useRef<Microfono | null>(null);
  const turno = useRef<string | null>(null);
  const montado = useRef(true);
  const altavoz = useRef<Altavoz | null>(null);
  const vozEsperada = useRef<string | null>(null);

  useEffect(() => {
    ultimas.current = opciones;
    actual.current = estado;
  });

  const soltar = useCallback((): { id: string | null; anterior: Microfono | null } => {
    const id = turno.current;
    const anterior = microfono.current;
    turno.current = null;
    microfono.current = null;
    if (montado.current) setStream(null);
    return { id, anterior };
  }, []);

  const cancelar = useCallback((): void => {
    const { id, anterior } = soltar();
    anterior?.parar();
    if (id !== null) conexion.current?.enviar({ tipo: "cancelar", id });
  }, [soltar]);

  const obtenerAltavoz = useCallback((): Altavoz => {
    altavoz.current ??= dependencias.crearAltavoz({
      alSonar: (id) => despachar({ tipo: "voz-suena", turno: id }),
      alAcabar: (id, sonado) => despachar({ tipo: "voz-acabada", turno: id, sonado }),
    });
    return altavoz.current;
  }, [dependencias]);

  const prepararVoz = useCallback((): void => {
    vozEsperada.current = null;
    const propio = obtenerAltavoz();
    propio.desbloquear();
    propio.callar();
  }, [obtenerAltavoz]);

  const atenderVoz = useCallback(
    (mensaje: Extract<MensajeServidor, { tipo: "voz" | "voz-fin" | "voz-no" }>): void => {
      if (mensaje.id !== vozEsperada.current) return;
      if (mensaje.tipo === "voz") {
        obtenerAltavoz().empezar(mensaje.id);
        despachar({ tipo: "voz-preparada", turno: mensaje.id });
        return;
      }
      if (mensaje.tipo === "voz-fin") {
        obtenerAltavoz().terminar(mensaje.id, mensaje.bytes);
        return;
      }
      vozEsperada.current = null;
      altavoz.current?.callar();
      despachar({ tipo: "voz-no", turno: mensaje.id, motivo: mensaje.motivo });
    },
    [obtenerAltavoz],
  );

  const alAudio = useCallback((trozo: ArrayBuffer): void => {
    altavoz.current?.agregar(trozo);
  }, []);

  const alMensaje = useCallback(
    (mensaje: MensajeServidor): void => {
      if (mensaje.tipo === "voz" || mensaje.tipo === "voz-fin" || mensaje.tipo === "voz-no") {
        atenderVoz(mensaje);
        return;
      }
      if (mensaje.tipo === "estado") {
        if (mensaje.estado === "pensando") despachar({ tipo: "pensando", turno: mensaje.id });
        if (mensaje.estado === "transcribiendo") despachar({ tipo: "transcribiendo", turno: mensaje.id });
        return;
      }
      if (mensaje.tipo === "transcripcion") {
        despachar({ tipo: "transcripcion", turno: mensaje.id, texto: mensaje.texto });
        return;
      }
      if (mensaje.tipo === "respuesta") {
        vozEsperada.current = mensaje.id;
        despachar({ tipo: "respuesta", turno: mensaje.id, texto: mensaje.texto });
        return;
      }
      if (mensaje.id !== null && mensaje.id === turno.current) cancelar();
      if (mensaje.codigo === "proyecto-desconocido") ultimas.current.alProyectoDesconocido();
      despachar({ tipo: "error-de-turno", turno: mensaje.id, codigo: mensaje.codigo, mensaje: mensaje.mensaje });
    },
    [cancelar, atenderVoz],
  );

  const alCerrar = useCallback(
    (motivo: MotivoDeCierre): void => {
      soltar().anterior?.parar();
      conexion.current = null;
      if (motivo === "perdida") {
        despachar({ tipo: "conexion-perdida" });
        return;
      }
      ultimas.current.alSalir(motivo);
    },
    [soltar],
  );

  useEffect(() => {
    montado.current = true;
    return () => {
      montado.current = false;
      const { anterior } = soltar();
      anterior?.parar();
      conexion.current?.cerrar();
      conexion.current = null;
      vozEsperada.current = null;
      altavoz.current?.callar();
    };
  }, [soltar]);

  const asegurarConexion = useCallback(async (): Promise<Conexion> => {
    conexion.current ??= dependencias.crearConexion({ alMensaje, alCerrar, alAudio });
    const abierta = conexion.current;
    try {
      await abierta.abrir();
    } catch (error) {
      if (conexion.current === abierta) conexion.current = null;
      throw error;
    }
    return abierta;
  }, [dependencias, alMensaje, alCerrar, alAudio]);

  const terminarTurno = useCallback(
    (id: string, motivo: MotivoDeFin): void => {
      if (turno.current !== id) return;
      if (motivo === "fallo") {
        cancelar();
        despachar({ tipo: "fallo", mensaje: GRABACION_FALLIDA });
        return;
      }
      soltar();
      conexion.current?.enviar({ tipo: "fin", id });
      despachar({ tipo: "grabacion-terminada" });
    },
    [cancelar, soltar],
  );

  const empezar = useCallback(async (): Promise<void> => {
    despachar({ tipo: "pulsar" });
    let socket: Conexion;
    try {
      socket = await asegurarConexion();
    } catch {
      if (!montado.current) return;
      despachar({ tipo: "fallo", mensaje: SIN_CONEXION });
      void ultimas.current.comprobarSesion();
      return;
    }
    if (!montado.current) {
      socket.cerrar();
      return;
    }
    let abierto: Microfono;
    try {
      abierto = await dependencias.abrirMicrofono();
    } catch (error) {
      if (!montado.current) {
        socket.cerrar();
        return;
      }
      despachar({ tipo: "fallo", mensaje: error instanceof ErrorDeMicrofono ? error.message : MENSAJES_DE_MICROFONO.otro });
      return;
    }
    if (!montado.current) {
      abierto.parar();
      socket.cerrar();
      return;
    }
    const id = dependencias.nuevoId();
    if (!socket.enviar({ tipo: "inicio", id, proyecto: ultimas.current.proyecto, formato: abierto.formato })) {
      abierto.parar();
      despachar({ tipo: "fallo", mensaje: SIN_CONEXION });
      return;
    }
    turno.current = id;
    microfono.current = abierto;
    setStream(abierto.stream);
    despachar({ tipo: "microfono-listo", turno: id });
    abierto.grabar({
      alTrozo: (trozo) => {
        if (turno.current === id) conexion.current?.enviarAudio(trozo);
      },
      alTerminar: (motivo) => terminarTurno(id, motivo),
    });
  }, [dependencias, asegurarConexion, terminarTurno]);

  useEffect(() => {
    const alCambiarVisibilidad = (): void => {
      if (document.visibilityState !== "hidden" || turno.current === null) return;
      cancelar();
      despachar({ tipo: "fallo", mensaje: SEGUNDO_PLANO });
    };
    document.addEventListener("visibilitychange", alCambiarVisibilidad);
    return () => document.removeEventListener("visibilitychange", alCambiarVisibilidad);
  }, [cancelar]);

  const pulsar = useCallback((): void => {
    const fase = actual.current.fase;
    if (fase === "escuchando" || fase === "reposo" || fase === "error") prepararVoz();
    if (fase === "escuchando") {
      despachar({ tipo: "pulsar" });
      microfono.current?.parar();
      return;
    }
    if (fase !== "reposo" && fase !== "error") return;
    actual.current = { ...actual.current, fase: "pidiendo-permiso" };
    void empezar();
  }, [empezar, prepararVoz]);

  const enviarTexto = useCallback(
    async (crudo: string): Promise<boolean> => {
      const texto = prepararTexto(crudo);
      const fase = actual.current.fase;
      if (texto === "" || (fase !== "reposo" && fase !== "error")) return false;
      prepararVoz();
      const id = dependencias.nuevoId();
      actual.current = { ...actual.current, fase: "pensando" };
      despachar({ tipo: "texto-enviado", turno: id });
      let socket: Conexion;
      try {
        socket = await asegurarConexion();
      } catch {
        if (!montado.current) return false;
        despachar({ tipo: "fallo", mensaje: SIN_CONEXION });
        void ultimas.current.comprobarSesion();
        return false;
      }
      if (!montado.current) return false;
      if (!socket.enviar({ tipo: "texto", id, proyecto: ultimas.current.proyecto, texto })) {
        despachar({ tipo: "fallo", mensaje: SIN_CONEXION });
        return false;
      }
      return true;
    },
    [dependencias, asegurarConexion, prepararVoz],
  );

  const alternarEscritura = useCallback((): void => despachar({ tipo: "alternar-escritura" }), []);

  return { estado, stream, pulsar, enviarTexto, alternarEscritura };
}
