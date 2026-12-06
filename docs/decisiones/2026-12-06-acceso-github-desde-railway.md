# Acceso del agente de Railway a GitHub

Fecha: 2026-12-06. Bloquea F1.5 y condiciona F2.6, F3.2 y F3.4. Base: `docs/investigacion/2026-12-06-acceso-github-desde-railway.md`.

## Pregunta

¿Cómo se autentica ante GitHub el contenedor del agente (`despliegue/agente`, usuario `agente`, volumen `/datos`) para clonar, hacer pull y hacer push en `Millan214/boveda` y en Trantor, y cómo se le impide escribir en la rama principal?

## Opciones

- **A. Token de grano fino (PAT)** con `Contents: write` en los dos repositorios, sin GitHub Pro y, por tanto, sin protección de ramas en repositorios privados.
- **B. Dos claves de despliegue SSH** con escritura, una por repositorio, con GitHub Pro y un ruleset en la rama principal.
- **C. GitHub App propia** instalada solo en los dos repositorios, con `Contents: write` y tokens de una hora, GitHub Pro y un ruleset en la rama principal del que tú eres la única excepción.
- **D. Como C, pero de solo lectura ahora.** Escritura y protección cuando haga falta escribir (F2.6 en la bóveda, F3.4 en Trantor).

## Acuerdos

- **A con escritura queda descartada.** Actúa como tú, así que ninguna regla la separa de ti. Sin Pro, puede escribir en `master` de Trantor, y escribir ahí es redesplegar (F1.4): incumple RS2 y la decisión del 2026-11-29.
- **F1.5 solo necesita leer.** Clonar y hacer pull. La primera escritura real es la bóveda en F2.6, y Trantor no se escribe hasta F3.4. Dar escritura ahora va contra el mínimo privilegio (RS4).
- **Hoy el agente puede leer cualquier credencial que esté en su entorno.** `entrypoint.sh` pasa todo el entorno a `agente`, y una nota con prompt injection (RS9) se lo lleva con `env`. Lo que cuenta es qué permite la credencial, cuánto dura y quién puede generar más.
- **Sin rastro en disco.** URLs limpias, asistente de credenciales configurado con `GIT_CONFIG_*` y una prueba en `prueba-contenedor.sh` que compruebe que ni `.git/config` ni `/datos` contienen el token.
- **Nunca los permisos `Workflows`, `Administration` ni `Pull requests: write`** para la credencial del agente. Sin `Workflows` no puede tocar `.github/workflows` (RS1). Sin los otros dos no puede cambiar las reglas ni fusionar por la API. Subir los permisos de una app exige que tú lo aceptes en GitHub.
- **Antes de dar escritura**, hay que probar en un repositorio privado de usar y tirar que el ruleset bloquea de verdad a la credencial del agente y te deja pasar a ti. También que no puede fusionar por la API ni tocar workflows. Y en la bóveda, copias de RS7 (F1.10) en marcha.
- **GitHub Pro se puede aplazar** hasta la primera escritura.

## Desacuerdos

| Quién | Prefiere | Por qué |
| --- | --- | --- |
| Arquitecto | D | La misma app pasa de lectura a escritura cambiando permisos, sin migrar nada. El ruleset de Trantor debe cubrir `master`, `develop` y las etiquetas `v*`. Los tokens los emite un intermediario como root, y en F1.8 el servicio web |
| Seguridad | D ahora, C al escribir | Con la clave PEM en el entorno del agente, los tokens de una hora no protegen. La clave tiene que estar ya en F1.5 en un archivo solo legible por root, y un proceso auxiliar como root genera los tokens. Bloqueo explícito en `progreso.md` para F2.6 y RF6 |
| Abogado del diablo | PAT de solo lectura ahora; la app solo para F3.4 | Mientras la clave PEM esté al alcance del agente, la app es igual de mala que un PAT y más compleja (JWT, caché y caducidad a mitad de un push). Pasarla al servicio web no sirve, porque su código está en el repositorio que Giskard modifica. Su sitio es la pieza de RS2, que sigue pendiente, así que elegir C hoy decide algo pendiente. En F2.6, un PAT con escritura solo en la bóveda; la protección real son las copias de RS7 |

