# Permisos del agente en Railway (F1.9)

**Fecha:** 2026-12-06 · **Requisitos:** RS5, RS2, RS6, RS9 · **Base:** `docs/investigacion/2026-12-06-permisos-claude-code-no-interactivo.md`

## Pregunta

En el contenedor de Railway, `claude -p` corre como `agente`, sin root. ¿Cómo se definen y se hacen cumplir sus permisos?

1. Qué hace solo y qué exige confirmación por voz.
2. Dónde viven los permisos y cómo se protegen en un repositorio que Giskard modificará (RF6).
3. Cómo llega el «sí» por voz.
4. Si se acepta el sandbox de Bash en modo débil (`enableWeakerNestedSandbox`, que expone `/proc`), en caso de que sea lo único que funcione en Railway.

## Opciones

- **A. Ajustes gestionados estrictos con sandbox estricto.**
  - `/etc/claude-code/managed-settings.json` en la imagen, con `allowManagedPermissionRulesOnly`, `allowManagedHooksOnly` y `disableBypassPermissionsMode`.
  - Bash solo dentro del sandbox, que no arranca si no está disponible y solo deja salir hacia GitHub y la API de Anthropic.
  - El «sí» por voz llega con un hook `PermissionRequest` de tipo `http` al servidor interno.
  - El modo débil no se acepta.
- **B. Como A, pero se acepta el modo débil.**
- **C. Sin Bash.** Solo Read, Edit, Write, Glob y Grep, sobre la bóveda y Trantor. Git, borrar y lo que marca RS5 los ejecuta el servidor, tras el «sí».
- **D. El mínimo.** Ajustes gestionados con `dontAsk`: lo que pediría confirmación se deniega. Ni voz ni sandbox hasta F2.6 o F3.

## Acuerdos

Los tres eligen **C**, con las banderas de A en los ajustes gestionados.

- **Ajustes gestionados en la imagen.** Llevan `allowManagedPermissionRulesOnly`, `allowManagedHooksOnly`, `disableBypassPermissionsMode: "disable"` y `dontAsk`. Así, lo no permitido se deniega sin esperar, y los `.claude/settings.json` de Trantor y de la bóveda dejan de contar en Railway.
- **Herramientas:**
  - `allow` de Read, Glob y Grep en la bóveda y en Trantor;
  - Edit y Write solo en la bóveda;
  - `deny` de Bash, WebFetch, WebSearch y MCP, y de Read sobre `/proc/**`, `/datos/claude/**` y `/etc/**`.

  Sin Bash, las reglas por ruta sí son una frontera real.
- **Lo que tiene efecto no lo hace `claude`.** Git (pull, commit y push al repositorio aparte), borrar y archivar los ejecuta el servidor tras el «sí», denegando por defecto. Ninguna de las herramientas permitidas borra archivos. Fusionar y desplegar ya son imposibles: `claude` no tiene credencial de GitHub, porque el arranque la borra.
- **Sandbox débil, ahora no.** Con C no hace falta. Bash y el sandbox se reabren en F3.4, cuando RF6 necesite ejecutar pruebas.
- **Separar uids es obligatorio antes de F2.6.** La herramienta Read no está en el sandbox y puede leer `/proc/<pid>/environ` del servidor, que corre con el mismo uid. El `deny` sobre `/proc` es una barrera, y la separación de uids (o el secreto en un archivo 0400) es la frontera.
- **No basta con proteger el JSON.** Giskard podría proponer un cambio al `Dockerfile` que quite el `COPY` o el `chmod`. Hay que proteger `despliegue/agente/`, y según dos de los tres también `servidor/agente/`, como un bloque.
- **Sin coste.** C no añade servicios ni RAM, y evita tener procesos `claude` esperando 600 s a un hook.
- **`CLAUDE_CONFIG_DIR=/datos/claude` es escribible por `agente`.** Los ajustes de usuario no cuentan: hay que sacarlos de ahí o dejarlo escrito.

## Desacuerdos

