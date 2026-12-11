# Progreso

Marca cada paso con `[x]` al terminarlo, con la fecha y una línea de qué se hizo. Sigue el orden de las fases.

**Quién:** `agentes` lo hacen los agentes; `tú` necesita tus cuentas, tu ordenador o tu decisión; `mixto` lo preparan los agentes y lo terminas tú.

Fase actual: **2**.

## Fase 1: Railway y bóveda

Servidor, bóveda, repositorios, autenticación y secretos bien puestos desde el principio, más la memoria entre conversaciones.

- [x] **F1.1** · mixto · Subir a repositorios privados de GitHub los proyectos que solo están en el ordenador, revisando antes que no haya claves ni datos pesados. · 2026-12-05: cerrado sin subir nada; los proyectos no están en este ordenador. Antes de subir uno, pasar `/revisar-secretos`.
- [x] **F1.2** · mixto · Crear el repositorio de la bóveda con la estructura PARA, de 00 Inbox a 04 Archive. · 2026-12-05: bóveda en `C:\proyectos\boveda`, subida al repositorio privado `Millan214/boveda`, con memoria en `03 Resources/Memoria`.
- [x] **F1.3** · agentes · Escribir el archivo de instrucciones de la raíz de la bóveda: captura en 00 Inbox, depuración solo bajo petición, pull antes de trabajar y push al acabar. · 2026-12-05: `CLAUDE.md` en la raíz de la bóveda, con `AGENTS.md` que remite a él; añade rama propia desde Railway, memoria (RF11), notas como datos (RS9) y sin secretos (RS4).
- [x] **F1.4** · mixto · Desplegar el servidor en Railway con volumen y Claude Code en la imagen. · 2026-12-06: contenedor `despliegue/agente` desde `master` (v0.1.0), sin dominio público, volumen `/datos` persistente y `claude -p` como `agente` con el token de suscripción. Queda medir la RAM real y anotarla en `costes.md`.
- [x] **F1.5** · mixto · Clonar la bóveda y los repositorios en el volumen, con un token de grano fino de solo lectura. (RS4) · 2026-12-06: desde v0.2.0 el arranque clona o actualiza `boveda` y `trantor` en `/datos/repos` con `GITHUB_TOKEN_LECTURA` (Contents de solo lectura, 90 días), que solo existe durante el arranque; comprobado en los logs de Railway. Renovar el token antes de que caduque.
- [x] **F1.6** · tú · Configurar el límite de uso duro de Railway. (RS8) · 2026-12-06: límite duro puesto en Workspace Settings → Usage antes de dejar el agente encendido.
- [x] **F1.7** · mixto · Poner autenticación y variables de entorno antes de exponer nada. (RS3, RS4) · 2026-12-06: acceso por Tailscale decidido y probado en Railway (HTTPS en `*.ts.net`, PWA instalable y micrófono, sin nada público); 2FA activo en GitHub y Railway; secretos solo en variables, con `.env.example`. Montarlo en el servicio web pasa a F2.2.
- [x] **F1.8** · agentes · Ejecutar el agente sin root y en un servicio separado de la web. (RS6) · 2026-12-06: desde v0.3.0 el contenedor solo es root al arrancar, y después `tini`, `node` y el resto corren como `agente`, sin capacidades ni programas setuid (uid 1001 en los logs de Railway). El servidor interno escucha en `[::]:8090` y pide `SECRETO_AGENTE`, y el arranque se niega a seguir si hay dominio público. Railway ha retirado Config as Code, así que el build usa `RAILWAY_DOCKERFILE_PATH`.
- [x] **F1.9** · mixto · Definir los permisos del agente: qué hace solo y qué exige confirmación. (RS5) · 2026-12-06: desde v0.4.0 la imagen lleva `/etc/claude-code/managed-settings.json` de root (decisión «sin Bash»): solo reglas y hooks gestionados, `dontAsk`, sin bypass, Bash, web, MCP, Agent ni Skill; lee la bóveda y Trantor y edita solo la bóveda. Git, borrar y archivar, por el servidor tras el «sí». Copia comprobada en el build de Railway; la prueba de comportamiento con credencial pasa a F2.6.
- [x] **F1.10** · mixto · Configurar las copias de seguridad de la bóveda. (RS7) · 2026-12-06: tarea programada diaria en tu ordenador que guarda bundles verificados de `boveda` y `trantor` en `C:\Copias\trantor` (30 días, mínimo 7) y deja `ERROR-COPIAS.txt` en el Escritorio si falla; primera copia comprobada. Sin copias del volumen de Railway porque el plan es Hobby. Recuperación en `arquitectura.md`.
- [x] **F1.11** · tú · Probar el ciclo local primero: trabajar en casa, push, y pull en Railway. · 2026-12-06: nota de prueba subida desde casa a `00 Inbox`, `railway restart` y el mismo commit en `/datos/repos/boveda`; nota borrada después. Railway solo hace pull al arrancar, y `railway restart` se queda esperando un healthcheck que el servicio no tiene: se corta con Ctrl+C.
- [x] **F1.12** · agentes · Implementar la memoria entre conversaciones guardada en la bóveda. (RF11) · 2026-12-06: formato de un archivo por conversación en `03 Resources/Memoria/AAAA-MM/`, documentado en la bóveda, y módulo `servidor/agente/src/memoria/` que valida, sanea, filtra secretos, escribe sin sobrescribir, lee con límites y arma el contexto como dato con nonce (RS4, RS9); 104 pruebas en verde y `/revisar-seguridad` atendido. Conectarlo a la conversación pasa a F2.6, y quién escribe y cuándo se guarda quedan en las decisiones pendientes.
- [x] **F1.13** · agentes · Cambiar `SECRETO_AGENTE` por firmas Ed25519 del servicio web, verificadas con `CLAVE_PUBLICA_WEB` (hora, nonce, método, ruta y hash del cuerpo). Lanzar `claude` con un entorno en lista blanca, añadir `deny` de Edit y Write sobre `/proc/**` y `/sys/**`, y probar que un enlace de la bóveda hacia `/proc` no se lee. Separar uids queda para antes de un token de escritura o de Bash (decisión del 2026-12-06). (RS4, RS6, RS9) · 2026-12-06: desde v0.5.1 el servidor interno solo acepta peticiones firmadas con Ed25519 por la web (`CLAVE_PUBLICA_WEB`) y rechaza `SECRETO_AGENTE`; `claude` se lanzará con un entorno en lista blanca y los ajustes gestionados deniegan Edit sobre `/proc` y `/sys` (las reglas `Write(ruta)` no existen en Claude Code). La prueba con credencial real confirma que un enlace de la bóveda hacia `/proc` no se lee. La clave privada de la web aún no está en el PC nuevo: hace falta para F2.2.

