import { beforeEach, describe, expect, it, vi } from "vitest";
import { crearAltavoz } from "../src/voz/altavoz";

const TURNO = "11111111-1111-4111-8111-111111111111";
const OTRO = "22222222-2222-4222-8222-222222222222";

class FuenteFalsa {
  buffer: unknown = null;
  onended: (() => void) | null = null;
  conectada: unknown = null;
  conexiones: unknown[] = [];
  empezada = false;
  parada = false;
  connect(destino: unknown): void {
    this.conectada = destino;
    this.conexiones.push(destino);
  }
  start(): void {
    this.empezada = true;
  }
  stop(): void {
    this.parada = true;
  }
  acabar(): void {
    this.onended?.();
  }
}

class AnalizadorFalso {
  fftSize = 2048;
  muestras = 0;
  conexiones: unknown[] = [];
  connect(destino: unknown): void {
    this.conexiones.push(destino);
  }
  getFloatTimeDomainData(datos: Float32Array): void {
    datos.fill(this.muestras);
  }
}

class ContextoFalso {
  static creados: ContextoFalso[] = [];
  static fallarDecodificacion = false;
  destination = { destino: true };
  state = "suspended";
  fuentes: FuenteFalsa[] = [];
  analizadores: AnalizadorFalso[] = [];
  decodificados: ArrayBuffer[] = [];
  resolver: ((valor: unknown) => void)[] = [];
  constructor() {
    ContextoFalso.creados.push(this);
  }
  resume(): Promise<void> {
    this.state = "running";
    return Promise.resolve();
  }
  createBuffer(canales: number, muestras: number, frecuencia: number) {
    return { canales, muestras, frecuencia };
  }
  createBufferSource(): FuenteFalsa {
    const fuente = new FuenteFalsa();
    this.fuentes.push(fuente);
    return fuente;
  }
  createAnalyser(): AnalizadorFalso {
    const analizador = new AnalizadorFalso();
    this.analizadores.push(analizador);
    return analizador;
  }
  decodeAudioData(datos: ArrayBuffer): Promise<unknown> {
    this.decodificados.push(datos);
    if (ContextoFalso.fallarDecodificacion) return Promise.reject(new Error("mal"));
    return Promise.resolve({ decodificado: datos.byteLength });
  }
}

function preparar() {
  const oyentes = { alSonar: vi.fn(), alAcabar: vi.fn() };
  const altavoz = crearAltavoz(oyentes, { Contexto: ContextoFalso as unknown as typeof AudioContext });
  return { oyentes, altavoz };
}

function bytes(...valores: number[]): ArrayBuffer {
  return new Uint8Array(valores).buffer;
}

const pausa = (): Promise<void> => new Promise((resolver) => setTimeout(resolver, 0));

beforeEach(() => {
  ContextoFalso.creados = [];
  ContextoFalso.fallarDecodificacion = false;
});

