import { lstat, realpath } from "node:fs/promises";
import { join } from "node:path";
import { avisoDeSincronizacion } from "../boveda/git.js";
import type { EstadoDeRecuperacion, ResultadoDeGuardado, ResultadoDeSincronizacion } from "../boveda/git.js";
import type { ResultadoDelLanzador } from "../claude/lanzador.js";
import { armarPrompt } from "../claude/prompt.js";
import { interpretarSalida } from "../claude/salida.js";
import { CARPETA_PROYECTOS } from "../proyectos.js";
import { CODIGOS_DE_TURNO, armarRespuestaDeTurno } from "./protocolo.js";
import type { Aviso, PeticionDeTurno, RespuestaDeTurno } from "./protocolo.js";

export interface CopiaDeLaBoveda {
  recuperar: () => Promise<EstadoDeRecuperacion>;
  sincronizar: () => Promise<ResultadoDeSincronizacion>;
  guardarCambios: (id: string) => Promise<ResultadoDeGuardado>;
}

export interface CupoDelOrquestador {
  reservar: (ahora: number) => Promise<number | null>;
  anotarCoste: (costeUsd: number, ahora: number) => Promise<void>;
}

export interface DependenciasDelOrquestador {
  raizBoveda: string;
  boveda: CopiaDeLaBoveda;
  cupo: CupoDelOrquestador;
  lanzar: (entrada: string, senal: AbortSignal) => Promise<ResultadoDelLanzador>;
  registrar: (linea: string) => void;
  ahora?: () => number;
}

export interface SalidaDelTurno {
  codigo: number;
  respuesta?: RespuestaDeTurno;
}

type SalidaDelRegistro = "ok" | "tiempo" | "error" | "cancelado" | "max-turnos";

interface DatosDelRegistro {
  id: string;
  ms: number;
  claudeMs: number;
  turnos: number | null;
  salida: SalidaDelRegistro;
  git: ResultadoDeSincronizacion;
  guardado: ResultadoDeGuardado["estado"];
  archivos: number;
  rechazados: number;
  proyecto: boolean;
  costeUsd: number | null;
  hoy: number | null;
}

interface Desenlace {
  salida: SalidaDelRegistro;
  texto: string | null;
  turnos: number | null;
  costeUsd: number | null;
}

async function carpetaReal(ruta: string): Promise<boolean> {
  try {
    return (await lstat(ruta)).isDirectory();
  } catch {
    return false;
  }
}

async function proyectoReal(raiz: string, proyecto: string): Promise<boolean> {
  const carpeta = join(raiz, CARPETA_PROYECTOS, proyecto);
  if (!(await carpetaReal(carpeta))) return false;
  try {
    return (await realpath(carpeta)) === join(await realpath(raiz), CARPETA_PROYECTOS, proyecto);
  } catch {
    return false;
  }
}

function desenlace(lanzado: ResultadoDelLanzador): Desenlace {
  if (lanzado.tipo === "plazo") return { salida: "tiempo", texto: null, turnos: null, costeUsd: null };
  if (lanzado.tipo === "cancelado") return { salida: "cancelado", texto: null, turnos: null, costeUsd: null };
  if (lanzado.tipo !== "terminado") return { salida: "error", texto: null, turnos: null, costeUsd: null };
  const interpretada = interpretarSalida(lanzado.salida);
  if (interpretada.tipo === "ilegible") return { salida: "error", texto: null, turnos: null, costeUsd: null };
  if (interpretada.tipo === "error") return { salida: "error", texto: null, turnos: interpretada.turnos, costeUsd: interpretada.costeUsd };
  return {
    salida: interpretada.tipo === "ok" ? "ok" : "max-turnos",
    texto: interpretada.texto,
    turnos: interpretada.turnos,
    costeUsd: interpretada.costeUsd,
  };
}

function aviso(git: ResultadoDeSincronizacion, guardado: ResultadoDeGuardado): Aviso | null {
  if (guardado.estado === "fallido") return "sin-guardar";
  if (guardado.rechazados > 0) return "rechazado";
  return avisoDeSincronizacion(git);
}

function lineaDeRegistro(datos: DatosDelRegistro): string {
  return `turno: ${JSON.stringify(datos)}`;
}

function codigoDe(salida: SalidaDelRegistro): number {
  if (salida === "ok" || salida === "max-turnos") return 200;
  if (salida === "tiempo") return CODIGOS_DE_TURNO.plazo;
  return CODIGOS_DE_TURNO.fallo;
}

export class OrquestadorDeTurnos {
  private ocupado = false;
  private readonly ahora: () => number;

  constructor(private readonly dependencias: DependenciasDelOrquestador) {
    this.ahora = dependencias.ahora ?? Date.now;
  }

  async atender(peticion: PeticionDeTurno, senal: AbortSignal): Promise<SalidaDelTurno> {
    if (this.ocupado) return { codigo: CODIGOS_DE_TURNO.ocupado };
    this.ocupado = true;
    try {
      return await this.turno(peticion, senal);
    } finally {
      this.ocupado = false;
    }
  }

  private async turno(peticion: PeticionDeTurno, senal: AbortSignal): Promise<SalidaDelTurno> {
    const { raizBoveda, boveda, cupo, lanzar, registrar } = this.dependencias;
    if (!(await carpetaReal(raizBoveda))) return { codigo: CODIGOS_DE_TURNO.sinBoveda };
    if (peticion.proyecto !== null && !(await proyectoReal(raizBoveda, peticion.proyecto))) return { codigo: CODIGOS_DE_TURNO.invalido };
    const inicio = this.ahora();
    await boveda.recuperar();
    const git = await boveda.sincronizar();
    const base = { id: peticion.id.slice(0, 8), proyecto: peticion.proyecto !== null };
    if (senal.aborted) {
      const registro: DatosDelRegistro = {
        id: base.id,
        ms: this.ahora() - inicio,
        claudeMs: 0,
        turnos: null,
        salida: "cancelado",
        git,
        guardado: "sin-cambios",
        archivos: 0,
        rechazados: 0,
        proyecto: base.proyecto,
        costeUsd: null,
        hoy: null,
      };
      registrar(lineaDeRegistro(registro));
      return { codigo: CODIGOS_DE_TURNO.fallo };
    }
    const hoy = await cupo.reservar(inicio);
    if (hoy === null) return { codigo: CODIGOS_DE_TURNO.tope };
    const entrada = armarPrompt({ ahora: new Date(this.ahora()), proyecto: peticion.proyecto, texto: peticion.texto, origen: peticion.origen });
    const inicioClaude = this.ahora();
    const lanzado = await lanzar(entrada, senal);
    const claudeMs = this.ahora() - inicioClaude;
    const guardado = await boveda.guardarCambios(peticion.id);
    const final = desenlace(lanzado);
    if (final.costeUsd !== null) await cupo.anotarCoste(final.costeUsd, this.ahora());
    registrar(
      lineaDeRegistro({
        id: base.id,
        ms: this.ahora() - inicio,
        claudeMs,
        turnos: final.turnos,
        salida: final.salida,
        git,
        guardado: guardado.estado,
        archivos: guardado.archivos.length,
        rechazados: guardado.rechazados,
        proyecto: base.proyecto,
        costeUsd: final.costeUsd,
        hoy,
      }),
    );
    if (final.texto === null) return { codigo: codigoDe(final.salida) };
    return { codigo: 200, respuesta: armarRespuestaDeTurno(final.texto, guardado.archivos, aviso(git, guardado)) };
  }
}
