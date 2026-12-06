import { ejecutarClaveEnLinea } from "../clave-privada.js";

process.exitCode = await ejecutarClaveEnLinea(process.argv.slice(2), {
  esTerminal: process.stdout.isTTY === true,
  escribir: (texto) => process.stdout.write(texto),
  avisar: (texto) => process.stderr.write(texto),
});
