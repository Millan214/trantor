# Dónde vive la configuración de Railway

Fecha: 2026-12-06. Requisitos: RS2, RS4, RS6, RS8. Informe previo: `docs/investigacion/2026-12-06-railway-infraestructura-como-codigo.md`.

## Pregunta

Railway ha retirado Config as Code (`railway.json`). ¿Dónde vive ahora la configuración de despliegue? Eso incluye:

- la ruta del Dockerfile;
- el Root Directory;
- la política de reinicio;
- los dominios;
- los watch paths;
- las variables.

El servicio del agente ya construye con la variable `RAILWAY_DOCKERFILE_PATH=despliegue/agente/Dockerfile`. `despliegue/agente/railway.json` nunca se leyó.

## Opciones

- **A.** Todo en los ajustes y variables del servicio, que solo cambia la persona. Se borra `railway.json`, no se adopta Infrastructure as Code (IaC) y los ajustes se documentan.
- **B.** No hacer nada y dejar `railway.json` hasta la fecha de corte, aunque no tiene efecto.
- **C.** IaC (`.railway/railway.ts`) en el repositorio de Trantor, aplicado por GitHub Actions al fusionar en `master`.
- **D.** IaC en un repositorio aparte, junto a la pieza de RS2, que Giskard no puede modificar y que la persona aplica a mano con la CLI.

## Acuerdos

- **C queda descartada por los tres.** Rompe RS2: cualquier fusión, incluidas las de Giskard tras un «sí» por voz, podría abrir un dominio público o cambiar variables. También rompe RS4: obliga a guardar un `RAILWAY_TOKEN` con poder sobre todo el proyecto en los secretos de Actions y a tocar `.github/`. Además, la referencia de IaC no documenta `dockerfilePath` ni `watchPatterns`, así que habría dos fuentes de verdad.
- **B queda descartada por los tres.** Deja en el repositorio un archivo que parece configurar algo y no configura nada. Giskard podría editarlo o fiarse de él.
- **Ahora toca A:** borrar `railway.json` y documentar los ajustes reales.
- **La guarda del arranque es la segunda línea de defensa y se mantiene sea cual sea la opción.** Hoy rechaza `RAILWAY_PUBLIC_DOMAIN` y `RAILWAY_TCP_PROXY_DOMAIN`. Cada servicio nuevo, la web incluida, debe llevar la misma guarda.
- **El límite de gasto (RS8)** se queda en el panel de Railway. Ningún cambio de código lo puede subir.
- **Los servicios del proyecto tienen que ser propios,** porque el secreto viaja sin cifrar por la red privada.

## Desacuerdos

- **Seguridad: A ahora y D como destino.** D da la configuración versionada y revisable sin dar a Giskard ninguna vía hacia Railway. La adoptaría con más de dos servicios. Pide un repositorio fuera del alcance de los tokens del agente, aplicación manual sin Actions, sin valores secretos en `railway.ts` y un token de Railway solo en la máquina de la persona.
- **Arquitecto: A, y D solo con dos condiciones.** D tendría que esperar a que se decida dónde vive la pieza de RS2 (decisión pendiente) y a que IaC documente `dockerfilePath` y `watchPatterns`. Se revisaría también antes de llegar a tres servicios. Propone:
  - una tabla por servicio en `arquitectura.md`;
  - la guarda en el arranque de cada servicio;
  - un punto en `/cerrar-paso` para comparar la tabla con la interfaz.
- **Abogado del diablo: A, pero solo si se puede comprobar.** Con un documento que nadie contrasta con la realidad se vuelve a lo que pasó con `railway.json`, que se daba por leído. Además, `arquitectura.md` vive en el repositorio que Giskard edita. Propone:
  - que el arranque verifique también lo que Railway inyecta en tiempo de ejecución: la ruta del volumen, el nombre del servicio, el dominio privado y la rama;
  - que la lista para recrear el servicio viva fuera de Trantor;
  - una foto del estado real después de cada cambio de ajustes;
  - comprobar ya si la interfaz admite watch paths.

## Recomendación (mía)

**A, comprobable, con D como revisión futura y sin fecha.**

