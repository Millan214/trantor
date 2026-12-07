# Decisiones

Cada decisión con su fecha y su porqué. Las de diseño importantes pasan antes por `/decidir`.

## Tomadas

- **2026-11-29. La rama principal se protege en el servidor git.** El agente `controlador-versiones` tiene orden de no tocarla, pero una orden en un prompt no lo garantiza.
- **2026-11-29. Sin comentarios en el código.** Los comentarios se quedan viejos y los agentes los usan para justificar parches. Si algo necesita explicación, se mejora el nombre.
- **2026-12-05. Giskard y Trantor como nombres provisionales.** Los candidatos están en `proyecto/vision.md`.
- **2026-12-05. Railway como servidor ligero; lo pesado sigue en el ordenador.** Cabe en el plan Pro (~10–15 USD de uso) y PySpark no necesita estar siempre encendido.
- **2026-12-05. Local primero, con la bóveda en GitHub como sincronización.** Pull antes de trabajar y push al acabar; desde el móvil, el agente de Railway trabaja en su rama y se fusiona desde casa. Evita conflictos entre dispositivos.
- **2026-12-05. La seguridad es arquitectura.** El asistente no puede tocar las piezas que lo vigilan (RS2): una orden en un prompt no basta.
- **2026-12-05. Orden de fases: Railway, voz mínima, autoevolución, resto; el reloj al final.** La autoevolución necesita antes la puerta de seguridad y el despliegue por voz.
- **2026-12-05. Una sola PWA para móvil y escritorio.** Tauri la carga desde el servidor; la interfaz funciona sin comandos nativos.
- **2026-12-05. ElevenLabs con voz local de respaldo.** El plan barato de ElevenLabs tiene créditos limitados.
- **2026-12-05. Temas como datos, no como código del núcleo.** Se añaden temas sin tocar el núcleo y sin riesgo para él.
- **2026-12-05. Monorepo con una carpeta por pieza.** Así una tarea puede cambiar servidor y PWA a la vez. La estructura concreta espera al stack (`proyecto/arquitectura.md`).
- **2026-12-05. La rama principal es `master`.** Es la que ya existe en el remoto. Si se renombra a `main`, hay que cambiarlo en el agente `git-flow`.
- **2026-12-05. ~~Las piezas que vigilan a Giskard piden confirmación al editarse.~~** ~~`.github/`, `.claude/settings.json` y `.claude/hooks/` están en `ask` en los permisos: en Railway, sin nadie delante, quedan bloqueadas. Es una barrera más, no sustituye a RS2.~~ Retirado el 2026-12-06 por la decisión «Más libertad a Claude Code en local».
- **2026-12-05. Agentes de ECC y skills propias en lugar del flujo anterior.** `planner`, `architect`, `code-reviewer` y `security-reviewer` de everything-claude-code, solo cuando se piden por nombre, más las skills de `.claude/skills/`. El flujo anterior (planificador, programador, `controlador-versiones`…) está en `C:\proyectos\trantor-respaldo-claude\`; las menciones a esos agentes en esta lista son históricas.
- **2026-12-05. Claude Code en Railway se autentica con el token de suscripción y una clave de API de respaldo.** `CLAUDE_CODE_OAUTH_TOKEN` de `claude setup-token` no tiene coste extra y, si se filtra, no genera factura; la clave de API, en un workspace aparte con límite bajo y guardada fuera de Railway, solo se activa a mano si se agotan los límites. Condiciones: el servidor llama al CLI sin modificar, nunca al Agent SDK con el token; el arranque se niega a seguir si están las dos variables; el token se rota cada 6 meses con alerta antes de caducar; la vuelta atrás de RF7 no depende del modelo; RF8 y RF6 tienen tope de instancias y turnos. Se revisa si Anthropic cambia las condiciones de uso. Remote Control no sirve con este token. Análisis en `docs/decisiones/2026-12-05-autenticacion-claude-code-railway.md`.
- **2026-12-06. El agente de Railway solo lee los repositorios buenos y escribe en repositorios aparte; sin GitHub Pro.** Ahora (F1.5), un token de grano fino de solo lectura (`Contents: read`) para `Millan214/boveda` y Trantor, con caducidad y alerta antes de que caduque. Cuando haga falta escribir, un segundo token que solo escribe en repositorios aparte (`boveda-giskard`, `trantor-giskard`); lo lleva a `master` la pieza de RS2 tras tu «sí» de RF7, con su propia credencial, o tú desde casa. Porqué: sin Pro no hay reglas de rama en repositorios privados, y que la credencial del agente no tenga acceso de escritura a los repositorios buenos es una barrera más fuerte y gratis. Condiciones: nunca `Workflows`, `Administration` ni `Pull requests: write`; URLs limpias y asistente de credenciales por `GIT_CONFIG_*`, sin el token en `/datos` ni en `.git/config`; el token, fuera del entorno de `agente` en cuanto el diseño lo permita. Cambia cómo se cumple la decisión del 2026-11-29: la rama principal no la protege una regla, sino que la credencial del agente no puede escribir en ella. Análisis en `docs/decisiones/2026-12-06-acceso-github-desde-railway.md`.
- **2026-12-06. TypeScript en todo: servidor Node ligero con WebSockets y PWA en React con Vite, sin Next.js.** El servidor es Fastify o Hono; la PWA, una SPA estática con `vite-plugin-pwa`; el servidor interno del agente, también Node. Porqué: es el lenguaje que la persona revisa mejor, la imagen del agente ya lleva Node 22 por Claude Code, la PWA abre aunque el servidor tarde y Tauri la carga igual, y Next.js no acepta WebSockets en sus rutas ni aporta nada con SSR a un solo usuario. React por su ecosistema, la skill `frontend-patterns` y porque Giskard lo mantendrá (RF6). Whisper y Piper, si llegan al servidor, en un servicio aparte. Análisis en `docs/decisiones/2026-12-06-stack-servidor-y-autenticacion.md`.
- **2026-12-06. Acceso a la app por Tailscale, sin nada público (RS3).** El servicio web corre `tailscaled` en modo userspace, sin root, y `tailscale serve` le da HTTPS en `*.ts.net` solo dentro de la tailnet; nunca `funnel`. La identidad es la cuenta de GitHub de la persona, con 2FA; dentro de la app, un token por dispositivo (móvil, Tauri, reloj) que caduca y se puede revocar. El reloj llega a través del móvil, porque no hay Tailscale para Wear OS. Las passkeys quedan para cuando haga falta abrir algo a Internet, y entonces con dominio propio. Porqué: no expone nada, es gratis (plan Personal), no necesita dominio y deja muy poco código de autenticación en el repositorio que Giskard modifica. Comprobado en Railway el 2026-12-06: certificado válido, PWA instalable y micrófono en el móvil. Condiciones: 2FA en GitHub y Railway antes de exponer nada; claves de autenticación de un solo uso y con caducidad; el servicio del agente fuera de la tailnet, solo por `railway.internal` con un secreto compartido; ACL que limiten quién llega al servicio web. Análisis en `docs/decisiones/2026-12-06-stack-servidor-y-autenticacion.md` y `docs/investigacion/2026-12-06-tailscale-en-railway.md`.
- **2026-12-06. La configuración de Railway vive en los ajustes del servicio, no en el repositorio (RS2, RS4, RS6).** Ruta del Dockerfile (`RAILWAY_DOCKERFILE_PATH`), Root Directory, watch paths, reinicio, dominios y variables se cambian solo desde Railway: la persona o Claude Code en una sesión local suya, con la CLI y las reglas de `CLAUDE.md` (añadido el 2026-12-06 a petición de la persona). Giskard, en Railway, nunca tiene credencial de Railway. Se borra `despliegue/agente/railway.json`, que nunca se leyó: Railway ha retirado Config as Code. No se adopta Infrastructure as Code (`.railway/railway.ts`) en Trantor. Porqué: aplicada al fusionar, cualquier cambio fusionado, incluidos los de Giskard, podría abrir un dominio o tocar variables, y haría falta un token de Railway en GitHub. Condiciones:
  - la tabla por servicio de `proyecto/arquitectura.md` describe la configuración sin aplicarla;
  - cada servicio lleva en su arranque la guarda contra dominio público;
  - esa guarda se ampliará a lo que Railway inyecta (ruta del volumen, nombre del servicio, rama) cuando se compruebe qué variables existen.

  Infrastructure as Code en un repositorio aparte, aplicado a mano, se revisará cuando se decida dónde vive la pieza de RS2, cuando cubra la ruta del Dockerfile o antes de llegar a tres servicios. Análisis en `docs/decisiones/2026-12-06-configuracion-de-railway.md` y `docs/investigacion/2026-12-06-railway-infraestructura-como-codigo.md`.
- **2026-12-06. Permisos del agente en Railway: sin Bash y con ajustes gestionados en la imagen (RS5, RS2, RS6, RS9).** Elegida la opción C del consejo, como se recomendó.
  - **Ajustes gestionados.** `despliegue/agente/managed-settings.json` se copia a `/etc/claude-code/` como root y 0644. Lleva `allowManagedPermissionRulesOnly`, `allowManagedHooksOnly`, `disableBypassPermissionsMode: "disable"` y `dontAsk`: lo no permitido se deniega sin esperar.
  - **Qué hace solo.** Read, Glob y Grep en la bóveda y en Trantor; Edit y Write solo en la bóveda.
  - **Qué tiene denegado.** Bash, WebFetch, WebSearch y MCP, y leer `/proc/**`, `/datos/claude/**` y `/etc/**`.
  - **Qué pasa por el «sí».** Git, borrar y archivar los ejecuta el servidor tras el «sí» por voz, y deniega por defecto. Fusionar y desplegar ya son imposibles: `claude` no tiene credencial de GitHub.
  - **Sin hooks por ahora.** Quien respondiera «sí» sería código que Giskard puede reescribir (RS2).

  Porqué: sin Bash, las reglas por ruta son una frontera real, y no depende de un sandbox que nadie ha probado en Railway. Además, no cuesta nada. Condiciones:
  - una prueba comprueba, como `agente`, que el archivo no se puede escribir y que Bash, Edit fuera de la bóveda y leer `/proc` se deniegan;
  - ~~`despliegue/**` y `servidor/agente/**` pasan a `ask` en `.claude/settings.json`~~ (retirado el 2026-12-06, ver «Más libertad a Claude Code en local»);
  - los ajustes de usuario de `CLAUDE_CONFIG_DIR=/datos/claude` no cuentan, porque los puede escribir `agente`;
  - ~~antes de F2.6 se separa el uid del servidor interno del de `claude` (F1.13), porque la herramienta Read no está en el sandbox~~. Cambiado el 2026-12-06 por la decisión «Firma en lugar de secreto compartido»:
    - en F1.13, el servidor interno deja de guardar un secreto que sirva para hacerse pasar por la web;
    - los uids se separan antes de que entre un token de escritura en el contenedor del agente o de que `claude` tenga Bash;
  - el «sí» lo pide el servidor, con un resumen que genera él mismo y no el modelo (RS9). Vale para una sola acción, caduca, se registra (RS8) y entra por la sesión de la PWA (RS3). Nada que `claude` pueda leer sirve para aprobar.

  Se revisa en F3.4, cuando RF6 necesite Bash. Entonces habrá que probar el sandbox en Railway y no aceptar el modo débil antes de separar uids. También se añadirán `CODEOWNERS` y la regla de RS1 sobre las rutas de permisos, y se moverá la imagen si así se decide dónde vive la pieza de RS2. Análisis en `docs/decisiones/2026-12-06-permisos-del-agente.md` y `docs/investigacion/2026-12-06-permisos-claude-code-no-interactivo.md`.

- **2026-12-06. Firma en lugar de secreto compartido entre la web y el agente; uids separados más adelante (F1.13, RS4, RS6, RS9).** Elegida la opción E del consejo, como se recomendó, y A para más adelante.
  - **Ahora (F1.13).**
    - El servicio web firma cada petición al servidor interno con una clave privada Ed25519 que solo tiene él.
    - La firma cubre la hora, un nonce, el método, la ruta y el hash del cuerpo.
    - El servidor interno solo guarda la clave pública, `CLAVE_PUBLICA_WEB`, que no es secreta. Rechaza las firmas fuera de una ventana corta y recuerda los nonces durante esa ventana.
    - Se quita `SECRETO_AGENTE`.
  - **También en F1.13.**
    - `claude` se lanza con un entorno en lista blanca.
    - `managed-settings.json` añade un `deny` explícito de Edit y Write sobre `/proc/**` y `/sys/**`.
    - Una prueba comprueba que un enlace simbólico de la bóveda hacia `/proc` no se puede leer con Read.
  - **Más adelante (A).** El servidor corre con un uid propio y lanza `claude` como `agente` mediante un lanzador sin privilegios.
    - Es obligatorio antes de que entre un token de escritura en el contenedor del agente o de que `claude` tenga Bash.
    - Antes hay que resolver quién crea el socket y con qué dueño, la supervisión con fallo rápido y sin root, y los dueños de la bóveda para git. También hace falta una prueba en Railway de que `agente` no lee el `environ` ni el `mem` del servidor.
    - Se decide junto con «Cómo escribe el agente en la bóveda». Si F2.6 mete un token de escritura en el contenedor, A va antes de F2.6.

  Porqué:
  - Con la firma, lo que `claude` pueda leer del servidor deja de servir para hacerse pasar por la web, sea cual sea el uid.
  - Cuesta unas 30 líneas y nada de dinero, y no toca la bóveda.
  - Separar uids sí protegerá algo cuando haya tokens de escritura o Bash. Pero su parte difícil, git con dos dueños, depende de una decisión pendiente.

  Riesgo que queda: `CLAUDE_CODE_OAUTH_TOKEN` sigue en el uid de `claude`, protegido solo por los `deny` de `/proc` y `/datos/claude`. Ninguna opción lo evita. Análisis en `docs/decisiones/2026-12-06-separar-servidor-de-claude.md`.

- **2026-12-06. Más libertad a Claude Code en local.** Decisión de la persona. El `ask` de `.claude/settings.json` queda vacío: editar `.github/`, `.claude/settings.json`, `.claude/hooks/`, `despliegue/`, `servidor/agente/` y `.dockerignore` ya no pide confirmación. `/siguiente-paso` y `/cerrar-paso` también los puede lanzar Claude, no solo la persona. Se mantienen los `deny` del archivo. Porqué: las confirmaciones frenaban el trabajo en local sin proteger nada en Railway, donde `managed-settings.json` con `allowManagedPermissionRulesOnly` ya hace que no cuenten las reglas del proyecto. Se revisa en F3.4, cuando Giskard trabaje en este repositorio (RF6): entonces la barrera serán RS1, RS2 y `CODEOWNERS`, no este archivo.

- **2026-12-06. Fastify, npm sin workspaces, `node:test` y Vitest (F2.1).** Confirmado por la persona. Fastify en lugar de Hono porque tiene WebSockets en Node sin adaptadores, validación de esquemas de serie y plugins oficiales de límite de intentos y cabeceras de seguridad (RS3). Cada pieza con su `package.json`, como `servidor/agente`. Para la PWA, `voice-glow` de libraries.dev (MIT, sin dependencias de runtime) es candidato para el brillo del botón de hablar, y `thinking-orbs` para el estado «pensando». Condiciones: versión fijada y código del paquete revisado antes de instalarlo (RS10); se le pasa el `MediaStream` de la grabación en lugar de usar su `useMicrophone`, para no abrir el micrófono dos veces; nada de los modelos de libraries.dev, que no son MIT. Libraries.dev no trae chat, transcripción ni voz: eso es nuestro.

- **2026-12-07. `tailscale serve` hacia `http://127.0.0.1:8080`, no a un socket Unix, y todo sin root (F2.2, RS3).** Decisión de la persona. En Railway, `tailscaled` 1.104.7 corre como `web` en userspace y rechaza `tailscale serve --bg --https=443 unix:/run/web/web.sock` con «401 Unauthorized: must be root…»: en el código de Tailscale solo root puede mandar el tráfico de `serve` a una ruta o a un socket Unix; un proxy TCP sí se permite. Así que `serve` va a `http://127.0.0.1:8080`, node escucha solo en `127.0.0.1:8080` y nada en `0.0.0.0` ni en `::`, y `SOCKET_WEB` desaparece. Completa la decisión de Tailscale del 2026-12-06.

  Riesgo aceptado: en modo userspace, `tailscaled` puede reenviar una conexión de la tailnet a `100.x:8080` directamente a `127.0.0.1:8080`, sin pasar por `serve` ni por sus cabeceras de identidad; quien lo haga podría poner una `Tailscale-User-Login` falsa.

  Condición: la ACL de la tailnet solo permite `tcp:443` hacia `tag:giskard-web`, y se prueba desde el móvil que `http://<IP de Tailscale>:8080` no responde. Sin esa prueba, F2.2 no se cierra. Alternativas descartadas por ahora: correr `tailscaled` como root (va contra «sin root») o hacer de la persona un operador con `sudo` (no hay `sudo` en la imagen).

- **2026-12-07. La voz se transcribe en el servidor web, por lotes y detrás de una interfaz `Transcriptor`; la voz de respaldo es `speechSynthesis` del navegador (F2.3, F2.5, RF2, RF3).** Decisión de la persona. La PWA sigue mandando el audio por el WebSocket de F2.2 y el servidor lo transcribe con su clave al soltar el botón. Nada de Scribe Realtime desde el navegador, Whisper ni Piper en Railway por ahora.
  - **Porqué:** reutiliza lo que ya funciona, no abre la CSP, la clave no sale del servidor (RS4) y el servidor cuenta y limita el gasto (RS8). Tauri y el reloj la tienen sin cambios, y cambiar de proveedor no obliga a publicar clientes.
  - **Proveedor:** se elige tras medir en la cuenta cuántos créditos gastan Scribe y Flash, porque las dos páginas de precios de ElevenLabs no cuadran. Si Scribe sale barato, Scribe por lotes con una clave propia y su tope de créditos. Si sale caro, Groq `whisper-large-v3-turbo` con retención cero, que es una cuenta nueva y decide la persona.
  - **Condiciones:** el audio de voz sale a un tercero (aceptado por la persona al elegir esta opción); entrenamiento desactivado en «Data use» de ElevenLabs antes del uso real; no dictar secretos; el texto transcrito llega al agente como dato (RS9); un cuadro de texto en la PWA cuando falle la transcripción. El dictado del navegador (audio a Google) no se usa salvo que la persona lo pida.
  - **Medido el 2026-12-07 en la cuenta (Starter):** Scribe v2 por lotes gastó 15 créditos por 52,8 s de audio (~17 créditos/min) y tardó 1,6 s; Flash v2.5 gastó 166 créditos por 831 caracteres (0,2 por carácter). Vale la lectura de `/pricing/api`, así que el proveedor es **Scribe por lotes** y Groq queda descartado por ahora. Con 30 000 créditos, 10 min de dictado al día gastan ~5 100 al mes y dejan para unas 14 respuestas de 300 caracteres al día.
  - Análisis en `docs/decisiones/2026-12-07-voz-transcripcion-y-respaldo.md`.
- **2026-12-07. Anillo `voice-ring` de libraries.dev alrededor del botón de hablar.** A petición de la persona («implementa libraries.dev»). `voice-ring@0.2.0` (MIT), versión fijada y código revisado (RS10): sin peticiones de red, sin `<style>` en línea ni workers, compatible con la CSP `style-src 'self'`. Se le pasan el `MediaStream` de la grabación y el nivel del altavoz; nunca su `useMicrophone`. `voice-glow` sigue descartado porque inserta un `<style>` en línea que la CSP bloquea, y `thinking-orbs` por lo mismo. Detalle en `docs/specs/2026-12-07-voz-visual.md`.

## Pendientes

- **¿`voice-glow` pese a la CSP?** Opciones: permitir estilos en línea (debilita la CSP de toda la PWA), permitirlo por hash (frágil), mantener un parche del paquete (RS10) o seguir con el anillo y el brillo CSS propios. Detalle en `docs/specs/2026-12-07-voz-visual.md`.
- **Dónde vive la pieza de fusión y redespliegue (RS2).** Propuesta: un repositorio aparte que Giskard no pueda modificar.
- **Cómo escribe el agente en la bóveda (F2.6).** ¿La pieza de RS2 fusiona las notas del repositorio aparte sin preguntar, o el agente escribe directamente en `boveda` con las copias de RS7 como protección?
- **Quién escribe la memoria en Railway (RF11, RS4, RS5, RS9).** Hay dos opciones:
  - **(a)** El modelo la escribe con Write siguiendo el `README.md` de `03 Resources/Memoria`, y la lectura descarta lo que no cumpla.
  - **(b)** El modelo devuelve un resumen estructurado y lo escribe el servidor con `servidor/agente/src/memoria/`. En ese caso se añade `Edit` y `Write` sobre `03 Resources/Memoria/**` a `deny` en `managed-settings.json`.

  `planner` propone (b): el filtro de secretos y el formato se aplican antes de escribir, y el modelo no puede reescribir memorias antiguas. Cambia la decisión de permisos del 2026-12-06. El módulo de F1.12 sirve para las dos opciones. Hay que decidirlo antes de F2.6, junto con dónde escribe el agente.
- **Cuándo se guarda la memoria (RF11).** ¿Cada conversación, o solo cuando lo pides? ¿Hace falta poder decir «no recuerdes esto»?
- **App de escritorio.** Diseño más allá de que Tauri cargue la PWA.
- **Reloj.** Modelo concreto y alcance de la app Kotlin.
