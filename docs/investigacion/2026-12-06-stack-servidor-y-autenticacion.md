# Stack del servidor y de la PWA, y autenticación de RS3

Pregunta: ¿qué stack conviene para el servidor y la PWA de Trantor (F2.1) y cómo se monta encima la autenticación de RS3? Se comparan FastAPI con WebSockets y Node/TypeScript (Next.js o similar) en cinco puntos:

- passkeys y segundo factor con sesiones que caducan;
- lanzar el CLI de Claude Code y pasar su salida en tiempo real;
- recibir audio del móvil y enviar el de ElevenLabs;
- servir una PWA instalable que también cargue Tauri;
- RAM y coste en Railway.

Responde a la decisión pendiente «Servidor e interfaz» de `.claude/decisions.md` y desbloquea F1.7.

## Respuesta corta

Los dos lenguajes cubren todo lo que pide Trantor. La diferencia está en tres cosas:

- **Autenticación.** El ecosistema de passkeys en TypeScript es más completo. Trae librería de servidor y de navegador en el mismo lenguaje, y hay plugins con sesiones listas.
- **Next.js.** No admite WebSockets en sus rutas y obliga a un servidor propio.
- **Proveedores gestionados.** Los que dan passkeys y MFA gratis son pocos: Clerk los cobra desde 25 USD/mes.

Lo más sencillo parece una PWA estática hecha con Vite y un servidor ligero con WebSockets. Las passkeys se implementan en casa con una librería mantenida, y las sesiones se guardan en el volumen con caducidad.

## Opciones de stack

| Opción | Qué es | Auth de RS3 | CLI de Claude Code en tiempo real | Audio y ElevenLabs | PWA y Tauri | RAM y coste en Railway |
| --- | --- | --- | --- | --- | --- | --- |
| **A. FastAPI + PWA con Vite** | Servidor Python asíncrono con WebSockets nativos. La PWA es una SPA estática (React u otro) | `webauthn` de Duo Labs (py_webauthn, BSD-3, versión 3.0.1 en PyPI) para el servidor. En el navegador hace falta otra librería en JS. Sesiones y caducidad, a mano | `asyncio.create_subprocess_exec` lee el NDJSON de `claude -p --output-format stream-json` línea a línea | WebSocket nativo para el audio entrante. Cliente WebSocket a `stream-input` de ElevenLabs | La SPA se sirve como estáticos y Tauri carga la URL. La PWA no depende del servidor | Proceso pequeño. No he encontrado una cifra fiable de RAM en reposo |
| **B. Next.js** | Framework React con servidor propio | SimpleWebAuthn (servidor y navegador, Node 20+, v14 con algoritmos poscuánticos) o Better Auth con sus plugins de passkey y 2FA | `child_process.spawn` y lectura línea a línea, igual que A | **Las rutas de Next.js no aceptan WebSockets.** Hace falta un servidor propio (custom server) o `next-ws`, que parchea el interior de Next.js. El servidor propio desactiva optimizaciones | Guía oficial de PWA. Pero Tauri y la PWA cargan una app con SSR que solo funciona con el servidor encendido | Unos 90–95 MB en reposo en una prueba suelta. Precarga los módulos de todas las páginas |
| **C. Node ligero + PWA con Vite** | Servidor Node pequeño (Fastify, Hono o similar) con WebSockets y una SPA estática | SimpleWebAuthn o Better Auth, como B, sin depender de Next.js | Igual que B | WebSocket nativo del servidor, sin parches | Como A | Menos que B: no hay SSR ni precarga de páginas. Sin cifra medida |

En A y C la PWA es un conjunto de archivos estáticos. La pantalla abre aunque el servidor tarde, y el caché del service worker es más sencillo.

## Autenticación (RS3)

RS3 pide un inicio de sesión real, passkey o segundo factor, y sesiones que caducan.

