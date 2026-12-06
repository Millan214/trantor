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
- **2026-12-05. Las piezas que vigilan a Giskard piden confirmación al editarse.** `.github/`, `.claude/settings.json` y `.claude/hooks/` están en `ask` en los permisos: en Railway, sin nadie delante, quedan bloqueadas. Es una barrera más, no sustituye a RS2.
- **2026-12-05. Agentes de ECC y skills propias en lugar del flujo anterior.** `planner`, `architect`, `code-reviewer` y `security-reviewer` de everything-claude-code, solo cuando se piden por nombre, más las skills de `.claude/skills/`. El flujo anterior (planificador, programador, `controlador-versiones`…) está en `C:\proyectos\trantor-respaldo-claude\`; las menciones a esos agentes en esta lista son históricas.
- **2026-12-05. Claude Code en Railway se autentica con el token de suscripción y una clave de API de respaldo.** `CLAUDE_CODE_OAUTH_TOKEN` de `claude setup-token` no tiene coste extra y, si se filtra, no genera factura; la clave de API, en un workspace aparte con límite bajo y guardada fuera de Railway, solo se activa a mano si se agotan los límites. Condiciones: el servidor llama al CLI sin modificar, nunca al Agent SDK con el token; el arranque se niega a seguir si están las dos variables; el token se rota cada 6 meses con alerta antes de caducar; la vuelta atrás de RF7 no depende del modelo; RF8 y RF6 tienen tope de instancias y turnos. Se revisa si Anthropic cambia las condiciones de uso. Remote Control no sirve con este token. Análisis en `docs/decisiones/2026-12-05-autenticacion-claude-code-railway.md`.
- **2026-12-06. El agente de Railway solo lee los repositorios buenos y escribe en repositorios aparte; sin GitHub Pro.** Ahora (F1.5), un token de grano fino de solo lectura (`Contents: read`) para `Millan214/boveda` y Trantor, con caducidad y alerta antes de que caduque. Cuando haga falta escribir, un segundo token que solo escribe en repositorios aparte (`boveda-giskard`, `trantor-giskard`); lo lleva a `master` la pieza de RS2 tras tu «sí» de RF7, con su propia credencial, o tú desde casa. Porqué: sin Pro no hay reglas de rama en repositorios privados, y que la credencial del agente no tenga acceso de escritura a los repositorios buenos es una barrera más fuerte y gratis. Condiciones: nunca `Workflows`, `Administration` ni `Pull requests: write`; URLs limpias y asistente de credenciales por `GIT_CONFIG_*`, sin el token en `/datos` ni en `.git/config`; el token, fuera del entorno de `agente` en cuanto el diseño lo permita. Cambia cómo se cumple la decisión del 2026-11-29: la rama principal no la protege una regla, sino que la credencial del agente no puede escribir en ella. Análisis en `docs/decisiones/2026-12-06-acceso-github-desde-railway.md`.

## Pendientes

- **Servidor e interfaz.** ¿FastAPI con WebSockets? ¿Next.js o React? (F2.1)
- **Voz.** ¿Dónde corre la transcripción (propuesta: Whisper local)? ¿Qué motor local respalda a ElevenLabs (propuesta: Piper)?
- **Dónde vive la pieza de fusión y redespliegue (RS2).** Propuesta: un repositorio aparte que Giskard no pueda modificar.
- **Cómo escribe el agente en la bóveda (F2.6).** ¿La pieza de RS2 fusiona las notas del repositorio aparte sin preguntar, o el agente escribe directamente en `boveda` con las copias de RS7 como protección?
- **App de escritorio.** Diseño más allá de que Tauri cargue la PWA.
- **Reloj.** Modelo concreto y alcance de la app Kotlin.
