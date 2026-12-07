import { useCallback, useEffect, useState } from "react";
import { ErrorDeApi, api, mensajeDeError } from "./api";
import type { Dispositivo } from "./api";
import { Dispositivos } from "./pantallas/Dispositivos";
import { Emparejar } from "./pantallas/Emparejar";
import { Principal } from "./pantallas/Principal";
import { Registro } from "./pantallas/Registro";

type Seccion = "inicio" | "dispositivos" | "registro";

type Estado =
  | { tipo: "cargando" }
  | { tipo: "emparejar"; aviso: string | null }
  | { tipo: "fallo"; mensaje: string; reintentable: boolean }
  | { tipo: "dentro"; dispositivo: Dispositivo };

const SECCIONES: ReadonlyArray<readonly [Seccion, string]> = [
  ["inicio", "Hablar"],
  ["dispositivos", "Dispositivos"],
  ["registro", "Registro"],
];

export const AVISOS = {
  revocado: "Este dispositivo se ha revocado. Vuelve a emparejarlo.",
  caducado: "La sesión de este dispositivo ha caducado. Vuelve a emparejarlo.",
  propio: "Has revocado este dispositivo.",
  sesion: "Este dispositivo ya no está emparejado.",
} as const;

export type MotivoDeSalida = keyof typeof AVISOS;

export function Aplicacion() {
  const [estado, setEstado] = useState<Estado>({ tipo: "cargando" });
  const [seccion, setSeccion] = useState<Seccion>("inicio");

  const comprobarSesion = useCallback(async (): Promise<void> => {
    try {
      setEstado({ tipo: "dentro", dispositivo: await api.sesion() });
    } catch (fallo) {
      if (fallo instanceof ErrorDeApi && fallo.estado === 401) {
        setEstado({ tipo: "emparejar", aviso: fallo.codigo === "sesion-caducada" ? fallo.message : null });
      } else {
        setEstado({ tipo: "fallo", mensaje: mensajeDeError(fallo), reintentable: !(fallo instanceof ErrorDeApi && fallo.estado === 403) });
      }
    }
  }, []);

  useEffect(() => {
    void comprobarSesion();
  }, [comprobarSesion]);

  const salir = useCallback((motivo: MotivoDeSalida): void => {
    setSeccion("inicio");
    setEstado({ tipo: "emparejar", aviso: AVISOS[motivo] });
  }, []);
  const alPerderSesion = useCallback(() => salir("sesion"), [salir]);
  const alRevocarPropio = useCallback(() => salir("propio"), [salir]);
  const alEmparejar = useCallback((dispositivo: Dispositivo) => setEstado({ tipo: "dentro", dispositivo }), []);

  if (estado.tipo === "cargando") return <p className="cargando">Cargando…</p>;
  if (estado.tipo === "emparejar") return <Emparejar alEmparejar={alEmparejar} aviso={estado.aviso} />;
  if (estado.tipo === "fallo") {
    return (
      <main className="pantalla">
        <h1>Giskard</h1>
        <p role="alert" className="error">
          {estado.mensaje}
        </p>
        {estado.reintentable && (
          <button
            type="button"
            onClick={() => {
              setEstado({ tipo: "cargando" });
              void comprobarSesion();
            }}
          >
            Reintentar
          </button>
        )}
      </main>
    );
  }

  return (
    <div className="marco">
      <nav aria-label="Secciones" className="navegacion">
        {SECCIONES.map(([clave, nombre]) => (
          <button key={clave} type="button" aria-current={seccion === clave ? "page" : undefined} onClick={() => setSeccion(clave)}>
            {nombre}
          </button>
        ))}
      </nav>
      {seccion === "inicio" && <Principal salir={salir} comprobarSesion={comprobarSesion} />}
      {seccion === "dispositivos" && <Dispositivos alPerderSesion={alPerderSesion} alRevocarPropio={alRevocarPropio} />}
      {seccion === "registro" && <Registro alPerderSesion={alPerderSesion} />}
    </div>
  );
}
