import { useCallback, useEffect, useState } from "react";
import { api, esSinSesion, mensajeDeError } from "../api";
import type { Dispositivo } from "../api";
import { fechaYHora } from "../fechas";
import { Solicitudes } from "./Solicitudes";

interface Propiedades {
  alPerderSesion: () => void;
  alRevocarPropio: () => void;
}

export function Dispositivos({ alPerderSesion, alRevocarPropio }: Propiedades) {
  const [dispositivos, setDispositivos] = useState<Dispositivo[] | null>(null);
  const [confirmando, setConfirmando] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  const cargar = useCallback(async (): Promise<void> => {
    try {
      setDispositivos(await api.dispositivos());
    } catch (fallo) {
      if (esSinSesion(fallo)) alPerderSesion();
      else setError(mensajeDeError(fallo));
    }
  }, [alPerderSesion]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  async function revocar(dispositivo: Dispositivo): Promise<void> {
    setOcupado(true);
    setError(null);
    try {
      await api.revocar(dispositivo.id);
      setConfirmando(null);
      if (dispositivo.actual) {
        alRevocarPropio();
        return;
      }
      await cargar();
    } catch (fallo) {
      if (esSinSesion(fallo)) alPerderSesion();
      else setError(mensajeDeError(fallo));
    } finally {
      setOcupado(false);
    }
  }

  return (
    <main className="pantalla">
      <h1>Dispositivos</h1>
      <Solicitudes alPerderSesion={alPerderSesion} />
      <section aria-labelledby="titulo-emparejados">
        <h2 id="titulo-emparejados">Emparejados</h2>
        {error !== null && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        {dispositivos === null ? (
          <p>Cargando…</p>
        ) : (
          <ul aria-label="Dispositivos emparejados" className="tarjetas">
            {dispositivos.map((dispositivo) => (
              <li key={dispositivo.id} className="tarjeta">
                <p className="nombre">
                  {dispositivo.nombre}
                  {dispositivo.actual && <span className="etiqueta">Este dispositivo</span>}
                </p>
                <p className="detalle">Último uso: {fechaYHora(dispositivo.ultimoUso)}</p>
                <p className="detalle">Caduca: {fechaYHora(dispositivo.caduca)}</p>
                {confirmando === dispositivo.id ? (
                  <div className="acciones">
                    <span>{dispositivo.actual ? "¿Revocar este dispositivo? Tendrás que volver a emparejarlo." : "¿Seguro?"}</span>
                    <button type="button" className="peligro" disabled={ocupado} onClick={() => void revocar(dispositivo)}>
                      Sí, revocar
                    </button>
                    <button type="button" className="secundario" disabled={ocupado} onClick={() => setConfirmando(null)}>
                      No
                    </button>
                  </div>
                ) : (
                  <div className="acciones">
                    <button type="button" className="secundario" aria-label={`Revocar ${dispositivo.nombre}`} onClick={() => setConfirmando(dispositivo.id)}>
                      Revocar
                    </button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
