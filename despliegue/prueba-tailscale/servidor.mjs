import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const carpeta = fileURLToPath(new URL("./publico/", import.meta.url));

const archivos = new Map([
  ["/", ["index.html", "text/html; charset=utf-8"]],
  ["/index.html", ["index.html", "text/html; charset=utf-8"]],
  ["/app.js", ["app.js", "text/javascript; charset=utf-8"]],
  ["/sw.js", ["sw.js", "text/javascript; charset=utf-8"]],
  ["/manifest.webmanifest", ["manifest.webmanifest", "application/manifest+json"]],
  ["/icono-192.png", ["icono-192.png", "image/png"]],
  ["/icono-512.png", ["icono-512.png", "image/png"]],
]);

const cabecerasComunes = {
  "content-security-policy":
    "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; manifest-src 'self'; worker-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'",
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
  "permissions-policy": "microphone=(self), camera=(), geolocation=()",
  "cache-control": "no-store",
};

const servidor = createServer(async (peticion, respuesta) => {
  if (peticion.method !== "GET" && peticion.method !== "HEAD") {
    respuesta.writeHead(405, { ...cabecerasComunes, allow: "GET, HEAD" });
    respuesta.end();
    return;
  }
  const ruta = (peticion.url ?? "/").split("?")[0];
  const archivo = archivos.get(ruta);
  if (!archivo) {
    respuesta.writeHead(404, { ...cabecerasComunes, "content-type": "text/plain; charset=utf-8" });
    respuesta.end("no encontrado");
    return;
  }
  const [nombre, tipo] = archivo;
  let contenido;
  try {
    contenido = await readFile(carpeta + nombre);
  } catch {
    respuesta.writeHead(500, { ...cabecerasComunes, "content-type": "text/plain; charset=utf-8" });
    respuesta.end("error");
    return;
  }
  respuesta.writeHead(200, { ...cabecerasComunes, "content-type": tipo });
  respuesta.end(peticion.method === "HEAD" ? undefined : contenido);
});

servidor.listen(8080, "127.0.0.1");
