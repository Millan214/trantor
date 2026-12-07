import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { Emparejar } from "../src/pantallas/Emparejar";
import { dispositivo, simularRed } from "./apoyo/red";

function escribirNombre(nombre: string): void {
  fireEvent.change(screen.getByLabelText("Nombre de este dispositivo"), { target: { value: nombre } });
  fireEvent.click(screen.getByRole("button", { name: "Emparejar" }));
}

const PENDIENTE = { estado: 202, cuerpo: { solicitud: "s".repeat(43), codigo: "012345", caduca: "2026-12-06T10:05:00.000Z" } };

describe("Emparejar", () => {
  it("empareja directamente el primer dispositivo", async () => {
    const llamadas = simularRed({ "POST /api/emparejar": { estado: 201, cuerpo: { dispositivo: dispositivo() } } });
    const alEmparejar = vi.fn();
    render(<Emparejar alEmparejar={alEmparejar} />);
    escribirNombre("  Móvil  ");
    await waitFor(() => expect(alEmparejar).toHaveBeenCalledWith(dispositivo()));
    expect(llamadas[0]?.cuerpo).toEqual({ nombre: "Móvil" });
  });

  it("no envía un nombre vacío", () => {
    const llamadas = simularRed({});
    render(<Emparejar alEmparejar={vi.fn()} />);
    escribirNombre("   ");
    expect(llamadas).toHaveLength(0);
    expect(screen.getByRole("alert").textContent).toBe("Escribe un nombre para este dispositivo.");
  });

  it("muestra el aviso que le pasan", () => {
    simularRed({});
    render(<Emparejar alEmparejar={vi.fn()} aviso="La sesión ha caducado." />);
    expect(screen.getByRole("status").textContent).toBe("La sesión ha caducado.");
  });

  it("espera la aprobación enseñando el código y reclama la sesión con el secreto", async () => {
    const llamadas = simularRed({
      "POST /api/emparejar": PENDIENTE,
      "POST /api/emparejar/estado": [
        { estado: 200, cuerpo: { estado: "pendiente" } },
        { estado: 201, cuerpo: { estado: "aprobada", dispositivo: dispositivo() } },
      ],
    });
    const alEmparejar = vi.fn();
    render(<Emparejar alEmparejar={alEmparejar} intervaloMs={10} />);
    escribirNombre("Portátil");
    expect(await screen.findByText("012345")).toBeTruthy();
    await waitFor(() => expect(alEmparejar).toHaveBeenCalledWith(dispositivo()));
    const consultas = llamadas.filter((llamada) => llamada.ruta === "/api/emparejar/estado");
    expect(consultas.length).toBeGreaterThanOrEqual(2);
    expect(consultas[0]?.cuerpo).toEqual({ solicitud: "s".repeat(43) });
  });

  it("vuelve al formulario si la solicitud se rechaza", async () => {
    simularRed({ "POST /api/emparejar": PENDIENTE, "POST /api/emparejar/estado": { estado: 200, cuerpo: { estado: "rechazada" } } });
    render(<Emparejar alEmparejar={vi.fn()} intervaloMs={10} />);
    escribirNombre("Portátil");
    expect((await screen.findByRole("alert")).textContent).toBe("La solicitud se ha rechazado.");
    expect(screen.getByLabelText("Nombre de este dispositivo")).toBeTruthy();
  });

  it("avisa si la solicitud caduca", async () => {
    simularRed({ "POST /api/emparejar": PENDIENTE, "POST /api/emparejar/estado": { estado: 200, cuerpo: { estado: "caducada" } } });
    render(<Emparejar alEmparejar={vi.fn()} intervaloMs={10} />);
    escribirNombre("Portátil");
    expect((await screen.findByRole("alert")).textContent).toBe("La solicitud ha caducado. Vuelve a intentarlo.");
  });

  it("deja cancelar la espera", async () => {
    const llamadas = simularRed({ "POST /api/emparejar": PENDIENTE, "POST /api/emparejar/estado": { estado: 200, cuerpo: { estado: "pendiente" } } });
    render(<Emparejar alEmparejar={vi.fn()} intervaloMs={10} />);
    escribirNombre("Portátil");
    fireEvent.click(await screen.findByRole("button", { name: "Cancelar" }));
    const hechas = llamadas.length;
    await new Promise((resolver) => setTimeout(resolver, 50));
    expect(llamadas.length).toBe(hechas);
    expect(screen.getByLabelText("Nombre de este dispositivo")).toBeTruthy();
  });

  it("enseña el mensaje propio del código de error, no el texto del servidor", async () => {
    simularRed({ "POST /api/emparejar": { estado: 429, cuerpo: { error: "solicitudes-llenas", mensaje: "<b>Texto del servidor</b>" } } });
    render(<Emparejar alEmparejar={vi.fn()} />);
    escribirNombre("Portátil");
    const alerta = await screen.findByRole("alert");
    expect(alerta.textContent).toBe("Hay demasiadas solicitudes pendientes. Espera unos minutos.");
  });

  it("si ya estaba emparejado, recupera la sesión", async () => {
    simularRed({
      "POST /api/emparejar": { estado: 409, cuerpo: { error: "ya-emparejado", mensaje: "Este dispositivo ya está emparejado." } },
      "GET /api/sesion": { estado: 200, cuerpo: { dispositivo: dispositivo() } },
    });
    const alEmparejar = vi.fn();
    render(<Emparejar alEmparejar={alEmparejar} />);
    escribirNombre("Móvil");
    await waitFor(() => expect(alEmparejar).toHaveBeenCalledWith(dispositivo()));
  });
});
