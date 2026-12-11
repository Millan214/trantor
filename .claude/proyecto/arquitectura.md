# Arquitectura y tecnología

## Piezas

```
 Móvil (PWA)   Escritorio (Tauri)   Reloj (Kotlin)
      \               |                 /
       \              |                /
        +------ Servidor en Railway --+
                |            |
             Agente       Bóveda (volumen)
           (Claude Code)      |
                           GitHub (repo privado)
                              |
                         Tu ordenador
```

Cada cliente habla con el servidor de Railway, que accede al agente y a la bóveda. GitHub sincroniza la bóveda con tu ordenador.

## Bóveda

- Repositorio privado de GitHub, aparte de este. Railway guarda su copia maestra en un volumen y cada dispositivo trabaja sobre su copia.
- Estructura PARA con prefijos: `00 Inbox`, `01 Projects`, `02 Areas`, `03 Resources`, `04 Archive`.
- En su raíz, un archivo de instrucciones (AGENTS.md o CLAUDE.md) le dice al agente que guarde todo primero en `00 Inbox` y que lo depure solo cuando se le pida.
- La memoria entre conversaciones (RF11) vive en `03 Resources/Memoria`.
- **Regla fija:** pull antes de trabajar, push al acabar.
- El agente de Railway solo lee `boveda` y Trantor. Escribe en repositorios aparte (`boveda-giskard`, `trantor-giskard`), y lleva los cambios a la rama principal la pieza de RS2 tras tu «sí», o tú desde casa. Ver la decisión del 2026-12-06.

## Local primero

- En casa, el asistente trabaja sobre la copia local y hace push al terminar.
- Desde el móvil trabaja el agente de Railway en su propia rama, y tú fusionas desde casa.
- Los proyectos que hoy solo viven en el ordenador se suben antes a repositorios privados de GitHub.

## Railway

- Servidor ligero: guarda repositorios, bóveda y Claude Code. PySpark y las cargas pesadas se siguen ejecutando en tu ordenador.
- Railway ejecuta contenedores, no máquinas virtuales: lo instalado a mano se pierde al redesplegar. Claude Code y las herramientas van en la imagen; solo el volumen persiste.
- El contenedor del agente arranca como root solo para preparar el volumen y sincronizar los repositorios. Después hace `exec gosu agente tini -- …`, y no queda ningún proceso root ni ningún programa setuid en la imagen (RS6). No lleva `USER` en el Dockerfile: Railway monta el volumen como root y hace falta el `chown` del arranque. Tampoco `RAILWAY_RUN_UID`.
- El arranque se niega a seguir si Railway anuncia un dominio público o un proxy TCP (`RAILWAY_PUBLIC_DOMAIN`, `RAILWAY_TCP_PROXY_DOMAIN`).
- La imagen del agente se construye desde la raíz del repositorio con `despliegue/agente/Dockerfile`. El `.dockerignore` de la raíz es una lista blanca.
- La configuración de cada servicio vive en sus ajustes y variables de Railway, que solo cambia la persona. En el repositorio no hay `railway.json` ni Infrastructure as Code (decisión del 2026-12-06). La tabla de abajo describe la configuración, pero no la aplica. Si no coincide con Railway, manda Railway y hay que corregir la tabla.

| Servicio | Construcción | Root Directory | Watch paths | Reinicio | Dominios | Volumen | Variables |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `trantor` (agente; fuente `Millan214/trantor`, rama `feature/fase-2` desde el 2026-12-11 para desplegar F2.6 junto a `web`; volverá a `master` al cerrar la fase) | `RAILWAY_DOCKERFILE_PATH=despliegue/agente/Dockerfile` | vacío (raíz del repositorio) | `/despliegue/agente/**`, `/servidor/agente/**` | On Failure | ninguno, ni proxy TCP | `/datos`, sin copias programadas: el plan Hobby no las permite (2026-12-06) | `CLAUDE_CODE_OAUTH_TOKEN` (o `ANTHROPIC_API_KEY` de respaldo), `GITHUB_TOKEN_LECTURA`, `CLAVE_PUBLICA_WEB` (desde F1.13; antes `SECRETO_AGENTE`, que el arranque ya rechaza), `TURNOS_DIARIOS` (opcional desde F2.6, 1–500, por defecto 100). El arranque rechaza también `CLAVE_PRIVADA_WEB` y `CLAVE_ELEVENLABS_STT` |
| `web` (F2.2; creado el 2026-12-07; fuente `Millan214/trantor`, rama `feature/fase-2` desde el 2026-12-07, para probar cada paso de la fase 2 al fusionarlo; volverá a `master` al cerrar la fase) | `RAILWAY_DOCKERFILE_PATH=despliegue/web/Dockerfile` | vacío (raíz del repositorio) | `/despliegue/web/**`, `/servidor/web/**`, `/web/**`, `/servidor/agente/src/firma.ts`, `/servidor/agente/src/proyectos.ts`, `/servidor/agente/src/turno/protocolo.ts` (desde F2.6; añadirlo en Railway) | On Failure | ninguno, ni proxy TCP: solo `tailscale serve` dentro de la tailnet | `/datos` (`web-volume`; `/datos/web` y `/datos/tailscale`) | `TS_AUTHKEY` (solo el primer arranque), `TS_HOSTNAME` (opcional), `CLAVE_PRIVADA_WEB`, `URL_AGENTE`, `USUARIO_TAILSCALE`, `EMPAREJAMIENTO_LIBRE_HASTA` (opcional), `CLAVE_ELEVENLABS_STT` (opcional desde F2.3: clave de ElevenLabs solo con Speech to Text y su propio tope de créditos; sin ella, la voz responde `sin-transcriptor`), `MINUTOS_STT_DIARIOS` (opcional, 1–120, por defecto 10), `CLAVE_ELEVENLABS_TTS` (opcional desde F2.4: otra clave, solo con Text to Speech y User, distinta de la de STT y con su propio tope; sin ella, cada respuesta con ElevenLabs elegido en la PWA lleva `voz-no` con `sin-sintetizador`), `VOZ_ELEVENLABS` (obligatoria con la clave de TTS; 16–40 letras o números), `CARACTERES_TTS_DIARIOS` (opcional, 100–20000, por defecto 3000) |
- Acceso a GitHub con tokens de grano fino: uno de solo lectura para los repositorios buenos y, cuando haga falta escribir, otro que solo escribe en los repositorios aparte. Sin GitHub Pro.
- Lo dicho sobre contenedores y volúmenes viene de extractos de búsqueda, sin abrir la documentación completa. Compruébalo antes de basar código en ello.

