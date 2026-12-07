import { useCallback, useEffect, useRef } from "react";
import { VoiceRing } from "voice-ring";
import type { VoiceOrbState } from "voice-ring";
import { useAnimaciones } from "../animaciones";
import type { EstadoDeVoz } from "../voz/maquina";

interface Propiedades {
  estado: EstadoDeVoz;
  stream: MediaStream | null;
  nivelDelAltavoz: () => number;
}

const TAMAÑO = 320;
const PROCESANDO: ReadonlySet<EstadoDeVoz["fase"]> = new Set(["enviando", "transcribiendo", "pensando"]);

export function estadoDelAnillo(estado: EstadoDeVoz): VoiceOrbState {
  if (estado.fase === "escuchando") return "listening";
  if (PROCESANDO.has(estado.fase)) return "processing";
  if (estado.fase === "reposo" && estado.voz === "hablando") return "speaking";
  return "idle";
}

export function nivelSintetico(milisegundos: number): number {
  const segundos = milisegundos / 1000;
  const vaiven = Math.sin(segundos * 2 * Math.PI * 0.9) * 0.6 + Math.sin(segundos * 2 * Math.PI * 2.3 + 1.1) * 0.4;
  return 0.4 + vaiven * 0.2;
}

export function nivelDelAnillo(estado: EstadoDeVoz, nivelDelAltavoz: () => number, milisegundos: number): number {
  if (estado.voz !== "hablando") return 0;
  if (estado.fuenteDeVoz === "local") return nivelSintetico(milisegundos);
  return nivelDelAltavoz();
}

export function AnilloDeVoz({ estado, stream, nivelDelAltavoz }: Propiedades) {
  const animaciones = useAnimaciones();
  const ultimo = useRef({ estado, nivelDelAltavoz });
  useEffect(() => {
    ultimo.current = { estado, nivelDelAltavoz };
  });
  const nivel = useCallback((): number => nivelDelAnillo(ultimo.current.estado, ultimo.current.nivelDelAltavoz, performance.now()), []);
  const anillo = estadoDelAnillo(estado);

  return (
    <div className="anillo-voz" aria-hidden="true" data-estado={anillo} data-quieto={animaciones ? undefined : ""}>
      <VoiceRing size={TAMAÑO} state={anillo} stream={anillo === "listening" ? stream : null} level={nivel} paused={!animaciones} theme="dark" />
    </div>
  );
}
