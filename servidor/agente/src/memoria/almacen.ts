import { constants } from "node:fs";
import { lstat, mkdir, open, readdir, realpath } from "node:fs/promises";
import { join } from "node:path";
import {
  CARPETA_MEMORIA,
  ErrorDeMemoria,
  MAXIMO_ARCHIVO,
  NOMBRE_DE_ENTRADA,
  NOMBRE_DE_MES,
  interpretarEntrada,
  rutaDeEntrada,
  type Entrada,
  type EntradaParaEscribir,
} from "./entrada.js";

export interface Descartada {
  ruta: string;
  motivo: string;
}

export interface Memoria {
  entradas: Entrada[];
  descartadas: Descartada[];
}

interface Candidata {
  ruta: string;
  nombre: string;
  absoluta: string;
}

const SOLO_LECTURA_SIN_ENLACES = constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0);
const MAXIMO_DESCARTADAS = 50;
const CANDIDATAS_POR_ENTRADA = 4;
const TOLERANCIA_DE_RELOJ_MS = 10 * 60_000;

function codigoDe(error: unknown): string | undefined {
  return error instanceof Error && "code" in error ? String(error.code) : undefined;
}

async function carpetaDeMemoria(raiz: string): Promise<string> {
  const carpeta = join(raiz, ...CARPETA_MEMORIA.split("/"));
  const esperada = join(await realpath(raiz), ...CARPETA_MEMORIA.split("/"));
  const estado = await lstat(carpeta);
  if (!estado.isDirectory() || (await realpath(carpeta)) !== esperada) {
    throw new ErrorDeMemoria("la carpeta de memoria no es una carpeta normal de la bóveda");
  }
  return carpeta;
}

function partesDeRuta(rutaRelativa: string): { mes: string; nombre: string } {
  const partes = rutaRelativa.split("/");
  const [mes = "", nombre = ""] = partes.slice(2);
  const enMemoria = partes.length === 4 && partes.slice(0, 2).join("/") === CARPETA_MEMORIA;
  if (!enMemoria || !NOMBRE_DE_MES.test(mes) || !NOMBRE_DE_ENTRADA.test(nombre)) {
    throw new ErrorDeMemoria("ruta de memoria no válida");
  }
  return { mes, nombre };
}

export async function escribirEntrada(raiz: string, entrada: EntradaParaEscribir): Promise<string> {
  const { mes, nombre } = partesDeRuta(entrada.rutaRelativa);
  if (rutaDeEntrada(interpretarEntrada(entrada.contenido)) !== entrada.rutaRelativa) {
    throw new ErrorDeMemoria("la ruta no corresponde a la fecha, el tema y la conversación de la entrada");
  }
  const carpetaMes = join(await carpetaDeMemoria(raiz), mes);
  try {
    await mkdir(carpetaMes, { mode: 0o755 });
  } catch (error) {
    if (codigoDe(error) !== "EEXIST") throw error;
  }
  if (!(await lstat(carpetaMes)).isDirectory()) {
    throw new ErrorDeMemoria("la carpeta del mes no es una carpeta normal");
  }
  const destino = join(carpetaMes, nombre);
  const archivo = await open(destino, "wx", 0o644);
  try {
    await archivo.writeFile(entrada.contenido, "utf8");
  } finally {
    await archivo.close();
  }
  return destino;
}

async function leerCandidata(candidata: Candidata, limite: number): Promise<Entrada> {
  const archivo = await open(candidata.absoluta, SOLO_LECTURA_SIN_ENLACES);
  try {
    const estado = await archivo.stat();
    if (!estado.isFile()) throw new ErrorDeMemoria("no es un archivo normal");
    if (estado.size > MAXIMO_ARCHIVO) throw new ErrorDeMemoria(`el archivo pasa de ${MAXIMO_ARCHIVO} bytes`);
    const entrada = interpretarEntrada(await archivo.readFile("utf8"));
    if (rutaDeEntrada(entrada) !== candidata.ruta) {
      throw new ErrorDeMemoria("el nombre no corresponde a la fecha, el tema y la conversación de la entrada");
    }
    if (Date.parse(entrada.fecha) > limite) throw new ErrorDeMemoria("la fecha está en el futuro");
    return entrada;
  } finally {
    await archivo.close();
  }
}

function rutaLegible(ruta: string): string {
  return ruta.replace(/[^\p{L}\p{N} ._/-]/gu, "?").slice(0, 120);
}

function descartar(memoria: Memoria, ruta: string, motivo: string): void {
  if (memoria.descartadas.length < MAXIMO_DESCARTADAS) memoria.descartadas.push({ ruta: rutaLegible(ruta), motivo });
}

export async function leerMemoria(
  raiz: string,
  opciones: { maxEntradas: number; ahora?: Date },
): Promise<Memoria> {
  const memoria: Memoria = { entradas: [], descartadas: [] };
  const limite = (opciones.ahora ?? new Date()).getTime() + TOLERANCIA_DE_RELOJ_MS;
  let carpeta: string;
  try {
    carpeta = await carpetaDeMemoria(raiz);
  } catch (error) {
    if (codigoDe(error) === "ENOENT") return memoria;
    if (error instanceof ErrorDeMemoria) {
      descartar(memoria, CARPETA_MEMORIA, error.message);
      return memoria;
    }
    throw error;
  }

  const candidatas: Candidata[] = [];
  for (const mes of await readdir(carpeta, { withFileTypes: true })) {
    if (!NOMBRE_DE_MES.test(mes.name)) continue;
    const rutaMes = `${CARPETA_MEMORIA}/${mes.name}`;
    if (!mes.isDirectory()) {
      descartar(memoria, rutaMes, "no es una carpeta normal");
      continue;
    }
    for (const archivo of await readdir(join(carpeta, mes.name), { withFileTypes: true })) {
      const ruta = `${rutaMes}/${archivo.name}`;
      if (!NOMBRE_DE_ENTRADA.test(archivo.name)) {
        descartar(memoria, ruta, "nombre no válido");
      } else if (!archivo.isFile()) {
        descartar(memoria, ruta, "no es un archivo normal");
      } else {
        candidatas.push({ ruta, nombre: archivo.name, absoluta: join(carpeta, mes.name, archivo.name) });
      }
    }
  }

  candidatas.sort((una, otra) => (una.nombre < otra.nombre ? 1 : una.nombre > otra.nombre ? -1 : 0));
  for (const candidata of candidatas.slice(0, opciones.maxEntradas * CANDIDATAS_POR_ENTRADA)) {
    if (memoria.entradas.length >= opciones.maxEntradas) break;
    try {
      memoria.entradas.push(await leerCandidata(candidata, limite));
    } catch (error) {
      descartar(memoria, candidata.ruta, error instanceof ErrorDeMemoria ? error.message : "no se pudo leer");
    }
  }
  return memoria;
}
