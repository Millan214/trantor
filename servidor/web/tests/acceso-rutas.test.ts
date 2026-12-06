import { afterEach, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { INACTIVIDAD_MS, VIDA_MS } from "../src/acceso/tokens.js";
import { MAXIMO_ACTIVOS } from "../src/acceso/almacen.js";
import { INICIO, ORIGEN_DE_PRUEBA, emparejarPrimero, pedir, prepararEntorno, tokenDe } from "./apoyo.js";
import type { Entorno } from "./apoyo.js";

const HORA = 60 * 60 * 1000;
let entorno: Entorno;

beforeEach(async () => {
  entorno = await prepararEntorno();
});

afterEach(async () => {
  await entorno.cerrar();
});

function eventos(): string[] {
  return entorno.registro.ultimos().map((suceso) => `${suceso.evento}${suceso.detalle === undefined ? "" : `:${suceso.detalle}`}`).reverse();
}

test("sin la cabecera de Tailscale, 403 y queda registrado", async () => {
  const respuesta = await pedir(entorno.aplicacion, { url: "/api/sesion", cabeceras: { "tailscale-user-login": undefined } });
  assert.equal(respuesta.statusCode, 403);
  assert.deepEqual(respuesta.json(), { error: "identidad", mensaje: "Esta web solo es para su dueño." });
  assert.deepEqual(eventos(), ["identidad-rechazada"]);
});

for (const valor of ["otra@example.com", "persona@example.com, persona@example.com", "persona@example.com "]) {
  test(`con la cabecera ${JSON.stringify(valor)}, 403 también antes de emparejar`, async () => {
    const respuesta = await pedir(entorno.aplicacion, { url: "/api/emparejar", cuerpo: { nombre: "x" }, cabeceras: { "tailscale-user-login": valor } });
    assert.equal(respuesta.statusCode, 403);
    assert.equal(entorno.almacen.activos(INICIO).length, 0);
  });
}

test("la identidad no distingue mayúsculas", async () => {
  const respuesta = await pedir(entorno.aplicacion, { url: "/api/emparejar", cuerpo: { nombre: "x" }, cabeceras: { "tailscale-user-login": "PERSONA@example.com" } });
  assert.equal(respuesta.statusCode, 201);
});

for (const [descripcion, origen] of [
  ["sin Origin", undefined],
  ["con otro Origin", "https://otra.example.com"],
  ["con Origin null", "null"],
  ["con el origen en http", ORIGEN_DE_PRUEBA.replace("https", "http")],
] as [string, string | undefined][]) {
  test(`un POST ${descripcion} se rechaza con 403 y queda registrado`, async () => {
    const respuesta = await pedir(entorno.aplicacion, { url: "/api/emparejar", cuerpo: { nombre: "x" }, cabeceras: { origin: origen } });
    assert.equal(respuesta.statusCode, 403);
    assert.equal(respuesta.json().error, "origen");
    assert.deepEqual(eventos(), ["origen-rechazado"]);
    assert.equal(entorno.almacen.activos(INICIO).length, 0);
  });
}

for (const tipo of ["text/plain", "application/x-www-form-urlencoded", "multipart/form-data; boundary=x", undefined]) {
  test(`un POST con Content-Type ${String(tipo)} se rechaza con 415`, async () => {
    const respuesta = await pedir(entorno.aplicacion, { url: "/api/emparejar", cuerpo: "{\"nombre\":\"x\"}", cabeceras: { "content-type": tipo } });
    assert.equal(respuesta.statusCode, 415);
    assert.equal(respuesta.json().error, "tipo-de-contenido");
    assert.equal(entorno.almacen.activos(INICIO).length, 0);
  });
}

test("el primer dispositivo se empareja solo con la cabecera y recibe la cookie", async () => {
  const respuesta = await pedir(entorno.aplicacion, { url: "/api/emparejar", cuerpo: { nombre: "Móvil" } });
  assert.equal(respuesta.statusCode, 201);
  const cookie = [respuesta.headers["set-cookie"]].flat()[0] ?? "";
  const atributos = cookie.split("; ").slice(1).sort();
  assert.deepEqual(atributos, ["HttpOnly", `Max-Age=${VIDA_MS / 1000}`, "Path=/", "SameSite=Strict", "Secure"]);
  const token = tokenDe(respuesta);
  assert.match(token, /^s1\.[A-Za-z0-9_-]{43}$/);
  const cuerpo = respuesta.json();
  assert.equal(cuerpo.dispositivo.nombre, "Móvil");
  assert.equal(JSON.stringify(cuerpo).includes(token), false);
  assert.deepEqual(eventos(), ["emparejado:primero"]);
  const guardado = await readFile(join(entorno.carpeta, "dispositivos.json"), "utf8");
  const registro = await readFile(join(entorno.carpeta, "registro.jsonl"), "utf8");
  for (const texto of [guardado, registro, entorno.salida.join("\n")]) assert.equal(texto.includes(token.slice(3)), false);
});

test("con la cookie, GET /api/sesion dice qué dispositivo es", async () => {
  const token = await emparejarPrimero(entorno, "Móvil");
  const respuesta = await pedir(entorno.aplicacion, { url: "/api/sesion", sesion: token });
  assert.equal(respuesta.statusCode, 200);
  const { dispositivo } = respuesta.json();
  assert.equal(dispositivo.nombre, "Móvil");
  assert.equal(dispositivo.hash, undefined);
});

test("sin cookie o con una que no vale, 401", async () => {
  await emparejarPrimero(entorno);
  for (const sesion of [undefined, `s1.${"A".repeat(43)}`, "basura"]) {
    const respuesta = await pedir(entorno.aplicacion, { url: "/api/sesion", ...(sesion === undefined ? {} : { sesion }) });
    assert.equal(respuesta.statusCode, 401);
    assert.deepEqual(respuesta.json(), { error: "sesion", mensaje: "Este dispositivo no está emparejado." });
  }
});

test("una cookie que no vale se borra", async () => {
  const respuesta = await pedir(entorno.aplicacion, { url: "/api/sesion", sesion: `s1.${"A".repeat(43)}` });
  assert.match(String(respuesta.headers["set-cookie"]), /^__Host-sesion=; Max-Age=0; Path=\/; HttpOnly; Secure; SameSite=Strict$/);
});

test("con un dispositivo ya activo, otro no se empareja solo con la cabecera", async () => {
  await emparejarPrimero(entorno);
  const respuesta = await pedir(entorno.aplicacion, { url: "/api/emparejar", cuerpo: { nombre: "Intruso" } });
  assert.notEqual(respuesta.statusCode, 201);
  assert.equal(respuesta.headers["set-cookie"], undefined);
  assert.equal(entorno.almacen.activos(INICIO).length, 1);
});

test("un dispositivo ya emparejado no vuelve a emparejarse", async () => {
  const token = await emparejarPrimero(entorno);
  const respuesta = await pedir(entorno.aplicacion, { url: "/api/emparejar", cuerpo: { nombre: "Otra vez" }, sesion: token });
  assert.equal(respuesta.statusCode, 409);
  assert.equal(respuesta.json().error, "ya-emparejado");
});

test("con EMPAREJAMIENTO_LIBRE_HASTA vigente se empareja solo con la cabecera, y queda registrado", async () => {
  await entorno.cerrar();
  entorno = await prepararEntorno({ emparejamientoLibreHasta: INICIO + 30 * 60_000 });
  await emparejarPrimero(entorno);
  const respuesta = await pedir(entorno.aplicacion, { url: "/api/emparejar", cuerpo: { nombre: "Recuperado" } });
  assert.equal(respuesta.statusCode, 201);
  assert.deepEqual(eventos(), ["emparejado:primero", "emparejado:libre"]);
  entorno.reloj.ahora = INICIO + 30 * 60_000;
  const tarde = await pedir(entorno.aplicacion, { url: "/api/emparejar", cuerpo: { nombre: "Tarde" } });
  assert.notEqual(tarde.statusCode, 201);
});

test(`con ${MAXIMO_ACTIVOS} activos no se empareja ninguno más`, async () => {
  await entorno.cerrar();
  entorno = await prepararEntorno({ emparejamientoLibreHasta: INICIO + 30 * 60_000 });
  for (let indice = 0; indice < MAXIMO_ACTIVOS; indice += 1) await entorno.almacen.crear(`d${indice}`, INICIO);
  const respuesta = await pedir(entorno.aplicacion, { url: "/api/emparejar", cuerpo: { nombre: "Uno más" } });
  assert.equal(respuesta.statusCode, 409);
  assert.equal(respuesta.json().error, "demasiados-dispositivos");
});

test("como mucho 5 intentos de emparejar por hora", async () => {
  const codigos: number[] = [];
  for (let intento = 0; intento < 6; intento += 1) {
    codigos.push((await pedir(entorno.aplicacion, { url: "/api/emparejar", cuerpo: { nombre: `d${intento}` } })).statusCode);
  }
  assert.equal(codigos[5], 429);
  const ultima = await pedir(entorno.aplicacion, { url: "/api/emparejar", cuerpo: { nombre: "otro" } });
  assert.deepEqual(ultima.json(), { error: "demasiadas-peticiones", mensaje: "Demasiados intentos. Espera un poco." });
});

for (const [descripcion, cuerpo] of [
  ["sin nombre", {}],
  ["con un nombre que no es texto", { nombre: 3 }],
  ["con un nombre demasiado largo", { nombre: "x".repeat(81) }],
  ["con campos de más", { nombre: "x", admin: true }],
  ["que no es JSON", "{nombre"],
  ["que es una lista", [{ nombre: "x" }]],
] as [string, unknown][]) {
  test(`un cuerpo ${descripcion} da 400 con un mensaje de la tabla`, async () => {
    const respuesta = await pedir(entorno.aplicacion, { url: "/api/emparejar", cuerpo });
    assert.equal(respuesta.statusCode, 400);
    assert.deepEqual(respuesta.json(), { error: "peticion-invalida", mensaje: "La petición no es válida." });
  });
}

test("el nombre se sanea al guardarlo", async () => {
  const respuesta = await pedir(entorno.aplicacion, { url: "/api/emparejar", cuerpo: { nombre: "<b>Móvil</b>‮" } });
  assert.equal(respuesta.json().dispositivo.nombre, "bMóvilb");
});

test("la lista de dispositivos marca el actual y no enseña hashes", async () => {
  await entorno.cerrar();
  entorno = await prepararEntorno({ emparejamientoLibreHasta: INICIO + 30 * 60_000 });
  const primero = await emparejarPrimero(entorno, "Primero");
  await emparejarPrimero(entorno, "Segundo");
  const respuesta = await pedir(entorno.aplicacion, { url: "/api/dispositivos", sesion: primero });
  assert.equal(respuesta.statusCode, 200);
  const { dispositivos } = respuesta.json() as { dispositivos: Record<string, unknown>[] };
  assert.deepEqual(dispositivos.map((dispositivo) => [dispositivo.nombre, dispositivo.actual]).sort(), [["Primero", true], ["Segundo", false]]);
  assert.ok(dispositivos.every((dispositivo) => dispositivo.hash === undefined));
  assert.deepEqual(Object.keys(dispositivos[0] ?? {}).sort(), ["actual", "caduca", "creado", "id", "nombre", "ultimoUso"]);
});

test("revocar otro dispositivo le quita el acceso y queda registrado", async () => {
  await entorno.cerrar();
  entorno = await prepararEntorno({ emparejamientoLibreHasta: INICIO + 30 * 60_000 });
  const primero = await emparejarPrimero(entorno, "Primero");
  const segundo = await emparejarPrimero(entorno, "Segundo");
  const id = (await pedir(entorno.aplicacion, { url: "/api/sesion", sesion: segundo })).json().dispositivo.id;
  const respuesta = await pedir(entorno.aplicacion, { url: "/api/dispositivos/revocar", cuerpo: { id }, sesion: primero });
  assert.equal(respuesta.statusCode, 200);
  assert.equal(respuesta.headers["set-cookie"], undefined);
  assert.equal((await pedir(entorno.aplicacion, { url: "/api/sesion", sesion: segundo })).statusCode, 401);
  assert.equal((await pedir(entorno.aplicacion, { url: "/api/sesion", sesion: primero })).statusCode, 200);
  assert.ok(eventos().includes("revocado:otro"));
});

test("revocar el propio borra la cookie", async () => {
  const token = await emparejarPrimero(entorno);
  const id = (await pedir(entorno.aplicacion, { url: "/api/sesion", sesion: token })).json().dispositivo.id;
  const respuesta = await pedir(entorno.aplicacion, { url: "/api/dispositivos/revocar", cuerpo: { id }, sesion: token });
  assert.equal(respuesta.statusCode, 200);
  assert.match(String(respuesta.headers["set-cookie"]), /^__Host-sesion=; Max-Age=0;/);
  assert.equal((await pedir(entorno.aplicacion, { url: "/api/sesion", sesion: token })).statusCode, 401);
  assert.ok(eventos().includes("revocado:propio"));
});

test("revocar un dispositivo que no existe da 404", async () => {
  const token = await emparejarPrimero(entorno);
  const respuesta = await pedir(entorno.aplicacion, { url: "/api/dispositivos/revocar", cuerpo: { id: "B".repeat(22) }, sesion: token });
  assert.equal(respuesta.statusCode, 404);
  assert.equal(respuesta.json().error, "dispositivo-desconocido");
});

test("revocar sin sesión no hace nada", async () => {
  const token = await emparejarPrimero(entorno);
  const id = (await pedir(entorno.aplicacion, { url: "/api/sesion", sesion: token })).json().dispositivo.id;
  const respuesta = await pedir(entorno.aplicacion, { url: "/api/dispositivos/revocar", cuerpo: { id } });
  assert.equal(respuesta.statusCode, 401);
  assert.equal(entorno.almacen.activos(INICIO).length, 1);
});

test("a los 30 días la sesión caduca, se registra una vez y la cookie se borra", async () => {
  const token = await emparejarPrimero(entorno);
  for (let dia = 1; dia < 30; dia += 1) {
    entorno.reloj.ahora = INICIO + dia * 24 * HORA;
    assert.equal((await pedir(entorno.aplicacion, { url: "/api/sesion", sesion: token })).statusCode, 200);
  }
  entorno.reloj.ahora = INICIO + VIDA_MS;
  const caducada = await pedir(entorno.aplicacion, { url: "/api/sesion", sesion: token });
  assert.equal(caducada.statusCode, 401);
  assert.equal(caducada.json().error, "sesion-caducada");
  assert.match(String(caducada.headers["set-cookie"]), /Max-Age=0/);
  assert.equal((await pedir(entorno.aplicacion, { url: "/api/sesion", sesion: token })).json().error, "sesion");
  assert.deepEqual(eventos().filter((evento) => evento.startsWith("caducado")), ["caducado"]);
});

test("a los 7 días sin uso la sesión caduca", async () => {
  const token = await emparejarPrimero(entorno);
  entorno.reloj.ahora = INICIO + INACTIVIDAD_MS;
  assert.equal((await pedir(entorno.aplicacion, { url: "/api/sesion", sesion: token })).json().error, "sesion-caducada");
});

test("el registro muestra los últimos sucesos, sin tokens", async () => {
  const token = await emparejarPrimero(entorno);
  await pedir(entorno.aplicacion, { url: "/api/sesion", cabeceras: { "tailscale-user-login": undefined } });
  const respuesta = await pedir(entorno.aplicacion, { url: "/api/registro", sesion: token });
  assert.equal(respuesta.statusCode, 200);
  assert.deepEqual(
    respuesta.json().registro.map((suceso: { evento: string }) => suceso.evento),
    ["identidad-rechazada", "emparejado"],
  );
  assert.equal(respuesta.body.includes(token.slice(3)), false);
});

test("el registro pide sesión", async () => {
  assert.equal((await pedir(entorno.aplicacion, { url: "/api/registro" })).statusCode, 401);
});

test("las rutas de /api no se guardan en caché", async () => {
  const respuesta = await pedir(entorno.aplicacion, { url: "/api/sesion" });
  assert.equal(respuesta.headers["cache-control"], "no-store");
});

for (const url of ["/%61pi/emparejar", "/%41pi/emparejar", "/a%70i/emparejar", "/api/empareja%72"]) {
  test(`la guardia no se salta con la ruta codificada ${url}`, async () => {
    const respuesta = await entorno.aplicacion.inject({ method: "POST", url, headers: { "content-type": "application/json" }, payload: "{\"nombre\":\"intruso\"}" });
    assert.notEqual(respuesta.statusCode, 201);
    assert.equal(respuesta.headers["set-cookie"], undefined);
    assert.equal(entorno.almacen.activos(INICIO).length, 0);
  });
}

for (const url of ["//api/emparejar", "/api;x/emparejar", "/api/emparejar;x", "/API/emparejar"]) {
  test(`una variante de la ruta ${url} no empareja`, async () => {
    const respuesta = await entorno.aplicacion.inject({ method: "POST", url, headers: { "content-type": "application/json" }, payload: "{\"nombre\":\"intruso\"}" });
    assert.notEqual(respuesta.statusCode, 201);
    assert.equal(entorno.almacen.activos(INICIO).length, 0);
  });
}

test("una ruta de /api codificada tampoco se guarda en caché", async () => {
  const respuesta = await pedir(entorno.aplicacion, { url: "/%61pi/sesion" });
  assert.equal(respuesta.headers["cache-control"], "no-store");
});

test("la caducidad que se enseña tiene en cuenta la inactividad", async () => {
  const token = await emparejarPrimero(entorno);
  const { dispositivo } = (await pedir(entorno.aplicacion, { url: "/api/sesion", sesion: token })).json();
  assert.equal(dispositivo.caduca, new Date(INICIO + INACTIVIDAD_MS).toISOString());
});

test("si no se puede escribir el registro, el emparejamiento sigue y el suceso sale por stdout", async () => {
  const { rm: borrar, mkdir: crearCarpeta } = await import("node:fs/promises");
  await borrar(join(entorno.carpeta, "registro.jsonl"), { force: true });
  await crearCarpeta(join(entorno.carpeta, "registro.jsonl"));
  const respuesta = await pedir(entorno.aplicacion, { url: "/api/emparejar", cuerpo: { nombre: "Móvil" } });
  assert.equal(respuesta.statusCode, 201);
  assert.ok(tokenDe(respuesta));
  assert.ok(entorno.salida.some((linea) => linea.includes("\"evento\":\"emparejado\"")));
});
