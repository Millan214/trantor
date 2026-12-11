import { beforeEach, describe, expect, it, vi } from "vitest";
import { ErrorDeConexion, TIEMPO_DE_APERTURA_MS, analizarMensajeServidor, crearConexion, urlDelSocket } from "../src/voz/conexion";

const TURNO = "11111111-1111-4111-8111-111111111111";

class SocketFalso {
  static CONNECTING = 0;
  static OPEN = 1;
  static CLOSING = 2;
  static CLOSED = 3;
  static ultimo: SocketFalso | null = null;
  readyState = 0;
  enviados: unknown[] = [];
  cerradoCon: number | undefined;
  onopen: (() => void) | null = null;
  onclose: ((evento: { code: number }) => void) | null = null;
  onerror: (() => void) | null = null;
  onmessage: ((evento: { data: unknown }) => void) | null = null;
  binaryType = "blob";
  constructor(readonly url: string) {
    SocketFalso.ultimo = this;
  }
  send(datos: unknown): void {
    this.enviados.push(datos);
  }
  close(codigo?: number): void {
    this.cerradoCon = codigo;
    this.readyState = 3;
  }
  abrirse(): void {
    this.readyState = 1;
    this.onopen?.();
  }
  cerrarse(codigo: number): void {
    this.readyState = 3;
    this.onclose?.({ code: codigo });
  }
  recibir(datos: unknown): void {
    this.onmessage?.({ data: typeof datos === "string" ? datos : JSON.stringify(datos) });
  }
  recibirBinario(datos: ArrayBuffer): void {
    this.onmessage?.({ data: datos });
  }
}

function conectar() {
  const oyentes = { alMensaje: vi.fn(), alCerrar: vi.fn(), alAudio: vi.fn() };
  const conexion = crearConexion(oyentes, { url: "wss://giskard.ejemplo.ts.net/ws", Socket: SocketFalso as unknown as typeof WebSocket });
  return { conexion, oyentes };
}

async function abierta() {
  const datos = conectar();
  const promesa = datos.conexion.abrir();
  SocketFalso.ultimo?.abrirse();
  await promesa;
  return { ...datos, socket: SocketFalso.ultimo as SocketFalso };
}

beforeEach(() => {
  SocketFalso.ultimo = null;
});

describe("urlDelSocket", () => {
  it("usa wss con https y ws con http, siempre en /ws y sin token", () => {
    expect(urlDelSocket({ protocol: "https:", host: "giskard.ejemplo.ts.net" })).toBe("wss://giskard.ejemplo.ts.net/ws");
    expect(urlDelSocket({ protocol: "http:", host: "localhost:5173" })).toBe("ws://localhost:5173/ws");
  });
});