**Hook `PermissionRequest` de tipo `http`.**
- *Arquitecto:* dejarlo ya en los ajustes gestionados, con `onFailure: block` y sin ninguna regla `ask`, para que esté listo en F3.
- *Seguridad:* el hook corre como `agente`, así que cualquier secreto suyo se puede leer. Solo sería seguro si el hook puede crear peticiones de confirmación pero nunca aprobarlas.
- *Abogado del diablo:* nada de hooks. Quien responde `allow` es código de `servidor/agente/`, que Giskard puede reescribir (RS2).

**Dónde vive el «sí» por voz.**
- *Arquitecto:* en el servidor interno, como un contrato genérico `{id, acción, resumen, caduca}` que sirva a la vez para RS5, RF7, la PWA, Tauri y el reloj. Es lo más difícil de deshacer.
- *Seguridad:* lo crea el servidor, con un resumen que genera él mismo a partir de `tool_input` y no el modelo (RS9). El «sí» entra por la sesión autenticada de la PWA (RS3), vale para una sola acción, caduca y se registra (RS8).
- *Abogado del diablo:* en la pieza de RS2, fuera de este repositorio, cuando exista.

**Cómo se protegen los permisos en el repositorio.**
- *Arquitecto:* todo `despliegue/**` en `ask`, vigilado por RS1, y que el resumen de RF7 avise de forma explícita cuando una rama toque `despliegue/` o `.github/`.
- *Seguridad:* el `ask` no cuenta en Railway. Propone `CODEOWNERS` sobre `despliegue/**`, `.github/**` y `.claude/**`, una regla de RS1 que bloquee esas rutas, y mover todo al repositorio aparte cuando se decida RS2.
- *Abogado del diablo:* RS1 no existe hasta F3.3, así que hoy la protección real es revisar a mano en la pieza de RS2. No haría un repositorio aparte solo para un JSON.

**Sandbox débil en F3.**
- *Arquitecto y seguridad:* solo con uids separados y sin secretos de escritura en el entorno.
- *Abogado del diablo:* con uids separados, el modo débil ya es aceptable (opción B), y propone probar el sandbox en Railway ahora como experimento barato.

**D como punto de partida.** Seguridad la ve como una base válida para F1.9 sin voz. El arquitecto y el abogado del diablo piensan que no define qué hace el agente solo, que es lo que pide RS5.

## Recomendación (mía)

**C, con las banderas de A**, en tres tiempos:

1. **F1.9, ahora:**
   - ajustes gestionados en `despliegue/agente/managed-settings.json`, copiados a `/etc/claude-code/` como root y 0644, con las herramientas y los `deny` de los acuerdos;
   - sin hooks;
   - una prueba en `despliegue/agente/tests/` que, como `agente`, compruebe que el archivo no se puede escribir y que Bash, Edit fuera de la bóveda y Read de `/proc` se deniegan;
   - `despliegue/**` y `servidor/agente/**` en `ask` en `.claude/settings.json`.

   Con esto, RS5 queda definido: el agente lee y edita la bóveda por su cuenta, y todo lo demás está denegado o lo hace el servidor tras el «sí».
2. **Antes de F2.6:**
   - cerrar la separación de uids;
   - diseñar el contrato de confirmación en el servidor, con un resumen generado a partir de `tool_input`, un «sí» desde la sesión de la PWA, una sola acción por «sí», caducidad y registro;
   - no dar al hook ningún poder de aprobar.
3. **En F3:**
   - Bash y el sandbox, con datos de una prueba real en Railway;
   - `CODEOWNERS` y la regla de RS1 sobre las rutas de permisos;
   - mover la imagen al repositorio aparte si así se decide RS2.

La prueba del sandbox la lanzaría antes, cuando haya un hueco, porque es barata.

## Preguntas para la persona

