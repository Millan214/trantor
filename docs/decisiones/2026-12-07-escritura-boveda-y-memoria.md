# Escritura del agente en la bóveda y memoria (F2.6)

Consejo del 2026-12-07: `architect`, `security-reviewer` y un abogado del diablo, en paralelo y sin ver las respuestas de los otros.

## Preguntas y opciones

**1. Cómo llega lo que escribe el agente de Railway a `boveda`.**
- **E1.** Repositorio aparte `boveda-giskard` (decisión del 2026-12-06). El servidor del agente, no el modelo, hace commit y push con un PAT que solo escribe ahí. Hasta que exista la pieza de RS2, la persona fusiona en casa con un comando; después, la pieza fusiona sin preguntar solo archivos nuevos en `00 Inbox/` y `03 Resources/Memoria/`.
- **E2.** Escritura directa en `boveda`, rama `giskard`, con un PAT con `Contents: write` en `boveda`; las copias de RS7 como protección.
- **E3.** Sin credencial de escritura: el agente hace commit en el volumen y la web sirve por la tailnet un `git bundle` que el PC recoge y fusiona.

**2. Quién escribe la memoria (RF11).**
- **(a)** El modelo, con Write, siguiendo el `README.md` de `03 Resources/Memoria`; el lector descarta lo que no cumpla.
- **(b)** El modelo devuelve un resumen estructurado y lo escribe el servidor con `servidor/agente/src/memoria/`; `Edit` y `Write` sobre `03 Resources/Memoria/**` pasan a `deny`.

**3. Cuándo se guarda la memoria.**
- **C1.** Siempre al acabar cada conversación, con «no recuerdes esto» para saltarla.
- **C2.** Solo cuando se pide («recuerda que…»).
- **C3.** Siempre, y la PWA enseña lo guardado con un botón «Olvidar».

## Acuerdos

- **E2 queda descartada por los tres.** El PAT podría escribir en `master` sin reglas de rama (plan gratuito): incumple RS2 al pie de la letra, y una reescritura envenenada llega al Giskard local, que tiene Bash.
- **El arranque actual no sirve en cuanto Giskard escriba.** `sincronizar-repositorios.sh` no actualiza si hay cambios sin commit o si la historia diverge, y rechaza ajustes nuevos en `.git/config` (`remote.giskard.*`, `user.*`). En tiempo de ejecución, además, no hay token de lectura. F2.6 necesita traer y fusionar lo de casa en tiempo de ejecución, con autor, remoto y credencial por `-c` o `GIT_CONFIG_*`, elijan lo que elijan.
- **Un token de escritura en el contenedor del agente exige antes separar uids**, como dice la decisión del 2026-12-06 sobre firmas.
- **El modelo puede editar hoy el `CLAUDE.md`, el `AGENTS.md` y `.claude/` de la bóveda**, que son las instrucciones de Giskard en local. Arquitecto y seguridad piden cerrarlo con `deny`.
- **(a) queda descartada.** El filtro de secretos y el formato llegarían tarde (el secreto ya está en git) y el modelo podría reescribir memorias antiguas.
- **«Olvidar» no borra de verdad** lo que ya está en git o en las copias de RS7; solo evita que se vuelva a leer.
- **Ninguna opción sube el gasto en Railway.**

## Desacuerdos

| Tema | Arquitecto | Seguridad | Abogado del diablo |
| --- | --- | --- | --- |
| Pregunta 1 | E1 por etapas: ahora commit local en una rama `giskard` del volumen, sin token; push a `boveda-giskard` tras separar uids; fusión automática después | E1 con condiciones estrictas (uids, lista blanca en el servidor, sin código activo de Obsidian); E3 como fase intermedia | «E1 con la web»: el agente no tiene token, la web pide un bundle firmado y es ella la que sube a `boveda-giskard` |
| Fusión automática | Archivos añadidos en `00 Inbox/` y `Memoria/` que pasen filtros | Al principio solo `Memoria/`; `00 Inbox/` con revisión humana, porque una nota puede llevar `dataviewjs` o Templater | Nada sin «sí» hasta F3.1 |
| Pregunta 2 | (b), con una llamada aparte a `claude -p` al cerrar | (b), con prueba de que el `deny` gana y campo de procedencia | (b) pierde frente a algo más barato: que el servidor arme la entrada con la transcripción, sin pedir resumen |
| Pregunta 3 | C3 con «no recuerdes esto» detectado por el servidor y una ventana de 10 minutos antes de salir del volumen | C2 ahora y C3 cuando haya panel, borrado por marca y «sesión contaminada»; C1 descartada | C2, y escribir memoria no hace falta para F2.6 ni F2.7 |
| Web con token | Descarta que la web suba: no lleva git y juntaría secretos en el servicio de la tailnet | — | Lo propone, para no esperar a separar uids |

