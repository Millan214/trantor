---
name: siguiente-paso
description: Mira el progreso de Trantor, elige el siguiente paso de la fase actual y lo arranca con el flujo adecuado (plan con planner, investigación o instrucciones para la persona).
argument-hint: [opcional: un paso concreto, como F1.3]
disable-model-invocation: true
---

1. Lee `.claude/proyecto/progreso.md`, `.claude/proyecto/requisitos.md` y, si existe, `.claude/decisions.md`.
2. Elige el paso: el que diga $ARGUMENTS o, si no hay, el primero sin marcar de la fase actual. Si depende de una decisión pendiente o de otro paso sin hacer, dilo y propón el anterior o `/decidir`.
3. Si el paso necesita saber algo de un servicio externo que nadie ha comprobado, propón `/investigar` antes y para.
4. Según su tipo:
   - **agentes:** lanza `planner` con el texto del paso, los RS y RF que cite y las rutas de `.claude/proyecto/`. Resúmeme el plan y sigue sin esperar: impleméntalo en la rama `feature/fase-<N>-<M>` siguiendo la skill `tdd-workflow` cuando haya código. Para y pregúntame solo si el plan necesita algo que únicamente puedo decidir o hacer yo: una decisión pendiente de `.claude/decisions.md`, un gasto nuevo, algo destructivo o un paso en una cuenta mía.
   - **mixto:** separa lo que puedes hacer tú de lo que me toca. Haz lo tuyo como en **agentes** y dame lo mío como una lista de pasos concretos: dónde hacer clic, qué variable poner, qué comando ejecutar.
   - **tú:** dame la lista de pasos concretos y qué tengo que comprobar al terminar.
5. Si el paso toca algún RS, pasa al final `/revisar-seguridad`.
6. Cuando el paso esté terminado del todo, ciérralo con `/cerrar-paso`.
