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
  interpretarEntrada(entrada.contenido);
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

async function leerCandidata(candidata: Candidata): Promise<Entrada> {
  const archivo = await open(candidata.absoluta, SOLO_LECTURA_SIN_ENLACES);
  try {
    const estado = await archivo.stat();
    if (!estado.isFile()) throw new ErrorDeMemoria("no es un archivo normal");
    if (estado.size > MAXIMO_ARCHIVO) throw new ErrorDeMemoria(`el archivo pasa de ${MAXIMO_ARCHIVO} bytes`);
    return interpretarEntrada(await archivo.readFile("utf8"));
  } finally {
    await archivo.close();
  }
}

export async function leerMemoria(raiz: string, opciones: { maxEntradas: number }): Promise<Memoria> {
  const memoria: Memoria = { entradas: [], descartadas: [] };
  let carpeta: string;
  try {
    carpeta = await carpetaDeMemoria(raiz);
  } catch (error) {
    if (codigoDe(error) === "ENOENT") return memoria;
    if (error instanceof ErrorDeMemoria) {
      memoria.descartadas.push({ ruta: CARPETA_MEMORIA, motivo: error.message });
      return memoria;
    }
    throw error;
  }

  const candidatas: Candidata[] = [];
  for (const mes of await readdir(carpeta, { withFileTypes: true })) {
    if (!NOMBRE_DE_MES.test(mes.name)) continue;
    const rutaMes = `${CARPETA_MEMORIA}/${mes.name}`;
    if (!mes.isDirectory()) {
      memoria.descartadas.push({ ruta: rutaMes, motivo: "no es una carpeta normal" });
      continue;
    }
    for (const archivo of await readdir(join(carpeta, mes.name), { withFileTypes: true })) {
      const ruta = `${rutaMes}/${archivo.name}`;
      if (!NOMBRE_DE_ENTRADA.test(archivo.name)) {
        memoria.descartadas.push({ ruta, motivo: "nombre no válido" });
      } else if (!archivo.isFile()) {
        memoria.descartadas.push({ ruta, motivo: "no es un archivo normal" });
      } else {
        candidatas.push({ ruta, nombre: archivo.name, absoluta: join(carpeta, mes.name, archivo.name) });
      }
    }
  }

  candidatas.sort((una, otra) => (una.nombre < otra.nombre ? 1 : una.nombre > otra.nombre ? -1 : 0));
  for (const candidata of candidatas) {
    if (memoria.entradas.length >= opciones.maxEntradas) break;
    try {
      memoria.entradas.push(await leerCandidata(candidata));
    } catch (error) {
      const motivo = error instanceof ErrorDeMemoria ? error.message : "no se pudo leer";
      memoria.descartadas.push({ ruta: candidata.ruta, motivo });
    }
  }
  return memoria;
}
