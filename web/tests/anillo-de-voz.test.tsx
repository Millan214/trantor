import { act, fireEvent, render, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AnilloDeVoz, estadoDelAnillo, nivelDelAnillo, nivelSintetico } from "../src/componentes/AnilloDeVoz";
import { animacionesPermitidas, useAnimaciones } from "../src/animaciones";
import { BotonHablar } from "../src/componentes/BotonHablar";
import { ESTADO_INICIAL } from "../src/voz/maquina";
import type { EstadoDeVoz } from "../src/voz/maquina";
import { useVoz } from "../src/voz/useVoz";
import { TURNO, vozFalsa } from "./apoyo/voz";

function con(cambios: Partial<EstadoDeVoz>): EstadoDeVoz {
  return { ...ESTADO_INICIAL, ...cambios };
}

function consultaFalsa(reducir: boolean) {
  const oyentes = new Set<() => void>();
  const consulta = {
    matches: reducir,
    addEventListener: (_tipo: string, oyente: () => void) => oyentes.add(oyente),
    removeEventListener: (_tipo: string, oyente: () => void) => oyentes.delete(oyente),
  };
  const matchMedia = vi.fn((_texto: string) => consulta);
  return {
    matchMedia,
    cambiar(valor: boolean) {
      consulta.matches = valor;
      for (const oyente of oyentes) oyente();
    },
    oyentes,
  };
}

function Sonda() {
  return <p>{useAnimaciones() ? "con movimiento" : "quieto"}</p>;
}

describe("estado del anillo", () => {
  it("escucha mientras graba, procesa mientras envía, transcribe o piensa, y habla cuando suena Giskard", () => {
    expect(estadoDelAnillo(con({ fase: "escuchando" }))).toBe("listening");
    expect(estadoDelAnillo(con({ fase: "enviando" }))).toBe("processing");
    expect(estadoDelAnillo(con({ fase: "transcribiendo" }))).toBe("processing");
    expect(estadoDelAnillo(con({ fase: "pensando" }))).toBe("processing");
    expect(estadoDelAnillo(con({ fase: "reposo", voz: "hablando", fuenteDeVoz: "elevenlabs" }))).toBe("speaking");
    expect(estadoDelAnillo(con({ fase: "reposo", voz: "hablando", fuenteDeVoz: "local" }))).toBe("speaking");
  });

  it("en lo demás espera", () => {
    expect(estadoDelAnillo(con({ fase: "reposo" }))).toBe("idle");
    expect(estadoDelAnillo(con({ fase: "reposo", voz: "preparando" }))).toBe("idle");
    expect(estadoDelAnillo(con({ fase: "pidiendo-permiso" }))).toBe("idle");
    expect(estadoDelAnillo(con({ fase: "error" }))).toBe("idle");
  });
});

describe("nivel del anillo", () => {
  it("con ElevenLabs sigue el nivel del altavoz", () => {
    const altavoz = vi.fn(() => 0.7);
    expect(nivelDelAnillo(con({ voz: "hablando", fuenteDeVoz: "elevenlabs" }), altavoz, 0)).toBe(0.7);
    expect(altavoz).toHaveBeenCalledTimes(1);
  });

  it("con la voz del móvil, que no da audio, usa un nivel sintético suave", () => {
    const altavoz = vi.fn(() => 0.9);
    const nivel = nivelDelAnillo(con({ voz: "hablando", fuenteDeVoz: "local" }), altavoz, 1234);
    expect(nivel).toBe(nivelSintetico(1234));
    expect(altavoz).not.toHaveBeenCalled();
  });

  it("sin voz de Giskard es 0", () => {
    const altavoz = vi.fn(() => 0.9);
    expect(nivelDelAnillo(con({ fase: "pensando" }), altavoz, 0)).toBe(0);
    expect(nivelDelAnillo(con({ voz: "preparando", fuenteDeVoz: "elevenlabs" }), altavoz, 0)).toBe(0);
    expect(altavoz).not.toHaveBeenCalled();
  });

  it("el nivel sintético se mueve entre 0,2 y 0,6", () => {
    const niveles = Array.from({ length: 400 }, (_, indice) => nivelSintetico(indice * 25));
    expect(Math.min(...niveles)).toBeGreaterThanOrEqual(0.2);
    expect(Math.max(...niveles)).toBeLessThanOrEqual(0.6);
    expect(Math.max(...niveles) - Math.min(...niveles)).toBeGreaterThan(0.15);
  });
});

