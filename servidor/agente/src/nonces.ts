export type ResultadoDeNonce = "nuevo" | "repetido" | "lleno";

const INTERVALO_DE_PURGA_MS = 1_000;

export class CacheDeNonces {
  private readonly caducidades = new Map<string, number>();
  private ultimaPurga = Number.NEGATIVE_INFINITY;

  constructor(
    private readonly tope: number,
    private readonly ventanaMs: number,
  ) {}

  registrar(nonce: string, fecha: number, ahora: number): ResultadoDeNonce {
    this.purgar(ahora);
    if (this.caducidades.has(nonce)) return "repetido";
    if (this.caducidades.size >= this.tope) return "lleno";
    this.caducidades.set(nonce, fecha + this.ventanaMs);
    return "nuevo";
  }

  private purgar(ahora: number): void {
    if (ahora - this.ultimaPurga < INTERVALO_DE_PURGA_MS && this.caducidades.size < this.tope) return;
    this.ultimaPurga = ahora;
    for (const [nonce, caducidad] of this.caducidades) {
      if (caducidad < ahora) this.caducidades.delete(nonce);
    }
  }
}