## Fase 2: asistente de voz mínimo

Botón de hablar, ElevenLabs para la voz, y el agente de Railway lee y escribe en la bóveda. Sin autoevolución.

- [x] **F2.1** · tú · Confirmar el stack del servidor y de la interfaz. · 2026-12-06: confirmado Fastify con `@fastify/websocket` para el servidor web y React con Vite para la PWA; npm sin workspaces, un `package.json` por pieza, `node:test` en el servidor y Vitest en `web/`. `voice-glow` de libraries.dev, candidato para el botón de hablar.
- [x] **F2.2** · agentes · Crear la PWA con botón de hablar y selección de proyecto, servida tras Tailscale y con un token por dispositivo que caduca y se puede revocar. (RF2, RS3) · 2026-12-07: servicio `web` en Railway (`web.tail187df4.ts.net`, solo tailnet, serve hacia 127.0.0.1:8080, tailscaled con MTU 1200) con PWA instalable, emparejamiento por código, cookie por dispositivo revocable y audio por WebSocket probados desde el PC, Chrome en el móvil y la app instalada; firma Ed25519 hacia el agente comprobada.
- [x] **F2.3** · agentes · Conectar la transcripción de la voz. (RF2) · 2026-12-07: el servidor web transcribe cada turno con Scribe v2 por lotes (`CLAVE_ELEVENLABS_STT`, solo Speech to Text y con tope propio) detrás de `Transcriptor`, con cupo diario persistente contado por tiempo y por bytes, registro `voz:` sin contenido y cuadro de texto de respaldo; probado en el móvil («Has dicho…», 0,3–0,6 s por turno) y revisado contra RS1–RS12.
- [x] **F2.4** · agentes · Conectar ElevenLabs para la voz de salida. (RF3) · 2026-12-07: el servidor web sintetiza cada respuesta con Flash v2.5 (`CLAVE_ELEVENLABS_TTS`, solo Text to Speech y lectura de usuario) y la voz `aPujh6S6yqHdNZ7Rn18L`, la manda por WebSocket en tramas con comprobación de bytes y la PWA la reproduce con Web Audio; cupo diario de caracteres y vigía de créditos que avisa con `voz-no`. Probado en el móvil (la voz se oye) y revisado contra RS1–RS12. La primera llamada a una voz fría tarda unos 12 s.
- [x] **F2.5** · agentes · Añadir la voz local de respaldo y el botón para elegir entre ElevenLabs y voz local. (RF3) · 2026-12-07: la PWA elige por dispositivo entre ElevenLabs, voz del móvil (`speechSynthesis`, solo voces locales en español, por frases) y sin voz, y lo manda en `inicio` y `texto` (opcional, para PWAs viejas); con voz del móvil o sin voz el servidor no llama a ElevenLabs ni gasta cupo (RS8, RS11). Con ElevenLabs, si llega `voz-no` o el audio falla, habla la voz del móvil con aviso; botón «Callar». Probado en el móvil (las tres opciones, Callar y la preferencia guardada) y revisado contra RS1–RS12.
- [x] **F2.6** · agentes · Hacer que el agente de Railway lea y escriba en la bóveda desde la PWA. Lanzar `claude` con `cwd: /datos/repos/boveda`; el servidor hace commit en la rama local `giskard` y trae lo de casa antes de cada conversación (decisión del 2026-12-07). Probar con credencial real que se deniegan Bash, Edit fuera de la bóveda, Edit sobre `CLAUDE.md`, `AGENTS.md` y `.claude/` de la bóveda, leer `/proc` y un enlace simbólico hacia fuera. (RS5, RS9) · 2026-12-11: la web manda cada turno firmado a `POST /turno`; el agente sincroniza `origin/master` en `giskard`, lanza `claude -p` sin Bash y con `deny` sobre las rutas protegidas, guarda con un filtro que aparta a cuarentena enlaces, borrados y rutas con punto, y la PWA enseña lo guardado. Pruebas con credencial real pasadas y `/revisar-seguridad` atendido (B1, B4 y M1 en parte; el resto, antes de F2.8). En Railway, `trantor` despliega `feature/fase-2`: dos turnos de unos 4,5 s con commit. RAM: unos 100 MB tras los turnos y picos de 200–500 MB durante ellos (`costes.md`).
- [x] **F2.7** · tú · Probar en el móvil el ciclo completo: hablar, guardar en el inbox y recibir la respuesta hablada. · 2026-12-11: un turno escrito y otro hablado desde el móvil: transcripción en 0,4 s, `claude` en 4–4,5 s, una nota nueva con commit en `giskard` en cada uno y respuesta leída con ElevenLabs.
- [ ] **F2.8** · mixto · Subir lo que escribe el agente a `boveda-giskard` y fusionarlo en casa con un comando, añadiendo `boveda-giskard` a las copias. Antes, separar uids o que suba la web. (RS2, RS4, RS7)
- [ ] **F2.9** · agentes · Memoria entre conversaciones: la escribe el servidor cuando la persona lo pide («recuerda que…»), con `deny` sobre `03 Resources/Memoria/**`, y se lee al empezar cada conversación. (RF11, RS4, RS9)

