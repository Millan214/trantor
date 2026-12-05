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

## Pendientes

- **Servidor e interfaz.** ¿FastAPI con WebSockets? ¿Next.js o React? (F2.1)
- **Claude Code en Railway.** ¿Inicia sesión con tu cuenta o con clave de API? ¿Cómo cuenta el consumo? Remote Control (https://code.claude.com/docs/en/remote-control) serviría de apoyo temporal, sin voz y sin comprobar en Railway.
- **Voz.** ¿Dónde corre la transcripción (propuesta: Whisper local)? ¿Qué motor local respalda a ElevenLabs (propuesta: Piper)?
- **Dónde vive la pieza de fusión y redespliegue (RS2).** Propuesta: un repositorio aparte que Giskard no pueda modificar.
- **App de escritorio.** Diseño más allá de que Tauri cargue la PWA.
- **Reloj.** Modelo concreto y alcance de la app Kotlin.