describe("altavoz", () => {
  it("no crea el contexto de audio hasta desbloquear, y desbloquear suena un silencio de una muestra", () => {
    const { altavoz } = preparar();
    expect(ContextoFalso.creados).toHaveLength(0);
    altavoz.desbloquear();
    const [contexto] = ContextoFalso.creados;
    expect(contexto?.state).toBe("running");
    const [silencio] = contexto?.fuentes ?? [];
    expect(silencio?.buffer).toEqual({ canales: 1, muestras: 1, frecuencia: 22050 });
    expect(silencio?.conectada).toBe(contexto?.destination);
    expect(silencio?.empezada).toBe(true);
    altavoz.desbloquear();
    expect(ContextoFalso.creados).toHaveLength(1);
  });

  it("junta los trozos, los decodifica y los reproduce, y avisa al sonar y al acabar", async () => {
    const { altavoz, oyentes } = preparar();
    altavoz.desbloquear();
    altavoz.empezar(TURNO);
    altavoz.agregar(bytes(1, 2));
    altavoz.agregar(bytes(3));
    altavoz.terminar(TURNO, 3);
    await pausa();
    const contexto = ContextoFalso.creados[0] as ContextoFalso;
    expect([...new Uint8Array(contexto.decodificados[0] as ArrayBuffer)]).toEqual([1, 2, 3]);
    const fuente = contexto.fuentes[1] as FuenteFalsa;
    expect(fuente.buffer).toEqual({ decodificado: 3 });
    expect(fuente.empezada).toBe(true);
    expect(oyentes.alSonar).toHaveBeenCalledWith(TURNO);
    fuente.acabar();
    expect(oyentes.alAcabar).toHaveBeenCalledWith(TURNO, true);
  });

  it("descarta los trozos que no siguen a una cabecera vigente", async () => {
    const { altavoz } = preparar();
    altavoz.desbloquear();
    altavoz.agregar(bytes(9));
    altavoz.empezar(TURNO);
    altavoz.agregar(bytes(1));
    altavoz.terminar(OTRO, 1);
    altavoz.terminar(TURNO, 1);
    await pausa();
    const contexto = ContextoFalso.creados[0] as ContextoFalso;
    expect(contexto.decodificados).toHaveLength(1);
    expect([...new Uint8Array(contexto.decodificados[0] as ArrayBuffer)]).toEqual([1]);
  });

  it("si pasa de 1 MiB descarta esa voz y avisa de que no ha sonado", async () => {
    const { altavoz, oyentes } = preparar();
    altavoz.desbloquear();
    altavoz.empezar(TURNO);
    altavoz.agregar(new ArrayBuffer(1024 * 1024));
    altavoz.agregar(bytes(1));
    altavoz.terminar(TURNO, 1024 * 1024 + 1);
    await pausa();
    expect((ContextoFalso.creados[0] as ContextoFalso).decodificados).toHaveLength(0);
    expect(oyentes.alAcabar).toHaveBeenCalledWith(TURNO, false);
  });

  it("si no se puede decodificar, avisa de que no ha sonado", async () => {
    ContextoFalso.fallarDecodificacion = true;
    const { altavoz, oyentes } = preparar();
    altavoz.desbloquear();
    altavoz.empezar(TURNO);
    altavoz.agregar(bytes(1));
    altavoz.terminar(TURNO, 1);
    await pausa();
    expect(oyentes.alSonar).not.toHaveBeenCalled();
    expect(oyentes.alAcabar).toHaveBeenCalledWith(TURNO, false);
  });

  it("sin desbloquear no reproduce y avisa de que no ha sonado", async () => {
    const { altavoz, oyentes } = preparar();
    altavoz.empezar(TURNO);
    altavoz.agregar(bytes(1));
    altavoz.terminar(TURNO, 1);
    await pausa();
    expect(ContextoFalso.creados).toHaveLength(0);
    expect(oyentes.alAcabar).toHaveBeenCalledWith(TURNO, false);
  });

  it("callar para lo que suena y lo que se está decodificando, sin avisar", async () => {
    const { altavoz, oyentes } = preparar();
    altavoz.desbloquear();
    altavoz.empezar(TURNO);
    altavoz.agregar(bytes(1));
    altavoz.terminar(TURNO, 1);
    await pausa();
    const contexto = ContextoFalso.creados[0] as ContextoFalso;
    const fuente = contexto.fuentes[1] as FuenteFalsa;
    altavoz.callar();
    expect(fuente.parada).toBe(true);
    fuente.acabar();
    expect(oyentes.alAcabar).not.toHaveBeenCalled();
    altavoz.empezar(OTRO);
    altavoz.agregar(bytes(2));
    altavoz.terminar(OTRO, 1);
    altavoz.callar();
    await pausa();
    expect(contexto.fuentes).toHaveLength(2);
    expect(oyentes.alSonar).toHaveBeenCalledTimes(1);
  });

  it("empezar otra voz calla la anterior", async () => {
    const { altavoz } = preparar();
    altavoz.desbloquear();
    altavoz.empezar(TURNO);
    altavoz.agregar(bytes(1));
    altavoz.terminar(TURNO, 1);
    await pausa();
    const fuente = (ContextoFalso.creados[0] as ContextoFalso).fuentes[1] as FuenteFalsa;
    altavoz.empezar(OTRO);
    expect(fuente.parada).toBe(true);
  });

  it("sin Web Audio en el navegador no rompe nada", async () => {
    const oyentes = { alSonar: vi.fn(), alAcabar: vi.fn() };
    const altavoz = crearAltavoz(oyentes, { Contexto: null });
    altavoz.desbloquear();
    altavoz.empezar(TURNO);
    altavoz.agregar(bytes(1));
    altavoz.terminar(TURNO, 1);
    altavoz.callar();
    await pausa();
    expect(oyentes.alAcabar).toHaveBeenCalledWith(TURNO, false);
  });

  it("si los bytes recibidos no son los que anuncia el fin, no reproduce el audio cortado", async () => {
    for (const anunciados of [2, 4, 0]) {
      const { altavoz, oyentes } = preparar();
      altavoz.desbloquear();
      altavoz.empezar(TURNO);
      altavoz.agregar(bytes(1, 2, 3));
      altavoz.terminar(TURNO, anunciados);
      await pausa();
      expect((ContextoFalso.creados.at(-1) as ContextoFalso).decodificados).toHaveLength(0);
      expect(oyentes.alSonar).not.toHaveBeenCalled();
      expect(oyentes.alAcabar).toHaveBeenCalledWith(TURNO, false);
    }
  });

  it("el nivel es 0 mientras no suena nada", async () => {
    const { altavoz } = preparar();
    expect(altavoz.nivel()).toBe(0);
    altavoz.desbloquear();
    expect(altavoz.nivel()).toBe(0);
    expect(crearAltavoz({ alSonar: vi.fn(), alAcabar: vi.fn() }, { Contexto: null }).nivel()).toBe(0);
  });

  it("mide el nivel de lo que suena con un analizador que no toca la reproducción", async () => {
    const { altavoz } = preparar();
    altavoz.desbloquear();
    altavoz.empezar(TURNO);
    altavoz.agregar(bytes(1));
    altavoz.terminar(TURNO, 1);
    await pausa();
    const contexto = ContextoFalso.creados[0] as ContextoFalso;
    const fuente = contexto.fuentes[1] as FuenteFalsa;
    const [analizador] = contexto.analizadores;
    expect(fuente.conexiones).toEqual([contexto.destination, analizador]);
    expect(analizador?.conexiones).toEqual([]);
    (analizador as AnalizadorFalso).muestras = 0;
    expect(altavoz.nivel()).toBe(0);
    (analizador as AnalizadorFalso).muestras = 0.1;
    expect(altavoz.nivel()).toBeCloseTo(0.4, 5);
    (analizador as AnalizadorFalso).muestras = -0.9;
    expect(altavoz.nivel()).toBe(1);
  });

  it("vuelve a 0 al acabar o al callar, y reutiliza el analizador", async () => {
    const { altavoz } = preparar();
    altavoz.desbloquear();
    altavoz.empezar(TURNO);
    altavoz.agregar(bytes(1));
    altavoz.terminar(TURNO, 1);
    await pausa();
    const contexto = ContextoFalso.creados[0] as ContextoFalso;
    (contexto.analizadores[0] as AnalizadorFalso).muestras = 0.2;
    expect(altavoz.nivel()).toBeGreaterThan(0);
    (contexto.fuentes[1] as FuenteFalsa).acabar();
    expect(altavoz.nivel()).toBe(0);
    altavoz.empezar(OTRO);
    altavoz.agregar(bytes(2));
    altavoz.terminar(OTRO, 1);
    await pausa();
    expect(altavoz.nivel()).toBeGreaterThan(0);
    altavoz.callar();
    expect(altavoz.nivel()).toBe(0);
    expect(contexto.analizadores).toHaveLength(1);
  });
});
