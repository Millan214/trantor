import { CuadroDeTexto } from "./CuadroDeTexto";
import { useVoz } from "../voz/useVoz";
import type { DependenciasDeVoz } from "../voz/useVoz";
import type { FaseDeVoz } from "../voz/maquina";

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

const HABLANDO = "Giskard está hablando…";

const ACTIVAS: ReadonlySet<FaseDeVoz> = new Set(["reposo", "escuchando", "error"]);

export function BotonHablar({ proyecto, alSalir, comprobarSesion, alProyectoDesconocido, dependencias }: Propiedades) {
  const { estado, pulsar, enviarTexto, alternarEscritura } = useVoz({ proyecto, alSalir, comprobarSesion, alProyectoDesconocido, dependencias });
  const escuchando = estado.fase === "escuchando";
  const hablando = estado.fase === "reposo" && estado.voz === "hablando";
  const anuncio = estado.fase === "error" ? (estado.error ?? "") : hablando ? HABLANDO : ESTADOS[estado.fase];

  return (
    <section className="hablar" aria-label="Hablar con Giskard">
      <div className="aura" data-fase={estado.fase}>
        <span className="aura-anillo" aria-hidden="true" />
        <span className="aura-anillo aura-anillo-segundo" aria-hidden="true" />
        <button type="button" className="boton-hablar" aria-pressed={escuchando} disabled={!ACTIVAS.has(estado.fase)} onClick={pulsar}>
          {ETIQUETAS[estado.fase]}
        </button>
      </div>
      <p role="status" aria-live="polite" className={estado.fase === "error" ? "estado-voz error" : "estado-voz"}>
        {anuncio}
      </p>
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
        </section>
      )}
    </section>
  );
}
