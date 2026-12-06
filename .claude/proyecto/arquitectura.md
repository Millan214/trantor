# Arquitectura y tecnología

## Piezas

```
 Móvil (PWA)   Escritorio (Tauri)   Reloj (Kotlin)
      \               |                 /
       \              |                /
        +------ Servidor en Railway --+
                |            |
             Agente       Bóveda (volumen)
           (Claude Code)      |
                           GitHub (repo privado)
                              |
                         Tu ordenador
```

Cada cliente habla con el servidor de Railway, que accede al agente y a la bóveda. GitHub sincroniza la bóveda con tu ordenador.

## Bóveda

- Repositorio privado de GitHub, aparte de este. Railway guarda su copia maestra en un volumen y cada dispositivo trabaja sobre su copia.
- Estructura PARA con prefijos: `00 Inbox`, `01 Projects`, `02 Areas`, `03 Resources`, `04 Archive`.
- En su raíz, un archivo de instrucciones (AGENTS.md o CLAUDE.md) le dice al agente que guarde todo primero en `00 Inbox` y que lo depure solo cuando se le pida.
- La memoria entre conversaciones (RF11) vive en `03 Resources/Memoria`.
- **Regla fija:** pull antes de trabajar, push al acabar.
- El agente de Railway solo lee `boveda` y Trantor. Escribe en repositorios aparte (`boveda-giskard`, `trantor-giskard`), y lleva los cambios a la rama principal la pieza de RS2 tras tu «sí», o tú desde casa. Ver la decisión del 2026-12-06.

## Local primero

- En casa, el asistente trabaja sobre la copia local y hace push al terminar.
- Desde el móvil trabaja el agente de Railway en su propia rama, y tú fusionas desde casa.
- Los proyectos que hoy solo viven en el ordenador se suben antes a repositorios privados de GitHub.

## Railway

- Servidor ligero: guarda repositorios, bóveda y Claude Code. PySpark y las cargas pesadas se siguen ejecutando en tu ordenador.
- Railway ejecuta contenedores, no máquinas virtuales: lo instalado a mano se pierde al redesplegar. Claude Code y las herramientas van en la imagen; solo el volumen persiste.
- El contenedor del agente arranca como root solo para preparar el volumen y sincronizar los repositorios. Después hace `exec gosu agente tini -- …`, y no queda ningún proceso root ni ningún programa setuid en la imagen (RS6). No lleva `USER` en el Dockerfile: Railway monta el volumen como root y hace falta el `chown` del arranque. Tampoco `RAILWAY_RUN_UID`.
- El arranque se niega a seguir si Railway anuncia un dominio público o un proxy TCP (`RAILWAY_PUBLIC_DOMAIN`, `RAILWAY_TCP_PROXY_DOMAIN`).
- La imagen del agente se construye desde la raíz del repositorio con `despliegue/agente/Dockerfile`. El `.dockerignore` de la raíz es una lista blanca.
- La configuración de cada servicio vive en sus ajustes y variables de Railway, que solo cambia la persona. En el repositorio no hay `railway.json` ni Infrastructure as Code (decisión del 2026-12-06). La tabla de abajo describe la configuración, pero no la aplica. Si no coincide con Railway, manda Railway y hay que corregir la tabla.

| Servicio | Construcción | Root Directory | Watch paths | Reinicio | Dominios | Volumen | Variables |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `trantor` (agente) | `RAILWAY_DOCKERFILE_PATH=despliegue/agente/Dockerfile` | vacío (raíz del repositorio) | `/despliegue/agente/**`, `/servidor/agente/**` | On Failure | ninguno, ni proxy TCP | `/datos`, sin copias programadas: el plan Hobby no las permite (2026-12-06) | `CLAUDE_CODE_OAUTH_TOKEN` (o `ANTHROPIC_API_KEY` de respaldo), `GITHUB_TOKEN_LECTURA`, `SECRETO_AGENTE` |
- Acceso a GitHub con tokens de grano fino: uno de solo lectura para los repositorios buenos y, cuando haga falta escribir, otro que solo escribe en los repositorios aparte. Sin GitHub Pro.
- Lo dicho sobre contenedores y volúmenes viene de extractos de búsqueda, sin abrir la documentación completa. Compruébalo antes de basar código en ello.

