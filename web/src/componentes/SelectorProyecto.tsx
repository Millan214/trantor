import { useCallback, useEffect, useState } from "react";
import type { ListaDeProyectos } from "../api";
import { MAXIMO_PROYECTO } from "../protocolo";

export const CLAVE_PROYECTO = "giskard.proyecto";
const INBOX = "Inbox";
const SIN_PROYECTOS = "Ahora no puedo ver los proyectos. Hablas con Inbox.";

function avisoDePerdido(nombre: string): string {
  return `El proyecto «${nombre}» ya no existe. Hablas con Inbox.`;
}

function leerGuardado(): string | null {
  try {
    const valor = localStorage.getItem(CLAVE_PROYECTO);
    if (valor === null) return null;
    const largo = Array.from(valor).length;
    return largo > 0 && largo <= MAXIMO_PROYECTO ? valor : null;
  } catch {
    return null;
  }
}

function guardar(proyecto: string | null): void {
  try {
    if (proyecto === null) localStorage.removeItem(CLAVE_PROYECTO);
    else localStorage.setItem(CLAVE_PROYECTO, proyecto);
  } catch {
    return;
  }
}

export interface ProyectoElegido {
  elegido: string | null;
  elegir: (proyecto: string | null) => void;
  olvidar: () => void;
  aviso: string | null;
}

export function useProyecto(lista: ListaDeProyectos | null): ProyectoElegido {
  const [guardado, setGuardado] = useState<string | null>(leerGuardado);
  const [aviso, setAviso] = useState<string | null>(null);

  useEffect(() => {
    if (lista === null || !lista.disponible || guardado === null || lista.proyectos.includes(guardado)) return;
    guardar(null);
    setGuardado(null);
    setAviso(avisoDePerdido(guardado));
  }, [lista, guardado]);

  const elegir = useCallback((proyecto: string | null): void => {
    guardar(proyecto);
    setGuardado(proyecto);
    setAviso(null);
  }, []);

  const olvidar = useCallback((): void => {
    if (guardado !== null) setAviso(avisoDePerdido(guardado));
    guardar(null);
    setGuardado(null);
  }, [guardado]);

  const valido = lista !== null && lista.disponible && guardado !== null && lista.proyectos.includes(guardado);
  const avisoFinal = aviso ?? (lista !== null && !lista.disponible ? SIN_PROYECTOS : null);
  return { elegido: valido ? guardado : null, elegir, olvidar, aviso: avisoFinal };
}

interface Propiedades {
  lista: ListaDeProyectos | null;
  elegido: string | null;
  alElegir: (proyecto: string | null) => void;
  aviso: string | null;
  desactivado?: boolean;
}

export function SelectorProyecto({ lista, elegido, alElegir, aviso, desactivado = false }: Propiedades) {
  const proyectos = lista !== null && lista.disponible ? lista.proyectos : [];
  return (
    <div className="selector-proyecto">
      <label htmlFor="proyecto">Proyecto</label>
      <select id="proyecto" value={elegido ?? ""} disabled={desactivado} onChange={(evento) => alElegir(evento.target.value === "" ? null : evento.target.value)}>
        <option value="">{INBOX}</option>
        {proyectos.map((nombre) => (
          <option key={nombre} value={nombre}>
            {nombre}
          </option>
        ))}
      </select>
      {lista !== null && lista.truncada && <p className="detalle">Solo se muestran los primeros proyectos.</p>}
      {aviso !== null && (
        <p role="status" className="aviso">
          {aviso}
        </p>
      )}
    </div>
  );
}