El fondo del desacuerdo es si vale la pena montar ya el generador de tokens de la app o empezar con un PAT de solo lectura y caducidad corta. Los tres coinciden en que, al final, la escritura en Trantor tiene que pasar por una app con la clave fuera del alcance del agente.

## Recomendación (mía)

**D, con la clave PEM fuera del alcance del agente desde el principio:**

1. **La app.** GitHub App propia ("Only on this account"), instalada solo en `boveda` y en Trantor, con `Contents: read` y `Metadata: read`.
2. **La clave fuera del agente.** El entrypoint, que corre como root, pasa la clave PEM a un archivo `0400` de root fuera de `/datos` y la quita del entorno antes de `gosu`. Un asistente de credenciales que corre como root genera un token de una hora para el repositorio que se pide. El agente puede pedirlo, pero nunca ve la clave.
3. **Coste del atajo.** Si la persona prefiere menos código, el atajo del abogado del diablo es aceptable en F1.5: un PAT de solo lectura, con 90 días de caducidad y el mismo asistente. Cambiar luego a la app es tocar el script.
4. **La puerta para escribir.** Va en `progreso.md` como condición de F2.6 y F3.4:
   - GitHub Pro contratado, con el precio comprobado.
   - Ruleset sin force push ni borrado, con tu rol de admin como única excepción. En Trantor, también sobre `develop` y `v*`.
   - Las pruebas en el repositorio de usar y tirar superadas.
   - Copias de RS7.
5. **El abogado del diablo tiene razón en un punto.** Cuando F1.8 llegue, la clave no debe vivir en el servicio web si Giskard puede modificar su código. Dónde vive se resuelve junto con la pieza de RS2 (decisión pendiente), no ahora.
6. **El flujo `git-flow` local no cambia.** Sigues fusionando en `master` y haciendo push gracias a tu excepción de admin.

## Decisión

2026-12-06, tomada por la persona: **no pagar GitHub Pro**. Con eso, la opción que queda no es ninguna de las cuatro tal cual. Es una variante que no se planteó al consejo:

- **Ahora (F1.5):** un token de grano fino de solo lectura (`Contents: read`) para `Millan214/boveda` y Trantor. Lleva caducidad, alerta antes de que caduque, y se usa con URLs limpias y un asistente de credenciales configurado con `GIT_CONFIG_*`.
- **Cuando haga falta escribir:** un segundo token que solo escribe en repositorios aparte (`boveda-giskard`, `trantor-giskard`). El agente no tiene credencial que escriba en los repositorios buenos.
- **Quién lleva los cambios a `master`:** la pieza de RS2 (F3.1), con su propia credencial, después de tu «sí» de RF7 desde el móvil, o tú desde casa con `git-flow`. El botón de refrescar de RF7 se mantiene.
- **Sin cambios:** nunca `Workflows`, `Administration` ni `Pull requests: write`, y el token fuera de `/datos` y de `.git/config`.

Por qué: sin Pro no hay reglas de rama en los repositorios privados. Que la credencial del agente no tenga acceso de escritura es una barrera de GitHub más fuerte que una regla y no depende de lo que dejó sin comprobar la investigación. Recoge la propuesta del abogado del diablo (un token de solo lectura ahora) y la preocupación de arquitecto y seguridad (que el agente no pueda llegar a `master`).

Se cae la GitHub App: sin reglas, sus tokens de una hora no compensan hacer falta dos apps ni el generador de tokens. Se puede retomar si un día se paga Pro.

Queda pendiente cómo escribe el agente en la bóveda (F2.6): si la pieza de RS2 fusiona las notas sin preguntar o si escribe directo con las copias de RS7 como protección. Las preguntas de abajo quedan respondidas así.

## Preguntas para la persona

1. ¿La app con generador de tokens ya en F1.5, o un PAT de solo lectura y la app más adelante?
2. ¿Aceptas pagar GitHub Pro (unos 4 USD al mes, sin confirmar) cuando el agente vaya a escribir?
3. En F2.6, ¿aceptarías escribir en la bóveda sin ruleset, confiando en las copias de RS7, como propone el abogado del diablo?
4. ¿Rotamos la clave cada 6 meses, junto con el token de Claude Code?

---

## Respuestas completas

### Arquitecto

#### Lo que pesa en el sistema completo