El fondo del desacuerdo: cuánta automatización dar ya. El arquitecto diseña el sistema completo; seguridad y el abogado del diablo prefieren empezar por lo que no puede salir mal y automatizar cuando haya uso real.

## Recomendación (mía)

**Hacer F2.6 en pequeño y dejar la memoria para un paso propio.**

1. **Pregunta 1: E1 por etapas, empezando por la etapa 0 del arquitecto.**
   - **F2.6:** el agente escribe en el volumen y el servidor hace commit en una rama local `giskard`, sin ningún token de escritura. Antes de cada conversación, el servidor trae lo de casa con un token de lectura y fusiona; si hay conflicto, aborta, avisa en la PWA y sigue con la copia anterior. El arranque acepta la rama `giskard` por delante. F2.7 («guardar en el inbox y oír la respuesta») no necesita que la nota llegue a GitHub.
   - **Riesgo aceptado durante la etapa 0:** si falla el volumen, se pierde lo escrito desde entonces. Railway Hobby no tiene copias del volumen.
   - **Siguiente paso, tras F2.7:** push a `boveda-giskard`. Antes hay que elegir entre separar uids (arquitecto, seguridad) o que suba la web (abogado del diablo). Me inclino por separar uids.
   - **Fusión automática:** solo con la pieza de F3.1 y empezando por `Memoria/`, como pide seguridad. `00 Inbox/` con revisión humana mientras no haya filtro de código activo.
   - **Además, ya en F2.6:** `deny` de Edit sobre `CLAUDE.md`, `AGENTS.md` y `.claude/**` de la bóveda, con prueba con credencial real.
2. **Pregunta 2: (b).** Cuándo se genere el resumen (llamada aparte o con la transcripción) se decide al implementarlo.
3. **Pregunta 3: C2 primero, C3 después.** Pero escribir memoria sale de F2.6: va a un paso nuevo tras F2.7, cuando haya conversaciones reales. En F2.6 basta con leer la memoria que ya exista, que el módulo de F1.12 hace.
4. **La decisión de permisos del 2026-12-06 se precisa:** el servidor hace commit en el volumen (y, más adelante, push a `boveda-giskard`) sin pedir «sí»; borrar, archivar y fusionar en `boveda` siguen pidiéndolo.

## Preguntas para la persona

1. ¿Aceptas que en F2.6 las notas dictadas se queden solo en Railway (sin llegar a GitHub ni a tu PC) hasta el paso siguiente, con el riesgo de perderlas si falla el volumen?
2. ¿Dejamos la escritura de memoria para después de F2.7, o la quieres ya?
3. Cuando llegue, ¿la memoria solo cuando la pides («recuerda que…») o automática con botón «Olvidar»?
4. ¿Usas en Obsidian plugins que ejecuten código desde las notas (Dataview JS, Templater)? Cambia lo que puede fusionarse solo.

---

## Respuesta del arquitecto

Recomiendo **E1 por etapas**, **(b)** y **C3 con «no recuerdes esto»**. Ninguna de las tres sube el gasto. Antes de las opciones, cinco hechos del código que cambian el análisis.

### 0. Lo que condiciona las tres preguntas

1. **El arranque no pisa el trabajo sin subir, pero puede dejar la bóveda congelada.** Lo hace `actualizar()` en `despliegue/agente/sincronizar-repositorios.sh`:
   - Con cambios sin commit, o con archivos nuevos sin seguimiento, no actualiza («cambios locales…»). Basta una nota nueva que no se haya subido.
   - Con commits locales por delante y nada nuevo en GitHub, `merge --ff-only` no hace nada y da éxito.
   - Si la persona ha subido algo y el agente tiene commits propios, no actualiza («ha divergido») y la bóveda de Railway queda congelada en cada arranque hasta que alguien lo arregle.
   - **Conclusión:** el servidor tiene que traer los cambios y fusionarlos en tiempo de ejecución, no solo al arrancar.