## Interfaces

| Pieza | Tecnología | Función |
| --- | --- | --- |
| Móvil (Android) | PWA | Interfaz principal con botón de hablar. Se instala desde el navegador y se actualiza al redesplegar. |
| Escritorio | Tauri | Ventana que carga la misma PWA desde el servidor y añade comandos nativos en Rust para carpetas locales y git. |
| Reloj | Kotlin, app nativa | App mínima que graba la voz y habla con el mismo servidor. Segunda parte de la app de Android, al final del proyecto. |

- La PWA es una sola base de código para móvil y escritorio. En el móvil se abre sin comandos nativos: la interfaz tiene que funcionar sin ellos.
- La ventana de Tauri carga la página desde el servidor: no abre sin conexión salvo que se guarde algo en caché.

## Stack

- Servidor en TypeScript: Node ligero (Fastify o Hono) con WebSockets para el tiempo real.
- PWA en React como SPA estática, con Vite y `vite-plugin-pwa`. Sin Next.js.
- El servidor interno del agente, también en Node. Ver la decisión del 2026-12-06.
- Acceso por Tailscale, sin nada público: el servicio web corre `tailscaled` en modo userspace y `tailscale serve` le da HTTPS en `*.ts.net`; dentro de la app, un token por dispositivo (RS3). El reloj llega a través del móvil.

## Servidor interno del agente

Es la frontera entre el servicio web y el del agente (RS6). El código está en `servidor/agente/`.

- Escucha en `[::]:8090`, en el puerto fijo y no en `PORT`. Solo se llega por la red privada: `http://<servicio>.railway.internal:8090`. No tiene dominio público, y el servicio del agente no entra nunca en la tailnet.
- Cada petición lleva `Authorization: Bearer <SECRETO_AGENTE>`. El secreto es una variable de Railway (RS4) de al menos 43 caracteres de `[A-Za-z0-9_-]`. La web la recibe como referencia a la variable del agente.
- Respuestas:
  - 401 sin el secreto, sin decir si la ruta existe;
  - 413 si la petición trae cuerpo;
  - 404 si la ruta no existe;
  - 405 si el método no es el permitido.
- Hoy solo existe `GET /salud`, que responde 204. Lanzar `claude -p` llega con F2.6, con los permisos de F1.9 (RS5): ver «Permisos de `claude`». Correrá como `agente` con `spawn` sin shell, el prompt por stdin, el entorno en lista blanca y sin `SECRETO_AGENTE`.
- Riesgo aceptado: `claude` corre con el mismo uid y puede leer el secreto en `/proc`. No gana nada con él, porque el secreto solo permite pedir lo que `claude` ya puede hacer. Hay que revisarlo antes de F2.6: ver las decisiones pendientes.
- Riesgo aceptado: el secreto viaja en HTTP sin cifrar por la red privada de Railway, que comparten todos los servicios del proyecto. La única defensa es el secreto, así que en el proyecto solo debe haber servicios propios.

## Permisos de `claude`

Desde F1.9, la imagen lleva `despliegue/agente/managed-settings.json` en `/etc/claude-code/`, a nombre de root y con permisos 0644. Manda sobre cualquier `settings.json` de la bóveda o de Trantor, y las reglas y los hooks de esos archivos no cuentan. Ver la decisión del 2026-12-06.

