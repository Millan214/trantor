import { test } from "node:test";
import assert from "node:assert/strict";
import { VigiaDeCreditos } from "../src/voz/vigia.js";

const CLAVE = "sk_zqxwClaveDeVozDePrueba0123456789";

function fetchFalso(responder: () => Promise<Response> | Response): { fetch: typeof fetch; llamadas: { url: string; init: RequestInit }[] } {
  const llamadas: { url: string; init: RequestInit }[] = [];
  const falso = (async (url: string | URL | Request, init?: RequestInit) => {
    llamadas.push({ url: String(url), init: init ?? {} });
    return responder();
  }) as typeof fetch;
  return { fetch: falso, llamadas };
}

function suscripcion(usados: unknown, limite: unknown, estado = 200): Response {
  return new Response(JSON.stringify({ tier: "starter", character_count: usados, character_limit: limite }), { status: estado, headers: { "content-type": "application/json" } });
}

test("antes de consultar, el estado es desconocido", () => {
  const { fetch } = fetchFalso(() => suscripcion(0, 1000));
  assert.equal(new VigiaDeCreditos({ clave: CLAVE, fetch }).estado(), "desconocido");
});

test("consulta la suscripción con la clave en la cabecera y calcula lo que queda", async () => {
  const { fetch, llamadas } = fetchFalso(() => suscripcion(700, 1000));
  const vigia = new VigiaDeCreditos({ clave: CLAVE, fetch });
  await vigia.consultar();
  assert.equal(vigia.estado(), "disponible");
  assert.equal(vigia.restantes(), 300);
  const [llamada] = llamadas;
  assert.equal(llamada?.url, "https://api.elevenlabs.io/v1/user/subscription");
  assert.equal(llamada?.init.redirect, "error");
  assert.equal(new Headers(llamada?.init.headers).get("xi-api-key"), CLAVE);
  assert.equal(llamada?.url.includes(CLAVE), false);
});

test("con menos de 240 caracteres está agotado y con 240 todavía no", async () => {
  let usados = 761;
  const { fetch } = fetchFalso(() => suscripcion(usados, 1000));
  const vigia = new VigiaDeCreditos({ clave: CLAVE, fetch });
  await vigia.consultar();
  assert.equal(vigia.estado(), "agotado");
  usados = 760;
  await vigia.consultar();
  assert.equal(vigia.estado(), "disponible");
});

test("un 402 al hablar lo deja agotado hasta la siguiente consulta", async () => {
  const { fetch } = fetchFalso(() => suscripcion(0, 1000));
  const vigia = new VigiaDeCreditos({ clave: CLAVE, fetch });
  await vigia.consultar();
  vigia.marcarAgotado();
  assert.equal(vigia.estado(), "agotado");
  await vigia.consultar();
  assert.equal(vigia.estado(), "disponible");
});

for (const [descripcion, responder] of [
  ["un 401", () => suscripcion(0, 1000, 401)],
  ["un 500", () => suscripcion(0, 1000, 500)],
  ["un fallo de red", () => Promise.reject(new TypeError(`fetch failed ${CLAVE}`))],
  ["una respuesta que no es JSON", () => new Response("<html>", { status: 200, headers: { "content-type": "application/json" } })],
  ["una respuesta que no dice ser JSON", () => new Response(JSON.stringify({ character_count: 0, character_limit: 1 }), { status: 200, headers: { "content-type": "text/html" } })],
  ["campos que no son números enteros", () => suscripcion("0", 1000)],
  ["campos negativos", () => suscripcion(-1, 1000)],
  ["campos decimales", () => suscripcion(1.5, 1000)],
  ["una respuesta de más de 64 KiB", () => new Response(JSON.stringify({ character_count: 0, character_limit: 1000, relleno: "a".repeat(70 * 1024) }), { status: 200, headers: { "content-type": "application/json" } })],
] as [string, () => Promise<Response> | Response][]) {
  test(`${descripcion} deja el estado desconocido, que no bloquea`, async () => {
    const { fetch } = fetchFalso(responder);
    const vigia = new VigiaDeCreditos({ clave: CLAVE, fetch });
    await vigia.consultar();
    assert.equal(vigia.estado(), "desconocido");
    assert.equal(vigia.restantes(), null);
  });
}

test("una consulta fallida no borra lo último que se supo ni la marca de un 402", async () => {
  let fallar = false;
  const { fetch } = fetchFalso(() => (fallar ? suscripcion(0, 1000, 500) : suscripcion(0, 1000)));
  const vigia = new VigiaDeCreditos({ clave: CLAVE, fetch });
  await vigia.consultar();
  fallar = true;
  await vigia.consultar();
  assert.equal(vigia.estado(), "disponible");
  assert.equal(vigia.restantes(), 1000);
  vigia.marcarAgotado();
  await vigia.consultar();
  assert.equal(vigia.estado(), "agotado");
  assert.equal(vigia.restantes(), 1000);
});

test("un 402 que llega mientras hay una consulta en marcha no se borra al acabar esa consulta", async () => {
  let responder: (respuesta: Response) => void = () => undefined;
  const { fetch } = fetchFalso(() => new Promise<Response>((resolver) => (responder = resolver)));
  const vigia = new VigiaDeCreditos({ clave: CLAVE, fetch });
  const consulta = vigia.consultar();
  await new Promise((resolver) => setTimeout(resolver, 5));
  vigia.marcarAgotado();
  responder(suscripcion(0, 1000));
  await consulta;
  assert.equal(vigia.estado(), "agotado");
  assert.equal(vigia.restantes(), 1000);
});

test("si la consulta tarda más del plazo, desconocido", async () => {
  const { fetch } = fetchFalso(() => new Promise(() => undefined));
  const falso = (async (url: string | URL | Request, init?: RequestInit) => {
    const promesa = fetch(url, init);
    return Promise.race([
      promesa,
      new Promise<Response>((_resolver, rechazar) => init?.signal?.addEventListener("abort", () => rechazar(init.signal?.reason))),
    ]);
  }) as typeof fetch;
  const vigia = new VigiaDeCreditos({ clave: CLAVE, fetch: falso, plazoMs: 20 });
  await vigia.consultar();
  assert.equal(vigia.estado(), "desconocido");
});

test("vigila al arrancar y cada intervalo, y deja de hacerlo al parar", async () => {
  const { fetch, llamadas } = fetchFalso(() => suscripcion(0, 1000));
  const vigia = new VigiaDeCreditos({ clave: CLAVE, fetch, cadaMs: 20 });
  vigia.arrancar();
  await new Promise((resolver) => setTimeout(resolver, 70));
  vigia.parar();
  const hechas = llamadas.length;
  assert.ok(hechas >= 3, String(hechas));
  await new Promise((resolver) => setTimeout(resolver, 50));
  assert.equal(llamadas.length, hechas);
  assert.equal(vigia.estado(), "disponible");
});

test("por defecto consulta cada 10 minutos y el umbral es 240", () => {
  assert.equal(VigiaDeCreditos.CADA_MS, 10 * 60_000);
  assert.equal(VigiaDeCreditos.MINIMO, 240);
});