1. Borrar `despliegue/agente/railway.json` y corregir en `arquitectura.md` la línea que dice que `despliegue/` contiene la configuración de Railway.
2. Añadir a `arquitectura.md` una tabla por servicio con:
   - el Dockerfile y el Root Directory;
   - la política de reinicio;
   - los watch paths;
   - las variables, solo por nombre;
   - los dominios, que tienen que ser ninguno;
   - la ruta del volumen.
3. Ampliar la guarda del arranque a lo que Railway inyecta y se puede verificar. Antes hay que comprobar qué variables existen de verdad en tiempo de ejecución (`RAILWAY_VOLUME_MOUNT_PATH`, `RAILWAY_SERVICE_NAME`, `RAILWAY_PRIVATE_DOMAIN`, `RAILWAY_GIT_BRANCH`). Puede ser un paso pequeño dentro de F1.9 o F1.10, o uno aparte.
4. Poner los watch paths en la interfaz: `/despliegue/agente/**` y `/servidor/agente/**`. El campo existe sin Config as Code y estaba vacío; lo comprobó la persona el 2026-12-06.
5. Revisar D cuando se decida dónde vive la pieza de RS2, cuando IaC cubra el builder y la ruta del Dockerfile, o antes de llegar a tres servicios.

Sobre la lista para recrear el servicio fuera de Trantor: la propuesta del abogado del diablo es razonable, pero no tiene dónde ir hasta que exista el repositorio aparte de RS2. Mientras tanto, la tabla de `arquitectura.md` más la guarda del arranque es lo que se puede hacer. Si Giskard cambia esa tabla, se ve en el diff que la persona aprueba.

## Preguntas para la persona

1. ¿A ahora, con D como revisión futura, o prefieres comprometerte ya con D cuando exista el repositorio de RS2?
2. ¿Te parece bien ampliar la guarda del arranque a las variables que Railway inyecta, una vez comprobadas? ¿En qué paso?
3. ¿Ves en Settings del servicio un campo de *Watch Paths*?

---

## Respuesta completa: arquitecto

Recomiendo la **opción A** ahora, y pasar a **D** solo cuando se den dos condiciones que explico al final.

### Encaje de cada opción

**A. Ajustes del servicio y variables**
- **Encaje con RS2 y RS4:** es la opción que mejor encaja. Giskard no tiene ninguna credencial de Railway, así que la infraestructura queda fuera de lo que puede cambiar. No añade secretos nuevos. Además, la `RAILWAY_DOCKERFILE_PATH` es hoy la única vía que funciona: ni IaC documenta `dockerfilePath`.
- **Coste:** 0 USD, no cambia `costes.md`.
- **Deriva:** es su punto débil, y empeora con cada servicio (agente, web con Tailscale, Whisper/Piper). Lo grave sería un dominio público olvidado, y eso ya lo evita el código: el arranque se niega a seguir si ve `RAILWAY_PUBLIC_DOMAIN` o `RAILWAY_TCP_PROXY_DOMAIN`. Si un ajuste de seguridad no coincide con lo documentado, el servicio no arranca, en vez de quedar mal configurado sin que nadie lo vea. Para cada servicio nuevo, el servicio web incluido, propongo:
  1. El mismo guardián en su arranque.
  2. Una tabla por servicio en `arquitectura.md`, con Dockerfile, Root Directory, reinicio, watch paths, variables por nombre y dominios.
  3. Un punto en `/cerrar-paso` para comparar esa tabla con la interfaz de Railway.
- **Deshacer:** fácil. Pasar a IaC más adelante es copiar esa tabla a código.

**B. Dejar `railway.json` como está**
- **Coste:** 0 USD.
- **Problema:** es peor que A. Documenta algo falso, y Giskard leerá el repositorio cuando se mejore a sí mismo (RF6). Podría editar `railway.json` creyendo que cambia el despliegue, o justificar un cambio con él. Es el mismo motivo por el que el proyecto no usa comentarios en el código. No ahorra nada que valga la pena.