1. **En Trantor, escribir en `master` es redesplegar.** Railway despliega el agente desde `master` (F1.4). Si el agente puede hacer push ahí, se despliega a sí mismo sin la pieza de RS2. Eso tampoco se arregla con un `git revert`, porque el código ya habrá corrido con sus credenciales. La protección en el servidor git ya está decidida (2026-11-29). Ninguna opción puede dejar al agente escribir en `master` de Trantor.
2. **`develop` también importa.** La persona fusiona `develop` en `master` con git-flow. Si el agente escribe en `develop`, lo que hace se cuela en lo que la persona fusiona. El ruleset debería cubrir `master` y `develop`, y también las etiquetas `v*`. El agente solo escribiría en sus propias ramas, por ejemplo `giskard/*` o `feature/*`.
3. **`.github/workflows` (RS1 y RS2).** Un token de GitHub App o un PAT de grano fino sin el permiso `Workflows` no puede hacer push de cambios en workflows. Una clave de despliegue con escritura sí puede. Es un punto fuerte de C y D frente a B, y el informe no lo menciona.
4. **La credencial está hoy al alcance del agente.** `entrypoint.sh` pasa todo el entorno a `agente` con `gosu`. Claude Code puede leerlo con `env`, así que una inyección de prompt (RS9) se lleva el PAT, la clave SSH o el PEM, sea cual sea la opción. Arreglo barato: leer la credencial como root y hacer `unset` antes de `gosu`. `/proc/1/environ` es de root, así que `agente` no la ve. Con una GitHub App, el token de una hora lo tiene que emitir un proceso que no sea `agente`: un pequeño intermediario de root en la fase 1 y el servicio web desde F1.8.
5. **Los clientes no tocan GitHub.** La PWA, Tauri y el reloj hablan con el servidor (arquitectura.md). Tauri (RF4) usa las credenciales git del ordenador. La credencial de Railway no debe salir nunca hacia ellos. Ninguna opción cambia eso.
6. **Bóveda.** El daño de escribir en su rama principal se puede deshacer con git. Un force push o un borrado de rama no, salvo que existan copias (RS7, F1.10). Un ruleset sin force push ni borrado cubre ese riesgo.

#### Opciones

| | Encaje | Coste | Difícil de deshacer |
| --- | --- | --- | --- |
| **A. PAT** | Más simple. Actúa como la persona, así que ninguna regla separa al agente de ella. Sin Pro no hay protección: el agente puede escribir en `master` de Trantor y redesplegarse. Incumple RS2 y la decisión del 2026-11-29. | 0 | El redespliegue no autorizado. Descartada. |
| **B. Claves de despliegue** | Dos claves que no caducan (RS4 débil), ssh-agent en la imagen, pueden tocar workflows y su trato en rulesets no está comprobado. | Pro | Lo mismo que A si el ruleset no las frena. No la elegiría. |
| **C. App con escritura ya** | Es la mejor separación de actores: tokens de 1 hora, sin `Workflows` ni `Administration`. Pero da escritura en F1.5, que solo necesita clonar y hacer pull (F1.5, F1.11). | Pro, unos 4 USD/mes sin confirmar, fuera de Railway | Pagar Pro y crear rulesets se deshace fácil. Lo grave es escribir antes de tener RS7. |
| **D. App de solo lectura ahora** | Cubre F1.5 y F1.11. Pasar a escritura es cambiar los permisos de la misma app y aprobarlos en la instalación: misma credencial y mismo script, sin migrar nada. | 0 ahora, Pro después | Casi nada. La lectura de notas personales sigue siendo sensible, así que la condición 4 también aplica. |

En Railway ninguna opción cambia `costes.md`: el script es pequeño y no añade RAM. Pro hay que anotarlo en `costes.md` como gasto de GitHub, con su cifra, el día que se pague.

#### Lo que hay que probar antes

Hay que probar estos puntos del informe (*Sin comprobar*) en un repositorio privado de usar y tirar antes de dar escritura:

- Que la excepción por rol *Repository admin* deja fuera a la app.
- Que la app no puede fusionar una pull request por la API saltándose el ruleset.
- Que un token sin `Workflows` es rechazado al tocar `.github/workflows`.

#### Preferencia: D, con estas condiciones

