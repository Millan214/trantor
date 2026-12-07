import type { ManejadorDeTurno } from "./turno.js";

export const manejadorProvisional: ManejadorDeTurno = async (peticion) =>
  `Anotado para «${peticion.proyecto ?? "Inbox"}». El asistente responderá en F2.6.`;
