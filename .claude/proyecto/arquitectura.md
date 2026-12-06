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
- La plantilla Linux de Railway entra como root: hay que cambiarlo (RS6).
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

- Servidor en TypeScript: Node ligero (Fastify o Hono) con WebSockets para el tiempo real.
- PWA en React como SPA estática, con Vite y `vite-plugin-pwa`. Sin Next.js.
- El servidor interno del agente, también en Node. Ver la decisión del 2026-12-06.
- Acceso por Tailscale, sin nada público: el servicio web corre `tailscaled` en modo userspace y `tailscale serve` le da HTTPS en `*.ts.net`; dentro de la app, un token por dispositivo (RS3). El reloj llega a través del móvil.

## Propuestas sin confirmar

- Transcripción local con Whisper; voz local de respaldo con Piper, además de ElevenLabs.

No las des por hechas: están en las decisiones pendientes de `.claude/decisions.md`.

## Estructura propuesta del repositorio

Propuesta, pendiente de confirmar con el stack:

```
servidor/     servidor y agente (src/, tests/)
web/          PWA
escritorio/   app Tauri
reloj/        app Kotlin (al final)
despliegue/   imagen, configuración de Railway y scripts
docs/         documentación (specs/, investigacion/, consejo/, visual/)
```

La pieza que fusiona y redespliega (RS2) no debería vivir en este repositorio, porque Giskard puede modificarlo. Ver decisiones pendientes.