1. **App propia** ("Only on this account"), instalada solo en `Millan214/boveda` y en Trantor. Ahora `Contents: read` y `Metadata: read`. Nunca `Workflows` ni `Administration`.
2. **Tokens recortados por repositorio.** Cada token se pide solo para el repositorio que se usa en ese momento. Trantor sigue en solo lectura hasta F3.4, aunque la bóveda pase a escritura en F2.6.
3. **Credencial fuera de `/datos` y de `.git/config`.** URLs limpias, asistente de credenciales configurado con `GIT_CONFIG_*`, y una prueba en `prueba-contenedor.sh` que lo compruebe tras clonar.
4. **PEM fuera del entorno de `agente`.** El entrypoint lo lee como root y lo quita del entorno antes de `gosu`. Los tokens los emite un intermediario de root, y en F1.8 el servicio web. Si en la fase 1 se acepta dejarlo en el entorno, debe quedar escrito en `decisions.md` como deuda con fecha.
5. **Puerta para dar escritura (F2.6 en la bóveda, F3.4 en Trantor).** Antes de dar escritura en un repositorio:
   - Pro contratado y precio comprobado.
   - Ruleset en la rama principal (en Trantor también en `develop` y en las etiquetas `v*`), sin force push ni borrado, con el rol admin humano como única excepción y la app fuera.
   - Las tres pruebas de arriba superadas.
   - En la bóveda, copias (F1.10) en marcha.
6. **El flujo git-flow local no cambia.** La persona sigue fusionando a `master` y haciendo push gracias a la excepción de admin.

Si se descubre que la excepción de admin también deja pasar a la app, no se da escritura en Trantor y la decisión vuelve a `/decidir`.

### Seguridad

#### Punto de partida

`entrypoint.sh` arranca como root y baja a `agente` con `gosu`. El agente de Claude Code ya hereda `CLAUDE_CODE_OAUTH_TOKEN` en su entorno. Con prompt injection (RS9), cualquier credencial que esté en el entorno de ese proceso se puede exfiltrar con `env` o `/proc/self/environ`. Por eso importa más qué permite la credencial y cuánto dura que dónde está guardada. La credencial de GitHub añade dos riesgos nuevos:

- **Bóveda.** Un prompt injection desde una nota podría pedir que se borre o se reescriba el historial.
- **Repositorio de Trantor.** El agente podría tocar `.github/` en su rama. Si el flujo de RS1 se lee desde la propia rama, el agente podría desactivar su propia puerta.

#### Opción por opción

| Opción | Si se filtra | Duración | RS2 / RS5 | RS4 / RS6 |
| --- | --- | --- | --- | --- |
| A. PAT | Escritura en los dos repositorios como tú, incluida la principal. Sin Pro, puede hacer force push y borrar historial | Hasta que lo revoques; puede no caducar | Incumple RS2 («rama principal protegida») y la decisión del 2026-11-29. Aunque se compre Pro, probablemente hereda tu excepción de admin | Cumple RS4 solo a medias. Es la peor rotación |
| B. Claves SSH | Escritura en ese repositorio | No caduca | Con Pro, el ruleset debería bloquear la principal, pero no está comprobado que la clave de despliegue sea un actor distinto de ti | Dos secretos que rotar a mano. Se podría cargar en `ssh-agent` y borrar la variable, pero solo si se hace bien |
| C. App con escritura | Un token de 1 h da escritura en ramas no protegidas. El PEM permite sacar tokens indefinidamente | 1 h, o hasta revocar el PEM | La mejor, porque la app es un actor distinto de ti y queda fuera de la excepción | Cumple RS4. Pero si el PEM está en el entorno del agente, el beneficio de 1 h es ilusorio hasta F1.8 |
| D. App de solo lectura | Lectura de las notas privadas (confidencialidad) | 1 h con el token; indefinida con el PEM | RS2 se cumple porque no puede escribir. Falta el ruleset, pero no hace falta aún | Igual que C |

Con C o D, el PEM en el entorno del agente anula la ventaja de los tokens cortos. El diseño debe quitarlo de ahí. El entrypoint ya corre como root, así que puede hacer esto:

