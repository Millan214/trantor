# Cambios

## v0.5.1 - 2026-12-06

- Quitadas las reglas `Write(ruta)` de los ajustes gestionados: Claude Code no las admite y `Edit(ruta)` ya cubre Write (F1.13, RS5).
- La prueba del enlace hacia `/proc` falla si Claude Code avisa de una regla que no aplica (F1.13).
- `make lint` funciona desde Git Bash, y la guía de nuevo PC admite cualquier ruta.
- La guía de nuevo PC oculta el token al pegarlo y pide borrar la clave privada del USB al copiarla.

## v0.5.0 - 2026-12-06

- El servidor interno del agente verifica firmas Ed25519 de la web (`CLAVE_PUBLICA_WEB`) en lugar de `SECRETO_AGENTE`, que el arranque ahora rechaza (F1.13, RS2, RS6).
- Memoria entre conversaciones en la bóveda (F1.12, RF11).
- El entorno de `claude` pasa a una lista blanca de variables (F1.13, RS4).
- Los ajustes gestionados deniegan Edit y Write sobre `/proc` y `/sys` (F1.13, RS5).
- Copia diaria de la bóveda y de Trantor en bundles locales verificados, con aviso en el Escritorio si falla (F1.10, RS7).
- Ciclo local probado de casa a Railway (F1.11).
- Guía para montar Trantor en otro PC (`docs/guia-nuevo-pc.md`).

## v0.4.0 - 2026-12-06

- Permisos de `claude` fijados en la imagen del agente con `/etc/claude-code/managed-settings.json`, de root y 0644: solo reglas y hooks gestionados, modo `dontAsk`, sin bypass ni Bash, web, MCP, Agent ni Skill; lee la bóveda y Trantor y edita solo la bóveda fuera de `.git` (F1.9, RS5, RS2, RS6, RS9).
- La prueba del contenedor comprueba las claves, el dueño del archivo y que `claude doctor` no encuentra entradas inválidas.
- Investigación y decisión sobre los permisos de Claude Code en modo no interactivo (F1.9).
- `despliegue/`, `servidor/agente/` y `.dockerignore` pasan a pedir confirmación al editar en este repositorio.

## v0.3.0 - 2026-12-06

- El agente corre sin root: el contenedor solo es root al arrancar para preparar `/datos` y sincronizar los repositorios, y después `tini` y el resto corren como `agente`, sin capacidades ni programas setuid (F1.8, RS6).
- Servidor interno del agente en Node y TypeScript (`servidor/agente/`), solo en `[::]:8090` y con secreto compartido; de momento solo `GET /salud` (F1.8, RS6). Nueva variable `SECRETO_AGENTE`.
- El arranque se niega a seguir si el servicio tiene dominio público o proxy TCP (F1.8, RS6).
- La imagen del agente se construye desde la raíz del repositorio con `despliegue/agente/Dockerfile`.
- Acceso a la app por Tailscale decidido y probado en Railway (F1.7, RS3), y stack en TypeScript y React (F2.1).

## v0.2.0 - 2026-12-06

- El agente clona o actualiza `boveda` y `trantor` en `/datos/repos` al arrancar, con un token de grano fino de solo lectura que solo existe durante el arranque (F1.5, RS4, RS9). Nueva variable `GITHUB_TOKEN_LECTURA`; `GITHUB_TOKEN` y `GH_TOKEN` se rechazan.
- Investigación y decisión sobre el acceso del agente a GitHub sin GitHub Pro (F1.5, RS2, RS4).
- El arranque rechaza credenciales con espacios o comillas (F1.4, RS4).
- Límite duro de gasto en Railway (F1.6, RS8) y cierre de F1.4.

## v0.1.0 - 2026-12-06

Primera versión publicada.

- Contexto del proyecto en `.claude/proyecto/` y decisiones en `.claude/decisions.md`.
- Agentes y skills de Claude Code, incluido el agente `git-flow`.
- Bóveda de notas PARA (F1.1 a F1.3).
- Investigación sobre Railway y decisión sobre la autenticación de Claude Code (F1.4, RS4, RS8).
- Contenedor del agente para Railway (F1.4, RS4, RS6).
