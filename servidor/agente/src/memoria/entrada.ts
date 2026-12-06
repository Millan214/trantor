import { CARPETA_PROYECTOS, nombreDeProyectoValido } from "../proyectos.js";
import { sanearTexto } from "./saneado.js";
import { pareceSecreto } from "./secretos.js";

export class ErrorDeMemoria extends Error {}

export type Origen = "railway" | "local";

export interface DatosDeConversacion {
  origen: Origen;
  conversacion: string;
  proyecto?: string;
  temas: string[];
  resumen: string;
  decisiones: string;
  pendientes: string;
}

export interface Entrada extends DatosDeConversacion {
  fecha: string;
}

export interface EntradaParaEscribir {
  rutaRelativa: string;
  contenido: string;
}

export const CARPETA_MEMORIA = "03 Resources/Memoria";
export const MAXIMO_CUERPO = 2048;
export const MAXIMO_ARCHIVO = 4096;
export const NOMBRE_DE_MES = /^\d{4}-(0[1-9]|1[0-2])$/;
export const NOMBRE_DE_ENTRADA = /^\d{4}-\d{2}-\d{2}T\d{6}Z-[a-z0-9-]{1,40}-[0-9a-f]{8}\.md$/;

const MAXIMO_TEMAS = 5;
const ORIGENES: ReadonlySet<string> = new Set(["railway", "local"]);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const TEMA = /^[\p{Ll}\p{Nd}-]{1,30}$/u;
const PREFIJO_PROYECTO = `${CARPETA_PROYECTOS}/`;
const FECHA = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})Z$/;
const CLAVES: ReadonlySet<string> = new Set(["tipo", "version", "fecha", "origen", "conversacion", "proyecto", "temas"]);
const CUERPO = /^\n## Resumen\n\n([\s\S]*?)\n\n## Decisiones\n\n([\s\S]*?)\n\n## Pendientes\n\n([\s\S]*?)\n$/;
const ENCABEZADO = /^\s*#{1,6}(\s|$)/m;
const CIERRE_FRONTMATTER = "\n---\n";

function fallar(motivo: string): never {
  throw new ErrorDeMemoria(`entrada de memoria no válida: ${motivo}`);
}

function bytes(texto: string): number {
  return Buffer.byteLength(texto, "utf8");
}

function proyectoValido(proyecto: string): boolean {
  return proyecto.startsWith(PREFIJO_PROYECTO) && nombreDeProyectoValido(proyecto.slice(PREFIJO_PROYECTO.length));
}

function fechaValida(fecha: string): boolean {
  const partes = FECHA.exec(fecha);
  if (partes === null) return false;
  const [anio, mes, dia, hora, minuto, segundo] = partes.slice(1).map(Number) as [number, number, number, number, number, number];
  const comprobada = new Date(Date.UTC(anio, mes - 1, dia, hora, minuto, segundo));
  return comprobada.toISOString() === `${fecha.slice(0, -1)}.000Z`;
}

function validarCampos(datos: DatosDeConversacion): void {
  if (!ORIGENES.has(datos.origen)) fallar("origen desconocido");
  if (!UUID.test(datos.conversacion)) fallar("la conversación no es un uuid");
  if (datos.proyecto !== undefined && !proyectoValido(datos.proyecto)) fallar("el proyecto no es una carpeta de 01 Projects");
  if (datos.temas.length > MAXIMO_TEMAS) fallar(`más de ${MAXIMO_TEMAS} temas`);
  if (!datos.temas.every((tema) => TEMA.test(tema))) fallar("un tema no es una sola palabra en minúsculas");
  const textos = [datos.resumen, datos.decisiones, datos.pendientes, datos.proyecto ?? "", ...datos.temas];
  if (textos.some(pareceSecreto)) fallar("parece contener un secreto");
}

function serializarCuerpo(datos: DatosDeConversacion): string {
  return `\n## Resumen\n\n${datos.resumen}\n\n## Decisiones\n\n${datos.decisiones}\n\n## Pendientes\n\n${datos.pendientes}\n`;
}

function slugDe(temas: string[]): string {
  const slug = (temas[0] ?? "")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/, "");
  return slug === "" ? "conversacion" : slug;
}