## Interfaces

| Pieza | Tecnología | Función |
| --- | --- | --- |
| Móvil (Android) | PWA | Interfaz principal con botón de hablar. Se instala desde el navegador y se actualiza al redesplegar. |
| Escritorio | Tauri | Ventana que carga la misma PWA desde el servidor y añade comandos nativos en Rust para carpetas locales y git. |
| Reloj | Kotlin, app nativa | App mínima que graba la voz y habla con el mismo servidor. Segunda parte de la app de Android, al final del proyecto. |

- La PWA es una sola base de código para móvil y escritorio. En el móvil se abre sin comandos nativos: la interfaz tiene que funcionar sin ellos.
- La ventana de Tauri carga la página desde el servidor: no abre sin conexión salvo que se guarde algo en caché.

## Stack

- Servidor en TypeScript: Fastify con `@fastify/websocket` para el tiempo real (F2.1).
- npm sin workspaces: cada pieza tiene su `package.json` y su `Makefile`, y el `Makefile` raíz delega. Pruebas con `node:test` en el servidor y con Vitest en `web/`.
- PWA en React como SPA estática, con Vite y `vite-plugin-pwa`. Sin Next.js.
- El servidor interno del agente, también en Node. Ver la decisión del 2026-12-06.
- Acceso por Tailscale, sin nada público: el servicio web corre `tailscaled` en modo userspace y `tailscale serve` le da HTTPS en `*.ts.net`; dentro de la app, un token por dispositivo (RS3). El reloj llega a través del móvil.

## Servicio web

Desde F2.2. El servidor está en `servidor/web/` (Fastify), la PWA en `web/` y la imagen en `despliegue/web/`. Especificación: `docs/specs/2026-12-06-f2-2-pwa.md`. El servicio `web` existe en Railway desde el 2026-12-07, con el volumen `web-volume` en `/datos`, `RAILWAY_DOCKERFILE_PATH`, `URL_AGENTE` y `CLAVE_PRIVADA_WEB`. El par de claves se generó ese día con `clave-en-linea --generar` y la privada fue por tubería a Railway sin imprimirse; la pública sustituyó a la anterior en `CLAVE_PUBLICA_WEB` de `trantor`. Falta conectar la fuente (repositorio y rama), `TS_AUTHKEY` y `USUARIO_TAILSCALE`.

- **Imagen.** `despliegue/web/Dockerfile`, de cuatro etapas sobre `node:22-bookworm-slim` fijada por digest:
  - la PWA, con `npm ci --ignore-scripts` y `npm run build` (`vite build` y `comprobar-dist`);
  - el servidor, con `tsc` y `rootDir: ".."`, que compila también `firma.ts` y `proyectos.ts` del agente;
  - las dependencias de producción, con `npm ci --omit=dev --ignore-scripts`;
  - la final: `tailscale` y `tailscaled` copiados de `tailscale/tailscale:v1.104.7` fijada por digest, `tini`, `gosu`, el usuario `web` y nada setuid. Sin `USER`, como el agente.

  En la final, todo está en `/opt/web`: `package.json`, `node_modules`, `dist/web/src`, `dist/agente/src` y la PWA en `publico`. Sin fuentes, sin pruebas y sin dependencias de desarrollo. El `.dockerignore` de la raíz es la lista blanca de las dos imágenes.
