export type EstadoDeCreditos = "disponible" | "agotado" | "desconocido";

export interface OpcionesDeVigia {
  clave: string;
  fetch?: typeof fetch;
  cadaMs?: number;
  plazoMs?: number;
}

const URL_SUSCRIPCION = "https://api.elevenlabs.io/v1/user/subscription";
const PLAZO_MS = 10_000;
const MAXIMO_RESPUESTA = 64 * 1024;

function entero(valor: unknown): valor is number {
  return typeof valor === "number" && Number.isSafeInteger(valor) && valor >= 0;
}

async function leerLimitado(respuesta: Response): Promise<string | null> {
  const lector = respuesta.body?.getReader();
  if (lector === undefined) return null;
  const trozos: Uint8Array[] = [];
  let bytes = 0;
  for (;;) {
    const { done, value } = await lector.read();
    if (done) return Buffer.concat(trozos).toString("utf8");
    bytes += value.byteLength;
    if (bytes > MAXIMO_RESPUESTA) {
      await lector.cancel().catch(() => undefined);
      return null;
    }
    trozos.push(value);
  }
}

export class VigiaDeCreditos {
  static readonly CADA_MS = 10 * 60_000;
  static readonly MINIMO = 240;

  private quedan: number | null = null;
  private agotadoHastaConsultar = false;
  private marcas = 0;
  private reloj: NodeJS.Timeout | undefined;
  private readonly pedir: typeof fetch;

  constructor(private readonly opciones: OpcionesDeVigia) {
    this.pedir = opciones.fetch ?? fetch;
  }

  estado(): EstadoDeCreditos {
    if (this.agotadoHastaConsultar) return "agotado";
    if (this.quedan === null) return "desconocido";
    return this.quedan < VigiaDeCreditos.MINIMO ? "agotado" : "disponible";
  }

  restantes(): number | null {
    return this.quedan;
  }

  marcarAgotado(): void {
    this.agotadoHastaConsultar = true;
    this.marcas += 1;
  }

  async consultar(): Promise<void> {
    const marcasAlEmpezar = this.marcas;
    const quedan = await this.leer().catch(() => null);
    if (quedan === null) return;
    this.quedan = quedan;
    if (this.marcas === marcasAlEmpezar) this.agotadoHastaConsultar = false;
  }

  arrancar(): void {
    this.parar();
    void this.consultar();
    this.reloj = setInterval(() => void this.consultar(), this.opciones.cadaMs ?? VigiaDeCreditos.CADA_MS);
    this.reloj.unref();
  }

  parar(): void {
    clearInterval(this.reloj);
    this.reloj = undefined;
  }

  private async leer(): Promise<number | null> {
    const plazo = new AbortController();
    const reloj = setTimeout(() => plazo.abort(), this.opciones.plazoMs ?? PLAZO_MS);
    try {
      return await this.pedirSuscripcion(plazo.signal);
    } finally {
      clearTimeout(reloj);
    }
  }

  private async pedirSuscripcion(señal: AbortSignal): Promise<number | null> {
    const respuesta = await this.pedir(URL_SUSCRIPCION, {
      method: "GET",
      headers: { "xi-api-key": this.opciones.clave, accept: "application/json" },
      redirect: "error",
      signal: señal,
    });
    const tipo = (respuesta.headers.get("content-type") ?? "").toLowerCase();
    if (respuesta.status !== 200 || !tipo.startsWith("application/json") || Number(respuesta.headers.get("content-length") ?? "0") > MAXIMO_RESPUESTA) {
      await respuesta.body?.cancel().catch(() => undefined);
      return null;
    }
    const cuerpo = await leerLimitado(respuesta);
    if (cuerpo === null) return null;
    const datos: unknown = JSON.parse(cuerpo);
    if (typeof datos !== "object" || datos === null || Array.isArray(datos)) return null;
    const { character_count: usados, character_limit: limite } = datos as Record<string, unknown>;
    if (!entero(usados) || !entero(limite)) return null;
    return Math.max(0, limite - usados);
  }
}