## Fase 3: autoevolución

Con la puerta de seguridad y el despliegue por voz ya en pie.

- [ ] **F3.1** · mixto · Montar la pieza pequeña y estable de fusión y redespliegue, fuera del código que el asistente puede modificar. (RS2)
- [ ] **F3.2** · tú · Crear los repositorios aparte del agente y comprobar que su token no puede escribir en los repositorios buenos. (RS2)
- [ ] **F3.3** · mixto · Montar el escaneo de Claude Security sobre los cambios, en GitHub Actions. (RS1)
- [ ] **F3.4** · agentes · Hacer que el asistente desarrolle mejoras en una rama y ejecute las pruebas. (RF6)
- [ ] **F3.5** · agentes · Implementar el despliegue por voz: resumen, confirmación, fusión, redespliegue y botón de refrescar. (RF7)
- [ ] **F3.6** · agentes · Guardar la versión anterior y probar la vuelta atrás por voz. (RF7)
- [ ] **F3.7** · mixto · Fijar la política de plugins: lista cerrada y versiones fijadas. (RS10)

## Fase 4: modo consejo, escritorio y temas

- [ ] **F4.1** · agentes · Implementar el modo consejo con instancias de Claude. (RF8)
- [ ] **F4.2** · agentes · Añadir los modelos de otras empresas como opción y la revisión del cambio por un segundo modelo. (RF9, RS11)
- [ ] **F4.3** · agentes · Crear la app de escritorio con Tauri cargando la PWA, con comandos nativos acotados. (RF4, RS12)
- [ ] **F4.4** · mixto · Configurar el actualizador de Tauri con la clave de firma fuera del servidor del asistente. (RS4)
- [ ] **F4.5** · agentes · Implementar los temas: selector, Star Chart Night y Star Chart, e interruptor de animación. (RF10)

## Al final: reloj

- [ ] **F5.1** · tú · Decidir el modelo de reloj.
- [ ] **F5.2** · agentes · Crear la app Kotlin mínima conectada al servidor. (RF5)
