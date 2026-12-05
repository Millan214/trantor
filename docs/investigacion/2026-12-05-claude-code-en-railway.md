# Claude Code en un contenedor de Railway

Pregunta: ¿cómo se ejecuta Claude Code en un contenedor de Railway? Autenticación y consumo, volúmenes, usuario sin root y qué va en la imagen. Responde a F1.4 y a la decisión pendiente «Claude Code en Railway» de `.claude/decisions.md`.

## Respuesta corta

Claude Code se instala en la imagen con el instalador nativo o con npm (Node 22+), y su configuración debe vivir en el volumen (`CLAUDE_CONFIG_DIR`). Se autentica sin navegador con una clave de API, que se paga por token, o con un token de un año de `claude setup-token`, que gasta los límites de tu suscripción compartidos con claude.ai. El punto delicado es RS6: Railway monta los volúmenes como root y la única solución documentada, `RAILWAY_RUN_UID=0`, hace correr el contenedor como root.

## Autenticación

| Opción | Cómo | Consumo | Límites | Encaje con Railway y RS |
| --- | --- | --- | --- | --- |
| Token de suscripción | `claude setup-token` en tu ordenador; `CLAUDE_CODE_OAUTH_TOKEN` como variable de Railway | Sale de los límites de Pro/Max: ventana de 5 horas y semanal, compartidos con claude.ai | Dura un año. No abre Remote Control ni conectores de claude.ai. `--bare` no lo lee | RS4: variable de entorno, rotable. Uso personal del CLI sin modificar: lo permite el texto legal. Automatización desatendida: zona gris (ver abajo) |
| Clave de API | `ANTHROPIC_API_KEY` como variable de Railway | Pago por token en la Console de Anthropic | Sin ventanas de 5 horas; el gasto no tiene techo salvo el que pongas en la Console | RS4 igual. Es la vía que Anthropic pide para productos y SDK. Necesita un límite de gasto en la Console, como RS8 en Railway |
| `/login` guardado | Inicio de sesión en el navegador, credenciales en `CLAUDE_CONFIG_DIR/.credentials.json` del volumen | Suscripción | Caduca y usar Claude Code no lo renueva. Necesita una terminal para iniciar sesión | Choca con RS4: la credencial queda en disco, no en variables. Es lo único que sirve para Remote Control |
| `apiKeyHelper` | Script que devuelve una clave | Según la clave | Para claves que rotan | Útil más adelante si la clave sale de un gestor de secretos |

Prioridad cuando hay varias: `ANTHROPIC_AUTH_TOKEN` > `ANTHROPIC_API_KEY` > `apiKeyHelper` > `CLAUDE_CODE_OAUTH_TOKEN` > `/login`. Si `ANTHROPIC_API_KEY` está puesta, se paga por token aunque haya token de suscripción.

### Qué dicen las condiciones de Anthropic

- La suscripción está pensada para «ordinary, individual usage» de Claude Code y del Agent SDK, y nada impide a una persona iniciar sesión con su suscripción en el binario de Claude Code sin modificar.
- Las condiciones de consumidor prohíben el acceso automatizado por bot o script salvo con clave de API «o donde lo permitamos explícitamente». La documentación de autenticación recomienda `setup-token` para CI y scripts, lo que parece ese permiso, pero ningún texto habla de un servidor siempre encendido.
- Está prohibido ofrecer el inicio de sesión de claude.ai o los límites de la suscripción en un producto, también los hechos con el Agent SDK, y compartir credenciales. Giskard es para una sola persona, pero si llama al Agent SDK en vez de al CLI entra en un terreno que la documentación no aclara.
- Uso comercial: no permitido con la suscripción de consumidor.

## Volumen

| Tema | Qué dice Railway |
| --- | --- |
| Cuántos | Un volumen por servicio. No dice si dos servicios pueden compartirlo |
| Tamaño | 50 GB por defecto en Pro, ampliable hasta 1 TB. No se puede reducir |
| Precio | 0,15 USD por GB al mes |
| Montaje | Al arrancar el contenedor; no en la build ni en el pre-deploy. Lo escrito en la build en esa ruta no persiste |
| Redespliegue | Siempre hay un rato sin servicio, aunque haya healthcheck: no se montan dos despliegues a la vez |
| Copias | Manuales y programadas (diaria 6 días, semanal 27, mensual 89), incrementales, al mismo precio que el volumen. Se restauran solo en el mismo proyecto y entorno. **Borrar el volumen borra sus copias** |
| Permisos | Se monta como root. Para imágenes sin root, la documentación solo da `RAILWAY_RUN_UID=0` |

Las copias de Railway no cubren RS7: desaparecen con el volumen. La copia de la bóveda en GitHub y otra fuera de Railway siguen siendo necesarias.

## Sin root (RS6)

