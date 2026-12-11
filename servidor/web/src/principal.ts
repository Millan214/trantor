import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { AlmacenDeDispositivos, ErrorDeAlmacen } from "./acceso/almacen.js";
import { ErrorDeCarpeta } from "./acceso/carpeta.js";
import { Registro } from "./acceso/registro.js";
import { crearAplicacion } from "./aplicacion.js";
import { crearCatalogo } from "./catalogo.js";
import { clavePublicaDe } from "./clave-privada.js";
import { ErrorDelAgente, crearClienteAgente } from "./cliente-agente.js";
import { ErrorDeConfiguracion, leerConfiguracion } from "./configuracion.js";
import type { Configuracion } from "./configuracion.js";
import { escuchar } from "./escucha.js";
import { crearManejadorAgente } from "./conversacion/manejador-agente.js";
import type { Sintesis, Transcripcion } from "./conversacion/socket.js";
import { CupoDeTranscripcion, CupoDeVoz } from "./voz/cupo.js";
import { crearSintetizadorElevenLabs } from "./voz/elevenlabs-tts.js";
import { crearRegistroDeVoz } from "./voz/registro-voz.js";
import { crearTranscriptorScribe } from "./voz/scribe.js";
import { VigiaDeCreditos } from "./voz/vigia.js";

const CARPETA_DATOS = "/datos/web";
const CARPETA_PUBLICA = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "publico");

function salirConError(mensaje: string, codigo: number): never {
  process.stderr.write(`error: ${mensaje}\n`);
  process.exit(codigo);
}

function configurar(): Configuracion {
  try {
    return leerConfiguracion(process.env, Date.now());
  } catch (error) {
    if (error instanceof ErrorDeConfiguracion) salirConError(error.message, 64);
    throw error;
  }
}

interface Datos {
  almacen: AlmacenDeDispositivos;
  registro: Registro;
  transcripcion: Transcripcion | null;
  sintesis: Sintesis | null;
}

async function abrirSintesis(): Promise<Sintesis | null> {
  const { clave, voz, caracteresDiarios } = configuracion.sintesis;
  if (clave === null || voz === null) return null;
  const cupo = await CupoDeVoz.abrir(CARPETA_DATOS, caracteresDiarios);
  const vigia = new VigiaDeCreditos({ clave });
  vigia.arrancar();
  return { sintetizador: crearSintetizadorElevenLabs({ clave, voz }), cupo, vigia };
}

async function abrirDatos(): Promise<Datos> {
  try {
    const almacen = await AlmacenDeDispositivos.abrir(CARPETA_DATOS);
    const registro = await Registro.abrir(CARPETA_DATOS, { salida: (linea) => process.stdout.write(linea) });
    const { clave, minutosDiarios } = configuracion.transcripcion;
    const transcripcion =
      clave === null ? null : { transcriptor: crearTranscriptorScribe({ clave }), cupo: await CupoDeTranscripcion.abrir(CARPETA_DATOS, minutosDiarios) };
    return { almacen, registro, transcripcion, sintesis: await abrirSintesis() };
  } catch (error) {
    if (error instanceof ErrorDeAlmacen || error instanceof ErrorDeCarpeta) salirConError(error.message, 1);
    throw error;
  }
}

const configuracion = configurar();
const cliente = crearClienteAgente({ url: configuracion.urlAgente, clavePrivada: configuracion.clavePrivada });
process.stdout.write(`web: clave pública ${clavePublicaDe(configuracion.clavePrivada)}\n`);
try {
  await cliente.salud();
  process.stdout.write("web: /salud firmada del agente: correcta\n");
} catch (error) {
  if (!(error instanceof ErrorDelAgente)) throw error;
  process.stdout.write(`web: /salud firmada del agente: ${error.fallo}\n`);
}

const { almacen, registro, transcripcion, sintesis } = await abrirDatos();
process.stdout.write(transcripcion === null ? "voz: transcripción desactivada\n" : "voz: transcripción activa\n");
process.stdout.write(sintesis === null ? "voz: síntesis desactivada\n" : "voz: síntesis activa\n");
if (configuracion.emparejamientoLibreHasta !== null) {
  process.stdout.write(`web: aviso: emparejamiento libre, solo con la cabecera de Tailscale, hasta ${new Date(configuracion.emparejamientoLibreHasta).toISOString()}\n`);
}

const aplicacion = await crearAplicacion({
  origenWeb: configuracion.origenWeb,
  usuarioTailscale: configuracion.usuarioTailscale,
  emparejamientoLibreHasta: configuracion.emparejamientoLibreHasta,
  almacen,
  registro,
  catalogo: crearCatalogo(cliente, Date.now),
  manejadorDeTurno: crearManejadorAgente(cliente),
  transcripcion,
  sintesis,
  registroDeVoz: crearRegistroDeVoz((linea) => process.stdout.write(linea)),
  registroDePeticiones: process.stdout,
  ...(existsSync(CARPETA_PUBLICA) ? { carpetaPublica: CARPETA_PUBLICA } : {}),
});

try {
  await escuchar(aplicacion, configuracion.escucha);
} catch (error) {
  salirConError(`la web no puede escuchar (${(error as NodeJS.ErrnoException).code ?? (error as Error).message})`, 1);
}
process.stdout.write(`web: escuchando en ${configuracion.escucha.direccion}:${configuracion.escucha.puerto} con uid ${process.getuid?.() ?? "desconocido"}\n`);

function parar(): void {
  aplicacion.close().then(
    () => process.exit(0),
    () => process.exit(1),
  );
}

process.on("SIGTERM", parar);
process.on("SIGINT", parar);
