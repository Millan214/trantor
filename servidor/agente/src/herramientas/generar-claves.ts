import { generarClaves } from "./claves.js";

const ruta = process.argv[2];
if (ruta === undefined || ruta === "") {
  process.stderr.write("uso: node generar-claves.js <archivo nuevo para la clave privada, fuera del repositorio>\n");
  process.exit(64);
}
process.stdout.write(`${generarClaves(ruta)}\n`);
if (process.platform === "win32") {
  process.stderr.write(
    "aviso: en Windows el modo 0600 no protege el archivo; guárdalo en una carpeta solo tuya, fuera del repositorio, y bórralo cuando la clave esté en Railway\n",
  );
}