| Vía | Qué cubre | Coste | Límites | Encaje |
| --- | --- | --- | --- | --- |
| **Passkeys en casa** (SimpleWebAuthn o py_webauthn) | La passkey es el inicio de sesión. Junta posesión del dispositivo y biometría o PIN, que ya son dos factores | 0 | Hay que programar el registro, la recuperación y las sesiones. El primer registro necesita un arranque seguro, por ejemplo un código de un solo uso en una variable de Railway | Los secretos se quedan en Railway (RS4). Las sesiones viven en el volumen y se revocan borrándolas |
| **Better Auth** (TypeScript) | Usuarios, sesiones con `expiresIn`, plugins de passkey y de 2FA | 0, se instala en tu servidor | Ha tenido avisos de seguridad: un 2FA saltable con `cookieCache` y un IDOR que permitía borrar passkeys en versiones antiguas. Hay que fijar la versión y vigilarla | Ahorra código de sesiones. Es más superficie que una librería de WebAuthn sola |
| **Clerk** (gestionado) | Todo, con interfaz ya hecha | El plan gratuito no trae passkeys ni MFA en producción. Pro cuesta 25 USD/mes | Sesión de 7 días en el plan gratuito. Los datos de inicio de sesión salen a un tercero | Choca con el presupuesto de `costes.md` y añade un tercero (RS11) |
| **Cloudflare Access delante** | Una capa de inicio de sesión antes de llegar a Railway. MFA propio con TOTP o WebAuthn (biometría del dispositivo o llave) | Gratis hasta 50 usuarios | El dominio tiene que pasar por Cloudflare. Los WebSockets y la instalación de la PWA tras Access no están comprobados. La documentación no habla de «passkey» como inicio de sesión principal | Buena segunda barrera: ninguna petición sin autenticar llega al servidor. No sustituye a las sesiones propias si Tauri o el reloj necesitan un token |

## Piezas comunes a cualquier stack

