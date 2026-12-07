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
  it("dibuja el aura del botón con elementos decorativos que los lectores de pantalla ignoran", () => {
    render(<BotonHablar proyecto={null} alSalir={vi.fn()} comprobarSesion={vi.fn(async () => undefined)} alProyectoDesconocido={vi.fn()} dependencias={vozFalsa().dependencias} />);
    const aura = document.querySelector(".aura");
    expect(aura).not.toBeNull();
    const anillos = Array.from(document.querySelectorAll(".aura-anillo"));
    expect(anillos.length).toBeGreaterThan(0);
    expect(anillos.every((anillo) => anillo.getAttribute("aria-hidden") === "true")).toBe(true);
    expect(aura?.hasAttribute("aria-hidden")).toBe(false);
    expect(aura?.getAttribute("data-fase")).toBe("reposo");
    expect(screen.getByRole("button", { name: "Hablar" }).closest(".aura")).toBe(aura);
  });

  it("anima la escucha y la espera solo con CSS del archivo", () => {
    expect(CSS).toMatch(/@keyframes latido/);
    expect(CSS).toMatch(/@keyframes respiracion/);
    expect(CSS).toMatch(/\.aura\[data-fase="escuchando"\][^{]*\{[^}]*animation:[^}]*latido/);
    expect(CSS).toMatch(/\.aura\[data-fase="pensando"\][^{]*\{[^}]*animation:[^}]*respiracion/);
  });

  it("respeta prefers-reduced-motion quitando animaciones y transiciones", () => {
    const bloque = bloqueDeMenosMovimiento();
    expect(bloque).toMatch(/animation:\s*none/);
    expect(bloque).toMatch(/transition:\s*none/);
  });

  it("no usa atributos style de React ni voice-glow, y solo grabadora.ts pide el micrófono", () => {
    const archivos = fuentes(join(RAIZ, "src"));
    for (const archivo of archivos) {
      const texto = readFileSync(archivo, "utf8");
      expect(texto, archivo).not.toMatch(/style=\{/);
      expect(texto, archivo).not.toMatch(/dangerouslySetInnerHTML|innerHTML/);
      expect(texto, archivo).not.toMatch(/voice-glow|useMicrophone/);
      if (!archivo.endsWith("grabadora.ts")) expect(texto, archivo).not.toMatch(/getUserMedia/);
    }
    const paquete = JSON.parse(readFileSync(join(RAIZ, "package.json"), "utf8")) as { dependencies: Record<string, string> };
    expect(Object.keys(paquete.dependencies).sort()).toEqual(["react", "react-dom"]);
  });
});