**C. IaC en Trantor, aplicado por Actions al fusionar en `master`**
- **RS2:** lo incumple. Cualquier rama que se fusione podría abrir un dominio, cambiar variables o crear servicios. La puerta de RS1 busca vulnerabilidades en el código; no está pensada para revisar cambios de infraestructura.
- **RS4:** obliga a guardar un `RAILWAY_TOKEN` con poder sobre todo el proyecto en los secretos de Actions, fuera de Railway, y a tocar `.github/`.
- **Doble fuente de verdad:** la ruta del Dockerfile y los watch paths seguirían en la interfaz, porque la referencia de IaC no los documenta. Habría parte de la configuración en código y parte en la interfaz.
- **Coste:** sin cargo propio de Railway; los minutos de Actions de un repositorio privado son limitados (sin comprobar si llegaríamos al límite).
- **Deshacer:** es lo más difícil. Si `apply` es declarativo, quitarlo puede borrar o sobrescribir recursos (sin comprobar). Y un token expuesto hay que rotarlo y auditar qué hizo.

**D. IaC en un repositorio aparte, aplicado a mano por la persona**
- **Encaje con RS2:** bueno. Encaja con la propuesta de que la pieza de RS2 viva en un repositorio aparte y deja la configuración versionada.
- **Por qué no ahora:**
  - Depende de una decisión pendiente (dónde vive la pieza de RS2), que no debemos dar por tomada.
  - La herramienta no cubre todavía el builder ni el Dockerfile, así que seguiría habiendo deriva.
  - Si se aplica a mano, también hay deriva: la interfaz se puede cambiar sin pasar por el archivo.
  - Añade una dependencia de npm y un token de Railway en el equipo de la persona.
- **Coste:** 0 USD.
- **Deshacer:** moderado.

### Más servicios
- **Watch paths:** con varios servicios en el monorepo, si no hay watch paths, cada push a `master` redespliega todos. Hay que comprobar que la interfaz los admite sin Config as Code (está en «Sin comprobar» del informe). Si no los admite, se acepta el redespliegue de todos y se anota en la tabla.
- **Servicios de terceros:** el secreto viaja sin cifrar por la red privada (riesgo aceptado en `arquitectura.md`). Por eso, con cualquier opción, un servicio nuevo del proyecto tiene que ser propio.

### Preferencia: A, con D como evolución condicionada
1. Borrar `despliegue/agente/railway.json` y corregir la línea de `arquitectura.md` que dice que `despliegue/` contiene la «configuración de Railway».
2. Añadir la tabla por servicio, el guardián en el arranque de cada servicio y el punto de comprobación en `/cerrar-paso`.
3. Revisar D cuando se den las dos cosas: que se haya decidido que la pieza de RS2 va en un repositorio aparte y que IaC documente `dockerfilePath` y `watchPatterns`. También antes de llegar a 3 o más servicios, porque a partir de ahí mantener la tabla a mano empieza a costar más que la herramienta.

Por qué A: es la única opción que no da a Giskard ni a Actions ninguna vía hacia Railway. Su problema, la deriva, se controla con guardianes en el código, que ya funcionan en el agente. Y deja abierta la puerta a D sin dejar compromisos difíciles de deshacer.

## Respuesta completa: seguridad

**Preferida: D, con A como base y condiciones.** C queda descartada.

### Análisis por opción

**A. Solo ajustes y variables del servicio.**
- Quién cambia la infraestructura: solo la persona, desde el panel o la CLI.
- Credenciales: ninguna adicional. No hay token de Railway fuera del panel.
- RS2: se cumple. Ni el repo ni Giskard pueden tocar la infraestructura.
- RS4: se cumple. Los secretos viven solo en Railway.
- RS6: el dominio público no se puede añadir desde un PR.
- Riesgo: la configuración no se puede revisar ni reproducir. Una deriva (un dominio añadido a mano, un reinicio mal puesto) pasa inadvertida. Se mitiga documentando en `arquitectura.md`.

**B. No hacer nada.**
- Deja un `railway.json` que no tiene efecto pero parece tenerlo. Quien lo lea creerá que protege algo, y Giskard podría "editarlo" sin consecuencias reales o llegar a confiar en él.
- Es A con una mentira en el repo. Descartada.