2. **En tiempo de ejecución no hay credencial de lectura.** `entrypoint.sh` quita `GITHUB_TOKEN_LECTURA` del entorno después de sincronizar. Hoy Railway solo ve lo que se hace en casa tras un redespliegue (F1.11). Para cumplir «pull antes de trabajar», F2.6 necesita un token de lectura vivo en el contenedor. Eso se acerca a la condición de la decisión «Firma en lugar de secreto compartido» (separar uids antes de meter un token de escritura). Un token de lectura no la dispara, pero hay que decidirlo de forma explícita.
3. **`configuracion_permitida()` rechaza cualquier ajuste local nuevo**, por ejemplo `remote.giskard.*`, `user.name` o `user.email`. Si el servidor hace `git config` o añade un remoto, el siguiente arranque deja de sincronizar para siempre. Autor, remoto de push y credencial deben ir por `-c` o `GIT_CONFIG_*` en cada llamada. Las claves `branch.*.remote` y `branch.*.merge` sí están permitidas.
4. **El volumen no tiene copias.** El plan es Hobby. Lo que no haya salido de `/datos` se pierde si falla el volumen. Esto es lo que más pesa contra E3.
5. **El modelo puede editar ya cualquier archivo de la bóveda.** `managed-settings.json` permite `Edit(//datos/repos/boveda/**)`, y solo excluye `.git`. Eso incluye el `CLAUDE.md` y el `AGENTS.md` de la bóveda y su `.claude/`, que son las instrucciones de Giskard en local. Esto importa para cualquier fusión automática y para RS9.

Además:
- **RS5.** La decisión de permisos dice que git pasa por el «sí». Si cada nota exige un «sí», F2.7 se vuelve incómodo. Propongo precisarla: el servidor hace commit y push a un repositorio intermedio sin preguntar. Borrar, archivar y fusionar en `boveda` siguen pasando por el «sí». La decisión debería quedar escrita así.
- **El volumen del agente no está «solo en el servicio web».** El servicio web llega al agente por `railway.internal` con firma, y el PC llega a la web por la tailnet. E3 tiene, por tanto, dos saltos.
- **La imagen web no lleva git.** Lo he comprobado en `despliegue/web/Dockerfile`.

### Pregunta 1: cómo llegan las escrituras de Railway a `boveda`

| | Encaje en el sistema | Si se filtra la credencial | Durabilidad (Hobby) | Difícil de deshacer | Coste |
| --- | --- | --- | --- | --- | --- |
| **E1** `boveda-giskard` | Mantiene la decisión del 2026-12-06. El push lo hace el servidor, no el modelo. La fusión en casa es un comando. Después, la pieza de RS2 aplica el filtro. | Solo se puede escribir o borrar en `boveda-giskard`, que es una zona intermedia. `boveda` queda intacta. | Cada nota sale del volumen en segundos. | Poco: crear un repositorio y un token. | 0 USD |
| **E2** rama `giskard` en `boveda` | La más simple, pero reabre una decisión tomada. Sin Pro nada impide escribir en `master`, hacer force push o borrar ramas. | Escritura total en `boveda`. El contenido envenenado llega directo a las sesiones locales de Claude (RS9). | Buena. | **Alto.** RS7 solo recupera hasta la última copia diaria, y solo si el PC estaba encendido. Una reescritura que se descubre tarde contamina el PC. | 0 USD |
| **E3** bundle por la tailnet | Ninguna credencial de GitHub en Railway: es lo más fuerte en credenciales. Pero hace falta una ruta firmada nueva en el agente que devuelva el bundle (hoy el límite es 64 KiB y todas las rutas son `GET` sin cuerpo), otra en la web, un token de dispositivo en una tarea del PC y lógica de qué se ha entregado ya. | No hay credencial que filtrar. | **Mala.** Las notas viven solo en el volumen, sin copias, hasta que el PC las recoge. Con el PC apagado varios días, ese es el riesgo real. | Poco. | 0 USD |

**Recomendación: E1, por etapas.**

- **Etapa 0 (F2.6 y F2.7):**
  - **Qué hace el servidor.** Hace commit de lo que escribe el modelo en el volumen, en una rama local `giskard`, sin ningún token de escritura. F2.7 («guardar en el inbox y oír la respuesta») no necesita que la nota llegue a GitHub.
  - **Qué evita.** Que la separación de uids (A) bloquee F2.6.
  - **Riesgo aceptado y con fecha.** Si falla el volumen, se pierde lo escrito desde la última subida.
  - **Condiciones de git.** Antes de cada conversación, `fetch` con el token de lectura y `merge --ff-only`. Si eso no basta, `merge --no-edit origin/master` en `giskard`. Si hay conflicto, `--abort`, aviso en la PWA y seguir con la copia antigua. Todo con `-c` y sin tocar `.git/config` (punto 3). La sincronización del arranque debe aceptar la rama `giskard` por delante, o hacerlo el servidor.