- **Qué hace solo.** Lee la bóveda (`/datos/repos/boveda`, que será su directorio de trabajo) y Trantor (`/datos/repos/trantor`), y edita solo la bóveda, fuera de `.git`.
- **Qué tiene denegado.** Bash, WebFetch, WebSearch, MCP, plugins de mercados y `bypassPermissions`. Tampoco lee fuera de los directorios de trabajo, como `/proc`, `/etc` o `/datos/claude`.
- **Modo `dontAsk`.** Lo que no está permitido se deniega sin esperar.
- **Qué pasa por el «sí».** Git, borrar y archivar los hará el servidor, tras el «sí» por voz (F2.6).
- **`CLAUDE_CONFIG_DIR=/datos/claude`.** Es escribible por `agente`, así que sus ajustes de usuario no cuentan.
- **La prueba** (`despliegue/agente/tests/prueba-contenedor.sh`) comprueba las claves, el dueño del archivo y que `claude doctor` no encuentra entradas inválidas. No prueba el comportamiento con el modelo.
- **Pendiente para F2.6.**
  - El `spawn` de `claude` usará `cwd: /datos/repos/boveda`. Con el `WORKDIR` de la imagen (`/datos`), `blockReadsOutsideWorkingDirectories` dejaría leer todo `/datos`.
  - Una prueba con credencial real comprobará que se deniegan Bash, Edit fuera de la bóveda, la lectura de `/proc` y un enlace simbólico de la bóveda hacia fuera.
  - La skill y los agentes de la bóveda siguen cargando su texto como contexto (RS9). Por eso `Agent` y `Skill` están en `deny`.

## Memoria (RF11)

Desde F1.12, la memoria es un archivo por conversación en `03 Resources/Memoria/AAAA-MM/` de la bóveda. El formato está en el `README.md` de esa carpeta, y Giskard en local escribe igual siguiendo el `CLAUDE.md` de la bóveda. No hay índice, porque fusionarlo entre casa y Railway daría conflictos: lo arma quien lee.

- **`servidor/agente/src/memoria/`** es un módulo puro, sin rutas HTTP ni git, que recibe la raíz de la bóveda.
  - `construirEntrada` valida, sanea y rechaza secretos. El nombre del archivo lo genera el servidor, nunca el modelo.
  - `escribirEntrada` crea la carpeta del mes y escribe con `wx`, sin sobrescribir ni seguir enlaces.
  - `leerMemoria` lee de la más reciente a la más antigua y examina como mucho cuatro candidatas por entrada pedida.
    - Salta enlaces, archivos de más de 4 KB, inválidos o con secretos.
    - Salta también las entradas cuyo nombre no corresponde a su fecha, su primer tema y su conversación, y las que tienen fecha en el futuro. Así nadie se cuela la primera con un nombre inventado.
    - Anota hasta 50 descartadas, con la ruta saneada y el motivo, sin el contenido.
  - El saneado quita los caracteres invisibles (formato, etiquetas, selectores de variación) y cambia los espacios raros por espacios normales.
  - `armarContexto` pone delante un aviso fijo de que son datos y no órdenes. Envuelve cada entrada en `<memoria-dato-<nonce>>`, con un nonce aleatorio por llamada, neutraliza esa etiqueta dentro del texto y recorta al presupuesto empezando por lo más antiguo (RS9).
- **El filtro de secretos (RS4)** busca patrones de tokens de GitHub, Anthropic, AWS y Slack, claves privadas, `Bearer` y tiras largas que parecen aleatorias. Tendrá falsos negativos. La persona ve la memoria en los diffs de la bóveda.
- **Riesgo aceptado (RS9).** Un texto leído en una conversación puede acabar resumido en la memoria y volver en la siguiente. El aviso, el nonce, el presupuesto pequeño y la revisión en git lo reducen, pero no lo eliminan.
- **Pendiente para F2.6.**
  - Leer la memoria al empezar y escribirla al acabar cada conversación.
  - El contexto entra como dato del usuario, nunca en el prompt de sistema, y sin pasar `nonce`, que existe solo para las pruebas.
  - Las rutas de las descartadas no van al modelo, y a los logs solo saneadas.
  - Si `proyecto` se usa como ruta, se resuelve con `realpath` dentro de `01 Projects`.
  - Hacer el commit y el push donde se decida.
  - Quién la escribe en Railway, el modelo con Write o el servidor, está en las decisiones pendientes.

## Copias y recuperación (RS7)

Desde F1.10. Análisis en `docs/investigacion/2026-12-06-copias-de-la-boveda.md`.

