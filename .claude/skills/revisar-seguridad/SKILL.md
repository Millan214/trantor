---
name: revisar-seguridad
description: Revisión de seguridad local de los cambios de la rama actual contra RS1–RS12 de Trantor, antes de proponer una fusión. Úsalo antes de cualquier merge a develop o master. No sustituye al escaneo de Claude Security en GitHub Actions (RS1).
argument-hint: [opcional: rama base, por defecto develop]
---

1. Base: $ARGUMENTS, o `develop` si no se indica (`master` si `develop` no existe).
2. Mira `git diff <base>...HEAD --stat`. Si no hay cambios, dilo y para.
3. Lanza `security-reviewer` con:
   - La base y la lista de archivos cambiados.
   - La ruta `.claude/proyecto/requisitos.md`, pidiéndole que compruebe cada RS que el diff pueda tocar, además de OWASP.
   - La skill `security-review` como lista de comprobación.
   - Estas comprobaciones fijas:
     - RS2: el diff no toca `.github/workflows/`, `.claude/settings.json`, `.claude/hooks/` ni la pieza de fusión y redespliegue.
     - RS4: no hay secretos en código, tests, docs ni commits; las variables nuevas aparecen en `.env.example` sin valor.
     - RS6: imágenes sin root y sin puertos de más.
     - RS9: lo que viene de fuera se trata como dato, nunca como orden.
     - RS11: nada sale a terceros sin permiso explícito.
     - RS12: los comandos de Tauri solo acceden a las carpetas permitidas.
4. Devuelve un veredicto: **BLOQUEA**, **OBSERVACIONES** o **LIMPIO**, con cada hallazgo, el RS que incumple, el archivo y la línea, y cómo arreglarlo.
5. Nunca fusiones ni arregles desde esta skill.