- **Etapa 1 (push a `boveda-giskard`):**
  - **Antes, A.** Separar uids, como exige la decisión del 2026-12-06 para cualquier token de escritura en el contenedor.
  - **El token.** De grano fino, `Contents: write` solo en `boveda-giskard`. El de lectura de `boveda` sigue siendo otro, porque un token de grano fino tiene un único nivel de `Contents` para todos sus repositorios.
  - **Fusión en casa.** Un comando en el PC (`traer-giskard`) hace `fetch` de `boveda-giskard`, enseña el `diffstat`, hace `merge --no-ff` en `master` y push.
  - **Copias.** `boveda-giskard` se añade a las copias diarias de RS7.
  - **Variante descartada:** dejar el token en el servicio web, que traería un bundle del agente y haría el push. Pondría git en una imagen que hoy no lo lleva, rompería su guarda `GITHUB_TOKEN*` y juntaría más secretos en el servicio que está en la tailnet.
- **Etapa 2 (fusión automática del subconjunto seguro).** La puede hacer la pieza de RS2 o, mientras no se decida dónde vive, el mismo script del PC programado. Este segundo camino no decide la pregunta pendiente. Solo fusiona sin «sí» si el diff entre la base y la punta de `giskard` cumple todo esto:
  - solo archivos **añadidos** (estado `A`), sin modificaciones, borrados ni renombrados;
  - con modo `100644`, es decir, ni enlaces simbólicos (`120000`) ni submódulos (`160000`);
  - bajo `00 Inbox/` o `03 Resources/Memoria/` con esas mayúsculas exactas, y sin chocar con otra ruta si se ignoran las mayúsculas (Windows);
  - nombres en NFC, sin `..` ni archivos que empiecen por punto (por ejemplo `.gitattributes` o `.gitmodules`) y con un tamaño máximo;
  - los de `Memoria` tienen que pasar `interpretarEntrada`.

  Todo lo demás espera al «sí» de la persona.

**E2 la descarto.** Solo ahorra un repositorio y un script, a cambio de la única consecuencia difícil de deshacer de las tres. **E3 vale como respaldo** si la persona no quiere ningún token de escritura en Railway, pero solo con copias del volumen, y en Hobby no las hay.

### Pregunta 2: quién escribe la memoria (RF11)

**Recomendación: (b).**

- Con (a), el filtro de secretos y el formato llegan después del daño. Un secreto escrito con Write ya está en git, en `boveda-giskard` y en las copias de 30 días aunque el lector lo descarte. Además, el modelo podría reescribir memorias antiguas, que es el vector de RS9 que más se repite.
- Con (b), `construirEntrada` valida antes de escribir, el nombre lo pone el servidor y `wx` impide sobrescribir. Encaja también con el filtro de la etapa 2: solo entran archivos nuevos y válidos.

**Condiciones:**
1. **Denegar la escritura en la memoria.** Añadir `Edit(//datos/repos/boveda/03 Resources/Memoria/**)` a `deny`, que cubre también Write. Hay que probar con credencial real que una regla con espacios en la ruta deniega de verdad. Se añade a la prueba de F2.6.
2. **Proteger también las instrucciones de la bóveda.** Aprovechando el cambio, añadir a `deny` el `CLAUDE.md`, el `AGENTS.md` y `.claude/**` de la bóveda (punto 5). No se pidió, pero es el mismo razonamiento.
3. **Cómo se genera el resumen.** Con una llamada aparte de `claude -p` al cerrar la conversación:
   - lleva los turnos como dato y ninguna herramienta permitida;
   - devuelve JSON con los campos de `DatosDeConversacion`;
   - el servidor la valida y, si falla, no hay memoria y queda una línea en el log sin contenido.
   - **Coste:** una llamada más por conversación con el token de suscripción, sin coste en Railway. La latencia no se nota porque llega después de cerrar.
4. **Asimetría aceptada con local.** En casa, Giskard sigue escribiendo la memoria con el modelo, según el `CLAUDE.md` de la bóveda, y el lector la valida. Más adelante puede usar el mismo módulo a través de una pequeña CLI.

### Pregunta 3: cuándo se guarda la memoria

**Recomendación: C3 con el «no recuerdes esto» de C1.**

- **Por qué no las otras.**
  - **C2:** casi no cumple RF11 («recuerda lo hablado»).
  - **C1:** sin ver lo guardado, una nota con inyección acaba en la memoria y nadie se entera (RS9).
