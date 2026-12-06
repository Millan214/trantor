# Permisos de Claude Code en modo no interactivo

**Fecha:** 2026-12-06 · **Para:** F1.9 (RS5, RS2, RS6, RS9) · **Versión de la imagen:** Claude Code 2.1.337 (`despliegue/agente/Dockerfile`)

**Pregunta:** en `claude -p`, dentro del contenedor de Railway y como `agente` sin root:

1. ¿Cómo se pide una confirmación externa (por voz, a través del servidor) antes de una acción?
2. ¿Pueden unos ajustes gestionados en la imagen fijar los permisos sin que Giskard los cambie?
3. ¿Funciona el sandbox de Bash en un contenedor sin root?
4. ¿Hasta dónde llegan las reglas `deny` y `ask`?

## Respuesta corta

En `claude -p`, lo que necesita permiso y nadie aprueba se deniega solo. Para pedir un «sí» por voz, un hook `PermissionRequest` o `PreToolUse`, o una herramienta MCP con `--permission-prompt-tool`, puede preguntar al servidor y esperar la respuesta. Los ajustes gestionados en `/etc/claude-code/`, a nombre de root, mandan sobre todo lo demás y pueden ignorar las reglas y los hooks del repositorio. Así Giskard no puede tocar sus permisos (RS2).

Las reglas de Bash no son una frontera de seguridad: `bash -c '…'` se las salta. La frontera la ponen el sandbox, el usuario sin root y las credenciales mínimas. Dentro de un contenedor sin privilegios, el sandbox solo funciona en un modo «más débil» que expone `/proc`, y en Railway nadie lo ha probado.

## Hallazgos

### 1. Confirmación externa

- **Sin nadie que apruebe, se deniega.** Desde la v2.1.302, un `claude -p` sin modo empieza en modo Manual, y lo que necesita aprobación «se deniega salvo que algo lo apruebe»: una regla `allow`, un hook `PermissionRequest`, `--permission-prompt-tool` o, en el Agent SDK, `canUseTool`.
- **Orden de evaluación:** hooks, reglas `deny`, reglas `ask`, modo de permisos, reglas `allow` y, al final, quien responde a la pregunta. Un hook que devuelve `allow` no se salta las reglas `deny` ni las `ask`. Un hook que devuelve `deny`, o que sale con código 2, bloquea incluso en `bypassPermissions`.
- **Hook `PreToolUse`.** Recibe `tool_name` y `tool_input`, y responde `allow`, `deny`, `ask` o `defer` en `hookSpecificOutput.permissionDecision`. Con `defer`, que solo vale en `-p` y si en ese turno hay una única llamada a herramienta, el turno termina y la herramienta se puede reanudar después. Encaja con una confirmación por voz que tarda minutos sin dejar un proceso esperando, pero solo lo he leído en un resumen.
- **Hook `PermissionRequest`.** Salta cuando Claude Code iba a preguntar, y en `-p` también cuando iba a denegar porque no hay nadie que responda. Responde `decision.behavior: allow | deny`. Es el punto natural para preguntar a la persona solo lo que hace falta.
- **Tipos de hook y tiempo de espera.** Hay hooks `command`, `http` y `mcp_tool`, y los tres esperan 600 s por defecto. Si se agota el tiempo, la llamada no se bloquea salvo con `"onFailure": "block"`: sigue el flujo normal y en `-p` acaba denegada. No he encontrado un máximo.
- **`--permission-prompt-tool mcp__<servidor>__<herramienta>`.** Una herramienta MCP decide cada pregunta en modo no interactivo. Claude Code espera a que el servidor MCP conecte hasta `MCP_TIMEOUT` (30 s), y después espera a que responda sin límite documentado. No he podido leer el formato de entrada y salida.
- **Para denegar sin esperar:** `--permission-mode dontAsk`, `--permission-prompts none` o `permissions.denyInsteadOfPrompting: true`.

### 2. Ajustes gestionados

- **Ruta en Linux:** `/etc/claude-code/managed-settings.json`, más los `*.json` de `/etc/claude-code/managed-settings.d/`, que se fusionan por orden alfabético.
- **Precedencia, de más a menos:** gestionados, línea de comandos, `.claude/settings.local.json`, `.claude/settings.json` y ajustes de usuario. Las listas se suman. «Nada en tus archivos ni en `--settings` sobrescribe una clave gestionada», salvo unas pocas excepciones de seguridad que no he revisado una a una.
- **`allowManagedPermissionRulesOnly`:** ignora las reglas de permisos de usuario, proyecto, local y `--allowedTools`. Sin esta clave, un `allow` del repositorio se suma a los gestionados. Aun así, un `deny` gestionado no se puede deshacer con `--allowedTools`.
- **`allowManagedHooksOnly`:** bloquea los hooks de usuario, proyecto, local y plugins. Un `disableAllHooks` del repositorio no apaga los hooks gestionados.
- **`permissions.disableBypassPermissionsMode: "disable"`:** impide `bypassPermissions`. Además, `defaultMode` en `auto` o `bypassPermissions` no hace efecto desde ajustes de proyecto.
- **Plugins (RS10):** `strictKnownMarketplaces`, `blockedMarketplaces` y `strictPluginOnlyCustomization`. Solo los he visto en un resumen.
- **Hallazgo propio:** la imagen pone `CLAUDE_CONFIG_DIR=/datos/claude`, que es de `agente`. Así, los ajustes de usuario (`/datos/claude/settings.json`) los puede escribir el propio agente. Hoy solo valen los gestionados como barrera.

