export class ErrorDeConfiguracion extends Error {}

export interface Configuracion {
  secreto: string;
  puerto: number;
  direccion: string;
}

const PUERTO = 8090;
const DIRECCION = "::";
const SECRETO_PERMITIDO = /^[A-Za-z0-9_-]{43,}$/;

export function leerConfiguracion(entorno: Record<string, string | undefined>): Configuracion {
  const secreto = entorno.SECRETO_AGENTE ?? "";
  if (secreto === "") {
    throw new ErrorDeConfiguracion(
      "falta SECRETO_AGENTE; genera uno con al menos 32 bytes aleatorios en base64url o hexadecimal",
    );
  }
  if (!SECRETO_PERMITIDO.test(secreto)) {
    throw new ErrorDeConfiguracion(
      "SECRETO_AGENTE debe tener al menos 43 caracteres de A-Z, a-z, 0-9, _ o -, en una sola línea y sin comillas",
    );
  }
  return { secreto, puerto: PUERTO, direccion: DIRECCION };
}