1. ¿Te vale que en Railway el agente **no tenga Bash** hasta F3? Eso implica que no ejecuta comandos ni pruebas desde el móvil hasta entonces.
2. ¿Borrar una nota de la bóveda requiere tu «sí», o basta con que se pueda deshacer con git y RS7? Con C, `claude` no puede borrar en ningún caso: lo hace el servidor.
3. ¿Dejamos ya el hook `http` en los ajustes gestionados, preparado pero sin uso, o no lo ponemos hasta F3?
4. ¿Convertimos en paso del plan la separación de uids (decisión pendiente) antes de F2.6?

---

## Respuestas completas

### Arquitecto

#### Qué encontré en el sistema actual

- **La imagen ya es la frontera de confianza.** `despliegue/agente/Dockerfile` y `entrypoint.sh` deciden el usuario, las variables, la guarda contra dominio público y los repositorios. Si Giskard puede proponer un cambio al Dockerfile (RF6), puede quitar los ajustes gestionados vivan donde vivan. Sacar solo el JSON a otro repositorio no protege nada si la imagen sigue aquí.
- **Lo más arriesgado ya no lo puede hacer `claude`.** El entrypoint borra `GITHUB_TOKEN_LECTURA` antes del `exec`, así que `claude` no tiene credencial de GitHub. Fusionar y desplegar quedan fuera de su alcance (RS2). De lo que pide RS5 solo le quedan dos cosas: borrar y tocar fuera de la bóveda.
- **Las reglas de Bash no son una frontera** (`bash -c` se las salta). Las de Read, Edit y Write sí lo son, porque las aplica Claude Code sobre la ruta.
- **`/datos/claude` es del propio agente.** Allí puede escribir sus ajustes de usuario, así que solo los gestionados cuentan como barrera.

#### Las opciones vistas desde el sistema completo

- **A.** Es correcta, pero hace depender F1.9 de algo sin probar: bubblewrap en el núcleo de Railway. Además necesita `bubblewrap` y `socat`. Si el sandbox falla, el agente no arranca y F2.6 queda bloqueado.
- **B.** Acepta exponer `/proc` mientras sigue abierta la decisión pendiente de `SECRETO_AGENTE`. Con el mismo uid, una inyección de contenido externo (RS9) podría ejecutar en Bash y leer el entorno del servidor. Es la postura que más cuesta retirar: cuando el código de RF6 dé Bash por hecho, nadie querrá quitarlo.
- **C.** Encaja mejor con lo que ya está decidido:
  - El servidor interno ya es la frontera (RS6), y la sincronización con git ya la hace el arranque, no `claude`.
  - Con solo Read, Edit, Write, Glob y Grep, las reglas por ruta son una frontera real. Basta con negar Read en `/proc/**` y Edit en `/datos/claude/**` y en Trantor, lo que hace casi irrelevante la exposición de `/proc`.
  - `claude` no puede borrar archivos, porque ninguna de esas herramientas borra. Para eliminar o archivar una nota, `claude` lo propone y el servidor lo ejecuta tras el «sí».
  - Ningún proceso `claude` se queda 600 s esperando un hook con su RAM ocupada, lo que importa para el gasto (RS8).
  - Su límite es que RF6 necesita ejecutar pruebas, es decir, Bash. Eso llega en la fase 3, no ahora.
- **D.** En la práctica queda dentro de C, porque las dos usan `dontAsk`. Pero no define qué hace el agente solo, que es lo que exige RS5. Habría que rehacerla en F2.6.

#### Cómo llega el «sí» por voz

Propongo un único mecanismo de confirmación, en el servidor, que sirva para RS5 y RF7:

1. El servidor interno recibe de `claude` una salida estructurada, por ejemplo «propongo borrar X», o detecta una acción que lo necesita.
2. Crea una confirmación pendiente `{id, acción, resumen, caduca}`.
3. La web la lleva a la PWA, se lee en voz alta y el «sí» vuelve con el token del dispositivo (RS3).
4. El servidor ejecuta la acción con su propia credencial.
5. Si se agota el tiempo o algo falla, se deniega.

Este contrato entre PWA, web y servidor interno es lo difícil de deshacer, porque lo usarán la PWA, Tauri, el reloj y RF7. Conviene diseñarlo genérico desde ahora.