### 3. Sandbox de Bash en Linux

- **Cómo funciona:** bubblewrap con un espacio de red sin salida, y un proxy en el anfitrión que solo deja pasar `network.allowedDomains` (vacío por defecto). Necesita `bubblewrap` y `socat`, que la imagen no lleva. seccomp es opcional (`@anthropic-ai/sandbox-runtime`) y bloquea sockets Unix y espacios de usuario anidados.
- **Qué cubre:** Bash, PowerShell y Monitor, con sus procesos hijos. No cubre Read, Edit, Write, WebFetch ni WebSearch, que siguen las reglas de permisos: `denyRead` no frena a Read y `allowedDomains` no limita WebFetch.
- **Archivos:** por defecto lee casi toda la máquina. `filesystem.denyRead` y `allowRead` recortan la lectura, y `permissions.blockReadsOutsideWorkingDirectories` también. Solo escribe en el directorio de trabajo, en los `--add-dir` y en el temporal. `.claude`, `.bashrc` y `.gitconfig` quedan protegidos.
- **Dentro de Docker:** en un contenedor sin privilegios, bubblewrap no puede montar un `/proc` nuevo («Can't mount proc… Operation not permitted»). La salida es `enableWeakerNestedSandbox: true`, que reutiliza el `/proc` del contenedor. La documentación dice que «debilita considerablemente» la seguridad y que solo vale si el contenedor ya es la frontera.
- **Requisitos:** parece necesitar espacios de usuario sin privilegios. En Ubuntu 24.04 hay que relajar AppArmor. Es una inferencia del README, y no sé qué permite el núcleo de Railway.
- **Si no puede arrancar:** por defecto ejecuta sin sandbox y sigue. Con `sandbox.failIfUnavailable: true`, Claude Code se niega a arrancar.
- **Escape:** Claude puede reintentar un comando fuera del sandbox con `dangerouslyDisableSandbox`, salvo con `sandbox.allowUnsandboxedCommands: false`. `excludedCommands` deja comandos fuera del sandbox, sin límites.

### 4. Alcance de `deny` y `ask`

- **Orden:** `deny`, luego `ask`, luego `allow`, y gana la primera que coincide. Un `allow` más concreto no saca nada de un `deny`, y un `ask` pregunta aunque haya un `allow`.
- **Comandos compuestos:** reconoce `&&`, `||`, `;`, `|`, `|&`, `&` y saltos de línea, y cada parte tiene que estar permitida. `deny` y `ask` se aplican también dentro de subshells, sustituciones `$(…)` y bucles.
- **Envoltorios:** quita `timeout`, `time`, `nice`, `nohup`, `stdbuf`, `command`, `builtin` y `xargs`. No quita `npx`, `docker exec` ni, sobre todo, `bash -c` o `sh -c`: `Bash(rm *)` no para `bash -c 'rm -rf build/'`.
- **La propia documentación avisa:** las reglas de Bash que limitan argumentos «son frágiles», y una regla `deny` o `ask` «no es una frontera de seguridad».
- **Read y Edit sobre Bash:** se aplican a redirecciones y a `cat`, `head`, `tail`, `sed` y `tee`, pero no a `grep -r` ni a un script que abre archivos por su cuenta.

## Opciones

Las opciones se combinan. No compiten.

| Opción | Qué hace | Coste | Límites | Railway | RS |
| --- | --- | --- | --- | --- | --- |
| **A. Ajustes gestionados en la imagen** | `/etc/claude-code/managed-settings.json` de root, 0644, con `allowManagedPermissionRulesOnly`, `allowManagedHooksOnly`, `disableBypassPermissionsMode`, reglas, hooks y sandbox | 0 | Lo que pide confirmación en Bash solo es fiable si es una herramienta propia, no un patrón de comando | La imagen solo la cambia un redespliegue. Desde RF6, Giskard puede proponer cambios al Dockerfile | RS2 y RS5 en ejecución. RS2 en el repositorio pide que `despliegue/` y esos ajustes estén en `ask` y los vigile RS1 |
| **B. `PermissionRequest` o `PreToolUse` con hook `http` al servidor interno** | El hook pregunta a la web, la web pregunta por voz, y el hook responde `allow` o `deny` | 0 | 600 s por defecto. Mantiene el proceso `claude` vivo mientras espera | Encaja con el servidor interno de `railway.internal` | RS5 (confirmación por voz). El hook tiene que estar en los ajustes gestionados |
| **C. `PreToolUse` con `defer`** | El turno se corta y se reanuda tras el «sí» | 0 | Una sola llamada a herramienta por turno. Lo he visto en un resumen | Sin procesos esperando | RS5 |
| **D. `--permission-prompt-tool`** | Un servidor MCP decide cada pregunta | 0 | Formato sin leer. El MCP sería código nuevo dentro del entorno de `agente` | Posible | RS5. Si vive en el repositorio, choca con RS2 |
| **E. Sandbox de Bash** | Limita escritura y red de todo lo que lanza Bash | Instalar `bubblewrap` y `socat` en la imagen (unos MB) | En contenedor, solo en modo débil, sin aislar `/proc`. No cubre Read ni WebFetch | Sin probar: depende de los espacios de usuario del núcleo de Railway | RS6, RS9 y la red de salida de la decisión del 2026-12-05. No resuelve la decisión pendiente de `/proc` |
| **F. Solo reglas `deny` y `ask`** | Patrones sobre los comandos | 0 | Se las salta `bash -c` | — | Barrera más, no basta para RS5 |

## Recomendación (mía)

1. **Los permisos van en ajustes gestionados dentro de la imagen**, con `allowManagedPermissionRulesOnly` y `allowManagedHooksOnly`, `disableBypassPermissionsMode: "disable"` y `defaultMode` Manual (opción A). El `.claude/settings.json` de Trantor y el de la bóveda dejan de contar en Railway. El archivo vive en `despliegue/agente/` y entra en el `ask` de `.claude/settings.json` como `.github/`.
2. **Que la confirmación no dependa de patrones de Bash.** Lo que RS5 manda confirmar (borrar, fusionar, desplegar, tocar fuera de la bóveda) no debe poder hacerse con Bash dentro del agente. Fusionar y desplegar ya no pueden, porque la credencial es de solo lectura (decisión del 2026-12-06). Borrar dentro de la bóveda lo deshace git y RS7. Fuera de la bóveda, lo frena el sandbox. Bash queda en `allow` dentro del sandbox, y lo arriesgado pasa por herramientas concretas que el hook sí reconoce.
3. **Para el «sí» por voz, un hook `PermissionRequest` de tipo `http` contra el servidor interno** (opción B), con `onFailure: block` y un tiempo de espera corto que denegará por defecto. `defer` (C) puede sustituirlo si se confirma cómo reanudar la sesión. `--permission-prompt-tool` (D), solo si B no basta.
4. **Probar el sandbox en Railway antes de contar con él** (opción E): `bubblewrap` y `socat` en la imagen, `failIfUnavailable: true`, `allowUnsandboxedCommands: false` y `allowedDomains` con GitHub y la API de Anthropic. Si solo funciona con `enableWeakerNestedSandbox`, `/proc` queda a la vista y la decisión pendiente sobre `SECRETO_AGENTE` sigue abierta.
5. **Sacar los ajustes de usuario de `/datos`**, o asumir que no cuentan. Con los gestionados mandando basta, pero conviene saberlo.

Esto lleva a decisiones difíciles de cambiar: qué exige confirmación, dónde viven los ajustes gestionados respecto a RS2 y si se acepta el sandbox débil. Toca `/decidir` antes de implementar F1.9.

## Sin comprobar

- Si bubblewrap arranca en Railway, y con qué ajustes: espacios de usuario, `/proc` y seccomp. Hay que probarlo con un despliegue.
- El formato de entrada y salida de `--permission-prompt-tool`, y si tiene un tiempo de espera.
- Cómo se reanuda una sesión tras `defer`, y la condición de «una sola llamada por turno». Solo lo he leído en un resumen.
- Si existe un máximo para `timeout` en los hooks.
- La lista exacta de excepciones de seguridad que sí se imponen a los ajustes gestionados.
- El efecto completo de `allowManagedHooksOnly` y de `strictPluginOnlyCustomization`.
- Si `/proc` se puede negar con `denyRead` dentro del sandbox.
- Que todo lo anterior valga para la 2.1.337 de la imagen. La documentación es la vigente, no la de esa versión.

## Fuentes

Todas consultadas el 2026-12-06. Algunas secciones las leí en un resumen y no al pie de la letra, como dicen los hallazgos.

- [Permissions](https://code.claude.com/docs/en/permissions)
- [Settings](https://code.claude.com/docs/en/settings)
- [Managed settings](https://code.claude.com/docs/en/managed-settings)
- [Hooks](https://code.claude.com/docs/en/hooks)
- [Headless / `-p`](https://code.claude.com/docs/en/headless)
- [CLI reference](https://code.claude.com/docs/en/cli-reference)
- [Permission modes](https://code.claude.com/docs/en/permission-modes)
- [Agent SDK: permissions](https://code.claude.com/docs/en/agent-sdk/permissions)
- [Sandboxing](https://code.claude.com/docs/en/sandboxing)
- [Settings reference](https://code.claude.com/docs/en/settings-reference), leída en parte
- [anthropic-experimental/sandbox-runtime](https://github.com/anthropic-experimental/sandbox-runtime)
