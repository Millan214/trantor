---
name: decidir
description: Para una decisión de diseño de Trantor difícil de cambiar. El arquitecto evalúa las opciones, el revisor de seguridad las contrasta con RS1–RS12 y un abogado del diablo argumenta contra la favorita; resume acuerdos y desacuerdos y anota la decisión.
argument-hint: [la decisión, por ejemplo "FastAPI o Node para el servidor"]
disable-model-invocation: true
---

Decisión: $ARGUMENTS

1. **Contexto.** Lee `.claude/decisions.md` (si no existe, créalo con las secciones `## Tomadas` y `## Pendientes`), lo relacionado en `.claude/proyecto/` y `docs/investigacion/`. Si la decisión depende de un dato de fuera que nadie ha comprobado, dímelo y propón `/investigar` antes.
2. **Opciones.** Escribe la pregunta y 2–4 opciones concretas. Si no están claras, pregúntame antes de seguir.
3. **Consejo.** Lanza en paralelo, con el mismo encargo (pregunta, opciones y rutas de contexto), sin pasarles las respuestas de los otros:
   - `architect`: encaje en el sistema completo (servidor, bóveda, PWA, Tauri, reloj, Railway), coste según `costes.md` y qué es difícil de deshacer.
   - `security-reviewer`: cada opción contra RS1–RS12 de `requisitos.md`, sin buscar vulnerabilidades en código.
   - Un agente `general-purpose` como abogado del diablo: que elija la opción que parezca favorita y argumente en contra, con supuestos ocultos, fallos y una alternativa más barata.
4. **Síntesis.** Escribe `docs/decisiones/<AAAA-MM-DD>-<tema>.md` con la pregunta y las opciones, **Acuerdos**, **Desacuerdos** (quién defiende qué y por qué), **Recomendación** marcada como tuya, **Preguntas para la persona** y las tres respuestas completas al final.
5. **Respuesta.** Dame un resumen que se pueda leer en voz alta en menos de un minuto.
6. **Decisión.** No decidas tú. Cuando decida yo, anótala en `## Tomadas` de `.claude/decisions.md` con la fecha y el porqué, quítala de `## Pendientes` y enlaza el documento.