1. Guardar el PEM en un archivo `0400` de root, fuera de `/datos`, o dejarlo en una variable que solo lea un proceso auxiliar.
2. Lanzar un proceso auxiliar (otro uid, o root) que genere tokens.
3. Exponer ese proceso al asistente de credenciales de git mediante un socket o un script con `sudo` acotado.
4. Hacer `unset` de la variable antes del `gosu`.

Así un prompt injection solo obtiene tokens de 1 h, no la clave. Esto es parte del encargo y no depende de F1.8. Sin esa separación, C no es mejor que B.

#### Detalles que no están en el informe

- **Permisos de la app.** No pidas `Pull requests: write` al principio. Sin él, la app no puede fusionar por la API. Las fusiones se hacen desde casa, como dice la decisión «local primero». Además, subir los permisos de una app exige que tú aceptes el cambio en GitHub. Eso es una barrera humana útil.
- **Ruleset de la bóveda.** No hace falta exigir pull request. Basta restringir actualizaciones, borrado y force push en `master`, con admin como excepción. El agente trabaja en su rama y tú fusionas.
- **Ruleset de Trantor.** Debe impedir que el agente cambie `.github/` en su rama para evadir RS1. Habrá que comprobar si la regla de rutas restringidas o los workflows requeridos están disponibles en una cuenta personal con Pro.
- **Copias (RS7).** Una copia fuera de GitHub reduce el impacto de un force push antes de tener el ruleset.

#### Qué probar antes de fiarse

Hazlo todo en un repositorio privado de usar y tirar, con Pro ya activado:

1. Que la app, sin estar en la excepción, no puede hacer push, force push ni borrar la principal, y que tú sí puedes con rol admin.
2. Que `Contents: write` no permite fusionar una pull request por la API sin `Pull requests: write`.
3. Que la app puede crear y actualizar ramas `agente/*`, y que no puede cambiar el ruleset (sin `Administration`).
4. Qué pasa con un PAT y con una clave de despliegue frente al mismo ruleset. Solo necesario si se vuelve a considerar A o B.
5. Que, con el diseño del proceso auxiliar, ni `env`, ni `/proc/*/environ`, ni `.git/config`, ni `/datos` contienen el PEM ni un token. Revisar también `/proc/1/environ`.
6. Que un token de 1 h expira de verdad y que revocar el PEM corta la generación de tokens nuevos.
7. El precio vigente de GitHub Pro.

#### Preferencia: D ahora, C cuando haya que escribir

La fase 1 solo necesita clonar y hacer pull. D cumple RS2 sin pagar Pro todavía, y pasar a C solo requiere subir permisos y aceptar el cambio.

**Condiciones:**
- Crear la app instalada solo en los dos repositorios, con `Contents: read` y `Metadata: read`, desde el principio.
- Aplicar el diseño del proceso auxiliar ya en F1.5, aunque solo lea. Así el patrón queda probado antes de que escriba.
- Poner un bloqueo en `progreso.md`: F2.6 y RF6 no pueden empezar hasta que existan Pro, los dos rulesets, las pruebas 1–3 superadas y una copia fuera de GitHub (RS7).
- No dar a la app `Pull requests: write` ni `Administration`. Rotar el PEM cada 6 meses, con la misma alerta que el token de Claude Code.
- Descartar A. B solo si la app resulta inviable, y entonces con ruleset y una clave por repositorio.

### Abogado del diablo

#### 1. Mientras la clave PEM esté en el entorno del agente, los tokens de una hora no protegen de nada

El agente es Claude Code con Bash y lee notas que vienen de fuera (RS9). Un `env` o un `cat /proc/self/environ` le da la clave PEM. Con ella se sacan tokens nuevos sin límite y sin fecha de caducidad, hasta que tú la revoques a mano. Si se filtra, el daño es el mismo que con un PAT, o mayor: un PAT de grano fino puede caducar a los 90 días y la clave PEM no caduca nunca. Los tokens cortos solo sirven si quien los genera está fuera del alcance del agente. En la fase 1 no lo está.

#### 2. Pasar la clave al servicio de la web (F1.8) tampoco la pone fuera de su alcance

