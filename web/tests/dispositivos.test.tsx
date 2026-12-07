import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { Dispositivos } from "../src/pantallas/Dispositivos";
import { dispositivo, simularRed } from "./apoyo/red";

const PROPIO = dispositivo({ id: "A".repeat(22), nombre: "Móvil", actual: true });
const OTRO = dispositivo({ id: "C".repeat(22), nombre: "<i>Portátil</i>", actual: false });
const SOLICITUD = { id: "B".repeat(22), nombre: "Tableta", creada: "2026-12-06T10:00:00.000Z", caduca: "2026-12-06T10:05:00.000Z" };

function red(extra = {}) {
  return simularRed({
    "GET /api/dispositivos": { estado: 200, cuerpo: { dispositivos: [PROPIO, OTRO] } },
    "GET /api/emparejamientos": { estado: 200, cuerpo: { solicitudes: [] } },
    "POST /api/dispositivos/revocar": { estado: 200, cuerpo: { revocado: "x" } },
    ...extra,
  });
}

describe("Dispositivos", () => {
  it("lista los dispositivos, marca el propio y pinta los nombres como texto", async () => {
    red();
    render(<Dispositivos alPerderSesion={vi.fn()} alRevocarPropio={vi.fn()} />);
    const lista = await screen.findByRole("list", { name: "Dispositivos emparejados" });
    const elementos = within(lista).getAllByRole("listitem");
    expect(elementos).toHaveLength(2);
    expect(elementos[0]?.textContent).toContain("Este dispositivo");
    expect(elementos[1]?.textContent).toContain("<i>Portátil</i>");
    expect(lista.querySelector("i")).toBeNull();
  });

  it("revoca otro dispositivo tras confirmar y recarga la lista", async () => {
    const llamadas = red();
    const alRevocarPropio = vi.fn();
    render(<Dispositivos alPerderSesion={vi.fn()} alRevocarPropio={alRevocarPropio} />);
    fireEvent.click(await screen.findByRole("button", { name: "Revocar <i>Portátil</i>" }));
    expect(llamadas.some((llamada) => llamada.metodo === "POST")).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Sí, revocar" }));
    await waitFor(() => expect(llamadas.filter((llamada) => llamada.ruta === "/api/dispositivos").length).toBe(2));
    expect(llamadas.find((llamada) => llamada.metodo === "POST")?.cuerpo).toEqual({ id: "C".repeat(22) });
    expect(alRevocarPropio).not.toHaveBeenCalled();
  });

  it("deja cancelar la revocación", async () => {
    const llamadas = red();
    render(<Dispositivos alPerderSesion={vi.fn()} alRevocarPropio={vi.fn()} />);
    fireEvent.click(await screen.findByRole("button", { name: "Revocar <i>Portátil</i>" }));
    fireEvent.click(screen.getByRole("button", { name: "No" }));
    expect(screen.queryByRole("button", { name: "Sí, revocar" })).toBeNull();
    expect(llamadas.some((llamada) => llamada.metodo === "POST")).toBe(false);
  });

  it("al revocar el propio avisa a la aplicación", async () => {
    red();
    const alRevocarPropio = vi.fn();
    render(<Dispositivos alPerderSesion={vi.fn()} alRevocarPropio={alRevocarPropio} />);
    fireEvent.click(await screen.findByRole("button", { name: "Revocar Móvil" }));
    fireEvent.click(screen.getByRole("button", { name: "Sí, revocar" }));
    await waitFor(() => expect(alRevocarPropio).toHaveBeenCalled());
  });

  it("si la sesión ya no vale, avisa a la aplicación", async () => {
    simularRed({
      "GET /api/dispositivos": { estado: 401, cuerpo: { error: "sesion", mensaje: "Este dispositivo no está emparejado." } },
      "GET /api/emparejamientos": { estado: 401, cuerpo: { error: "sesion", mensaje: "Este dispositivo no está emparejado." } },
    });
    const alPerderSesion = vi.fn();
    render(<Dispositivos alPerderSesion={alPerderSesion} alRevocarPropio={vi.fn()} />);
    await waitFor(() => expect(alPerderSesion).toHaveBeenCalled());
  });

  it("aprueba una solicitud con su código", async () => {
    const llamadas = red({
      "GET /api/emparejamientos": [{ estado: 200, cuerpo: { solicitudes: [SOLICITUD] } }, { estado: 200, cuerpo: { solicitudes: [] } }],
      "POST /api/emparejamientos/decidir": { estado: 200, cuerpo: { estado: "aprobada" } },
    });
    render(<Dispositivos alPerderSesion={vi.fn()} alRevocarPropio={vi.fn()} />);
    const solicitudes = await screen.findByRole("list", { name: "Solicitudes pendientes" });
    fireEvent.change(within(solicitudes).getByLabelText("Código de Tableta"), { target: { value: "123456" } });
    fireEvent.click(within(solicitudes).getByRole("button", { name: "Aprobar" }));
    expect((await screen.findByText("«Tableta» ya puede usar Giskard.")).getAttribute("role")).toBe("status");
    expect(llamadas.find((llamada) => llamada.ruta === "/api/emparejamientos/decidir")?.cuerpo).toEqual({ id: "B".repeat(22), decision: "aprobar", codigo: "123456" });
  });

  it("no aprueba sin un código de 6 cifras", async () => {
    const llamadas = red({ "GET /api/emparejamientos": { estado: 200, cuerpo: { solicitudes: [SOLICITUD] } } });
    render(<Dispositivos alPerderSesion={vi.fn()} alRevocarPropio={vi.fn()} />);
    const solicitudes = await screen.findByRole("list", { name: "Solicitudes pendientes" });
    fireEvent.change(within(solicitudes).getByLabelText("Código de Tableta"), { target: { value: "12a" } });
    fireEvent.click(within(solicitudes).getByRole("button", { name: "Aprobar" }));
    expect((await screen.findByRole("alert")).textContent).toBe("El código tiene 6 cifras.");
    expect(llamadas.some((llamada) => llamada.ruta === "/api/emparejamientos/decidir")).toBe(false);
  });

  it("rechaza una solicitud sin código y enseña los errores", async () => {
    const llamadas = red({
      "GET /api/emparejamientos": { estado: 200, cuerpo: { solicitudes: [SOLICITUD] } },
      "POST /api/emparejamientos/decidir": { estado: 404, cuerpo: { error: "solicitud-desconocida", mensaje: "Esa solicitud ya no existe." } },
    });
    render(<Dispositivos alPerderSesion={vi.fn()} alRevocarPropio={vi.fn()} />);
    const solicitudes = await screen.findByRole("list", { name: "Solicitudes pendientes" });
    fireEvent.click(within(solicitudes).getByRole("button", { name: "Rechazar" }));
    expect((await screen.findByRole("alert")).textContent).toBe("Esa solicitud ya no existe.");
    expect(llamadas.find((llamada) => llamada.ruta === "/api/emparejamientos/decidir")?.cuerpo).toEqual({ id: "B".repeat(22), decision: "rechazar" });
  });
});
