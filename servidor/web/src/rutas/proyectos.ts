import type { Aplicacion } from "../aplicacion.js";
import type { Gancho } from "../acceso/guardia.js";
import type { Catalogo } from "../catalogo.js";
import { ErrorDelAgente } from "../cliente-agente.js";
import { responderError } from "../errores.js";

export function registrarRutaDeProyectos(aplicacion: Aplicacion, catalogo: Catalogo, exigirSesion: Gancho): void {
  aplicacion.get("/api/proyectos", { onRequest: exigirSesion }, async (_peticion, respuesta) => {
    try {
      return await catalogo.listar();
    } catch (error) {
      if (error instanceof ErrorDelAgente) return responderError(respuesta, "agente");
      throw error;
    }
  });
}
