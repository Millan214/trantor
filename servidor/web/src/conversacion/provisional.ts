import type { ManejadorDeTurno } from "./turno.js";

const SEGUNDOS = new Intl.NumberFormat("es-ES", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

export const manejadorProvisional: ManejadorDeTurno = async (turno) =>
  `He recibido ${SEGUNDOS.format(turno.duracionMs / 1000)} s de audio para «${turno.proyecto ?? "Inbox"}». La transcripción llega en F2.3.`;