- **El «no recuerdes esto».**
  - **Por voz:** lo detecta el servidor con una coincidencia fija sobre la transcripción, no el modelo. Si el modelo lo ignorase, la memoria se guardaría.
  - **En la PWA:** también un botón.
- **Ventana de olvido antes de que la memoria salga del volumen.** La entrada se escribe al cerrar, pero el commit y el push se retrasan hasta que pasa la ventana: unos 10 minutos o la siguiente conversación.
  - **Olvidar dentro de la ventana:** el servidor borra el archivo y nunca entra en git.
  - **Olvidar después:** es un commit de borrado. La historia de `boveda-giskard` y los bundles de RS7 la conservan durante 30 días. Si era un secreto, hay que reescribir la historia, y eso lo hace la persona.
- **El botón «olvidar» cuenta como el «sí».** Es una acción concreta desde la sesión de la PWA (RS3) y el resumen lo genera el servidor.
- **Borrar una memoria ya fusionada no entra en la fusión automática**, porque no es un archivo añadido. Va con el «sí», y está bien que sea así.
- **Dónde se ve.** La PWA enseña «He recordado: …» con el botón «Olvidar» al cerrar, o al abrir la siguiente vez si el socket ya se había cerrado.

### Qué es una «conversación» en esta PWA

Hoy no existe. `servidor/web/src/conversacion/socket.ts` solo maneja turnos sueltos (`inicio`, `fin`, `texto`, `cancelar`) dentro de un WebSocket. Igualar conversación y socket no sirve en el móvil: al apagar la pantalla o cambiar de red el socket se cae y la conversación quedaría partida.

**Propuesta:**
- **Identificador.** Lo crea el servidor, un UUID por dispositivo. Es el campo `conversacion` que ya exige `entrada.ts`.
- **Continuidad.** Esa conversación se corresponde con una sesión de `claude -p --resume` en `/datos/claude`.
- **Cuándo termina:**
  - tras 10 minutos sin turnos (configurable);
  - con el botón «Nueva conversación»;
  - al cambiar de proyecto, para que el campo `proyecto` de la memoria no sea ambiguo;
  - al redesplegar. Para eso, el agente guarda en `/datos` las conversaciones abiertas y las cierra, con su memoria, al arrancar.
- **Quién la cierra.** El agente, que tiene los turnos, con su propio temporizador. Una ruta firmada nueva para el cierre explícito que pide la web.

### Propuesta para `progreso.md` (no lo he editado)

- **F2.6a.** Lectura y escritura en la bóveda, commit local en `giskard`, fetch y fusión en tiempo de ejecución, y prueba de los `deny`.
- **F2.6b.** Conversación con identificador y cierre, memoria por (b) y C3 con su ventana.
- **F2.7.** Sin cambios: no depende del transporte.
- **Nuevo paso tras A.** Push a `boveda-giskard` y el comando `traer-giskard`.
- **F3.1.** Absorbe el filtro de la fusión automática.

Gasto en Railway: ninguna opción recomendada cambia `costes.md`. Las únicas cifras nuevas son una llamada más al modelo por conversación, con suscripción, y unos KB de git.

---

## Respuesta de seguridad

### Hallazgos que afectan a las tres preguntas

1. **`managed-settings.json` permite `Edit` sobre todo `//datos/repos/boveda/**`.** Solo deniega `.git`. Eso incluye `CLAUDE.md` y `AGENTS.md` de la raíz de la bóveda, la carpeta `.obsidian/` y `03 Resources/Memoria/`. El `CLAUDE.md` de la bóveda lo carga como instrucciones cualquier Claude local, que sí tiene Bash. Una edición envenenada ahí que llegue a `boveda` es ejecución de órdenes en casa (RS5, RS9). Por eso importa tanto qué cruza hacia `boveda`.
2. **Con E1 la ruta escribible tiene que cambiar.** Hoy es `boveda`. Con E1 sería la copia de `boveda-giskard`. Además, si el agente lee de `boveda` y escribe en `boveda-giskard`, no ve su propia memoria hasta que se fusione.
3. **El agente y el servidor comparten uid.** Es un riesgo aceptado que `arquitectura.md` condiciona a separar uids antes de meter un token de escritura. Es precondición de E1 y no afecta a E3.
4. **El borrado en git no olvida nada.** El contenido sigue en el historial de `boveda-giskard`, en `boveda` y en los bundles de RS7. Esto pesa en la pregunta 3.
5. **Obsidian ejecuta código desde notas.** Con plugins como Dataview JS o Templater, una nota nueva en `00 Inbox/` puede ejecutar JS en el PC de la persona. Esto afecta a la lista blanca del auto-merge de E1.