El código de la web vive en el repositorio de Trantor, el mismo que Giskard va a modificar en RF6. Un agente que puede cambiar el servicio que guarda la clave puede hacer que ese servicio le dé la clave o tokens con más permisos. Según RS2, el sitio correcto es la pieza que fusiona y redespliega, y dónde vive esa pieza está en las decisiones pendientes. Elegir C ahora decide de hecho algo que sigue pendiente, y el proyecto prohíbe hacer eso.

#### 3. Que el ruleset bloquee a la app es un supuesto, no un hecho

El propio informe deja sin comprobar dos cosas:

- Si la excepción por rol de admin deja fuera de verdad a la app.
- Si una credencial con `Contents: write` puede fusionar una pull request por la API sin la aprobación de nadie.

Si un ruleset exige pull request con 0 aprobaciones, la app abre la pull request y la fusiona ella misma. Si exige 1 aprobación, solo tú puedes aprobar, y tu excepción de admin no ayuda cuando la fusión la hace la pieza de RF7. Es decir, el diseño del ruleset depende de F3.1, que no existe todavía. Pagar Pro antes de probarlo en un repositorio de usar y tirar es pagar por una garantía que nadie ha visto funcionar.

#### 4. El agente no necesita escribir en Trantor desde Railway en esta fase

- RF6 es F3.4, en la fase 3.
- F1.5 solo pide clonar y hacer pull.
- La primera escritura real es la de la bóveda, en F2.6.

C pide hoy `Contents: write` en los dos repositorios y Pro para proteger ramas en las que nadie va a escribir en meses. Eso contradice el mínimo privilegio de RS4.

#### 5. C añade complejidad que no aporta nada hoy

Hay que firmar un JWT RS256, llamar a la API para obtener el token de instalación y guardarlo en caché casi una hora. Además, si un `push` largo coincide con la caducidad, falla. Todo eso es código y pruebas nuevas en la imagen, y un fallo ahí deja la bóveda sin sincronizar. La ventaja de seguridad no existe mientras siga vigente el punto 1.

#### 6. Supuestos ocultos

- Que cambiar de credencial más adelante sale caro. No es así: el asistente de credenciales siempre devuelve `username=x-access-token` y un token. Cambiar de dónde sale el token es tocar una línea del script.
- Que el mayor riesgo es escribir en la rama principal. En la bóveda, lo que de verdad hace daño es un force push o un borrado, y contra eso protegen las copias de RS7 (F1.10), no un ruleset. Además, cualquier credencial, también la de solo lectura, deja leer todas las notas personales. Por eso lo urgente es que la credencial no salga del contenedor, no impedirle escribir en la rama principal.

#### Alternativa más simple

- **Ahora (F1.5):** un PAT de grano fino de **solo lectura** (`Contents: read`) limitado a los dos repositorios, con caducidad de 90 días y alerta antes de que caduque, como la del token de Claude. Va en una variable de Railway, con el asistente de credenciales configurado por `GIT_CONFIG_*` y URLs limpias. Cero código y cero coste. Si se filtra, el daño es el mismo que con la clave PEM en el mismo sitio, pero con fecha de caducidad.
- **En F2.6 (escribir en la bóveda):** un segundo PAT con escritura **solo en `Millan214/boveda`**. Lo que impide perder notas son las copias de RS7, que tienen que estar en marcha antes de F2.6. Hay que dejar escrito que, sin Pro, la regla de trabajar en una rama propia la cumple el prompt y no GitHub. Es un riesgo aceptado a sabiendas en un repositorio de notas con copias.
- **Antes de F3.4 (escribir en Trantor):** entonces sí, la GitHub App. La clave PEM iría en la pieza de RS2 ya decidida y fuera del alcance del agente, con Pro y un ruleset que antes se haya probado en un repositorio de usar y tirar (los puntos de *Sin comprobar* del informe).

#### Mi elección

Elegiría **D, cambiando la app por un PAT de solo lectura en esta fase**: lo esencial de D sin su complejidad. C ofrece hoy una separación entre el agente y tú que solo es real si se cumplen tres cosas:

- la clave PEM está fuera del agente;
- el ruleset está probado;
- la pieza de RS2 está decidida.

Ahora mismo no se cumple ninguna. Comprometerse con C ya es pagar Pro por cuatro USD al mes de tranquilidad aparente y tomar en la práctica una decisión pendiente. La app es la respuesta correcta para RF6, pero cuando llegue RF6.