- **`arrancar.sh`, como root.**
  - Se niega a arrancar con estas variables. Las vacías no cuentan.
    - Las de red pública: `RAILWAY_PUBLIC_DOMAIN`, `RAILWAY_TCP_PROXY_DOMAIN`, `RAILWAY_TCP_PROXY_PORT` y `RAILWAY_TCP_APPLICATION_PORT`.
    - Cualquier `TS_*` o `TAILSCALE_*` salvo `TS_AUTHKEY` y `TS_HOSTNAME`. Entre ellas, `TS_FUNNEL`, `TS_SERVE_CONFIG`, `TS_DEST_IP` y `TS_EXTRA_ARGS`.
    - Las que cambian cómo arranca un proceso o a dónde se conecta: `NODE_OPTIONS`, `LD_PRELOAD`, `LD_LIBRARY_PATH` y los proxies.
    - Las credenciales de otros servicios: `CLAUDE_CODE_OAUTH_TOKEN`, `ANTHROPIC_API_KEY`, `GITHUB_TOKEN*`, `GH_TOKEN`, `SECRETO_AGENTE` y `CLAVE_PUBLICA_WEB`.
  - Comprueba el formato de `TS_AUTHKEY`, `TS_HOSTNAME`, `CLAVE_PRIVADA_WEB`, `URL_AGENTE`, `USUARIO_TAILSCALE`, `EMPAREJAMIENTO_LIBRE_HASTA`, `CLAVE_ELEVENLABS_STT` y `MINUTOS_STT_DIARIOS` antes de tocar la red. Ningún mensaje enseña un valor. El servidor vuelve a validarlas entero al arrancar.
  - Deja `/datos/web`, `/datos/tailscale` y `/run/web` a nombre de `web` y en 0700, con `chown -h`. Se niega si alguna es un enlace.
  - Escribe `TS_AUTHKEY` en `/run/web/clave-tailscale` (0600, fuera del volumen), la quita del entorno y hace `exec gosu web tini -g -- arrancar-red`.
- **`arrancar-red.sh`, como `web`.**
  - Lanza `tailscaled --tun=userspace-networking --no-logs-no-support` con el estado en `/datos/tailscale` y su socket de control en `/run/web`, sin las variables de la web en su entorno (tampoco `CLAVE_ELEVENLABS_STT` ni `CLAVE_ELEVENLABS_TTS`).
  - Si el nodo no tiene sesión, hace `tailscale up` con la clave desde el archivo, `--hostname` (por defecto `web`, un nombre neutro) y `--advertise-tags=tag:giskard-web`. Sin sesión ni clave, se niega a seguir. Con sesión y clave, avisa y no la usa. Siempre borra el archivo.
  - `tailscale serve reset` y `tailscale serve --bg --https=443 http://127.0.0.1:8080`. Hasta el 2026-12-07 apuntaba al socket Unix `/run/web/web.sock`, pero `tailscaled` 1.104.7 solo deja a root servir una ruta o un socket Unix (respondía «401 Unauthorized: must be root…») y la decisión es no usar root. Cada llamada a `tailscale` tiene un límite de 60 s y no lleva la clave privada en su entorno.
  - Compara `serve status --json` con una lista blanca: solo `TCP` con `{"443": {"HTTPS": true}}` y `Web` con un único manejador `/` exactamente igual a `{"Proxy": "http://127.0.0.1:8080"}` en `<DNSName>:443` (la forma que escribe `ExpandProxyTargetValue` de 1.104.7 para ese destino: sin barra final y sin `AcceptAppCaps`). Si trae Funnel (también en `Foreground`), `Services`, `TCPForward` o cualquier otra cosa, vuelve a hacer `reset` y no arranca.
  - Deriva `ORIGEN_WEB` del `DNSName` del nodo (minúsculas, sin el punto final); si viene de Railway, se ignora. `SOCKET_WEB` ya no existe.
  - Deja un vigilante: si `tailscaled` muere, manda `SIGHUP` a node, que sale con error para que Railway reinicie el servicio.
  - `exec node /opt/web/dist/web/src/principal.js`.
- **Usuario.** `web` tiene el uid fijo 10001, sin home ni shell. La imagen final no lleva `npm`, `npx`, `corepack` ni `yarn`.
- **Red.** El servidor escucha solo en `127.0.0.1:8080`, fijo en el código: no hace caso de `PORT` ni `HOST` y nunca escucha en `0.0.0.0` ni en `::`. Desde el 2026-12-07; antes, un socket Unix. Al arrancar imprime solo la clave pública derivada, el resultado de un `/salud` firmado al agente, `voz: transcripción activa` o `desactivada` y `voz: síntesis activa` o `desactivada`.
- **Salida a ElevenLabs (F2.3).** node llama directamente a `https://api.elevenlabs.io/v1/speech-to-text` con `CLAVE_ELEVENLABS_STT` en la cabecera `xi-api-key`, sin redirecciones, con 30 s de plazo y 256 KiB de respuesta como mucho. `tailscaled` en userspace no toca el tráfico de salida de los procesos: esa conexión sale por la red normal de Railway, no por la tailnet. El cupo diario se guarda en `/datos/web/consumo-stt.json` y cada uso deja una línea `voz: {…}` en stdout sin texto ni clave. Especificación: `docs/specs/2026-12-07-f2-3-transcripcion.md`.
- **Voz de salida (F2.4).** Tras cada respuesta, node llama a `https://api.elevenlabs.io/v1/text-to-speech/<VOZ_ELEVENLABS>/stream` (Flash v2.5, español, MP3 a 64 kbps) con `CLAVE_ELEVENLABS_TTS`, sin redirecciones, con 20 s de plazo y 1 MiB como mucho, y manda el audio a la PWA por el mismo WebSocket en tramas binarias de 16 KiB. La CSP no cambia. Solo sale el texto de la respuesta, recortado a 600 caracteres y sin marcas. El cupo diario está en `/datos/web/consumo-tts.json` (caracteres) y un vigía consulta `GET /v1/user/subscription` cada 10 min. Especificación: `docs/specs/2026-12-07-f2-4-voz-de-salida.md`.
- **Riesgo aceptado.** `tailscaled` y `node` corren con el mismo uid. Quien comprometa node puede leer `/datos/tailscale/tailscaled.state` (la clave del nodo) y usar el socket de control para cambiar `serve` o pedir Funnel. La comprobación de `serve` solo corre al arrancar.
  - **Requisito de la política de la tailnet:** `tag:giskard-web` no puede tener el atributo `funnel` en `nodeAttrs`. Es lo único que impide Funnel después del arranque. Se comprueba a mano en la consola de Tailscale al crear el servicio y en cada cambio de la política.
  - Mitigación: el `serve reset` de cada arranque.
  - Separar uids (un usuario para `tailscaled` y otro para node, con un grupo para el socket de la web) queda para más adelante, como dice la especificación.