### Pregunta 1

**E1: repo `boveda-giskard` y PAT solo ahí, con fusión manual y después automática acotada**

- **Cumple:** RS2 (no hay credencial que escriba en el repo bueno), RS4 (PAT de grano fino, un repo, caduca y se rota) y RS5 (lo que no son adiciones espera al «sí»).
- **Debilita:** RS6 y RS4, hasta que se separen los uids, porque el token queda en el entorno del servidor; RS9, por la fusión automática, que pasa contenido derivado de texto externo a `boveda` sin que nadie lo vea.
- **No rompe nada** si se cumplen las condiciones.
- **Peor abuso realista:** (a) una inyección desde un recorte web hace que el modelo cree una nota en `00 Inbox/` con código `dataviewjs` o Templater, o con instrucciones, y el auto-merge la mete en `boveda`, donde se ejecuta o se obedece en casa; (b) una entrada de memoria envenenada se auto-fusiona y vuelve como contexto en todas las sesiones; (c) si el PAT se filtra, el atacante escribe y lee en un repo que contiene una copia de toda la bóveda privada.
- **Condiciones:** separar uids antes del PAT; PAT de 90 días con alerta, solo `boveda-giskard`, sin `Workflows` ni `Administration`; cambiar la ruta de `Edit` y definir cómo lee el agente el estado fusionado; la pieza de auto-merge comprueba en el servidor que cada cambio sea una adición `A` en modo `100644`, sin enlaces ni submódulos, bajo `00 Inbox/` o `03 Resources/Memoria/` con la ruta normalizada (sin `..`, sin carpetas con punto, sin trucos de mayúsculas o Unicode), `.md`, con topes de tamaño, archivos por lote y lotes por día, sin bloques `dataviewjs`, `<%`, `<script` ni HTML activo, y en `Memoria/` que pase `interpretarEntrada` y el filtro de secretos; marcar las entradas de sesiones contaminadas para que no se fusionen solas; hasta F3.1, el comando manual muestra `--stat` y el diff y rechaza rutas fuera de la lista; RS7 en marcha.

**E2: escritura directa en `boveda`**

- **Rompe RS2.** La credencial escribe en el repo bueno, sin protección de ramas en el plan gratuito.
- **Debilita RS4** (token amplio sobre el repo más valioso) y **RS5** (nada separa al agente de `master`).
- **Peor abuso:** el PAT permite `git push --force` o borrar `master`, o escribir en `master` un `CLAUDE.md` envenenado que se baja el Giskard local con Bash. Las copias de RS7 permiten restaurar el historial, pero no impiden que el PC ejecute lo envenenado.
- **Veredicto:** descartarla. Solo sería aceptable con una prueba de que un ruleset bloquea al PAT, y eso exige Pro.

**E3: bundle por la tailnet**

- **Cumple mejor que ninguna:** RS2 y RS4 (cero credencial de escritura en el contenedor), RS6 (sin puertos nuevos expuestos) y RS7 (encaja con los bundles diarios del PC).
- **Debilita:** RS3 y RS6 por el endpoint nuevo en la web; la disponibilidad (si el PC no está en la tailnet, los commits se acumulan solo en el volumen y un fallo del volumen pierde la memoria sin fusionar); la inmediatez de la memoria entre dispositivos.
- **Peor abuso:** un fallo de autenticación en el endpoint exfiltra historial completo; un bundle malicioso procesado en el PC (hay que tratarlo como entrada no confiable); el envenenamiento del contenido es igual que en E1, pero con revisión humana obligatoria.
- **Condiciones:** endpoint solo `GET` autenticado con RS3; commit base en la ruta, no en la consulta; topes de tamaño, frecuencia y commits, con registro (RS8); en el PC, `git bundle verify`, fetch a `refs/giskard/*` y la misma lista de rutas antes de fusionar; plan para cuando el volumen falle con commits sin extraer.

**Recomendación:** el orden de seguridad es E3, E1 y muy por detrás E2. Mantener E1 con las condiciones anteriores como bloqueo de F2.6; si la separación de uids o la lista blanca no están listas, la fase intermedia debe ser E3 o la fusión manual sin auto-merge. El auto-merge debe empezar solo para `03 Resources/Memoria/`, que tiene validador; `00 Inbox/` con revisión humana hasta que exista el filtro de contenido activo. Descartar E2.