describe("animaciones", () => {
  it("se permiten sin matchMedia y salvo con prefers-reduced-motion: reduce", () => {
    vi.stubGlobal("matchMedia", undefined);
    expect(animacionesPermitidas()).toBe(true);
    const sin = consultaFalsa(false);
    vi.stubGlobal("matchMedia", sin.matchMedia);
    expect(animacionesPermitidas()).toBe(true);
    expect(sin.matchMedia).toHaveBeenCalledWith("(prefers-reduced-motion: reduce)");
    vi.stubGlobal("matchMedia", consultaFalsa(true).matchMedia);
    expect(animacionesPermitidas()).toBe(false);
  });

  it("useAnimaciones sigue los cambios de la preferencia y deja de escuchar al desmontar", () => {
    const consulta = consultaFalsa(false);
    vi.stubGlobal("matchMedia", consulta.matchMedia);
    const vista = render(<Sonda />);
    expect(vista.getByText("con movimiento")).toBeTruthy();
    act(() => consulta.cambiar(true));
    expect(vista.getByText("quieto")).toBeTruthy();
    vista.unmount();
    expect(consulta.oyentes.size).toBe(0);
  });
});

describe("AnilloDeVoz", () => {
  it("es decorativo: los lectores de pantalla lo ignoran", () => {
    render(<AnilloDeVoz estado={ESTADO_INICIAL} stream={null} nivelDelAltavoz={() => 0} />);
    const anillo = document.querySelector(".anillo-voz");
    expect(anillo?.getAttribute("aria-hidden")).toBe("true");
    expect(anillo?.getAttribute("data-estado")).toBe("idle");
    expect(anillo?.querySelector("canvas")).not.toBeNull();
  });

  it("se queda quieto con prefers-reduced-motion", () => {
    vi.stubGlobal("matchMedia", consultaFalsa(true).matchMedia);
    render(<AnilloDeVoz estado={con({ fase: "escuchando" })} stream={null} nivelDelAltavoz={() => 0} />);
    const anillo = document.querySelector(".anillo-voz");
    expect(anillo?.getAttribute("data-estado")).toBe("listening");
    expect(anillo?.hasAttribute("data-quieto")).toBe(true);
  });
});

describe("anillo en el botón de hablar", () => {
  function estadoDelDibujo(): string | null {
    return document.querySelector(".anillo-voz")?.getAttribute("data-estado") ?? null;
  }

  it("sigue las fases del turno hasta que Giskard acaba de hablar", async () => {
    const voz = vozFalsa();
    render(<BotonHablar proyecto={null} alSalir={vi.fn()} comprobarSesion={vi.fn(async () => undefined)} alProyectoDesconocido={vi.fn()} dependencias={voz.dependencias} />);
    expect(estadoDelDibujo()).toBe("idle");
    const boton = document.querySelector("button.boton-hablar") as HTMLButtonElement;
    fireEvent.click(boton);
    await waitFor(() => expect(estadoDelDibujo()).toBe("listening"));
    fireEvent.click(boton);
    expect(estadoDelDibujo()).toBe("processing");
    act(() => voz.servidor().alMensaje({ tipo: "estado", id: TURNO, estado: "pensando" }));
    act(() => voz.servidor().alMensaje({ tipo: "respuesta", id: TURNO, texto: "Hola" }));
    act(() => voz.servidor().alMensaje({ tipo: "voz", id: TURNO, formato: "audio/mpeg" }));
    act(() => voz.servidor().alMensaje({ tipo: "voz-fin", id: TURNO, bytes: 2 }));
    expect(estadoDelDibujo()).toBe("idle");
    act(() => voz.sonido().alSonar(TURNO));
    expect(estadoDelDibujo()).toBe("speaking");
    act(() => voz.sonido().alAcabar(TURNO, true));
    expect(estadoDelDibujo()).toBe("idle");
  });

  it("useVoz da el nivel del altavoz, y 0 mientras no hay altavoz", () => {
    const voz = vozFalsa();
    const { result } = renderHook(() => useVoz({ proyecto: null, alSalir: vi.fn(), comprobarSesion: vi.fn(async () => undefined), alProyectoDesconocido: vi.fn(), dependencias: voz.dependencias }));
    expect(result.current.nivelDelAltavoz()).toBe(0);
    act(() => result.current.pulsar());
    voz.altavoz.nivel.mockReturnValue(0.5);
    expect(result.current.nivelDelAltavoz()).toBe(0.5);
  });
});
