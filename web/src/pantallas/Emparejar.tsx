import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { ErrorDeApi, api, mensajeDeError } from "../api";
import type { Dispositivo } from "../api";
import { hora } from "../fechas";

interface Propiedades {
  alEmparejar: (dispositivo: Dispositivo) => void;
  aviso?: string | null;
  intervaloMs?: number;
}

interface Espera {
  solicitud: string;
  codigo: string;
  caduca: string;
}

const MAXIMO_NOMBRE = 40;

export function Emparejar({ alEmparejar, aviso = null, intervaloMs = 3000 }: Propiedades) {
  const [nombre, setNombre] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [espera, setEspera] = useState<Espera | null>(null);

  useEffect(() => {
    if (espera === null) return undefined;
    let vigente = true;
    let temporizador: ReturnType<typeof setTimeout> | undefined;
    const terminar = (mensaje: string): void => {
      setEspera(null);
      setError(mensaje);
    };
    const consultar = async (): Promise<void> => {
      try {
        const estado = await api.estadoDeSolicitud(espera.solicitud);
        if (!vigente) return;
        if (estado.estado === "aprobada") alEmparejar(estado.dispositivo);
        else if (estado.estado === "rechazada") terminar("La solicitud se ha rechazado.");
        else if (estado.estado === "caducada") terminar("La solicitud ha caducado. Vuelve a intentarlo.");
        else temporizador = setTimeout(consultar, intervaloMs);
      } catch (fallo) {
        if (vigente) terminar(mensajeDeError(fallo));
      }
    };
    temporizador = setTimeout(consultar, intervaloMs);
    return () => {
      vigente = false;
      clearTimeout(temporizador);
    };
  }, [espera, intervaloMs, alEmparejar]);

  async function emparejar(evento: FormEvent<HTMLFormElement>): Promise<void> {
    evento.preventDefault();
    const limpio = nombre.trim();
    if (limpio === "") {
      setError("Escribe un nombre para este dispositivo.");
      return;
    }
    setError(null);
    setEnviando(true);
    try {
      const resultado = await api.emparejar(limpio);
      if (resultado.tipo === "emparejado") alEmparejar(resultado.dispositivo);
      else setEspera({ solicitud: resultado.solicitud, codigo: resultado.codigo, caduca: resultado.caduca });
    } catch (fallo) {
      if (fallo instanceof ErrorDeApi && fallo.codigo === "ya-emparejado") {
        try {
          alEmparejar(await api.sesion());
          return;
        } catch (otro) {
          setError(mensajeDeError(otro));
          return;
        }
      }
      setError(mensajeDeError(fallo));
    } finally {
      setEnviando(false);
    }
  }

  return (
    <main className="pantalla">
      <h1>Emparejar este dispositivo</h1>
      {aviso !== null && (
        <p role="status" className="aviso">
          {aviso}
        </p>
      )}
      {espera === null ? (
        <form className="formulario" onSubmit={(evento) => void emparejar(evento)} noValidate>
          <label htmlFor="nombre-dispositivo">Nombre de este dispositivo</label>
          <input
            id="nombre-dispositivo"
            type="text"
            autoComplete="off"
            maxLength={MAXIMO_NOMBRE}
            placeholder="Por ejemplo, Móvil"
            value={nombre}
            onChange={(evento) => setNombre(evento.target.value)}
          />
          <button type="submit" disabled={enviando}>
            Emparejar
          </button>
          {error !== null && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
        </form>
      ) : (
        <section className="espera" aria-labelledby="titulo-espera">
          <h2 id="titulo-espera">Falta la aprobación</h2>
          <p>Abre Giskard en un dispositivo ya emparejado, ve a Dispositivos y aprueba la solicitud con este código:</p>
          <p className="codigo" aria-label="Código de emparejamiento">
            {espera.codigo}
          </p>
          <p>La solicitud caduca a las {hora(espera.caduca)}.</p>
          <button type="button" className="secundario" onClick={() => setEspera(null)}>
            Cancelar
          </button>
        </section>
      )}
    </main>
  );
}