### Pregunta 2

**(a)** debilita RS4 (el secreto entra en git antes de que el lector lo descarte), RS9 (el modelo escribe libremente en una carpeta que alimenta contexto futuro) y RS5 (`Edit` permite sobrescribir y desactiva la garantía de `wx` de `almacen.ts`). Peor abuso: una inyección reescribe entradas antiguas, borra decisiones o planta una entrada válida con órdenes. Inaceptable con auto-merge.

**(b)** cumple RS4 (filtro antes de escribir), RS5 (el modelo no tiene herramienta de escritura sobre la memoria) y RS9 (campos fijos, límites, nombre del servidor, sin sobrescribir). No elimina que el contenido derive del modelo; es el riesgo aceptado en `arquitectura.md`. Peor abuso residual: un resumen con una orden camuflada como «Decisión: …» en una sesión que leyó un recorte web. Condiciones: probar que el `deny` sobre `Memoria/**` gana al `allow` sobre `boveda/**` con `Edit`, `Write`, `MultiEdit` y variantes de ruta, con la prueba escrita; quitar URLs, enlaces e imágenes markdown de los campos y mostrarlos como texto plano; un campo `origen` que registre si la sesión leyó contenido externo; mantener los topes de `entrada.ts` y que el contexto siga entrando como dato del usuario.

**Recomendación:** (b), sin dudas; el `deny` sobre `Memoria/**` es obligatorio.

### Pregunta 3

**C1** debilita RS9 (cada sesión que leyó contenido externo puede dejar una entrada sin que la persona lo sepa) y RS11 (lo sensible entra por omisión y no hay forma de borrarlo del historial). Con el auto-merge de E1 no hay ningún paso humano. Es el peor de los tres.

**C2** cumple RS9 (lo guardado nace de una orden de la persona) y RS11 (menos sensible por omisión), y debilita la utilidad de RF11. Peor abuso: que el modelo diga «recuerda esto» bajo inyección; se evita si el servidor solo guarda cuando el disparador viene del turno del usuario.

**C3** cumple RS8 (registro visible) y RS9 (se puede detectar el envenenamiento). Debilita RS11 («olvidar» no borra de git ni de RS7 y no debe presentarse como borrado real) y RS3/RS5 (es una escritura nueva en el servidor). Peor abuso: XSS o exfiltración si la PWA renderiza la memoria como markdown o HTML; borrado por CSRF; con E1, borrar no es una adición y «olvidar» no tendría efecto en `boveda`. Condiciones: «olvidar» como tombstone (un archivo nuevo que el lector respeta); identificador validado con la expresión de `entrada.ts`; sesión autenticada y protección CSRF; memoria como texto plano y con CSP; marca de sesión contaminada que impide la fusión automática; topes diarios con alerta (RS8); excluir temas sensibles del guardado automático.

**Recomendación:** empezar con C2 y pasar a C3 cuando existan el panel, el tombstone y la marca de sesión contaminada. Descartar C1.

### Resumen de seguridad

| Pregunta | Recomendación | Bloqueos antes de F2.6 |
| --- | --- | --- |
| 1 | E1 con condiciones. E3 como alternativa o fase intermedia. Descartar E2. | Separar uids. Cambiar la ruta de `Edit`. Lista blanca estricta en el servidor. Auto-merge solo en `Memoria/` al principio. |
| 2 | (b) | `deny` de `Edit`/`Write` sobre `Memoria/**`, con prueba de que gana al `allow`. |
| 3 | C2 ahora y C3 después. Descartar C1. | Panel como texto plano, tombstone, marca de sesión contaminada y topes diarios. |

Si se decide E1 con auto-merge de `Memoria/` y a la vez C3, la pieza de RS2 tiene que existir y validar entradas. Si no, el único control humano de la memoria sería el panel de la PWA, que no es una puerta de fusión.

---

## Respuesta del abogado del diablo

### El fallo común: en cuanto Giskard escriba, Railway deja de recibir la bóveda de casa

Al arrancar, `sincronizar-repositorios.sh` se niega a actualizar en cuatro casos: hay archivos sin commit («cambios locales; no se actualiza»); el commit local va por delante y GitHub ha avanzado («la historia ha divergido»); se añade otro remoto (`remote.giskard.*`), porque `configuracion_permitida` solo acepta `remote.origin.*`; y solo hace `merge --ff-only`, así que si la persona fusiona en casa aplastando commits o con rebase, la copia de Railway diverge para siempre.

