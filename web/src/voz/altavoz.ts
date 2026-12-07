import { MAXIMO_VOZ } from "../protocolo";

export interface OyentesDeAltavoz {
  alSonar: (id: string) => void;
  alAcabar: (id: string, sonado: boolean) => void;
}

export interface Altavoz {
  desbloquear: () => void;
  empezar: (id: string) => void;
  agregar: (trozo: ArrayBuffer) => void;
  terminar: (id: string, bytes: number) => void;
  callar: () => void;
}

export interface OpcionesDeAltavoz {
  Contexto?: typeof AudioContext | null;
}

interface VozEnCurso {
  id: string;
  trozos: Uint8Array[];
  bytes: number;
  descartada: boolean;
}

const FRECUENCIA_DEL_SILENCIO = 22050;

function contextoDelNavegador(): typeof AudioContext | null {
  return typeof AudioContext === "function" ? AudioContext : null;
}

function juntar(trozos: Uint8Array[], bytes: number): ArrayBuffer {
  const junto = new Uint8Array(bytes);
  let desde = 0;
  for (const trozo of trozos) {
    junto.set(trozo, desde);
    desde += trozo.byteLength;
  }
  return junto.buffer;
}

export function crearAltavoz(oyentes: OyentesDeAltavoz, opciones: OpcionesDeAltavoz = {}): Altavoz {
  const Contexto = opciones.Contexto === undefined ? contextoDelNavegador() : opciones.Contexto;
  let contexto: AudioContext | null = null;
  let enCurso: VozEnCurso | null = null;
  let fuente: AudioBufferSourceNode | null = null;
  let generacion = 0;

  function parar(): void {
    const actual = fuente;
    fuente = null;
    if (actual === null) return;
    actual.onended = null;
    try {
      actual.stop();
    } catch {
      return;
    }
  }

  function callar(): void {
    generacion += 1;
    enCurso = null;
    parar();
  }

  function reproducir(id: string, datos: ArrayBuffer, propia: number): void {
    const abierto = contexto;
    if (abierto === null) {
      oyentes.alAcabar(id, false);
      return;
    }
    abierto.decodeAudioData(datos).then(
      (audio) => {
        if (propia !== generacion) return;
        const nueva = abierto.createBufferSource();
        nueva.buffer = audio;
        nueva.connect(abierto.destination);
        nueva.onended = () => {
          if (fuente !== nueva) return;
          fuente = null;
          oyentes.alAcabar(id, true);
        };
        fuente = nueva;
        nueva.start(0);
        oyentes.alSonar(id);
      },
      () => {
        if (propia === generacion) oyentes.alAcabar(id, false);
      },
    );
  }

  return {
    desbloquear() {
      if (Contexto === null) return;
      try {
        contexto ??= new Contexto();
        void contexto.resume().catch(() => undefined);
        const silencio = contexto.createBufferSource();
        silencio.buffer = contexto.createBuffer(1, 1, FRECUENCIA_DEL_SILENCIO);
        silencio.connect(contexto.destination);
        silencio.start(0);
      } catch {
        return;
      }
    },
    empezar(id) {
      callar();
      enCurso = { id, trozos: [], bytes: 0, descartada: false };
    },
    agregar(trozo) {
      if (enCurso === null || enCurso.descartada) return;
      enCurso.bytes += trozo.byteLength;
      if (enCurso.bytes > MAXIMO_VOZ) {
        enCurso.descartada = true;
        enCurso.trozos = [];
        return;
      }
      enCurso.trozos.push(new Uint8Array(trozo.slice(0)));
    },
    terminar(id, anunciados) {
      const voz = enCurso;
      if (voz === null || voz.id !== id) return;
      enCurso = null;
      if (voz.descartada || voz.bytes === 0 || voz.bytes !== anunciados) {
        oyentes.alAcabar(id, false);
        return;
      }
      reproducir(id, juntar(voz.trozos, voz.bytes), generacion);
    },
    callar,
  };
}
