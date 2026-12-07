import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Aplicacion } from "../src/Aplicacion";
import { dispositivo, simularRed } from "./apoyo/red";

describe("Aplicacion", () => {
  it("lleva a emparejar si el dispositivo no tiene sesión", async () => {
    simularRed({ "GET /api/sesion": { estado: 401, cuerpo: { error: "sesion", mensaje: "Este dispositivo no está emparejado." } } });
    render(<Aplicacion />);
    expect(await screen.findByRole("heading", { name: "Emparejar este dispositivo" })).toBeTruthy();
  });

  it("explica que la sesión ha caducado", async () => {
    simularRed({ "GET /api/sesion": { estado: 401, cuerpo: { error: "sesion-caducada", mensaje: "La sesión de este dispositivo ha caducado. Vuelve a emparejarlo." } } });
    render(<Aplicacion />);
    expect((await screen.findByRole("status")).textContent).toBe("La sesión de este dispositivo ha caducado. Vuelve a emparejarlo.");
  });

  it("rechaza a quien no es el dueño", async () => {
    simularRed({ "GET /api/sesion": { estado: 403, cuerpo: { error: "identidad", mensaje: "Esta web solo es para su dueño." } } });
    render(<Aplicacion />);
    expect((await screen.findByRole("alert")).textContent).toBe("Esta web solo es para su dueño.");
  });

  it("deja reintentar si no hay red", async () => {
    simularRed({ "GET /api/sesion": [new TypeError("sin red"), { estado: 200, cuerpo: { dispositivo: dispositivo() } }] });
    render(<Aplicacion />);
    expect((await screen.findByRole("alert")).textContent).toBe("No hay conexión con el servidor.");
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByRole("navigation", { name: "Secciones" })).toBeTruthy();
  });

  it("con sesión enseña la navegación y cambia de sección", async () => {
    simularRed({
      "GET /api/sesion": { estado: 200, cuerpo: { dispositivo: dispositivo() } },
      "GET /api/dispositivos": { estado: 200, cuerpo: { dispositivos: [dispositivo()] } },
      "GET /api/emparejamientos": { estado: 200, cuerpo: { solicitudes: [] } },
      "GET /api/registro": { estado: 200, cuerpo: { registro: [] } },
      "GET /api/proyectos": { estado: 200, cuerpo: { proyectos: [], truncada: false, disponible: true } },
    });
    render(<Aplicacion />);
    const dispositivos = await screen.findByRole("button", { name: "Dispositivos" });
    fireEvent.click(dispositivos);
    expect(dispositivos.getAttribute("aria-current")).toBe("page");
    expect(await screen.findByRole("heading", { name: "Dispositivos" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Registro" }));
    expect(await screen.findByRole("heading", { name: "Registro" })).toBeTruthy();
  });

  it("al revocar el propio dispositivo vuelve a emparejar", async () => {
    simularRed({
      "GET /api/sesion": { estado: 200, cuerpo: { dispositivo: dispositivo() } },
      "GET /api/dispositivos": { estado: 200, cuerpo: { dispositivos: [dispositivo()] } },
      "GET /api/emparejamientos": { estado: 200, cuerpo: { solicitudes: [] } },
      "GET /api/proyectos": { estado: 200, cuerpo: { proyectos: [], truncada: false, disponible: true } },
      "POST /api/dispositivos/revocar": { estado: 200, cuerpo: { revocado: "x" } },
    });
    render(<Aplicacion />);
    fireEvent.click(await screen.findByRole("button", { name: "Dispositivos" }));
    fireEvent.click(await screen.findByRole("button", { name: "Revocar Móvil" }));
    fireEvent.click(screen.getByRole("button", { name: "Sí, revocar" }));
    expect(await screen.findByRole("heading", { name: "Emparejar este dispositivo" })).toBeTruthy();
    expect(screen.getByRole("status").textContent).toBe("Has revocado este dispositivo.");
  });
});
