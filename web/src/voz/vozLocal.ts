import { prepararTextoParaVoz } from "../protocolo";

export interface OyentesDeVozLocal {
  alSonar: (id: string) => void;
  alAcabar: (id: string, sonado: boolean) => void;
  alCambiarDisponible: (disponible: boolean) => void;
}

export interface VozLocal {
  disponible: () => boolean;
  desbloquear: () => void;
  decir: (id: string, texto: string) => boolean;
  callar: () => void;
  soltar: () => void;
}

export interface VozDelSistema {
  readonly lang: string;
  readonly localService: boolean;
  readonly name: string;
}

export interface EnunciadoLocal {
  texto: string;
  voz: VozDelSistema | null;
  volumen: number;
  alEmpezar?: () => void;
  alAcabar?: () => void;
  alFallar?: () => void;
}

export interface SistemaDeVoz {
  voces: () => readonly VozDelSistema[];
  hablar: (enunciado: EnunciadoLocal) => void;
  cancelar: () => void;
  alCambiarVoces: (oyente: () => void) => () => void;
}

export interface OpcionesDeVozLocal {
  sistema?: SistemaDeVoz | null;
}

const IDIOMA = "es-ES";
const MAXIMO_POR_FRASE = 200;
const FRASE = /[^.!?…]+(?:[.!?…]+|$)/gu;
const ANGULOS = /[<>]/gu;

function idioma(voz: VozDelSistema): string {
  return voz.lang.replace(/_/gu, "-").toLowerCase();
}

export function elegirVozEspanola(voces: readonly VozDelSistema[]): VozDelSistema | null {
  const propias = voces.filter((voz) => voz.localService);
  const deEspaña = propias.find((voz) => idioma(voz) === "es-es");
  if (deEspaña !== undefined) return deEspaña;
  return propias.find((voz) => idioma(voz) === "es" || idioma(voz).startsWith("es-")) ?? null;
}

function trocear(frase: string, maximo: number): string[] {
  const trozos: string[] = [];
  let actual = "";
  for (const palabra of frase.split(" ")) {
    let resto = palabra;
    while (resto.length > maximo) {
      if (actual !== "") trozos.push(actual);
      actual = "";
      trozos.push(resto.slice(0, maximo));
      resto = resto.slice(maximo);
    }
    if (resto === "") continue;
    const junto = actual === "" ? resto : `${actual} ${resto}`;
    if (junto.length <= maximo) {
      actual = junto;
      continue;
    }
    trozos.push(actual);
    actual = resto;
  }
  if (actual !== "") trozos.push(actual);
  return trozos;
}

export function partirEnFrases(texto: string, maximo = MAXIMO_POR_FRASE): string[] {
  const frases = (texto.match(FRASE) ?? []).map((frase) => frase.replace(/\s+/gu, " ").trim()).filter((frase) => frase !== "");
  return frases.flatMap((frase) => (frase.length <= maximo ? [frase] : trocear(frase, maximo)));
}

export function sistemaDelNavegador(): SistemaDeVoz | null {
  const sintesis = (globalThis as { speechSynthesis?: SpeechSynthesis }).speechSynthesis;
  const Enunciado = (globalThis as { SpeechSynthesisUtterance?: typeof SpeechSynthesisUtterance }).SpeechSynthesisUtterance;
  if (sintesis === undefined || sintesis === null || typeof Enunciado !== "function") return null;
  const enCurso = new Set<SpeechSynthesisUtterance>();
  return {
    voces: () => sintesis.getVoices(),
    hablar: (enunciado) => {
      const real = new Enunciado(enunciado.texto);
      real.lang = enunciado.voz?.lang ?? IDIOMA;
      real.voice = enunciado.voz as SpeechSynthesisVoice | null;
      real.volume = enunciado.volumen;
      real.onstart = () => enunciado.alEmpezar?.();
      real.onend = () => {
        enCurso.delete(real);
        enunciado.alAcabar?.();
      };
      real.onerror = () => {
        enCurso.delete(real);
        enunciado.alFallar?.();
      };
      enCurso.add(real);
      sintesis.speak(real);
    },
    cancelar: () => {
      enCurso.clear();
      sintesis.cancel();
    },
    alCambiarVoces: (oyente) => {
      sintesis.addEventListener("voiceschanged", oyente);
      return () => sintesis.removeEventListener("voiceschanged", oyente);
    },
  };
}

export function crearVozLocal(oyentes: OyentesDeVozLocal, opciones: OpcionesDeVozLocal = {}): VozLocal {
  const sistema = opciones.sistema === undefined ? sistemaDelNavegador() : opciones.sistema;
  let elegida: VozDelSistema | null = null;
  let generacion = 0;
  let desbloqueada = false;

  function buscarVoz(): void {
    if (sistema === null) return;
    let voces: readonly VozDelSistema[] = [];
    try {
      voces = sistema.voces();
    } catch {
      voces = [];
    }
    const antes = elegida !== null;
    elegida = elegirVozEspanola(voces);
    if (antes !== (elegida !== null)) oyentes.alCambiarDisponible(elegida !== null);
  }

  function cancelar(): void {
    try {
      sistema?.cancelar();
    } catch {
      return;
    }
  }

  function callar(): void {
    generacion += 1;
    cancelar();
  }

  buscarVoz();
  const dejarDeEscuchar = sistema?.alCambiarVoces(buscarVoz) ?? (() => undefined);

  return {
    disponible: () => elegida !== null,
    desbloquear() {
      const voz = elegida;
      if (sistema === null || voz === null || desbloqueada) return;
      desbloqueada = true;
      try {
        sistema.hablar({ texto: "", voz, volumen: 0 });
      } catch {
        return;
      }
    },
    decir(id, texto) {
      callar();
      const voz = elegida;
      if (sistema === null || voz === null) return false;
      const frases = partirEnFrases(prepararTextoParaVoz(texto).replace(ANGULOS, " "));
      if (frases.length === 0) return false;
      const propia = generacion;
      const vigente = (): boolean => propia === generacion;
      let sonado = false;
      const enunciados = frases.map(
        (frase, indice): EnunciadoLocal => ({
          texto: frase,
          voz,
          volumen: 1,
          alEmpezar: () => {
            if (!vigente() || sonado) return;
            sonado = true;
            oyentes.alSonar(id);
          },
          alAcabar: () => {
            if (!vigente() || indice !== frases.length - 1) return;
            generacion += 1;
            oyentes.alAcabar(id, true);
          },
          alFallar: () => {
            if (!vigente()) return;
            callar();
            oyentes.alAcabar(id, sonado);
          },
        }),
      );
      try {
        for (const enunciado of enunciados) sistema.hablar(enunciado);
      } catch {
        callar();
        return false;
      }
      return true;
    },
    callar,
    soltar() {
      dejarDeEscuchar();
      callar();
    },
  };
}