El hook `PermissionRequest` de tipo `http` puede quedar en los ajustes gestionados, con `onFailure: block` y sin ninguna regla `ask` de momento. Así está listo para F3 sin tener dos vías de confirmación compitiendo.

#### Dónde viven los ajustes gestionados

En `despliegue/agente/managed-settings.json`, copiado a `/etc/claude-code/` como root y 0644, y con tres protecciones:

- todo `despliegue/**` en `ask` en `.claude/settings.json`, no solo el JSON;
- RS1 vigila esa ruta;
- el resumen de RF7 avisa explícitamente cuando una rama toca `despliegue/` o `.github/`, y entonces pide un «sí» aparte.

Mover el archivo a otro repositorio es fácil más adelante (copiar el archivo y cambiar una línea del Dockerfile). Tiene sentido solo junto con la imagen entera, y eso pertenece a la decisión pendiente sobre dónde vive la pieza RS2. No la tomo aquí.

#### Coste

El de C es cero. A y B suman unos MB a la imagen y una prueba de despliegue. No hay servicios nuevos.

#### Sandbox débil

No lo aceptaría ahora: con C no hace falta. Se revisa en F3, cuando RF6 pida Bash. Para aceptarlo entonces pondría dos condiciones: haber cerrado antes la separación de uids (con otro uid, `agente` no puede leer `/proc/<pid>/environ` del servidor), y que la imagen siga sin ningún secreto de escritura en el entorno de `claude`.

#### Preferencia: C, endurecida con las banderas de A

Condiciones:

1. **Ajustes gestionados en la imagen**: `allowManagedPermissionRulesOnly`, `allowManagedHooksOnly`, `disableBypassPermissionsMode: "disable"` y modo `dontAsk`.
2. **Herramientas**:
   - Read, Glob y Grep en la bóveda y en Trantor;
   - Edit y Write solo en la bóveda;
   - `deny` para Bash, WebFetch, WebSearch, MCP, `Read(/proc/**)` y `Edit(/datos/claude/**)`.
3. **Git, borrar y archivar** los hace el servidor interno. Lo que marca RS5 pasa por la confirmación por voz anterior, con denegación por defecto.
4. **Prueba automática en `despliegue/`**, que como `agente` compruebe:
   - que el archivo es de root y no se puede escribir;
   - que se deniegan un Edit fuera de la bóveda, un Read de `/proc` y Bash.

   Antes hay que confirmar que la 2.1.337 respeta estas claves y que Glob y Grep obedecen las reglas de Read.
5. **`despliegue/**` en `ask`** y vigilado por RS1. El aviso explícito en RF7 se diseña con F3.
6. **Se revisa en F3** junto con el sandbox (sin modo débil hasta separar uids) y con la pieza RS2.

### Revisor de seguridad

Antes de comparar, dos hallazgos de los archivos que leí:

1. **El hook `http` no puede protegerse con un secreto que `claude` conozca.** El hook corre dentro del proceso `claude`, como `agente`. Su cabecera de autenticación estará en `/proc/<pid>/environ` o en la memoria de ese proceso. Cualquier Bash o Read del mismo uid puede leerla. El diseño es seguro solo si el hook puede crear peticiones de confirmación y nunca aprobarlas. El «sí» tiene que entrar por la sesión autenticada de la PWA (RS3), ligado a un identificador de petición que el servidor generó. Un hook falsificado solo podría inundar de preguntas.
2. **Read y Edit no están en el sandbox.** Hoy `claude` y el servidor son el mismo uid, así que `Read(/proc/*/environ)` da `SECRETO_AGENTE` sin necesidad de Bash. Esto afecta a todas las opciones, incluida la C, mientras no se resuelva la decisión pendiente de separar uids. Como mínimo hacen falta reglas `deny` gestionadas sobre `/proc`, `/datos/claude` y todo lo que quede fuera de la bóveda.

#### A. Gestionado estricto con sandbox estricto

