export const MAXIMO_TEXTO = 4000;
export const TEXTO_MAX_TURNOS = "No he podido terminar en los pasos permitidos.";

export type SalidaDeClaude =
  | { tipo: "ok"; texto: string; turnos: number | null; costeUsd: number | null }
  | { tipo: "max-turnos"; texto: string; turnos: number | null; costeUsd: number | null }
  | { tipo: "error"; turnos: number | null; costeUsd: number | null }
  | { tipo: "ilegible" };

const CONTROL = /[\u0000-\u0009\u000b-\u001f\u007f-\u009f]/gu;
const INVISIBLES = /[\p{Cf}\p{Co}\p{Cs}͏ᅟᅠ឴឵᠋-᠏ㅤ︀-️\u{e0100}-\u{e01ef}]/gu;

export function limpiarTexto(texto: string): string {
  const limpio = texto.normalize("NFC").replace(/\r\n?/g, "\n").replace(CONTROL, "").replace(INVISIBLES, "").trim();
  return Array.from(limpio).slice(0, MAXIMO_TEXTO).join("").trim();
}

function numero(valor: unknown, entero: boolean): number | null {
  if (typeof valor !== "number" || !Number.isFinite(valor) || valor < 0) return null;
  return entero && !Number.isSafeInteger(valor) ? null : valor;
}

export function interpretarSalida(salida: string): SalidaDeClaude {
  let datos: unknown;
  try {
    datos = JSON.parse(salida);
  } catch {
    return { tipo: "ilegible" };
  }
  if (typeof datos !== "object" || datos === null || Array.isArray(datos)) return { tipo: "ilegible" };
  const registro = datos as Record<string, unknown>;
  if (registro.type !== "result") return { tipo: "ilegible" };
  const turnos = numero(registro.num_turns, true);
  const costeUsd = numero(registro.total_cost_usd, false);
  if (registro.subtype === "error_max_turns") return { tipo: "max-turnos", texto: TEXTO_MAX_TURNOS, turnos, costeUsd };
  if (registro.is_error !== false) return { tipo: "error", turnos, costeUsd };
  if (typeof registro.result !== "string") return { tipo: "ilegible" };
  const texto = limpiarTexto(registro.result);
  return texto === "" ? { tipo: "ilegible" } : { tipo: "ok", texto, turnos, costeUsd };
}