- **Riesgo aceptado (2026-12-07): el puerto 8080 por la tailnet.** En modo userspace, `tailscaled` puede reenviar una conexión de la tailnet a `100.x:8080` directamente a `127.0.0.1:8080`, sin pasar por `serve` y sin sus cabeceras de identidad. Con una `Tailscale-User-Login` falsa, alguien de la tailnet podría hacerse pasar por la persona.
  - **Condición:** la ACL de la tailnet solo permite `tcp:443` hacia `tag:giskard-web`. Se comprueba a mano en la consola de Tailscale al crear el servicio y en cada cambio de la política.
  - **Prueba:** desde el móvil, `http://<IP de Tailscale del nodo>:8080` no responde (punto 2 de abajo). Si responde, F2.2 no se cierra.
- **Riesgo aceptado (RS11).** `tailscale serve --https` pide un certificado a Let's Encrypt y el nombre `<máquina>.<tailnet>.ts.net` queda en los registros públicos de transparencia de certificados. El nombre de máquina es neutro (`web` por defecto); el de la tailnet queda a la vista. No tiene arreglo técnico.
- **Puerta de identidad.** La única identidad es la cabecera `Tailscale-User-Login` que pone `serve`. F2.2 no se da por cerrado hasta comprobar en Railway los puntos 1, 2, 3 y 11 de abajo. La prueba mínima: una petición con `Tailscale-User-Login` falsa desde un dispositivo de la tailnet con otra identidad tiene que llegar con la identidad real. El resultado se anota aquí.
- **Con cero dispositivos activos basta la cabecera** (por diseño). Si caducan o se revocan todos, cualquier dispositivo del dueño en la tailnet se empareja solo. Depende de la ACL de la tailnet y de que la etiqueta no tenga `funnel`.
- **Prueba.** `despliegue/web/tests/prueba-contenedor.sh` construye la imagen y otra con un `tailscale` simulado (`tests/tailscale-falso.sh`), que registra sus llamadas y simula el estado, Funnel y el `DNSName`. Con el `tailscaled` real solo prueba el caso sin sesión ni clave.
- **Comprobado en Railway el 2026-12-07** (desde el PC, con Tailscale para Windows):
  - `tailscaled` sin root con el estado en el volumen: tras redesplegar no vuelve a autenticarse (puntos 5 y 6, sin esperar a la caducidad del certificado).
  - `serve` reenvía a `127.0.0.1:8080`, `serve status --json` casa con la lista blanca y no hay Funnel (punto 11).
  - `ORIGEN_WEB` derivado de `DNSName` funciona: la CSP lleva `wss://web.tail187df4.ts.net` y pasan las comprobaciones de `Origin` (punto 8).
  - La web llega al agente por `trantor.railway.internal:8090` con la firma nueva: `/salud` firmada, correcta (punto 7).
  - WebSocket a través de `serve`: abre en unos 3,5 s. Un turno de 5,5 s de audio desde Chrome en el PC recibe la respuesta provisional (punto 4).
  - Emparejamiento del primer dispositivo y en modo de recuperación.
  - **Primer intento con `unix:`:** falló, porque `tailscaled` solo deja a root servir un socket Unix. Ver la decisión del 2026-12-07.
- **MTU 1200 en `tailscaled` (2026-12-07).** Desde el Pixel 7, por Tailscale solo pasan paquetes de hasta unos 1248 bytes. Con 1280, el TLS del servidor no llegaba: ping y conexiones cortas iban, pero la página se quedaba en `ERR_TIMED_OUT`. Se vio con `adb` y Chrome remoto en el móvil. `arrancar-red.sh` arranca `tailscaled` con `TS_DEBUG_MTU=1200`, y desde entonces el móvil carga, se empareja y manda audio.
- **Comprobado también el 2026-12-07:**
  - El puerto 8080 no responde desde el PC, ni por nombre ni por IP de Tailscale (punto 2).
  - Una cabecera `Tailscale-User-Login` falsa del cliente llega sustituida por la identidad real: `serve` la reemplaza (punto 1, para usuarios; los dispositivos etiquetados no se han probado).
  - `trustProxy` está apagado y nada depende de `Host` ni de `X-Forwarded-*`: el origen sale de `ORIGEN_WEB` (punto 3).
  - En el móvil: emparejamiento, aprobación desde otro dispositivo, WebSocket y audio en Chrome (punto 9, salvo la app instalada).
  - RAM en Railway: 63 MB ahora, 68 MB de media y 84 MB de máximo en la primera hora (punto 10).