describe("analizarMensajeServidor", () => {
  it("acepta estados, respuestas y errores de la lista cerrada", () => {
    expect(analizarMensajeServidor(JSON.stringify({ tipo: "estado", id: TURNO, estado: "pensando" }))).toEqual({ tipo: "estado", id: TURNO, estado: "pensando" });
    expect(analizarMensajeServidor(JSON.stringify({ tipo: "respuesta", id: TURNO, texto: "Hola" }))).toEqual({ tipo: "respuesta", id: TURNO, texto: "Hola" });
  });

  it("acepta el estado transcribiendo y la transcripción como texto", () => {
    expect(analizarMensajeServidor(JSON.stringify({ tipo: "estado", id: TURNO, estado: "transcribiendo" }))).toEqual({ tipo: "estado", id: TURNO, estado: "transcribiendo" });
    expect(analizarMensajeServidor(JSON.stringify({ tipo: "transcripcion", id: TURNO, texto: "<b>hola</b>" }))).toEqual({ tipo: "transcripcion", id: TURNO, texto: "<b>hola</b>" });
    expect(analizarMensajeServidor(JSON.stringify({ tipo: "transcripcion", id: TURNO, texto: 3 }))).toBeNull();
    expect(analizarMensajeServidor(JSON.stringify({ tipo: "transcripcion", id: null, texto: "x" }))).toBeNull();
  });

  it("acepta los errores de transcripción con su mensaje propio", () => {
    expect(analizarMensajeServidor(JSON.stringify({ tipo: "error", id: TURNO, codigo: "tope-diario", mensaje: "otro" }))).toEqual({
      tipo: "error",
      id: TURNO,
      codigo: "tope-diario",
      mensaje: "Hoy ya he transcrito todos los minutos permitidos. Escríbelo, por favor.",
    });
  });

  it("usa el mensaje de error de la tabla propia, no el que llega", () => {
    expect(analizarMensajeServidor(JSON.stringify({ tipo: "error", id: null, codigo: "silencio", mensaje: "<script>" }))).toEqual({
      tipo: "error",
      id: null,
      codigo: "silencio",
      mensaje: "No ha llegado audio en un rato y he cerrado el turno.",
    });
  });

  it("acepta la cabecera, el fin y el aviso de la voz de salida", () => {
    expect(analizarMensajeServidor(JSON.stringify({ tipo: "voz", id: TURNO, formato: "audio/mpeg" }))).toEqual({ tipo: "voz", id: TURNO, formato: "audio/mpeg" });
    expect(analizarMensajeServidor(JSON.stringify({ tipo: "voz-fin", id: TURNO, bytes: 1234 }))).toEqual({ tipo: "voz-fin", id: TURNO, bytes: 1234 });
    expect(analizarMensajeServidor(JSON.stringify({ tipo: "voz-no", id: TURNO, motivo: "tope-diario" }))).toEqual({ tipo: "voz-no", id: TURNO, motivo: "tope-diario" });
  });

  it("descarta la voz que no cumple el protocolo", () => {
    for (const malo of [
      { tipo: "voz", id: TURNO, formato: "audio/wav" },
      { tipo: "voz", id: null, formato: "audio/mpeg" },
      { tipo: "voz-fin", id: TURNO, bytes: -1 },
      { tipo: "voz-fin", id: TURNO, bytes: 1.5 },
      { tipo: "voz-fin", id: TURNO, bytes: 2 * 1024 * 1024 },
      { tipo: "voz-fin", id: TURNO, bytes: "3" },
      { tipo: "voz-no", id: TURNO, motivo: "inventado" },
      { tipo: "voz-no", id: TURNO, motivo: "<b>" },
    ]) {
      expect(analizarMensajeServidor(JSON.stringify(malo))).toBeNull();
    }
  });

  it("acepta lo guardado en la bóveda y su aviso", () => {
    const guardado = { tipo: "boveda", id: TURNO, archivos: ["00 Inbox/ñame.md"], aviso: null };
    expect(analizarMensajeServidor(JSON.stringify(guardado))).toEqual(guardado);
    const conAviso = { tipo: "boveda", id: TURNO, archivos: [], aviso: "conflicto" };
    expect(analizarMensajeServidor(JSON.stringify(conAviso))).toEqual(conAviso);
  });

  it("descarta la bóveda que no cumple el protocolo", () => {
    for (const malo of [
      { tipo: "boveda", id: null, archivos: [], aviso: null },
      { tipo: "boveda", id: TURNO, archivos: "00 Inbox/a.md", aviso: null },
      { tipo: "boveda", id: TURNO, archivos: [3], aviso: null },
      { tipo: "boveda", id: TURNO, archivos: ["a".repeat(121)], aviso: null },
      { tipo: "boveda", id: TURNO, archivos: Array.from({ length: 11 }, (_, indice) => `${indice}.md`), aviso: null },
      { tipo: "boveda", id: TURNO, archivos: [], aviso: "inventado" },
      { tipo: "boveda", id: TURNO, archivos: [] },
    ]) {
      expect(analizarMensajeServidor(JSON.stringify(malo))).toBeNull();
    }
  });

  it("acepta los errores del agente con su mensaje propio", () => {
    expect(analizarMensajeServidor(JSON.stringify({ tipo: "error", id: TURNO, codigo: "agente-ocupado", mensaje: "x" }))).toEqual({
      tipo: "error",
      id: TURNO,
      codigo: "agente-ocupado",
      mensaje: "Estoy con otra petición. Prueba en un momento.",
    });
  });

  it("descarta lo que no cumple el protocolo", () => {
    for (const malo of [
      "no es json",
      JSON.stringify([]),
      JSON.stringify({ tipo: "estado", id: TURNO, estado: "durmiendo" }),
      JSON.stringify({ tipo: "error", id: TURNO, codigo: "inventado", mensaje: "x" }),
      JSON.stringify({ tipo: "respuesta", id: "no-uuid", texto: "x" }),
      JSON.stringify({ tipo: "respuesta", id: TURNO, texto: 3 }),
      JSON.stringify({ tipo: "otro", id: TURNO }),
    ]) {
      expect(analizarMensajeServidor(malo)).toBeNull();
    }
    expect(analizarMensajeServidor(new ArrayBuffer(2))).toBeNull();
  });
});