- Cumple RS5, RS2 y RS6 si el sandbox arranca. `failIfUnavailable` falla cerrado, y la red limitada a GitHub y la API de Anthropic ayuda a RS9, porque una inyección no puede exfiltrar.
- Riesgos:
  - Nadie ha probado bubblewrap en Railway. Lo normal es que no arranque sin `/proc` nuevo, y entonces F1.9 se bloquea.
  - El hook `http` tiene el problema del secreto descrito arriba.
  - Read y Edit quedan fuera del sandbox, así que dependen de reglas `deny`.
  - RS9: una nota con una inyección puede pedir cosas, pero la confirmación por voz solo frena si la persona entiende lo que aprueba. Hace falta que el texto de la pregunta lo genere el servidor desde `tool_input`, no el modelo.

#### B. Como A, pero con sandbox débil

- Rechazada. El sandbox débil deja de aislar `/proc`, justo la fuga que ya señaló `/revisar-seguridad`. El argumento de que el contenedor es la frontera falla porque el contenedor contiene también `SECRETO_AGENTE` y la credencial de lectura de GitHub (RS4). «RS2 vive fuera» protege la fusión, pero no el secreto del servidor interno ni la bóveda, ni las claves de ElevenLabs y Anthropic. Con Bash, el sandbox débil más el mismo uid dan a una inyección (RS9) una vía directa a esos secretos. Solo sería aceptable con uids separados y secretos en archivos 0400 de otro usuario. Para entonces el sandbox aporta poco sobre la opción C.

#### C. Sin Bash, con git y acciones con efecto en el servidor

- Cumple RS5, RS2 y RS6 sin depender de nada que no se haya probado. La frontera pasa a ser lo que las herramientas pueden tocar, y eso se puede revisar. Las acciones que RS5 marca (borrar, fusionar, desplegar, tocar fuera de la bóveda) las ejecuta código del servidor tras un «sí» con identificador, no el modelo.
- RS9: sin Bash ni WebFetch, una inyección desde notas o recortes solo puede leer y editar la bóveda. Eso es daño acotado y reversible con git y RS7.
- Riesgos que quedan:
  - `/proc` por Read, que hay que cerrar con `deny` y con la separación de uid.
  - Enlaces simbólicos dentro de la bóveda que apunten fuera. Hay que rechazarlos al clonar y en el servidor.
  - La bóveda puede contener `.claude/`. No importa si se usa `allowManagedPermissionRulesOnly` y `allowManagedHooksOnly`.
  - Perder capacidad: el agente no podrá ejecutar las pruebas de RF6. Eso puede resolverse con otra pieza, un ejecutor de pruebas en un contenedor sin secretos, cuando llegue RF6.
- Ventaja adicional: no hace falta hook `http`, así que el problema del secreto desaparece.

#### D. Mínimo con `dontAsk`

- Cumple RS5 por defecto: lo que pediría confirmación se deniega. Pero RS5 pide que exista el «sí» por voz, y aquí no hay ninguno. Es una buena base para empezar, no una respuesta completa.
- Riesgo: si Bash queda en `allow` con patrones, `bash -c` los salta. Solo es seguro si Bash no está permitido, es decir, si es C sin voz.

#### Dónde viven los ajustes

- Los ajustes gestionados van en `despliegue/agente/` por ahora, pero **no basta con el `ask` de `.claude/settings.json`**. En Railway ese archivo no cuenta, y `ask` solo vale con una persona delante. La protección real es la puerta de RS1 y la rama protegida, con tres cosas:
  - `CODEOWNERS` sobre `despliegue/**`, `.github/**` y `.claude/**`.
  - Una regla de RS1 que bloquee la fusión de cualquier cambio en esas rutas sin aprobación humana explícita.
  - Una imagen que solo redespliega la pieza de RS2.
- Cuando se decida el repositorio aparte para RS2, hay que mover ahí los ajustes. Es la opción más limpia, porque el agente no podría ni proponer cambios a sus propios permisos.

#### Cómo llega el «sí»

