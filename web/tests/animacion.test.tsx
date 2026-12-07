import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { BotonHablar } from "../src/componentes/BotonHablar";
import { vozFalsa } from "./apoyo/voz";

const RAIZ = join(__dirname, "..");
const CSS = readFileSync(join(RAIZ, "src", "estilos.css"), "utf8");

function fuentes(carpeta: string): string[] {
  return readdirSync(carpeta, { withFileTypes: true, recursive: true })
    .filter((entrada) => entrada.isFile() && /\.(ts|tsx)$/.test(entrada.name))
    .map((entrada) => join(entrada.parentPath, entrada.name));
}

function bloqueDeMenosMovimiento(): string {
  const inicio = CSS.indexOf("@media (prefers-reduced-motion: reduce)");
  expect(inicio).toBeGreaterThanOrEqual(0);
  return CSS.slice(inicio);
}

describe("animación del botón", () => {
  it("rodea el botón con el anillo de voice-ring, decorativo, sin cambiar el botón", () => {
    render(<BotonHablar proyecto={null} alSalir={vi.fn()} comprobarSesion={vi.fn(async () => undefined)} alProyectoDesconocido={vi.fn()} dependencias={vozFalsa().dependencias} />);
    const aura = document.querySelector(".aura");
    expect(aura).not.toBeNull();
    expect(aura?.hasAttribute("aria-hidden")).toBe(false);
    expect(aura?.getAttribute("data-fase")).toBe("reposo");
    const anillo = aura?.querySelector(".anillo-voz");
    expect(anillo?.getAttribute("aria-hidden")).toBe("true");
    expect(anillo?.querySelector("canvas")).not.toBeNull();
    const boton = screen.getByRole("button", { name: "Hablar" });
    expect(boton.closest(".aura")).toBe(aura);
    expect(anillo?.contains(boton)).toBe(false);
    expect(document.querySelectorAll(".aura-anillo")).toHaveLength(0);
  });

  it("ya no anima anillos en CSS: el movimiento lo pone el anillo", () => {
    expect(CSS).not.toMatch(/\.aura-anillo|@keyframes latido|@keyframes respiracion/);
  });

  it("respeta prefers-reduced-motion quitando animaciones y transiciones", () => {
    const bloque = bloqueDeMenosMovimiento();
    expect(bloque).toMatch(/animation:\s*none/);
    expect(bloque).toMatch(/transition:\s*none/);
  });

  it("no usa atributos style de React, ni voice-glow ni useMicrophone, y solo grabadora.ts pide el micrófono", () => {
    const archivos = fuentes(join(RAIZ, "src"));
    for (const archivo of archivos) {
      const texto = readFileSync(archivo, "utf8");
      expect(texto, archivo).not.toMatch(/style=\{/);
      expect(texto, archivo).not.toMatch(/dangerouslySetInnerHTML|innerHTML/);
      expect(texto, archivo).not.toMatch(/voice-glow|useMicrophone|hoverBend/);
      if (!archivo.endsWith("grabadora.ts")) expect(texto, archivo).not.toMatch(/getUserMedia/);
    }
    const paquete = JSON.parse(readFileSync(join(RAIZ, "package.json"), "utf8")) as { dependencies: Record<string, string> };
    expect(Object.keys(paquete.dependencies).sort()).toEqual(["react", "react-dom", "voice-ring"]);
    expect(paquete.dependencies["voice-ring"]).toBe("0.2.0");
  });

  it("solo AnilloDeVoz importa voice-ring", () => {
    const importan = fuentes(join(RAIZ, "src")).filter((archivo) => /from "voice-ring"/.test(readFileSync(archivo, "utf8")));
    expect(importan.map((archivo) => archivo.replace(/\\/g, "/").split("/src/")[1])).toEqual(["componentes/AnilloDeVoz.tsx"]);
  });
});
