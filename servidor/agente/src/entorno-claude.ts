export class ErrorDeEntorno extends Error {}

const PERMITIDAS = [
  "PATH",
  "HOME",
  "LANG",
  "TZ",
  "CLAUDE_CONFIG_DIR",
  "DISABLE_AUTOUPDATER",
  "CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC",
  "GIT_TERMINAL_PROMPT",
];
const CREDENCIALES = ["CLAUDE_CODE_OAUTH_TOKEN", "ANTHROPIC_API_KEY"];

export function entornoParaClaude(entorno: Record<string, string | undefined>): Record<string, string> {
  const credenciales = CREDENCIALES.filter((nombre) => (entorno[nombre] ?? "") !== "");
  if (credenciales.length !== 1) {
    throw new ErrorDeEntorno("claude necesita exactamente una credencial: CLAUDE_CODE_OAUTH_TOKEN o ANTHROPIC_API_KEY");
  }
  const resultado: Record<string, string> = {};
  for (const nombre of [...PERMITIDAS, ...credenciales]) {
    const valor = entorno[nombre];
    if (valor !== undefined && valor !== "") resultado[nombre] = valor;
  }
  return resultado;
}