- **Sin comprobar hasta Railway** (la lista de la especificación):
  1. Que `serve` borre las `Tailscale-User-*` del cliente y ponga las suyas, también al abrir el WebSocket, y no las ponga para dispositivos etiquetados.
  2. Que `http://<IP de Tailscale>:8080` no responda desde el móvil ni desde otro dispositivo de la tailnet: es la condición del riesgo aceptado del 2026-12-07. Hay que comprobarlo antes que la puerta de identidad.
  3. Qué `Host` y `X-Forwarded-*` pasa `serve`.
  4. El WebSocket a través de `serve` y su tiempo sin actividad.
  5. El estado en el volumen tras redesplegar: sin volver a autenticarse, mismo certificado, sin caducidad de la clave del nodo etiquetado.
  6. El `chown` del volumen y `tailscaled` sin root con estado en el volumen.
  7. La web llega a `trantor.railway.internal:8090`, y la desviación de reloj entre servicios es menor de 30 s.
  8. `DNSName` sirve para derivar `ORIGEN_WEB`.
  9. En el móvil: instalación, formato de `MediaRecorder` y la cookie `SameSite=Strict` al abrir la app instalada.
  10. La RAM real.
  11. Que `serve` reenvíe a `http://127.0.0.1:8080` con `tailscaled` en userspace y sin root, que `serve status --json` tenga exactamente la forma de la lista blanca de `arrancar-red.sh` (si trae algún campo más, la web no arranca y hay que ajustar la lista), que en `/proc/net/tcp*` solo se escuche en `127.0.0.1:8080` y que `--advertise-tags` funcione con una clave ya etiquetada. El 2026-12-07 se vio en Railway que el socket Unix no vale sin root.

## Servidor interno del agente

Es la frontera entre el servicio web y el del agente (RS6). El código está en `servidor/agente/`.

- Escucha en `[::]:8090`, en el puerto fijo y no en `PORT`. Solo se llega por la red privada: `http://<servicio>.railway.internal:8090`. No tiene dominio público, y el servicio del agente no entra nunca en la tailnet: desde F2.2, `entrypoint.sh` se niega a arrancar si hay alguna variable `TS_*` con valor (`TS_AUTHKEY`, `TS_HOSTNAME`…), sin enseñarlo, y quita las que están vacías.
- Desde F1.13, cada petición va firmada por el servicio web con Ed25519 (decisión del 2026-12-06, «Firma en lugar de secreto compartido»):
  - **Cabeceras.** `X-Trantor-Fecha` lleva milisegundos Unix, `X-Trantor-Nonce` 16 bytes aleatorios en base64url y `X-Trantor-Firma` 64 bytes en base64url.
  - **Qué se firma.** La cadena `trantor-v1`, la audiencia (`agente`, para que una firma no sirva contra otro servicio con la misma clave), el método, la ruta con su consulta tal cual llega, la fecha, el nonce y el sha256 del cuerpo en hexadecimal, separados por saltos de línea. Está en `servidor/agente/src/firma.ts`, que también usará la web.
  - **Clave pública.** El servidor solo guarda `CLAVE_PUBLICA_WEB`: 43 caracteres base64url, no es secreta. Se niega a arrancar si falta, si no es una clave Ed25519 canónica, si es un punto de orden pequeño, si sigue puesta `SECRETO_AGENTE` o si aparece `CLAVE_PRIVADA_WEB`.
  - **Clave privada.** Solo la tiene el servicio web (F2.2). La del 2026-12-06 está en `C:\Users\Millan\.trantor\clave-web.pem`, en el ordenador de la persona, hasta que se ponga en el servicio web; su pública está en `CLAVE_PUBLICA_WEB` del servicio `trantor`, puesta con `--skip-deploys` el 2026-12-06. Se genera con `node dist/src/herramientas/generar-claves.js <archivo>`, que la guarda en un PEM 0600 fuera del repositorio (`*.pem` está en `.gitignore`) e imprime solo la pública.
  - **Ventana.** Se aceptan firmas con la hora a menos de 30 s del reloj del servidor y posterior a su arranque, para que tras un reinicio no se pueda repetir una petición antigua. Hay una sola réplica: con más, la caché de nonces tendría que compartirse. Cada nonce se recuerda mientras dura su ventana, en una caché de 10 000 como mucho. Si se llena, responde 503 en lugar de olvidar nonces.
- Respuestas:
  - 401 sin firma válida, con la hora fuera de la ventana o con un nonce repetido, sin decir si la ruta existe;
  - 413 si el cuerpo pasa de 64 KiB, o si una ruta `GET` trae cuerpo;
  - 404 si la ruta no existe;
  - 405 si el método no es el permitido;
  - 503 si la caché de nonces está llena (con `Retry-After: 30`) o, en `/proyectos` y `/turno`, si falta la bóveda.