- El servidor crea la petición con un identificador y un resumen que genera él mismo.
- La PWA la muestra con la sesión autenticada y con confirmación reciente, y la transcripción por voz solo propone el «sí». La confirmación final la valida el servidor.
- La petición caduca en pocos minutos, vale para una sola acción y se registra (RS8).
- Ningún secreto que `claude` pueda leer autoriza una aprobación.

#### Preferencia: C, empezando por D en F1.9

Condiciones mínimas:

1. Ajustes gestionados con `allowManagedPermissionRulesOnly`, `allowManagedHooksOnly` y `disableBypassPermissionsMode`. Solo Read, Edit, Write, Glob y Grep sobre la bóveda. `deny` sobre `/proc`, `/datos/claude`, `/etc`, la imagen y los secretos. Sin Bash, WebFetch ni WebSearch.
2. `CLAUDE_CONFIG_DIR` fuera de lo que el agente pueda escribir, o asumir que no cuenta. Si lo asumes, deja una nota en `decisions.md`.
3. Resolver la separación de uid o el secreto en archivo 0400 antes de F2.6. Con Read, esa decisión pendiente se vuelve obligatoria, no opcional.
4. Los efectos de RS5 los ejecuta el servidor con confirmación con identificador, caducidad y registro.
5. `CODEOWNERS` más regla de RS1 sobre las rutas de permisos, y trasladar los ajustes al repositorio aparte cuando se decida RS2.
6. Rechazar enlaces simbólicos fuera de la bóveda.
7. Bash y sandbox quedan como una decisión nueva, que solo se reabre si hay uids separados y una prueba real en Railway. El modo débil no se acepta mientras tanto.

### Abogado del diablo (contra A)

La favorita es A. Sobre el papel es la más robusta, pero da por buenas varias cosas que hoy no se cumplen y añade mucha complejidad antes de tiempo.

#### Supuestos ocultos de A

1. **Que el sandbox arranque en Railway.** La investigación lo deja sin probar: depende de los espacios de usuario del núcleo de Railway, de bubblewrap y de socat. Con `failIfUnavailable: true` y el modo débil rechazado, A puede bloquear F2.6 sin fecha. Una incógnita externa pasa a ser una dependencia dura. Tampoco existe una vía clara para «resolverlo», porque no controlamos el núcleo.
2. **Que rechazar el modo débil proteja algo.** El motivo es que expone `/proc`. Pero hoy `claude` y el servidor corren con el mismo uid (`agente`), y `claude` ya puede leer `SECRETO_AGENTE` en `/proc/<pid>/environ`, con sandbox o sin él. Además, el sandbox no cubre la herramienta Read (investigación, §3), y Read puede leer `/proc` igual. Rechazar el modo débil no tapa el agujero real. Mezcla esta decisión con la pendiente de separar uids, y retrasa las dos.
3. **Que el hook `http` esté fuera del alcance de Giskard.** La configuración del hook estaría en los ajustes gestionados. Pero quien decide `allow` es el servidor interno, en `servidor/agente/`, dentro del repositorio que Giskard modificará (RF6). Si cambia el endpoint para que responda `allow` sin preguntar, el hook protegido no sirve de nada. Eso choca de frente con RS2: el asistente no edita sus propios permisos, y la lógica que da el «sí» es un permiso.
4. **Que RS1 vigile el archivo.** RS1 llega en F3.3. En F1.9 no hay escaneo, así que «vigilado por RS1» es una promesa. Y el `ask` de `.claude/settings.json` deja de contar en Railway en cuanto se active `allowManagedPermissionRulesOnly`. Más grave: proteger `managed-settings.json` no basta. Giskard puede proponer cambios al `Dockerfile` para quitar el `COPY` o cambiar el `chmod`. La unidad que hay que proteger es todo `despliegue/agente/` y `servidor/agente/`, no un archivo.
5. **Que RF6 quepa en el sandbox de A.** Ejecutar pruebas exige Bash y `npm ci`, y `npm ci` necesita `registry.npmjs.org`, que A no deja pasar (solo GitHub y la API de Anthropic). Diseñar ahora la red de F3.4 es adivinar. Lo más probable es que haya que reabrirlo, y quizá tocar los permisos bajo presión.
6. **Que el «sí» por voz exista.** En F1.9 no hay PWA, ni transcripción, ni voz (todo eso llega en F2). Un hook que pregunta a nadie y deniega al agotar el tiempo equivale en la práctica a D, con más piezas. Además, `PermissionRequest` salta en cada cosa que se iba a denegar. Sin una lista corta de lo que se pregunta, habrá un aluvión de preguntas por voz, y los «sí» se darán sin pensar. Falta el diseño anti-suplantación: un «sí» mal transcrito, el replay, qué se le lee exactamente a la persona.

