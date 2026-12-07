import { useEffect, useState } from "react";
import { api, esSinSesion, mensajeDeError } from "../api";
import type { Suceso } from "../api";
import { fechaYHora } from "../fechas";

interface Propiedades {
  alPerderSesion: () => void;
}

const EVENTOS: Readonly<Record<string, string>> = {
  solicitado: "Solicitud de emparejamiento",
  emparejado: "Dispositivo emparejado",
  aprobado: "Solicitud aprobada",
  rechazado: "Solicitud rechazada",
  revocado: "Dispositivo revocado",
  caducado: "Sesión caducada",
  "identidad-rechazada": "Identidad rechazada",
  "origen-rechazado": "Origen rechazado",
};

const DETALLES: Readonly<Record<string, string>> = {
  primero: "primer dispositivo",
  libre: "emparejamiento libre",
  aprobado: "con aprobación",
  propio: "el propio",
  otro: "desde otro dispositivo",
  codigo: "código incorrecto",
  decision: "a mano",
};

function propio(tabla: Readonly<Record<string, string>>, clave: string | undefined): string | undefined {
  return clave !== undefined && Object.hasOwn(tabla, clave) ? tabla[clave] : undefined;
}

function describir(suceso: Suceso): string {
  const partes = [propio(EVENTOS, suceso.evento) ?? "Suceso desconocido"];
  if (suceso.nombre !== undefined) partes.push(`«${suceso.nombre}»`);
  const detalle = propio(DETALLES, suceso.detalle);
  if (detalle !== undefined) partes.push(detalle);
  if (suceso.suprimidos !== undefined) partes.push(`y ${suceso.suprimidos} más`);
  return partes.join(", ");
}

export function Registro({ alPerderSesion }: Propiedades) {
  const [sucesos, setSucesos] = useState<Suceso[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let vigente = true;
    api.registro().then(
      (leidos) => {
        if (vigente) setSucesos(leidos);
      },
      (fallo: unknown) => {
        if (!vigente) return;
        if (esSinSesion(fallo)) alPerderSesion();
        else setError(mensajeDeError(fallo));
      },
    );
    return () => {
      vigente = false;
    };
  }, [alPerderSesion]);

  return (
    <main className="pantalla">
      <h1>Registro</h1>
      <p className="detalle">Los últimos 50 sucesos de acceso, del más reciente al más antiguo.</p>
      {error !== null && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {sucesos === null && error === null && <p>Cargando…</p>}
      {sucesos !== null && sucesos.length === 0 && <p>Todavía no hay nada en el registro.</p>}
      {sucesos !== null && sucesos.length > 0 && (
        <ul aria-label="Últimos sucesos" className="registro">
          {sucesos.map((suceso, indice) => (
            <li key={`${suceso.fecha}-${indice}`}>
              <time dateTime={suceso.fecha}>{fechaYHora(suceso.fecha)}</time> <span>{describir(suceso)}</span>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
