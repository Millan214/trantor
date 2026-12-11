export const AYUDANTE_DE_CREDENCIALES = "/usr/local/bin/credencial-github";

export interface OpcionesDeEntornoGit {
  techo: string;
  token?: string | null;
  ayudante?: string;
}

const PERMITIDAS = ["PATH", "HOME", "LANG"];

export function entornoParaGit(entorno: Record<string, string | undefined>, opciones: OpcionesDeEntornoGit): Record<string, string> {
  const resultado: Record<string, string> = {};
  for (const nombre of PERMITIDAS) {
    const valor = entorno[nombre];
    if (valor !== undefined && valor !== "") resultado[nombre] = valor;
  }
  resultado.GIT_TERMINAL_PROMPT = "0";
  resultado.GIT_CONFIG_NOSYSTEM = "1";
  resultado.GIT_CONFIG_GLOBAL = "/dev/null";
  resultado.GIT_CEILING_DIRECTORIES = opciones.techo;
  const token = opciones.token ?? "";
  if (token !== "") {
    resultado.GIT_CONFIG_COUNT = "2";
    resultado.GIT_CONFIG_KEY_0 = "credential.helper";
    resultado.GIT_CONFIG_VALUE_0 = "";
    resultado.GIT_CONFIG_KEY_1 = "credential.https://github.com.helper";
    resultado.GIT_CONFIG_VALUE_1 = opciones.ayudante ?? AYUDANTE_DE_CREDENCIALES;
    resultado.GITHUB_TOKEN_LECTURA = token;
  }
  return resultado;
}