describe("crearConexion", () => {
  it("abre el socket en la URL dada y reutiliza la conexión abierta", async () => {
    const { conexion, socket } = await abierta();
    expect(socket.url).toBe("wss://giskard.ejemplo.ts.net/ws");
    await conexion.abrir();
    expect(SocketFalso.ultimo).toBe(socket);
  });

  it("falla al abrir si el socket se cierra antes", async () => {
    const { conexion } = conectar();
    const promesa = conexion.abrir();
    SocketFalso.ultimo?.cerrarse(1006);
    await expect(promesa).rejects.toBeInstanceOf(ErrorDeConexion);
  });

  it("envía mensajes como JSON y el audio como binario en tramas de 64 KiB como mucho", async () => {
    const { conexion, socket } = await abierta();
    expect(conexion.enviar({ tipo: "inicio", id: TURNO, proyecto: null, formato: "audio/mp4" })).toBe(true);
    expect(JSON.parse(socket.enviados[0] as string)).toEqual({ tipo: "inicio", id: TURNO, proyecto: null, formato: "audio/mp4" });
    conexion.enviarAudio(new Blob([new Uint8Array(64 * 1024 + 10)]));
    const tramas = socket.enviados.slice(1) as Blob[];
    expect(tramas.map((trama) => trama.size)).toEqual([64 * 1024, 10]);
  });

  it("no envía nada si no está abierta", () => {
    const { conexion } = conectar();
    expect(conexion.enviar({ tipo: "fin", id: TURNO })).toBe(false);
  });

  it("entrega los mensajes válidos e ignora los demás", async () => {
    const { oyentes, socket } = await abierta();
    socket.recibir({ tipo: "estado", id: TURNO, estado: "recibiendo" });
    socket.recibir("basura");
    expect(oyentes.alMensaje).toHaveBeenCalledTimes(1);
  });

  it("recibe el binario como ArrayBuffer y lo entrega como audio", async () => {
    const { oyentes, socket } = await abierta();
    expect(socket.binaryType).toBe("arraybuffer");
    const trozo = new Uint8Array([1, 2, 3]).buffer;
    socket.recibirBinario(trozo);
    expect(oyentes.alAudio).toHaveBeenCalledWith(trozo);
    expect(oyentes.alMensaje).not.toHaveBeenCalled();
  });

  it("descarta las tramas de audio de más de 16 KiB", async () => {
    const { oyentes, socket } = await abierta();
    socket.recibirBinario(new ArrayBuffer(16 * 1024 + 1));
    socket.recibirBinario(new ArrayBuffer(16 * 1024));
    expect(oyentes.alAudio).toHaveBeenCalledTimes(1);
  });

  it("traduce los cierres 4001 y 4002 y los demás a conexión perdida", async () => {
    const primero = await abierta();
    primero.socket.cerrarse(4001);
    expect(primero.oyentes.alCerrar).toHaveBeenCalledWith("revocado");
    const segundo = await abierta();
    segundo.socket.cerrarse(4002);
    expect(segundo.oyentes.alCerrar).toHaveBeenCalledWith("caducado");
    const tercero = await abierta();
    tercero.socket.cerrarse(1006);
    expect(tercero.oyentes.alCerrar).toHaveBeenCalledWith("perdida");
  });

  it("no avisa al cerrarla a propósito", async () => {
    const { conexion, oyentes, socket } = await abierta();
    conexion.cerrar();
    socket.cerrarse(1000);
    expect(socket.cerradoCon).toBe(1000);
    expect(oyentes.alCerrar).not.toHaveBeenCalled();
  });
});

describe("tiempo máximo de apertura", () => {
  it("abandona la apertura a los 10 s", async () => {
    vi.useFakeTimers();
    try {
      const { conexion } = conectar();
      const promesa = conexion.abrir();
      const resultado = promesa.catch((error: unknown) => error);
      vi.advanceTimersByTime(TIEMPO_DE_APERTURA_MS);
      expect(TIEMPO_DE_APERTURA_MS).toBe(10_000);
      expect(await resultado).toBeInstanceOf(ErrorDeConexion);
      expect(SocketFalso.ultimo?.cerradoCon).toBe(1000);
    } finally {
      vi.useRealTimers();
    }
  });
});