En el uso diario: dicta una nota desde el móvil, en casa toca otra nota en Obsidian y hace push, Railway se reinicia y se queda con la bóveda vieja, sin error visible. **F2.6 necesita una regla de sincronización** (rebasar los commits de Giskard, que solo añaden archivos, sobre lo que llegue de GitHub) **elijan lo que elijan**.

### Pregunta 1: la favorita es E1

1. **Mete un token de escritura en el contenedor del agente.** La decisión del 2026-12-06 dice que separar uids «es obligatorio antes de que entre un token de escritura en el contenedor del agente». Separar uids es la parte difícil que se aplazó: git con dos dueños, quién crea el socket, supervisión sin root.
2. **Choca con una decisión ya tomada.** La de permisos dice que git «lo ejecuta el servidor tras el sí por voz». Un commit y un push automáticos tras cada nota la contradicen: o un «sí» por nota, absurdo por la calle, o hay que cambiar la decisión.
3. **Fusionar más adelante sin preguntar decide algo pendiente** (dónde vive la pieza de RS2) y es el camino de una inyección (RS9): lo que entra en `00 Inbox/` y en la memoria lo lee después Claude Code en local, con Bash y sin `ask`. Que sean solo archivos nuevos no limita lo que dicen.
4. **El comando en casa no se va a ejecutar a diario.** `boveda-giskard` acumulará trabajo y divergencias, y las copias de RS7 aún no lo incluyen.

**E2 incumple RS2 al pie de la letra.** Descartada. **E3 no mete ningún token**, gran ventaja, pero las notas viven solo en un volumen sin copias hasta que el PC las traiga, y el endpoint añade código a la web, que es el código que Giskard modifica.

**Alternativa, «E1 con la web»:** el agente hace commit en el volumen sin token; tras cada turno con escritura, la web pide al agente un `git bundle` incremental por `railway.internal`, con la firma Ed25519, y lo sube a `boveda-giskard` con un PAT que solo tiene ella. El PC trae los cambios cuando se encienda. Sin token en el agente y sin esperar a separar uids. No se fusiona nada sin preguntar hasta F3.1.

### Pregunta 2: la favorita es (b)

1. **El contenido lo sigue decidiendo el modelo.** El servidor garantiza formato, filtro y no sobrescribir, pero no que lo guardado sea cierto ni libre de inyección.
2. **El argumento de RS4 protege poco.** El modelo sigue con Write en toda la bóveda: un secreto dictado acaba igual en `00 Inbox/` y en git.
3. **Rompe RF1.** En local, Giskard escribe la memoria con Write; habría dos escritores con reglas distintas.
4. **Coste oculto:** una segunda llamada a `claude` por conversación (latencia y cuota) o un bloque estructurado que extraer y quitar antes de la voz.
5. **Sin probar** que un `deny` con el espacio de `03 Resources/Memoria/**` funcione en `managed-settings.json`.

**Alternativa:** el servidor arma la entrada con la transcripción que ya tiene (lo dicho y la respuesta, recortado con `construirEntrada`), sin llamada extra.

### Pregunta 3: la favorita es C3

1. **«Olvidar» no se puede cumplir:** el rastro queda en git y en RS7 durante 30 días; olvidar de verdad exige reescribir la historia. Además, borrar pide un «sí» (RS5).
2. **«Después de cada conversación» no está definido** en una PWA de voz: el móvil se bloquea, el socket se corta o Railway se reinicia. Memorias perdidas, duplicadas o un temporizador más.
3. **Mete ruido:** «pon un temporizador» acabaría guardado y desplazaría lo útil, con presupuesto pequeño y sin índice.
4. **Más trabajo de git:** un commit y una subida por conversación.
5. **C1 tiene los mismos fallos**, y además depende de acordarse de decir «no recuerdes esto».

**Alternativa:** C2 en la fase 2; lo automático, cuando el uso real muestre qué vale la pena recordar.

### ¿Hace falta escribir memoria para F2.6 y F2.7?

**No.** F2.7 es «hablar, guardar en el inbox y recibir la respuesta hablada»; RF11 no aparece. Escribir memoria añade las preguntas 2 y 3, reglas `deny`, el paso del resumen y más commits, sin aportar a la prueba. Leer memoria sí se puede conectar ya, pero tampoco hace falta.

**Propuesta:** F2.6 se limita a la escritura en el inbox, resuelve la sincronización al arrancar y adopta «E1 con la web», o E3 si se acepta el riesgo del volumen durante la prueba. Las preguntas 2 y 3, en un paso propio tras F2.7.