- **Claude Code:** `claude -p "..." --output-format stream-json --verbose --include-partial-messages` emite un evento JSON por línea, con los fragmentos de texto en `stream_event` y `text_delta`. También acepta entrada por stdin con `--input-format stream-json`, aunque el formato de esa entrada está mal documentado (issue #24594). Se llama al CLI sin modificar, como pide la decisión del 2026-12-05. Los dos lenguajes lo hacen igual de bien.
- **ElevenLabs:** el WebSocket `wss://api.elevenlabs.io/v1/text-to-speech/{voice_id}/stream-input` recibe texto a trozos y devuelve audio en MP3 u Opus. `eleven_flash_v2_5` es el modelo recomendado para baja latencia, y `eleven_v3` no sirve por esta vía. La clave va en la cabecera `xi-api-key` desde el servidor, nunca desde el navegador (RS4).
- **Servicios separados (RS6):** el CLI y la bóveda están en el contenedor del agente. Si la web es un servicio aparte, necesita un pequeño servidor interno en el agente, accesible solo por `agente.railway.internal`, que lance `claude`. Ese servidor interno también se escribe en el lenguaje elegido. Son dos procesos en dos servicios.
- **Tauri (RS12):** en Tauri v2 los comandos nativos solo los puede usar el código incluido en la app, salvo que una capability los abra a URL remotas con el campo `remote.urls`. Ahí se pone solo la URL del servidor. Esto vale igual para cualquier stack.

## Coste

- Cada servicio extra que pase 100–150 MB añade 1–1,5 USD/mes de RAM (10 USD por GB al mes según `costes.md`).
- El servicio web, sea cual sea el stack, debería caber en unos 100–200 MB. Con el agente (~1 GB) se queda dentro de los 20 USD del plan Pro.
- Clerk Pro añadiría 25 USD/mes y dejaría el plan por encima de lo previsto.

## Recomendación (mía)

Opción **C**, con passkeys en casa:

1. **Servidor y PWA en TypeScript.** Un servidor Node ligero con WebSockets nativos y la PWA en Vite como SPA estática. Así la PWA, el servidor, la librería de passkeys del navegador y la del servidor van en un solo lenguaje.
2. **Passkey como inicio de sesión único,** con SimpleWebAuthn. Sesiones en el volumen con caducidad corta e inactividad, y revocación al borrar. El primer registro, con un código de un solo uso que pones tú en Railway y que se borra después. Better Auth solo si programar las sesiones resulta más trabajo del esperado, y entonces con la versión fijada.
3. **Next.js no.** Obliga a un servidor propio para los WebSockets y su SSR no aporta nada a una app de un solo usuario que Tauri carga como ventana.
4. **Cloudflare Access como segunda barrera, más adelante.** Antes hay que comprobar que deja pasar los WebSockets y la instalación de la PWA.

Lo que pesa en contra de C es la voz local. Whisper y Piper son de Python, y si un día corren en el servidor hará falta un servicio Python aparte. Hoy la propuesta es que la transcripción corra en local, así que ese servicio no se necesita de entrada.

## Sin comprobar

- **RAM real en reposo de FastAPI y de un servidor Node ligero en Railway.** Solo hay una prueba de Next.js (90–95 MB) y un benchmark de WebSockets poco fiable. Hay que medirla tras desplegar.
- **Versión actual de las librerías.** SimpleWebAuthn aparece como v14 en las notas de versión, pero un espejo daba 10.0.2. py_webauthn aparece como 3.0.1, sin fecha. Hay que confirmarlo en npm y PyPI antes de fijarlas.
- **Si Cloudflare Access acepta passkeys como inicio de sesión principal,** y si deja pasar los WebSockets y la instalación de la PWA.
- **Si el plan gratuito de Clerk incluye passkeys.** Casi todas las fuentes dicen que no, pero un agregador dice que sí.
- **Si un service worker con manejador `fetch` sigue siendo obligatorio** para que Chrome en Android ofrezca instalar la PWA.
- **El formato de entrada `--input-format stream-json` de Claude Code,** que no está documentado.
- **Si los avisos de seguridad de Better Auth** están corregidos en la versión actual.

## Fuentes

Consultadas el 2026-12-06.

- SimpleWebAuthn, notas de versión: https://github.com/MasterKale/SimpleWebAuthn/releases
- SimpleWebAuthn en npm: https://npmjs.com/package/@simplewebauthn/server
- py_webauthn: https://duo-labs.github.io/py_webauthn y https://pypi.org/project/webauthn
- Better Auth, plugin de passkey: https://better-auth.com/docs/plugins/passkey
- Better Auth, plugin de 2FA: https://better-auth.com/docs/plugins/2fa
- Aviso de seguridad del plugin de passkey de Better Auth: https://advisories.gitlab.com/pkg/npm/@better-auth/passkey/
- Clerk, precios: https://clerk.com/pricing y https://clerk.com/articles/clerk-pricing-explained
- Cloudflare Access: https://www.cloudflare.com/products/access/
- Cloudflare, MFA independiente: https://developers.cloudflare.com/cloudflare-one/access-controls/access-settings/independent-mfa/
- Cloudflare, proveedores de identidad: https://developers.cloudflare.com/cloudflare-one/integrations/identity-providers/
- Claude Code sin interfaz: https://code.claude.com/docs/en/headless
- Issue sobre la entrada por stdin: https://github.com/anthropics/claude-code/issues/24594
- ElevenLabs, WebSocket de texto a voz: https://elevenlabs.io/docs/api-reference/text-to-speech/v-1-text-to-speech-voice-id-stream-input y https://elevenlabs.io/docs/developer-guides/how-to-use-websocket
- Tauri v2, capabilities: https://v2.tauri.app/reference/acl/capability/ y https://v2.tauri.app/security/capabilities/
- Next.js, guía de PWA: https://nextjs.org/docs/app/guides/progressive-web-apps
- Next.js, uso de memoria: https://nextjs.org/docs/app/guides/memory-usage
- Next.js, servidor propio: https://nextjs.org/docs/app/guides/custom-server
- WebSockets con Next.js: https://websocket.org/guides/frameworks/nextjs/ y https://socket.io/how-to/use-with-nextjs
- Prueba de memoria de Next.js frente a NGINX: https://markaicode.com/vs/nginx-vs-nextjs/
