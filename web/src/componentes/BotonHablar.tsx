import { useId } from "react";
import { AnilloDeVoz } from "./AnilloDeVoz";
import { CuadroDeTexto } from "./CuadroDeTexto";
import { useVoz } from "../voz/useVoz";
import type { DependenciasDeVoz } from "../voz/useVoz";
import type { FaseDeVoz, FuenteDeVoz } from "../voz/maquina";
import type { PreferenciaDeVoz } from "../protocolo";

interface Propiedades {
  proyecto: string | null;
  alSalir: (motivo: "revocado" | "caducado") => void;
  comprobarSesion: () => Promise<void>;
  alProyectoDesconocido: () => void;
  dependencias?: DependenciasDeVoz;
}

const ETIQUETAS: Readonly<Record<FaseDeVoz, string>> = {
  reposo: "Hablar",
  "pidiendo-permiso": "Abriendo el micrófono…",
  escuchando: "Terminar",
  enviando: "Enviando…",
  transcribiendo: "Transcribiendo…",
  pensando: "Pensando…",
  error: "Hablar",
};

const ESTADOS: Readonly<Record<Exclude<FaseDeVoz, "error">, string>> = {
  reposo: "Pulsa para hablar.",
  "pidiendo-permiso": "Pidiendo permiso para el micrófono…",
  escuchando: "Te escucho. Pulsa otra vez para terminar.",
  enviando: "Enviando el audio…",
  transcribiendo: "Pasando tu voz a texto…",
  pensando: "Giskard está pensando…",
};

const HABLANDO: Readonly<Record<FuenteDeVoz, string>> = {
  elevenlabs: "Giskard está hablando (ElevenLabs)…",
  local: "Giskard está hablando (voz del móvil)…",
};

const OPCIONES_DE_VOZ: readonly { valor: PreferenciaDeVoz; nombre: string }[] = [
  { valor: "elevenlabs", nombre: "ElevenLabs" },
  { valor: "local", nombre: "Voz del móvil" },
  { valor: "callada", nombre: "Sin voz" },
];

const SIN_VOZ_LOCAL = "Este móvil no tiene una voz en español.";

const ACTIVAS: ReadonlySet<FaseDeVoz> = new Set(["reposo", "escuchando", "error"]);

export function BotonHablar({ proyecto, alSalir, comprobarSesion, alProyectoDesconocido, dependencias }: Propiedades) {
  const { estado, stream, pulsar, enviarTexto, alternarEscritura, preferencia, vozLocalDisponible, elegirVoz, callar, nivelDelAltavoz } = useVoz({
    proyecto,
    alSalir,
    comprobarSesion,
    alProyectoDesconocido,
    dependencias,
  });
  const idSinVozLocal = useId();
  const escuchando = estado.fase === "escuchando";
  const libre = estado.fase === "reposo";
  const hablando = libre && estado.voz === "hablando";
  const sonando = libre && estado.voz !== "callada";
  const anuncio = estado.fase === "error" ? (estado.error ?? "") : hablando ? HABLANDO[estado.fuenteDeVoz ?? "elevenlabs"] : ESTADOS[estado.fase];

  return (
    <section className="hablar" aria-label="Hablar con Giskard">
      <div className="aura" data-fase={estado.fase}>
        <AnilloDeVoz estado={estado} stream={stream} nivelDelAltavoz={nivelDelAltavoz} />
        <button type="button" className="boton-hablar" aria-pressed={escuchando} disabled={!ACTIVAS.has(estado.fase)} onClick={pulsar}>
          {ETIQUETAS[estado.fase]}
        </button>
      </div>
      <p role="status" aria-live="polite" className={estado.fase === "error" ? "estado-voz error" : "estado-voz"}>
        {anuncio}
      </p>
      {sonando && (
        <button type="button" className="secundario boton-callar" onClick={callar}>
          Callar
        </button>
      )}
      <div className="selector-voz">
        <div role="group" aria-label="Voz de Giskard" className="opciones-voz">
          {OPCIONES_DE_VOZ.map(({ valor, nombre }) => {
            const sinVozLocal = valor === "local" && !vozLocalDisponible;
            return (
              <button
                key={valor}
                type="button"
                className="opcion-voz"
                aria-pressed={preferencia === valor}
                disabled={sinVozLocal}
                aria-describedby={sinVozLocal ? idSinVozLocal : undefined}
                onClick={() => elegirVoz(valor)}
              >
                {nombre}
              </button>
            );
          })}
        </div>
        {!vozLocalDisponible && (
          <p id={idSinVozLocal} className="detalle">
            {SIN_VOZ_LOCAL}
          </p>
        )}
      </div>
      <button type="button" className="secundario boton-escribir" aria-expanded={estado.escribir} onClick={alternarEscritura}>
        Escribir
      </button>
      {estado.escribir && <CuadroDeTexto alEnviar={enviarTexto} ocupado={estado.fase !== "reposo" && estado.fase !== "error"} />}
      {estado.avisoDeVoz !== null && <p className="aviso-voz">{estado.avisoDeVoz}</p>}
      {estado.transcripcion !== null && <p className="transcripcion">Has dicho: {estado.transcripcion}</p>}
      {estado.respuesta !== null && (
        <section className="respuesta" aria-labelledby="titulo-respuesta">
          <h2 id="titulo-respuesta">Última respuesta</h2>
          <p>{estado.respuesta}</p>
          {estado.boveda !== null && estado.boveda.archivos.length > 0 && <p className="guardado">Guardado en {estado.boveda.archivos.join(", ")}</p>}
          {estado.boveda?.aviso != null && <p className="aviso-boveda">{estado.boveda.aviso}</p>}
        </section>
      )}
    </section>
  );
}
