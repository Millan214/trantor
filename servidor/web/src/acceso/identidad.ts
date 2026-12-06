export const CABECERA_IDENTIDAD = "tailscale-user-login";
export const FORMATO_LOGIN = /^[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9.-]{1,253}$/;

export function identidadValida(cabeceras: Record<string, string | string[] | undefined>, usuario: string): boolean {
  const valor = cabeceras[CABECERA_IDENTIDAD];
  return typeof valor === "string" && FORMATO_LOGIN.test(valor) && valor.toLowerCase() === usuario.toLowerCase();
}