- `claude --dangerously-skip-permissions` se niega a arrancar como root. Para trabajar sin preguntas hay `--permission-mode` (`auto`, `dontAsk`, `acceptEdits`) y los permisos de `settings.json`, que es lo que pide RS5.
- `RAILWAY_RUN_UID=0` arregla los permisos del volumen ejecutando como root, justo lo que RS6 prohíbe.
- Alternativa sin documentar: arrancar como root un `entrypoint` que hace `chown` del volumen y pasa a un usuario sin privilegios con `gosu` o `su-exec` antes de lanzar nada. Es el patrón habitual en Docker, pero no está probado en Railway.

## Qué va en la imagen

- Debian o Ubuntu ligero (Ubuntu 20.04+, Debian 10+, Alpine 3.19+ con `bash` y `curl`).
- `git`, y Claude Code a una versión fija: `npm install -g @anthropic-ai/claude-code@X.Y.Z` (Node 22+) o el instalador nativo.
- Un usuario sin root y el `entrypoint` del apartado anterior.
- Variables: `DISABLE_AUTOUPDATER=1` (la versión la fija la imagen), `CLAUDE_CONFIG_DIR` dentro del volumen (sesiones, confianza por proyecto y memoria de Claude Code persisten) y el token o la clave como variable secreta de Railway.
- `CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1` si no se usa Remote Control, porque lo desactiva.
- Nada de `ANTHROPIC_API_KEY` si se usa la suscripción.

## Red

- Los servicios de un mismo entorno hablan por red privada en `<servicio>.railway.internal`, sin exponer puertos. Encaja con RS6: la web pública y el agente en otro servicio sin dominio.
- Un dominio público se genera a mano en el panel. No está escrito que un servicio sin dominio sea inalcanzable desde fuera, aunque es lo que se deduce.

## Límite de gasto (RS8)

- Límite blando: solo un correo. Límite duro: Railway apaga todos los servicios hasta que lo subes o lo quitas, y luego redespliega solo. Mínimo 10 USD. Avisos al 75, 90 y 100 %.
- El límite de cómputo y el del agente de Railway son distintos.

## Recomendación (mía)

1. **Autenticación:** empezar con el token de `claude setup-token` como variable de Railway, llamando al CLI sin modificar (`claude -p`), sin `ANTHROPIC_API_KEY`. Es tu uso personal, no tiene coste extra y la documentación lo recomienda para scripts. Dejar preparada la clave de API como plan B, con límite de gasto en la Console, si Anthropic aclara que un servidor desatendido no entra o si los límites de 5 horas se quedan cortos. Que Giskard no use el Agent SDK con el token de suscripción.
2. **RS6:** probar el `entrypoint` que corrige permisos y baja a un usuario sin root. Si no funciona en Railway, no usar `RAILWAY_RUN_UID=0` sin pasar antes por `/decidir`.
3. **Remote Control:** no contar con él en Railway: no funciona con el token, y con `/login` la credencial queda en disco y caduca.
4. Antes de F1.4, decidir el punto 1 con `/decidir`: cambia el coste y las condiciones de uso, y es difícil de deshacer una vez montado.

## Contradicciones con `.claude/proyecto/`

- **`costes.md`** calcula ~1 GB de RAM. Claude Code pide «4 GB+ RAM» como requisito del sistema. Railway cobra lo usado, no lo reservado, así que el coste real depende del consumo, pero 4 GB todo el mes serían 40 USD solo en RAM. Hay que medirlo en la primera semana.
- **`arquitectura.md`** da por hecho que todo fuera del volumen se pierde al redesplegar. Railway no lo escribe así en lo consultado, aunque lo implica.
- **`decisions.md`** cita Remote Control como apoyo temporal en Railway: no sirve con el token de `setup-token`.

## Sin comprobar

- Si `setup-token` en un servidor siempre encendido entra en lo «explícitamente permitido» de las condiciones. Anthropic remite a ventas para casos concretos.
- Qué RAM usa de verdad Claude Code en reposo y trabajando.
- Que el `entrypoint` con `chown` y `gosu` funcione con los volúmenes de Railway.
- Si dos servicios pueden compartir un volumen (parece que no: uno por servicio).
- Si un servicio sin dominio generado es inalcanzable desde internet.
- Dónde guarda Railway físicamente las copias.
- El texto del error al usar `--dangerously-skip-permissions` como root.

## Fuentes

Consultadas el 2026-12-05.

- https://code.claude.com/docs/en/authentication
- https://code.claude.com/docs/en/setup
- https://code.claude.com/docs/en/headless
- https://code.claude.com/docs/en/devcontainer
- https://code.claude.com/docs/en/costs
- https://code.claude.com/docs/en/remote-control (leída en parte)
- https://code.claude.com/docs/en/legal-and-compliance
- https://code.claude.com/docs/en/agent-sdk/overview
- https://www.anthropic.com/legal/consumer-terms
- https://support.claude.com/en/articles/11145838-using-claude-code-with-your-pro-or-max-plan
- https://docs.railway.com/reference/volumes
- https://docs.railway.com/volumes
- https://docs.railway.com/volumes/backups
- https://docs.railway.com/reference/usage-limits
- https://docs.railway.com/reference/private-networking
- https://docs.railway.com/networking/public-networking
- https://docs.railway.com/guides/dockerfiles
- https://docs.railway.com/pricing/plans