#### Coste para una sola persona

A suma bubblewrap, socat, un proxy de red, ajustes de sandbox, un hook `http`, tiempos de espera y un protocolo de confirmación. Todo eso hay que mantenerlo y depurarlo en un contenedor remoto sin shell interactiva, y mucho sigue «sin comprobar» en la 2.1.337. Cada pieza es una superficie más que entender cuando algo falle a las once de la noche desde el móvil.

#### Qué protege de verdad hoy

- La credencial de GitHub es de solo lectura. Fusionar y desplegar ya no son posibles desde el agente.
- La revisión humana del cambio antes de que llegue a `master` (RF7 y la pieza de RS2).
- El uid sin root y sin setuid.

El resto son capas sobre estas.

#### Alternativa más barata: C ahora y Bash en F3.4

1. **Ajustes gestionados en la imagen**, con:
   - `allowManagedPermissionRulesOnly`, `allowManagedHooksOnly` y `disableBypassPermissionsMode`;
   - `dontAsk`, para que lo no permitido se deniegue sin esperar;
   - `allow` solo para Read, Glob, Grep, Edit y Write sobre la copia de la bóveda, y Read sobre `trantor`;
   - `deny` explícito de Read sobre `/proc/**`, `/datos/claude/**` y `/etc/**`;
   - sin Bash, WebFetch ni MCP.

   Sin hooks: no hay nada que Giskard pueda reprogramar para que diga que sí.
2. **Las acciones con efecto las hace el servidor, con rutas fijas:** pull, commit y push al repositorio aparte. La confirmación por voz de RS5 vive en la pieza de RS2, que está fuera del repositorio, cuando exista, y no en un hook de `claude`. Borrar dentro de la bóveda lo deshacen git y RS7.
3. **Proteger `despliegue/agente/`, `servidor/agente/` y `.github/` como bloque:** `ask` en local, y revisión obligatoria en la pieza de RS2 antes de fusionar. RS1 se suma cuando llegue. No haría un repositorio aparte para un solo JSON: Railway construye desde un repositorio, y obligaría a submódulos o a una imagen base publicada aparte, con más complejidad.
4. **Prueba del sandbox en Railway ya, como experimento barato:** una rama que instala bubblewrap y socat y registra si arranca y en qué modo. Con ese dato, se decide Bash en F3.4, cuando RF6 lo necesite, y después de cerrar la separación de uids.
5. **Sobre el modo débil:** no hay que aceptarlo ni rechazarlo ahora. Si se cierra antes la separación de uids (o el secreto pasa a un archivo 0400), lo que expone `/proc` pierde casi todo su valor. Entonces el modo débil es aceptable con el contenedor como frontera, que es lo que plantea B.

#### Qué haría yo

Elegiría C en F1.9, con `dontAsk` y los `deny` de Read sobre `/proc` y `/datos/claude`, sin Bash ni hooks. En paralelo, lanzaría ya la prueba del sandbox en Railway. Antes de F2.6, cerraría la separación de uids, porque es el agujero real.

En F3.4, con datos, añadiría Bash dentro del sandbox, aceptando el modo débil si los uids ya están separados. El «sí» por voz lo pondría en la pieza de RS2, no en un hook que llama a código que Giskard puede reescribir.

El punto débil de C es que el agente no ejecuta pruebas hasta F3. Pero eso ya es así: RF6 está en la fase 3.