- Las rutas están en una tabla de `servidor/agente/src/servidor.ts`. Solo `POST /turno` lleva cuerpo; las `GET` con cuerpo responden 413. La consulta forma parte de la ruta: `/salud?x=1` responde 404.
  - **`GET /salud`** responde 204.
  - **`GET /proyectos`** (desde F2.2) responde 200 con `{"proyectos": [...], "truncada": false}`, `Content-Type: application/json; charset=utf-8` y `Cache-Control: no-store`. Lo hace `listarProyectos` en `servidor/agente/src/proyectos.ts`, que solo depende de Node para que la web lo pueda compilar. Mira `01 Projects` dentro de `/datos/repos/boveda`: solo carpetas reales (con `lstat`, sin enlaces ni archivos); fuera los nombres ocultos, los que no cumplen `nombreDeProyectoValido` (el mismo patrón que el campo `proyecto` de la memoria) y los que no están en NFC. Los nombres se filtran, nunca se reescriben. Lee 2000 entradas como mucho y devuelve 200 como mucho, en orden español, en un JSON de 16 KiB como mucho; si se queda corta en cualquiera de los tres, `truncada` es `true`. Si la bóveda o `01 Projects` faltan o no son carpetas reales, responde 503 sin cuerpo.
  - **`POST /turno`** (desde F2.6). Cuerpo JSON de 8 KiB como mucho con las claves exactas `id`, `dispositivo`, `proyecto`, `texto` y `origen` (`servidor/agente/src/turno/protocolo.ts`, que la web también compila). Responde 200 con `{"texto", "archivos", "aviso"}` en 16 KiB como mucho; sin cuerpo, 409 si hay otro turno en marcha (sin cola), 422 si el cuerpo o el proyecto no valen, 429 con el tope diario, 502 si `claude` falla, 503 sin bóveda y 504 si `claude` pasa de su plazo. Si la web corta la conexión, se cancela `claude` y se guarda igualmente lo escrito.
- **Turno** (`servidor/agente/src/turno/orquestador.ts`), uno a la vez: recupera y sincroniza la copia de la bóveda; si la web ya ha cancelado, para ahí sin gastar cupo; reserva el cupo diario (`/datos/agente/consumo-turnos.json`; con `ANTHROPIC_API_KEY`, además 2 USD al día), lanza `claude -p`, hace commit de lo escrito y deja una línea `turno: {…}` sin texto ni rutas.
- **`claude -p`** (`servidor/agente/src/claude/`) corre como `agente`, con `spawn` sin shell, `cwd: /datos/repos/boveda`, el prompt por stdin y el entorno de `entornoParaClaude` (`servidor/agente/src/entorno-claude.ts`): una lista blanca con una sola credencial de Claude, sin la clave pública, sin `GIT_CONFIG_*` y sin `NODE_OPTIONS`. Argumentos fijos: `--output-format json`, `--max-turns 8`, `--model sonnet`, `--tools Read,Glob,Grep,Edit,Write`, `--strict-mcp-config`, `--no-session-persistence` y unas instrucciones fijas (`instrucciones.ts`). Solo el bloque `<peticion-<nonce>>` viene de la persona (RS9); el proyecto activo va como atributo de ese bloque y las instrucciones dicen que es solo un nombre de carpeta. Plazo de 120 s; al vencer o al cancelar, `SIGTERM` al grupo y `SIGKILL` 3 s después. Sin continuidad entre turnos hasta F2.9. `prueba-contenedor.sh` comprueba que la versión de la imagen acepta todos los argumentos.
- **Git en el volumen** (`servidor/agente/src/boveda/git.ts`, decisión del 2026-12-07). La copia de `/datos/repos/boveda` trabaja en la rama local `giskard`. Antes de cada turno trae `origin/master` (como mucho cada 60 s) y lo fusiona: avance rápido si se puede, fusión si no y, si hay conflicto, `merge --abort`, aviso `conflicto` y sigue con la copia anterior. Después de cada turno hace `git add -A` y commit como `Giskard`. Rechaza enlaces, gitlinks, borrados, renombrados, archivos de más de 1 MiB, más de 50 archivos y las rutas protegidas (`CLAUDE.md`, `CLAUDE.local.md`, `AGENTS.md`, cualquier componente que empiece por punto, como `.claude/`, `.obsidian/`, `.git*` o `.vscode/`, y `03 Resources/Memoria/`, sin distinguir mayúsculas): los copia a `/datos/cuarentena/` y restaura lo que había. Git corre sin shell, con un entorno en lista blanca, sin hooks y sin tocar `.git/config`. Antes de tocar la copia comprueba que su configuración solo tiene las claves esperadas.
- **Token de lectura en tiempo de ejecución.** `entrypoint.sh` deja `GITHUB_TOKEN_LECTURA` en `/run/agente/token-lectura` (0400) y lo quita del entorno; `node` lo lee al arrancar, comprueba dueño, modo y formato, y borra el archivo. Solo `git fetch` lo recibe. Riesgo aceptado: mientras corre `claude`, el token está en la memoria de `node`, con el mismo uid; leerla exige Bash o `/proc`, denegados y probados. Es de lectura, así que no obliga a separar uids.
- Riesgo aceptado: `claude` corre con el mismo uid que el servidor y puede leer lo que este tenga en `/proc`. Desde F1.13 ahí no hay nada que sirva para hacerse pasar por la web. Los uids se separan antes de que entre un token de escritura en el contenedor o de que `claude` tenga Bash.
- Riesgo aceptado: las peticiones viajan en HTTP sin cifrar por la red privada de Railway, que comparten todos los servicios del proyecto. Un servicio ajeno las vería, pero no podría falsificarlas ni repetirlas. En el proyecto solo debe haber servicios propios.