**C. IaC en el repo de Trantor, aplicado por Actions al fusionar en master.**
- Quién cambia la infraestructura: cualquier cosa que llegue a master. Eso incluye el código que Giskard modifica (RF6) y que la pieza de RS2 fusiona tras un «sí» por voz.
- Credenciales: un token de Railway en los secretos de GitHub. Es un token de cuenta o de proyecto, mucho más potente que un token de GitHub de mínimo privilegio. Si Railway solo ofrece alcance de proyecto, sigue pudiendo cambiar variables, dominios y volúmenes de todo el proyecto, incluidas las variables que guardan secretos.
- RS2: se rompe en la práctica. `.railway/railway.ts` y el flujo de Actions estarían en el código que Giskard edita. RS2 dice que no edita "el flujo de Actions ni sus propios permisos". Un PR que cambia `railway.ts` equivale a darse permisos a sí mismo.
- RS3: un dominio público nuevo sin la autenticación de RS3 expone un servicio.
- RS4: los secretos pasarían por el repo o por el flujo de Actions.
- RS6: un dominio, un puerto o un cambio de `rootDirectory` podrían colarse en un PR que parece rutinario. Quien dé el «sí» por voz no ve un diff de infraestructura.
- RS8: un volumen o una réplica nuevos se aplican sin que lo vea quien controla el gasto.
- Mitigación parcial: CODEOWNERS y entornos protegidos con aprobación manual. Pero el flujo y CODEOWNERS están en el mismo repo que Giskard edita, así que habría que protegerlos con reglas de rama o de ruta. Eso es frágil, y el «sí» por voz sigue siendo el único control.

**D. IaC en repo aparte, aplicado a mano.**
- Quién cambia la infraestructura: solo la persona, con revisión de diff.
- Credenciales: el token de Railway vive solo en la máquina de la persona, o en un gestor de secretos. No está en GitHub ni en Railway. Giskard no lo ve.
- RS2: se cumple. La infraestructura queda fuera del código modificable.
- RS4: se cumple, siempre que `railway.ts` no contenga valores secretos. Solo referencias o nombres de variables, con los valores puestos en el panel.
- RS6: los dominios y puertos quedan bajo control humano.
- RS8: el límite de gasto y las alertas se declaran y revisan ahí.
- Coste: un repo más y un paso manual. Para un proyecto de una persona, el coste es bajo.
- Riesgo: la aplicación manual puede olvidarse y hay deriva. Se mitiga con `railway config apply --dry-run` o un diff periódico, si existe.

### Recomendación: D, con A como estado transitorio

Condiciones:
1. **Ahora:** hacer A (borrar `railway.json`, documentar los ajustes actuales en `arquitectura.md`, y dejar `RAILWAY_DOCKERFILE_PATH` documentada como ajuste del servicio). Así se cierra el hueco sin esperar a D.
2. **D, solo si hace falta:** adoptarlo cuando haya más de dos servicios o los ajustes se vuelvan difíciles de recordar. No hay urgencia, y A ya cumple RS2 y RS6.
3. **En D:** el repo de IaC no lo puede modificar Giskard. Debe estar fuera del alcance de sus tokens de GitHub (RS4). La rama principal debe estar protegida y la aplicación debe ser manual, sin Actions.
4. **Sin secretos en `railway.ts`.** Solo declarar los nombres de las variables. El valor sigue entrando por el panel (RS4).
5. **Token de Railway:** de mínimo alcance, sin copia en Railway ni en GitHub. Debe poder rotarse. Hay que comprobar si existe alcance por entorno o proyecto.
6. **Guarda de arranque:** mantener el rechazo de `RAILWAY_PUBLIC_DOMAIN` en el agente. Es una segunda línea de defensa independiente de cualquier opción. Conviene ampliarla a otros ajustes que no deberían cambiar, como un puerto o un dominio inesperados.
7. **RS8:** el límite de uso duro de Railway se fija en el panel, no en el IaC. Así ningún cambio de código lo puede subir.
8. **Registrar la decisión** en `.claude/decisions.md` con la salvedad de que C se revisaría solo si RS2 admite una puerta de aprobación humana fuera del repo.

## Respuesta completa: abogado del diablo

**Favorita: A** (ajustes y variables del servicio, que solo cambia la persona; borrar `railway.json`; sin IaC). Mis argumentos en contra:

**1. La única verdad sobre la infraestructura queda en el repositorio que Giskard edita.**
La configuración real vive en la interfaz de Railway, y la única descripción legible está en `arquitectura.md`, dentro de Trantor. Giskard no puede cambiar Railway, pero sí lo que Trantor dice de Railway, y nada contrasta ese texto con la realidad. En RF6, Giskard leerá ese archivo para decidir y, si está desfasado o lo ha "corregido" él mismo, decidirá con datos falsos. A protege la infraestructura, pero no la verdad sobre ella.

**2. La deriva ya ha ocurrido una vez.**
Hubo un `railway.json` que se daba por leído y no se leía, y v0.3.0 se construyó con Railpack sin que nadie lo notara a tiempo. A vuelve a dejar la configuración en un sitio que nadie verifica. Railway además cambia valores por defecto (acaba de retirar Config as Code), y si cambia el builder por defecto o la política de reinicio, nada lo detecta.

**3. Recrear el servicio tras un desastre es una lista que hay que acordarse de seguir.**
Lo crítico no es la ruta del Dockerfile, porque un fallo ahí rompe el build y se ve enseguida. Lo crítico es lo que falla en silencio:
- el nombre del servicio, del que dependen `agente.railway.internal` y la referencia `${{agente.SECRETO_AGENTE}}` del servicio web;
- la ruta de montaje del volumen (`/datos`);
- la política *On Failure*;
- la rama de la que se despliega;
- y que no se añada un dominio. Esto último ya lo cubre el arranque; lo demás, no.

**4. Hay un supuesto sin comprobar sobre los watch paths.**
El informe no confirma que la interfaz los admita sin Config as Code. Sin ellos, cada push a `master`, aunque solo toque documentación o la PWA, redespliega el agente y corta cualquier sesión de `claude` en curso. Con RF7 fusionando a menudo, eso choca con RF6 y RF8. A lo da por resuelto y no lo está.

**5. Giskard no puede diagnosticar.**
Si un despliegue falla por un ajuste, Giskard no tiene forma de saberlo y propondrá cambios de código para un problema de configuración.

**Una alternativa más barata que C o D: A, pero comprobable.**
- **Que el arranque compruebe los ajustes, no solo que los documente.** El entrypoint ya rechaza `RAILWAY_PUBLIC_DOMAIN`. Se puede ampliar a las variables que Railway inyecta en tiempo de ejecución: `RAILWAY_VOLUME_MOUNT_PATH=/datos`, `RAILWAY_PRIVATE_DOMAIN` con el nombre esperado, `RAILWAY_GIT_BRANCH=master` y `RAILWAY_SERVICE_NAME`. Si algo no cuadra, no arranca y lo dice en el log. La documentación pasa a ser una prueba, y Giskard puede leer el log sin tener credencial de Railway. Hay que comprobar antes cuáles de esas variables existen de verdad en tiempo de ejecución.
- **La lista para recrear el servicio, fuera de Trantor.** Ponerla junto a la futura pieza de RS2 o en un sitio que solo toca la persona. En `arquitectura.md`, solo un resumen y un enlace.
- **Una foto periódica del estado real** (`railway status --json` o equivalente), sacada a mano por la persona tras cada cambio de ajustes y guardada con esa lista. Sin token en Actions.
- **Comprobar ya en la interfaz los watch paths.** Si no existen, decidir si los redespliegues de más son aceptables o si hay que separar servicios o ramas.

Esto no adelanta la decisión pendiente de dónde vive la pieza de RS2, cosa que D sí haría.

**Veredicto: mantendría A.** C choca de frente con RS2 y RS4: hace falta un `RAILWAY_TOKEN` en Actions, cualquier fusión puede abrir un dominio y obliga a tocar `.github/`. D toma una decisión que sigue pendiente y además la referencia de IaC no cubre el builder ni la ruta del Dockerfile. B deja un archivo que engaña. Pero A solo me parece suficiente con dos cambios: que el arranque verifique los ajustes que puede ver, y que la lista para recrear el servicio viva fuera del repositorio que Giskard modifica. Sin eso, A cambia un archivo que no se leía por un documento que nadie comprueba.
