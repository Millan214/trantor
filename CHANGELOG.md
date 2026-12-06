# Cambios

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