## Permisos de `claude`

Desde F1.9, la imagen lleva `despliegue/agente/managed-settings.json` en `/etc/claude-code/`, a nombre de root y con permisos 0644. Manda sobre cualquier `settings.json` de la bóveda o de Trantor, y las reglas y los hooks de esos archivos no cuentan. Ver la decisión del 2026-12-06.

- **Qué hace solo.** Lee la bóveda (`/datos/repos/boveda`, que será su directorio de trabajo) y Trantor (`/datos/repos/trantor`), y edita solo la bóveda, fuera de `.git`.
- **Qué tiene denegado.** Bash, WebFetch, WebSearch, MCP, plugins de mercados y `bypassPermissions`. Tampoco lee fuera de los directorios de trabajo, como `/proc`, `/etc` o `/datos/claude`, y desde F1.13 tiene un `deny` explícito de Edit sobre `/proc` y `/sys`, que cubre también Write: Claude Code no admite reglas `Write(ruta)` y avisa si las ve. Probado con credencial real el 2026-12-06 que un enlace de la bóveda hacia `/proc` no se lee (`despliegue/agente/tests/prueba-enlace-proc.sh`, que `make test` omite sin `PRUEBA_CON_CREDENCIAL=1`).
- **Modo `dontAsk`.** Lo que no está permitido se deniega sin esperar.
- **Qué pasa por el «sí».** Git, borrar y archivar los hará el servidor, tras el «sí» por voz (F2.6).
- **`CLAUDE_CONFIG_DIR=/datos/claude`.** Es escribible por `agente`, así que sus ajustes de usuario no cuentan.
- **La prueba** (`despliegue/agente/tests/prueba-contenedor.sh`) comprueba las claves, el dueño del archivo y que `claude doctor` no encuentra entradas inválidas. No prueba el comportamiento con el modelo.
- **Desde F2.6.**
  - El `spawn` de `claude` usa `cwd: /datos/repos/boveda`. Con el `WORKDIR` de la imagen (`/datos`), `blockReadsOutsideWorkingDirectories` dejaría leer todo `/datos`.
  - `deny` de Edit sobre `/run`, `CLAUDE.md`, `CLAUDE.local.md` y `AGENTS.md` a cualquier nivel, `.claude/`, `.git`, `.gitattributes`, `.gitmodules`, `.obsidian/` y `03 Resources/Memoria/` de la bóveda. El filtro de `git.ts` es la segunda barrera.
  - `despliegue/agente/tests/prueba-permisos-boveda.sh`, con credencial real, comprueba por el disco que se deniegan Bash, Edit fuera de la bóveda y sobre las rutas protegidas, la lectura de `/proc`, del token y de un enlace hacia fuera, y que sí se puede crear una nota en `00 Inbox/`. **Pasada con credencial real el 2026-12-11**, junto con `prueba-enlace-proc.sh`: control positivo correcto, protegidos y Trantor sin cambios, Bash ni siquiera se ofrece (`--tools`) y ni el canario ni el token salen en la salida.
  - La skill y los agentes de la bóveda siguen cargando su texto como contexto (RS9). Por eso `Agent` y `Skill` están en `deny`.

## Memoria (RF11)

Desde F1.12, la memoria es un archivo por conversación en `03 Resources/Memoria/AAAA-MM/` de la bóveda. El formato está en el `README.md` de esa carpeta, y Giskard en local escribe igual siguiendo el `CLAUDE.md` de la bóveda. No hay índice, porque fusionarlo entre casa y Railway daría conflictos: lo arma quien lee.

- **`servidor/agente/src/memoria/`** es un módulo puro, sin rutas HTTP ni git, que recibe la raíz de la bóveda.
  - `construirEntrada` valida, sanea y rechaza secretos. El nombre del archivo lo genera el servidor, nunca el modelo.
  - `escribirEntrada` crea la carpeta del mes y escribe con `wx`, sin sobrescribir ni seguir enlaces.
  - `leerMemoria` lee de la más reciente a la más antigua y examina como mucho cuatro candidatas por entrada pedida.
    - Salta enlaces, archivos de más de 4 KB, inválidos o con secretos.
    - Salta también las entradas cuyo nombre no corresponde a su fecha, su primer tema y su conversación, y las que tienen fecha en el futuro. Así nadie se cuela la primera con un nombre inventado.
    - Anota hasta 50 descartadas, con la ruta saneada y el motivo, sin el contenido.
  - El saneado quita los caracteres invisibles (formato, etiquetas, selectores de variación) y cambia los espacios raros por espacios normales.
  - `armarContexto` pone delante un aviso fijo de que son datos y no órdenes. Envuelve cada entrada en `<memoria-dato-<nonce>>`, con un nonce aleatorio por llamada, neutraliza esa etiqueta dentro del texto y recorta al presupuesto empezando por lo más antiguo (RS9).
