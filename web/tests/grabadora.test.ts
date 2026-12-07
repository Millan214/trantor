import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DURACION_MAXIMA_MS, ErrorDeMicrofono, TROZO_MS, abrirMicrofono, elegirFormato } from "../src/voz/grabadora";
import type { EntornoDeGrabacion } from "../src/voz/grabadora";

class PistaFalsa {
  detenida = false;
  stop(): void {
    this.detenida = true;
  }
}

class StreamFalso {
  readonly pistas = [new PistaFalsa(), new PistaFalsa()];
  getTracks(): PistaFalsa[] {
    return this.pistas;
  }
}

class GrabadorFalso {
  static admitidos = new Set(["audio/webm;codecs=opus", "audio/mp4"]);
  static ultimo: GrabadorFalso | null = null;
  static isTypeSupported(tipo: string): boolean {
    return GrabadorFalso.admitidos.has(tipo);
  }
  state: "inactive" | "recording" = "inactive";
  trozo: number | undefined;
  ondataavailable: ((evento: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;
  onerror: (() => void) | null = null;
  constructor(
    readonly stream: StreamFalso,
    readonly opciones: { mimeType: string; audioBitsPerSecond: number },
  ) {
    GrabadorFalso.ultimo = this;
  }
  start(trozo?: number): void {
    this.trozo = trozo;
    this.state = "recording";
  }
  stop(): void {
    if (this.state === "inactive") return;
    this.state = "inactive";
    this.ondataavailable?.({ data: new Blob(["fin"]) });
    this.onstop?.();
  }
}

function entorno(stream = new StreamFalso(), pedir?: () => Promise<StreamFalso>): EntornoDeGrabacion & { pedirMicrofono: ReturnType<typeof vi.fn> } {
  return {
    pedirMicrofono: vi.fn(pedir ?? (async () => stream)),
    Grabador: GrabadorFalso,
  } as unknown as EntornoDeGrabacion & { pedirMicrofono: ReturnType<typeof vi.fn> };
}

beforeEach(() => {
  GrabadorFalso.admitidos = new Set(["audio/webm;codecs=opus", "audio/mp4"]);
  GrabadorFalso.ultimo = null;
});

afterEach(() => {
  vi.useRealTimers();
});

describe("elegirFormato", () => {
  it("prefiere webm con opus y si no, mp4", () => {
    expect(elegirFormato(() => true)).toBe("audio/webm;codecs=opus");
    expect(elegirFormato((tipo) => tipo === "audio/mp4")).toBe("audio/mp4");
    expect(elegirFormato(() => false)).toBeNull();
  });
});

describe("abrirMicrofono", () => {
  it("pide solo audio y graba en trozos de 500 ms con el formato elegido", async () => {
    const stream = new StreamFalso();
    const datos = entorno(stream);
    const microfono = await abrirMicrofono(datos);
    expect(datos.pedirMicrofono).toHaveBeenCalledWith({ audio: true, video: false });
    expect(microfono.formato).toBe("audio/webm;codecs=opus");
    expect(microfono.stream).toBe(stream);
    const trozos: Blob[] = [];
    microfono.grabar({ alTrozo: (trozo) => trozos.push(trozo), alTerminar: vi.fn() });
    expect(GrabadorFalso.ultimo?.opciones).toEqual({ mimeType: "audio/webm;codecs=opus", audioBitsPerSecond: 16_000 });
    expect(GrabadorFalso.ultimo?.trozo).toBe(TROZO_MS);
    expect(TROZO_MS).toBe(500);
    GrabadorFalso.ultimo?.ondataavailable?.({ data: new Blob(["a"]) });
    GrabadorFalso.ultimo?.ondataavailable?.({ data: new Blob([]) });
    expect(trozos).toHaveLength(1);
  });

  it("libera las pistas al parar y avisa con el motivo", async () => {
    const stream = new StreamFalso();
    const microfono = await abrirMicrofono(entorno(stream));
    const alTerminar = vi.fn();
    const trozos: Blob[] = [];
    microfono.grabar({ alTrozo: (trozo) => trozos.push(trozo), alTerminar });
    microfono.parar();
    expect(stream.pistas.every((pista) => pista.detenida)).toBe(true);
    expect(trozos).toHaveLength(1);
    expect(alTerminar).toHaveBeenCalledWith("parada");
    microfono.parar();
    expect(alTerminar).toHaveBeenCalledTimes(1);
  });

  it("libera las pistas si se para antes de grabar", async () => {
    const stream = new StreamFalso();
    const microfono = await abrirMicrofono(entorno(stream));
    microfono.parar();
    expect(stream.pistas.every((pista) => pista.detenida)).toBe(true);
  });

  it("se detiene sola a los 120 s", async () => {
    vi.useFakeTimers();
    const stream = new StreamFalso();
    const microfono = await abrirMicrofono(entorno(stream));
    const alTerminar = vi.fn();
    microfono.grabar({ alTrozo: vi.fn(), alTerminar });
    vi.advanceTimersByTime(DURACION_MAXIMA_MS - 1);
    expect(alTerminar).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(DURACION_MAXIMA_MS).toBe(120_000);
    expect(alTerminar).toHaveBeenCalledWith("limite");
    expect(stream.pistas.every((pista) => pista.detenida)).toBe(true);
  });

  it("avisa de un fallo del grabador y libera las pistas", async () => {
    const stream = new StreamFalso();
    const microfono = await abrirMicrofono(entorno(stream));
    const alTerminar = vi.fn();
    microfono.grabar({ alTrozo: vi.fn(), alTerminar });
    GrabadorFalso.ultimo?.onerror?.();
    expect(alTerminar).toHaveBeenCalledWith("fallo");
    expect(stream.pistas.every((pista) => pista.detenida)).toBe(true);
  });

  it("no pide el micrófono si no hay un formato de la lista", async () => {
    GrabadorFalso.admitidos = new Set(["audio/ogg"]);
    const datos = entorno();
    await expect(abrirMicrofono(datos)).rejects.toMatchObject({ motivo: "formato" });
    expect(datos.pedirMicrofono).not.toHaveBeenCalled();
  });

  it("distingue permiso denegado, falta de micrófono y navegador sin soporte", async () => {
    const denegado = entorno(undefined, async () => {
      throw new DOMException("no", "NotAllowedError");
    });
    await expect(abrirMicrofono(denegado)).rejects.toMatchObject({ motivo: "permiso" });
    const ausente = entorno(undefined, async () => {
      throw new DOMException("no", "NotFoundError");
    });
    await expect(abrirMicrofono(ausente)).rejects.toMatchObject({ motivo: "sin-microfono" });
    await expect(abrirMicrofono({ pedirMicrofono: null, Grabador: null })).rejects.toBeInstanceOf(ErrorDeMicrofono);
    await expect(abrirMicrofono({ pedirMicrofono: null, Grabador: null })).rejects.toMatchObject({ motivo: "no-soportado" });
  });

  it("libera las pistas aunque stop falle", async () => {
    const stream = new StreamFalso();
    const microfono = await abrirMicrofono(entorno(stream));
    const alTerminar = vi.fn();
    microfono.grabar({ alTrozo: vi.fn(), alTerminar });
    const grabador = GrabadorFalso.ultimo as GrabadorFalso;
    grabador.stop = () => {
      throw new DOMException("mal", "InvalidStateError");
    };
    microfono.parar();
    expect(stream.pistas.every((pista) => pista.detenida)).toBe(true);
    expect(alTerminar).toHaveBeenCalledWith("parada");
  });
});
