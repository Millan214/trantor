# Trantor

Trantor es el proyecto de **Giskard**, un asistente personal con voz que trabaja sobre una bóveda de notas PARA, corre igual en Railway y en local, y se maneja desde el móvil (PWA), el escritorio (Tauri) y el reloj (Kotlin). Los dos nombres son provisionales.

Este repositorio es el código del asistente y de sus apps. Cuando Giskard se mejore a sí mismo (RF6) trabajará aquí: todo lo que dice este archivo le aplica también a él.

## Contexto del proyecto

En `.claude/proyecto/`. Léelo cuando la tarea lo necesite:

| Archivo | Qué hay | Cuándo leerlo |
| --- | --- | --- |
| `vision.md` | Para qué sirve y nombres candidatos | Para entender el porqué de algo |
| `requisitos.md` | RF1–RF11 y RS1–RS12 | Al especificar, revisar o decidir. Cítalos por su código |
| `arquitectura.md` | Piezas, bóveda, Railway, interfaces, estructura propuesta | Antes de diseñar o crear carpetas |
| `costes.md` | Precios de Railway y límites | Si un cambio añade servicios, RAM o APIs de pago |
| `progreso.md` | Pasos de cada fase y quién los hace | Al empezar o terminar un paso |

Decisiones tomadas y pendientes: `.claude/decisions.md`. Léelo antes de proponer cambios de diseño y no tomes por tu cuenta una decisión pendiente.

El plan original está archivado en `docs/historico/plan-inicial-2026-12-05.md`. No lo edites: lo vivo está en `.claude/proyecto/`.

## Estado

- Fase 1 (Railway y bóveda), sin pasos terminados.
- Stack sin confirmar.

## Herramientas

Agentes en `.claude/agents/` y skills en `.claude/skills/`, copiados de everything-claude-code (`https://github.com/affaan-m/ECC`, MIT):

| Agente | Para qué |
| --- | --- |
| `planner` | Planes de implementación para funcionalidades y refactorizaciones |
| `architect` | Diseño del sistema y decisiones técnicas |
| `code-reviewer` | Revisión de calidad, seguridad y mantenibilidad |
| `security-reviewer` | Vulnerabilidades: secretos, inyección, SSRF, OWASP Top 10 |

Agente propio: `git-flow`, para cualquier operación de git. Ramas `master`, `develop`, `feature/`, `release/` y `hotfix/`, fusiones con `--no-ff` y etiquetas `vX.Y.Z`. Nada llega a `master` sin una persona.

| Skill | Para qué |
| --- | --- |
| `security-review` | Lista de comprobación de seguridad, también en la nube |
| `backend-patterns` | Patrones de servidor y APIs |
| `frontend-patterns` | Patrones de interfaz |
| `tdd-workflow` | Primero la prueba que falla, luego el código |
| `e2e-testing` | Pruebas de extremo a extremo con Playwright |

Skills propias de Trantor:

| Skill | Para qué |
| --- | --- |
| `/siguiente-paso [F1.3]` | Elige el siguiente paso de `progreso.md` y lo arranca |
| `/cerrar-paso <F1.3>` | Marca el paso con la fecha y prepara el commit |
| `/revisar-seguridad [base]` | Revisa el diff de la rama contra RS1–RS12 antes de fusionar |
| `/revisar-secretos <carpeta>` | Busca claves y archivos pesados antes de subir un proyecto a GitHub |
| `/decidir <decisión>` | Arquitecto, seguridad y abogado del diablo; la decisión va a `.claude/decisions.md` |
| `/investigar <pregunta>` | Informe sobre un servicio externo en `docs/investigacion/` |
| `/boveda-para <carpeta>` | Crea o revisa la estructura PARA de la bóveda |

Para avanzar en el plan, usa `/siguiente-paso`. Al terminar un paso, `/cerrar-paso`.

## Comandos

- Tests: `make test`
- Linter: `make lint`

El `Makefile` raíz delega en el de cada pieza (`servidor/`, `web/`…) que exista. En Windows hace falta `make` (`choco install make`).