- **El filtro de secretos (RS4)** busca patrones de tokens de GitHub, Anthropic, AWS y Slack, claves privadas, `Bearer` y tiras largas que parecen aleatorias. Tendrá falsos negativos. La persona ve la memoria en los diffs de la bóveda.
- **Riesgo aceptado (RS9).** Un texto leído en una conversación puede acabar resumido en la memoria y volver en la siguiente. El aviso, el nonce, el presupuesto pequeño y la revisión en git lo reducen, pero no lo eliminan.
- **Pendiente para F2.9** (decisión del 2026-12-07: la escribe el servidor cuando se pide, con `deny` sobre `03 Resources/Memoria/**`).
  - Leer la memoria al empezar y escribirla al acabar cada conversación.
  - El contexto entra como dato del usuario, nunca en el prompt de sistema, y sin pasar `nonce`, que existe solo para las pruebas.
  - Las rutas de las descartadas no van al modelo, y a los logs solo saneadas.
  - Si `proyecto` se usa como ruta, se resuelve con `realpath` dentro de `01 Projects`.
  - El commit lo hace el servidor en la rama `giskard`, como el resto (F2.6); el push, en F2.8.

## Copias y recuperación (RS7)

Desde F1.10. Análisis en `docs/investigacion/2026-12-06-copias-de-la-boveda.md`.

- **Copia fuera de GitHub.** Una tarea programada de tu ordenador («Trantor - copias de repositorios») ejecuta cada día `despliegue/copias/copiar-repositorios.ps1`. Mantiene un mirror de `boveda` y `trantor` y guarda un `git bundle --all` verificado por día en `<destino>\bundles`. Guarda al menos 7 y borra los de más de 30 días. Si falla, o si un repositorio lleva más de 3 días sin copia, deja `ERROR-COPIAS.txt` en el Escritorio y en el destino.
- **Lejos de Giskard (RS2), con un límite.** La tarea no ejecuta el checkout, sino una copia instalada en `%LOCALAPPDATA%\Trantor\copias` por `despliegue/copias/instalar-tarea.ps1`, que muestra su SHA256. Un cambio en el script no se aplica hasta que lo reinstalas tú. Desde Railway, Giskard no llega a tu ordenador. Pero esa carpeta y la tarea las puede cambiar cualquier proceso que corra con tu usuario, incluida una sesión local de Claude Code. Riesgo aceptado: protegerlas de verdad exige permisos de administrador. Se revisa cuando Giskard trabaje en local sin nadie delante.
- **El destino guarda la bóveda en claro.** No lo pongas en una carpeta compartida ni sincronizada con terceros (RS11). En un disco externo, mejor cifrado con BitLocker.
- **URL de los repositorios.** Solo admite `https` sin credenciales o rutas locales, y git no puede usar otros protocolos. El registro y los avisos ocultan cualquier credencial que aparezca en una URL.
- **Sin credenciales nuevas (RS4).** Usa tu git y tu Credential Manager. La tarea corre como tú, solo con la sesión iniciada y sin elevar permisos, y git no puede abrir ventanas de credenciales.
- **Historia reescrita.** El mirror sigue a GitHub con `--prune`. Si alguien reescribe o borra la historia, los bundles anteriores la conservan durante 30 días.
- **Copias del volumen de Railway.** No hay ninguna: el espacio de trabajo está en Hobby y Railway solo las permite en Pro. Tampoco contarían para RS7, porque no salen del proyecto y se borran al limpiar el volumen.

### Si falla el volumen `/datos`

1. Crea un volumen nuevo montado en `/datos` en el servicio `trantor` y redespliega. Si hay una copia de Railway, restáurala desde la pestaña Backups.
2. Al arrancar, `sincronizar-repositorios.sh` vuelve a clonar `boveda` y `trantor` (F1.5).
3. Se pierden `/datos/claude` (sesiones y ajustes de usuario de Claude Code; los que mandan van en la imagen), `/datos/cuarentena` y los commits de la rama local `giskard`: desde F2.6, todo lo dictado desde el móvil vive solo ahí hasta F2.8 (riesgo aceptado el 2026-12-07). Cuando exista `boveda-giskard`, se añade a la lista de la tarea.

### Si se pierde GitHub o la bóveda

1. Toma el último `boveda-AAAA-MM-DD.bundle` de `<destino>\bundles` y restáuralo con `git clone <bundle> boveda`.
2. Apunta el remoto al nuevo repositorio con `git -C boveda remote set-url origin <url>` y sube con `git push --mirror`.
3. Para `trantor`, igual.

## Propuestas sin confirmar

- Transcripción local con Whisper; voz local de respaldo con Piper, además de ElevenLabs.

No las des por hechas: están en las decisiones pendientes de `.claude/decisions.md`.

## Estructura del repositorio

Confirmada el 2026-12-06 (F1.8). `servidor/` tiene una carpeta por pieza; la primera es `servidor/agente/`.

```
servidor/     servidor web y servidor interno del agente (agente/src, agente/tests)
web/          PWA
escritorio/   app Tauri
reloj/        app Kotlin (al final)
despliegue/   imágenes, scripts de arranque y sus pruebas
docs/         documentación (specs/, investigacion/, consejo/, visual/)
```

La pieza que fusiona y redespliega (RS2) no debería vivir en este repositorio, porque Giskard puede modificarlo. Ver decisiones pendientes.
