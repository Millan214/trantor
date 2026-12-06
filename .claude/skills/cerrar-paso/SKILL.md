---
name: cerrar-paso
description: Marca un paso de progreso.md como terminado, con la fecha y una línea de qué se hizo, y prepara el commit.
argument-hint: [el paso, como F1.3]
disable-model-invocation: true
---

Paso: $ARGUMENTS

1. Busca el paso en `.claude/proyecto/progreso.md`. Si no existe o ya está marcado, dilo y para.
2. Comprueba que está terminado del todo: si queda algo manual mío o algo sin verificar, dímelo y no lo marques.
3. Cambia `- [ ]` por `- [x]` y añade al final de la línea ` · <AAAA-MM-DD>: <una línea de qué se hizo>`.
4. Si era el último paso de la fase, actualiza `Fase actual:` y dímelo.
5. Pide a `git-flow` el commit en la rama `feature/fase-<N>-<M>` del paso, que la fusione en `feature/fase-<N>` y esta en `develop`, y que lo suba. Si era el último paso de la fase, que cierre también la rama de fase. Dime en una línea qué ha hecho.
