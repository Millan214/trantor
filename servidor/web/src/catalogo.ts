import { ErrorDelAgente } from "./cliente-agente.js";
import type { ClienteAgente, FalloDelAgente } from "./cliente-agente.js";

export interface ListaPublica {
  proyectos: string[];
  truncada: boolean;
  disponible: boolean;
}

export interface Catalogo {
  listar: () => Promise<ListaPublica>;
  existe: (nombre: string | null) => Promise<boolean>;
}

const VIDA_MS = 60_000;
const SIN_AGENTE: ReadonlySet<FalloDelAgente> = new Set(["ausente", "no-disponible", "tiempo"]);

function copia(lista: ListaPublica): ListaPublica {
  return { ...lista, proyectos: [...lista.proyectos] };
}

export function crearCatalogo(cliente: Pick<ClienteAgente, "proyectos">, ahora: () => number): Catalogo {
  let guardada: { lista: ListaPublica; hasta: number } | null = null;
  let enCurso: Promise<ListaPublica> | null = null;

  async function pedir(): Promise<ListaPublica> {
    try {
      const lista: ListaPublica = { ...(await cliente.proyectos()), disponible: true };
      guardada = { lista, hasta: ahora() + VIDA_MS };
      return lista;
    } catch (error) {
      if (error instanceof ErrorDelAgente && SIN_AGENTE.has(error.fallo)) return { proyectos: [], truncada: false, disponible: false };
      throw error;
    }
  }

  async function listar(): Promise<ListaPublica> {
    if (guardada !== null && ahora() < guardada.hasta) return copia(guardada.lista);
    enCurso ??= pedir().finally(() => {
      enCurso = null;
    });
    return copia(await enCurso);
  }

  return {
    listar,
    existe: async (nombre) => nombre === null || (await listar()).proyectos.includes(nombre),
  };
}
