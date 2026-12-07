import { useCallback, useEffect, useState } from "react";
import { api, esSinSesion, mensajeDeError } from "../api";
import type { Decision, SolicitudPendiente } from "../api";
import { hora } from "../fechas";

interface Propiedades {
  alPerderSesion: () => void;
  intervaloMs?: number;
}

type Aviso = { tipo: "status" | "alert"; texto: string } | null;

const CODIGO = /^[0-9]{6}$/;

export function Solicitudes({ alPerderSesion, intervaloMs = 5000 }: Propiedades) {
  const [solicitudes, setSolicitudes] = useState<SolicitudPendiente[]>([]);
  const [codigos, setCodigos] = useState<Record<string, string>>({});
  const [aviso, setAviso] = useState<Aviso>(null);
  const [ocupado, setOcupado] = useState(false);

  const cargar = useCallback(async (): Promise<void> => {
    try {
      setSolicitudes(await api.solicitudes());
    } catch (fallo) {
      if (esSinSesion(fallo)) alPerderSesion();
    }
  }, [alPerderSesion]);

  useEffect(() => {
    void cargar();
    const intervalo = setInterval(() => void cargar(), intervaloMs);
    return () => clearInterval(intervalo);
  }, [cargar, intervaloMs]);

  async function decidir(solicitud: SolicitudPendiente, decision: Decision): Promise<void> {
    const codigo = codigos[solicitud.id] ?? "";
    if (decision === "aprobar" && !CODIGO.test(codigo)) {
      setAviso({ tipo: "alert", texto: "El código tiene 6 cifras." });
      return;
    }
    setOcupado(true);
    setAviso(null);
    try {
      const resultado = decision === "aprobar" ? await api.decidir(solicitud.id, decision, codigo) : await api.decidir(solicitud.id, decision);
      setAviso({ tipo: "status", texto: resultado === "aprobada" ? `«${solicitud.nombre}» ya puede usar Giskard.` : `Has rechazado «${solicitud.nombre}».` });
    } catch (fallo) {
      if (esSinSesion(fallo)) {
        alPerderSesion();
        return;
      }
      setAviso({ tipo: "alert", texto: mensajeDeError(fallo) });
    } finally {
      setOcupado(false);
      await cargar();
    }
  }

  return (
    <section aria-labelledby="titulo-solicitudes">
      <h2 id="titulo-solicitudes">Solicitudes de emparejamiento</h2>
      {aviso !== null && (
        <p role={aviso.tipo} className={aviso.tipo === "alert" ? "error" : "aviso"}>
          {aviso.texto}
        </p>
      )}
      {solicitudes.length === 0 ? (
        <p>No hay solicitudes pendientes.</p>
      ) : (
        <ul aria-label="Solicitudes pendientes" className="tarjetas">
          {solicitudes.map((solicitud) => (
            <li key={solicitud.id} className="tarjeta">
              <p className="nombre">{solicitud.nombre}</p>
              <p className="detalle">Caduca a las {hora(solicitud.caduca)}</p>
              <label htmlFor={`codigo-${solicitud.id}`}>Código de {solicitud.nombre}</label>
              <input
                id={`codigo-${solicitud.id}`}
                type="text"
                inputMode="numeric"
                autoComplete="off"
                maxLength={6}
                value={codigos[solicitud.id] ?? ""}
                onChange={(evento) => setCodigos({ ...codigos, [solicitud.id]: evento.target.value.trim() })}
              />
              <div className="acciones">
                <button type="button" disabled={ocupado} onClick={() => void decidir(solicitud, "aprobar")}>
                  Aprobar
                </button>
                <button type="button" className="secundario" disabled={ocupado} onClick={() => void decidir(solicitud, "rechazar")}>
                  Rechazar
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