export function construirEntrada(entrada: DatosDeConversacion, ahora: Date): EntradaParaEscribir {
  const datos: DatosDeConversacion = {
    origen: entrada.origen,
    conversacion: entrada.conversacion,
    temas: entrada.temas.map((tema) => tema.normalize("NFC").trim().toLowerCase()),
    resumen: sanearTexto(entrada.resumen),
    decisiones: sanearTexto(entrada.decisiones),
    pendientes: sanearTexto(entrada.pendientes),
    ...(entrada.proyecto === undefined ? {} : { proyecto: entrada.proyecto }),
  };
  validarCampos(datos);
  const cuerpo = serializarCuerpo(datos);
  if (bytes(cuerpo) > MAXIMO_CUERPO) fallar(`el cuerpo pasa de ${MAXIMO_CUERPO} bytes`);

  const fecha = ahora.toISOString().replace(/\.\d{3}Z$/, "Z");
  const frontmatter = [
    "tipo: memoria",
    "version: 1",
    `fecha: ${fecha}`,
    `origen: ${datos.origen}`,
    `conversacion: ${datos.conversacion}`,
    ...(datos.proyecto === undefined ? [] : [`proyecto: ${datos.proyecto}`]),
    `temas: ${datos.temas.join(", ")}`,
  ];
  const contenido = `---\n${frontmatter.join("\n")}\n---\n${cuerpo}`;
  return { rutaRelativa: rutaDeEntrada(interpretarEntrada(contenido)), contenido };
}

export function rutaDeEntrada(entrada: Entrada): string {
  const marca = `${entrada.fecha.slice(0, 10)}T${entrada.fecha.slice(11, 19).replaceAll(":", "")}Z`;
  const nombre = `${marca}-${slugDe(entrada.temas)}-${entrada.conversacion.slice(0, 8)}.md`;
  return `${CARPETA_MEMORIA}/${entrada.fecha.slice(0, 7)}/${nombre}`;
}

function leerFrontmatter(lineas: string[]): Map<string, string> {
  const valores = new Map<string, string>();
  for (const linea of lineas) {
    const partes = /^([a-z]+):(?: (.*))?$/.exec(linea);
    if (partes === null) fallar("línea de frontmatter mal formada");
    const [, clave = "", valor = ""] = partes;
    if (!CLAVES.has(clave)) fallar("clave de frontmatter desconocida");
    if (valores.has(clave)) fallar("clave de frontmatter repetida");
    valores.set(clave, valor.trim());
  }
  return valores;
}

export function interpretarEntrada(texto: string): Entrada {
  if (bytes(texto) > MAXIMO_ARCHIVO) fallar(`el archivo pasa de ${MAXIMO_ARCHIVO} bytes`);
  const normalizado = texto.replace(/\r\n/g, "\n");
  if (!normalizado.startsWith("---\n")) fallar("falta el frontmatter");
  const fin = normalizado.indexOf(CIERRE_FRONTMATTER, 3);
  if (fin === -1) fallar("el frontmatter no se cierra");

  const valores = leerFrontmatter(normalizado.slice(4, fin).split("\n"));
  const obligatorio = (clave: string): string => valores.get(clave) ?? fallar(`falta ${clave}`);
  if (obligatorio("tipo") !== "memoria") fallar("el tipo no es memoria");
  if (obligatorio("version") !== "1") fallar("versión desconocida");
  const fecha = obligatorio("fecha");
  if (!fechaValida(fecha)) fallar("la fecha no es una fecha UTC válida");
  const temas = obligatorio("temas");
  const proyecto = valores.get("proyecto");

  const cuerpo = normalizado.slice(fin + CIERRE_FRONTMATTER.length);
  if (bytes(cuerpo) > MAXIMO_CUERPO) fallar(`el cuerpo pasa de ${MAXIMO_CUERPO} bytes`);
  const secciones = CUERPO.exec(cuerpo);
  if (secciones === null) fallar("el cuerpo no tiene Resumen, Decisiones y Pendientes en ese orden");
  const [, resumen = "", decisiones = "", pendientes = ""] = secciones;
  if ([resumen, decisiones, pendientes].some((seccion) => ENCABEZADO.test(seccion))) {
    fallar("una sección lleva encabezados dentro");
  }

  const entrada: Entrada = {
    fecha,
    origen: obligatorio("origen") as Origen,
    conversacion: obligatorio("conversacion"),
    temas: temas === "" ? [] : temas.split(",").map((tema) => tema.trim()),
    resumen: sanearTexto(resumen),
    decisiones: sanearTexto(decisiones),
    pendientes: sanearTexto(pendientes),
    ...(proyecto === undefined ? {} : { proyecto }),
  };
  validarCampos(entrada);
  return entrada;
}
