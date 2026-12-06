import { generarClaves } from "./claves.js";

const ruta = process.argv[2];
if (ruta === undefined || ruta === "") {
  process.stderr.write("uso: node generar-claves.js <archivo nuevo para la clave privada, fuera del repositorio>\n");
  process.exit(64);
}
process.stdout.write(`${generarClaves(ruta)}\n`);