- **Copia fuera de GitHub.** Una tarea programada de tu ordenador («Trantor - copias de repositorios») ejecuta cada día `despliegue/copias/copiar-repositorios.ps1`. Mantiene un mirror de `boveda` y `trantor` y guarda un `git bundle --all` verificado por día en `<destino>\bundles`. Guarda al menos 7 y borra los de más de 30 días. Si falla, o si un repositorio lleva más de 3 días sin copia, deja `ERROR-COPIAS.txt` en el Escritorio y en el destino.
- **Lejos de Giskard (RS2), con un límite.** La tarea no ejecuta el checkout, sino una copia instalada en `%LOCALAPPDATA%\Trantor\copias` por `despliegue/copias/instalar-tarea.ps1`, que muestra su SHA256. Un cambio en el script no se aplica hasta que lo reinstalas tú. Desde Railway, Giskard no llega a tu ordenador. Pero esa carpeta y la tarea las puede cambiar cualquier proceso que corra con tu usuario, incluida una sesión local de Claude Code. Riesgo aceptado: protegerlas de verdad exige permisos de administrador. Se revisa cuando Giskard trabaje en local sin nadie delante.
- **El destino guarda la bóveda en claro.** No lo pongas en una carpeta compartida ni sincronizada con terceros (RS11). En un disco externo, mejor cifrado con BitLocker.
- **URL de los repositorios.** Solo admite `https` sin credenciales o rutas locales, y git no puede usar otros protocolos. El registro y los avisos ocultan cualquier credencial que aparezca en una URL.
- **Sin credenciales nuevas (RS4).** Usa tu git y tu Credential Manager. La tarea corre como tú, solo con la sesión iniciada y sin elevar permisos, y git no puede abrir ventanas de credenciales.
- **Historia reescrita.** El mirror sigue a GitHub con `--prune`. Si alguien reescribe o borra la historia, los bundles anteriores la conservan durante 30 días.
- **Copias del volumen de Railway.** No hay ninguna: el espacio de trabajo está en Hobby y Railway solo las permite en Pro. Tampoco contarían para RS7, porque no salen del proyecto y se borran al limpiar el volumen.

### Si falla el volumen `/datos`

1. Crea un volumen nuevo montado en `/datos` en el servicio `trantor` y redespliega. Si hay una copia de Railway, restáurala desde la pestaña Backups.
2. Al arrancar, `sincronizar-repositorios.sh` vuelve a clonar `boveda` y `trantor` (F1.5).
3. Se pierden `/datos/claude` (sesiones y ajustes de usuario de Claude Code; los que mandan van en la imagen) y lo que el agente hubiera escrito sin subir. Cuánto puede ser eso depende de la decisión pendiente «Cómo escribe el agente en la bóveda». Cuando exista `boveda-giskard`, se añade a la lista de la tarea.

### Si se pierde GitHub o la bóveda

1. Toma el último `boveda-AAAA-MM-DD.bundle` de `<destino>\bundles` y restáuralo con `git clone <bundle> boveda`.
2. Apunta el remoto al nuevo repositorio con `git -C boveda remote set-url origin <url>` y sube con `git push --mirror`.
3. Para `trantor`, igual.

## Propuestas sin confirmar

- Transcripción local con Whisper; voz local de respaldo con Piper, además de ElevenLabs.

No las des por hechas: están en las decisiones pendientes de `.claude/decisions.md`.

## Estructura del repositorio

Confirmada el 2026-12-06 (F1.8). `servidor/` tiene una carpeta por pieza; la primera es `servidor/agente/`.

```
servidor/     servidor web y servidor interno del agente (agente/src, agente/tests)
web/          PWA
escritorio/   app Tauri
reloj/        app Kotlin (al final)
despliegue/   imágenes, scripts de arranque y sus pruebas
docs/         documentación (specs/, investigacion/, consejo/, visual/)
```

La pieza que fusiona y redespliega (RS2) no debería vivir en este repositorio, porque Giskard puede modificarlo. Ver decisiones pendientes.
