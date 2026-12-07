import { describe, expect, it } from "vitest";
import { ErrorDeApi, api, esSinSesion } from "../src/api";
import { dispositivo, simularRed } from "./apoyo/red";

describe("api", () => {
  it("lee la sesión del dispositivo", async () => {
    const llamadas = simularRed({ "GET /api/sesion": { estado: 200, cuerpo: { dispositivo: dispositivo() } } });
    expect(await api.sesion()).toEqual(dispositivo());
    expect(llamadas[0]?.credenciales).toBe("same-origin");
  });

  it("convierte un 401 en un error de sesión con el mensaje propio", async () => {
    simularRed({ "GET /api/sesion": { estado: 401, cuerpo: { error: "sesion-caducada", mensaje: "Otro texto" } } });
    const error = await api.sesion().catch((fallo: unknown) => fallo);
    expect(error).toBeInstanceOf(ErrorDeApi);
    expect(esSinSesion(error)).toBe(true);
    expect((error as ErrorDeApi).codigo).toBe("sesion-caducada");
    expect((error as ErrorDeApi).message).toBe("La sesión de este dispositivo ha caducado. Vuelve a emparejarlo.");
  });

  it("da un mensaje propio si no hay red", async () => {
    simularRed({ "GET /api/sesion": new TypeError("Failed to fetch") });
    const error = (await api.sesion().catch((fallo: unknown) => fallo)) as ErrorDeApi;
    expect(error.codigo).toBe("red");
    expect(error.message).toBe("No hay conexión con el servidor.");
    expect(esSinSesion(error)).toBe(false);
  });

  it("da un mensaje propio si el error no trae mensaje", async () => {
    simularRed({ "POST /api/emparejar": { estado: 429, cuerpo: { statusCode: 429, error: "demasiadas-peticiones" } } });
    const error = (await api.emparejar("Móvil").catch((fallo: unknown) => fallo)) as ErrorDeApi;
    expect(error.codigo).toBe("demasiadas-peticiones");
    expect(error.message).toBe("Demasiados intentos. Espera un poco.");
  });

  it("empareja enviando JSON y distingue el emparejamiento directo de la solicitud", async () => {
    const llamadas = simularRed({
      "POST /api/emparejar": [
        { estado: 201, cuerpo: { dispositivo: dispositivo() } },
        { estado: 202, cuerpo: { solicitud: "s".repeat(43), codigo: "012345", caduca: "2026-12-06T10:05:00.000Z" } },
      ],
    });
    expect(await api.emparejar("Móvil")).toEqual({ tipo: "emparejado", dispositivo: dispositivo() });
    expect(await api.emparejar("Portátil")).toEqual({ tipo: "pendiente", solicitud: "s".repeat(43), codigo: "012345", caduca: "2026-12-06T10:05:00.000Z" });
    expect(llamadas[0]?.cabeceras["content-type"]).toBe("application/json");
    expect(llamadas[1]?.cuerpo).toEqual({ nombre: "Portátil" });
  });

  it("consulta el estado de una solicitud con el secreto en el cuerpo", async () => {
    const llamadas = simularRed({
      "POST /api/emparejar/estado": [
        { estado: 200, cuerpo: { estado: "pendiente" } },
        { estado: 201, cuerpo: { estado: "aprobada", dispositivo: dispositivo() } },
      ],
    });
    expect(await api.estadoDeSolicitud("s".repeat(43))).toEqual({ estado: "pendiente" });
    expect(await api.estadoDeSolicitud("s".repeat(43))).toEqual({ estado: "aprobada", dispositivo: dispositivo() });
    expect(llamadas[0]?.cuerpo).toEqual({ solicitud: "s".repeat(43) });
  });

  it("lista y decide solicitudes; al rechazar no manda código", async () => {
    const solicitud = { id: "B".repeat(22), nombre: "Portátil", creada: "2026-12-06T10:00:00.000Z", caduca: "2026-12-06T10:05:00.000Z" };
    const llamadas = simularRed({
      "GET /api/emparejamientos": { estado: 200, cuerpo: { solicitudes: [solicitud] } },
      "POST /api/emparejamientos/decidir": (cuerpo) => ({ estado: 200, cuerpo: { estado: (cuerpo as { decision: string }).decision === "aprobar" ? "aprobada" : "rechazada" } }),
    });
    expect(await api.solicitudes()).toEqual([solicitud]);
    expect(await api.decidir("B".repeat(22), "aprobar", "123456")).toBe("aprobada");
    expect(await api.decidir("B".repeat(22), "rechazar")).toBe("rechazada");
    expect(llamadas[1]?.cuerpo).toEqual({ id: "B".repeat(22), decision: "aprobar", codigo: "123456" });
    expect(llamadas[2]?.cuerpo).toEqual({ id: "B".repeat(22), decision: "rechazar" });
  });

  it("lista y revoca dispositivos por POST con el id en el cuerpo", async () => {
    const llamadas = simularRed({
      "GET /api/dispositivos": { estado: 200, cuerpo: { dispositivos: [dispositivo()] } },
      "POST /api/dispositivos/revocar": { estado: 200, cuerpo: { revocado: "A".repeat(22) } },
    });
    expect(await api.dispositivos()).toEqual([dispositivo()]);
    await api.revocar("A".repeat(22));
    expect(llamadas[1]?.cuerpo).toEqual({ id: "A".repeat(22) });
  });

  it("lee el registro", async () => {
    const suceso = { fecha: "2026-12-06T10:00:00.000Z", evento: "emparejado", nombre: "Móvil", detalle: "primero" };
    simularRed({ "GET /api/registro": { estado: 200, cuerpo: { registro: [suceso] } } });
    expect(await api.registro()).toEqual([suceso]);
  });

  it("lee los proyectos y descarta lo que no es texto", async () => {
    simularRed({ "GET /api/proyectos": { estado: 200, cuerpo: { proyectos: ["Casa", 3, "Trabajo"], truncada: false, disponible: true } } });
    expect(await api.proyectos()).toEqual({ proyectos: ["Casa", "Trabajo"], truncada: false, disponible: true });
  });
});

describe("mensajes de error", () => {
  it("no muestra el texto del servidor: usa el propio del código o del estado", async () => {
    simularRed({
      "GET /api/sesion": [
        { estado: 403, cuerpo: { error: "codigo-incorrecto", mensaje: "Texto inventado" } },
        { estado: 418, cuerpo: { error: "otro-codigo", mensaje: "Texto inventado" } },
      ],
    });
    expect(((await api.sesion().catch((fallo: unknown) => fallo)) as ErrorDeApi).message).toBe("El código no coincide.");
    expect(((await api.sesion().catch((fallo: unknown) => fallo)) as ErrorDeApi).message).toBe("Algo ha fallado en el servidor.");
  });
});
