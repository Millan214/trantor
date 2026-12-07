import { vi } from "vitest";
import type { Altavoz, OyentesDeAltavoz } from "../../src/voz/altavoz";
import type { Conexion, OyentesDeConexion } from "../../src/voz/conexion";
import type { Microfono, OyentesDeGrabacion } from "../../src/voz/grabadora";
import type { DependenciasDeVoz } from "../../src/voz/useVoz";
import type { OyentesDeVozLocal, VozLocal } from "../../src/voz/vozLocal";

export const TURNO = "11111111-1111-4111-8111-111111111111";

export function vozFalsa(opciones: { vozLocal?: boolean } = {}) {
  let disponible = opciones.vozLocal ?? false;
  let oyentesDeVozLocal: OyentesDeVozLocal | null = null;
  let oyentesDeGrabacion: OyentesDeGrabacion | null = null;
  let oyentesDeConexion: OyentesDeConexion | null = null;
  let oyentesDeAltavoz: OyentesDeAltavoz | null = null;
  const stream = { id: "stream-falso" } as unknown as MediaStream;
  const microfono: Microfono & { grabar: ReturnType<typeof vi.fn>; parar: ReturnType<typeof vi.fn> } = {
    stream,
    formato: "audio/webm;codecs=opus",
    grabar: vi.fn((oyentes: OyentesDeGrabacion) => {
      oyentesDeGrabacion = oyentes;
    }),
    parar: vi.fn(() => {
      const oyentes = oyentesDeGrabacion;
      oyentesDeGrabacion = null;
      oyentes?.alTrozo(new Blob(["ultimo"]));
      oyentes?.alTerminar("parada");
    }),
  };
  const conexion = {
    abrir: vi.fn(async () => undefined),
    enviar: vi.fn((_mensaje: unknown) => true),
    enviarAudio: vi.fn(() => true),
    cerrar: vi.fn(),
  } satisfies Conexion;
  const altavoz = {
    desbloquear: vi.fn(),
    empezar: vi.fn(),
    agregar: vi.fn(),
    terminar: vi.fn(),
    callar: vi.fn(),
    nivel: vi.fn(() => 0),
  } satisfies Altavoz;
  const vozLocal = {
    disponible: vi.fn(() => disponible),
    desbloquear: vi.fn(),
    decir: vi.fn((_id: string, _texto: string) => disponible),
    callar: vi.fn(),
    soltar: vi.fn(),
  } satisfies VozLocal;
  const dependencias: DependenciasDeVoz = {
    abrirMicrofono: vi.fn(async () => microfono),
    crearConexion: vi.fn((oyentes: OyentesDeConexion) => {
      oyentesDeConexion = oyentes;
      return conexion;
    }),
    nuevoId: () => TURNO,
    crearAltavoz: vi.fn((oyentes: OyentesDeAltavoz) => {
      oyentesDeAltavoz = oyentes;
      return altavoz;
    }),
    crearVozLocal: vi.fn((oyentes: OyentesDeVozLocal) => {
      oyentesDeVozLocal = oyentes;
      return vozLocal;
    }),
  };
  return {
    stream,
    microfono,
    conexion,
    dependencias,
    grabacion: () => oyentesDeGrabacion,
    altavoz,
    servidor: () => oyentesDeConexion as OyentesDeConexion,
    sonido: () => oyentesDeAltavoz as OyentesDeAltavoz,
    vozLocal,
    local: () => oyentesDeVozLocal as OyentesDeVozLocal,
    cambiarVozLocal: (valor: boolean) => {
      disponible = valor;
      oyentesDeVozLocal?.alCambiarDisponible(valor);
    },
    enviados: () => conexion.enviar.mock.calls.map(([mensaje]) => mensaje as unknown),
  };
}
