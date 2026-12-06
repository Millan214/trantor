# Separar el servidor interno de `claude` (F1.13)

Fecha: 2026-12-06. Afecta a RS2, RS4, RS5, RS6 y RS9. Consejo: `architect`, `security-reviewer` y un abogado del diablo (`general-purpose`), cada uno sin ver las respuestas de los otros.

## Pregunta

¿Cómo evitamos que `claude`, lanzado como `claude -p` por el servidor interno con el uid `agente`, lea `SECRETO_AGENTE` antes de F2.6?

`SECRETO_AGENTE` es con lo que el servicio web autentica sus llamadas al servidor interno. Hoy el servidor corre como `agente` y tiene el secreto en el entorno. Si `claude` corre con el mismo uid, puede leerlo en `/proc/<pid>/environ` o en `/proc/<pid>/mem`, y la herramienta Read no está en el sandbox. La decisión de permisos del 2026-12-06 exige separarlos antes de F2.6; aquí solo queda abierto cómo.

## Opciones

- **A. Dos uids sin privilegios.** Root arranca dos procesos y deja de existir:
  - el servidor, como un uid nuevo `servidor`, con `SECRETO_AGENTE` y sin la credencial de Claude;
  - un lanzador, como `agente`, con la credencial de Claude, que arranca `claude` cuando el servidor se lo pide por un socket Unix.
- **B. Mismo uid, con el secreto fuera del entorno.** Se pasa por un descriptor y `claude` se lanza con un entorno mínimo.
- **C. Un servicio de Railway aparte para `claude`.**
- **D. Aceptarlo ahora** con el `deny` de `/proc` y revisarlo en F3.4.
- **E. Firma asimétrica en lugar de secreto compartido.** La propuso el abogado del diablo. El servicio web firma cada petición con una clave privada Ed25519 que incluye la hora, un nonce, el método, la ruta y el hash del cuerpo. El servidor interno solo guarda la clave pública, así que dentro del contenedor del agente no queda nada que robar para hacerse pasar por la web.

## Acuerdos

- **D tal cual no basta.** Lo único que separa a `claude` del secreto es una regla de Claude Code. Nadie ha comprobado si esa regla aguanta un enlace simbólico de la bóveda hacia `/proc`, ni a Grep y Glob. Con Bash (F3.4) desaparece del todo.
- **B no es una frontera.**
  - `delete process.env` no limpia `/proc/<pid>/environ`.
  - `/proc/<pid>/mem` depende de `ptrace_scope` o de `PR_SET_DUMPABLE`, y ninguno de los dos está comprobado en Railway (Node no expone `prctl`).
  - En F3.4 habría que hacer A igualmente.
  - Lo aprovechable de B se adopta en cualquier caso: lanzar `claude` con un entorno mínimo.
- **C no resuelve nada.**
  - El volumen va a un solo servicio, así que la bóveda se iría con `claude`.
  - El runner necesitaría su propio secreto, y habría que separar uids dentro de él.
  - Sube el gasto (RS8) y obliga a migrar el volumen.
- **`CLAUDE_CODE_OAUTH_TOKEN` no sale del uid de `claude` con ninguna opción**, porque `claude` lo necesita. Sigue protegido solo por los `deny` de `/proc` y `/datos/claude`.
- **Ningún token de escritura** (el de `boveda-giskard` y los de F3) puede estar en el uid de `claude`.
- **Faltan dos cosas en los ajustes gestionados:**
  - un `deny` explícito de Edit y Write sobre `/proc`, que hoy solo se deniega porque `dontAsk` deniega lo que no está permitido;
  - una prueba de que un enlace simbólico de la bóveda hacia `/proc` no se puede leer con Read.

## Desacuerdos

- **El arquitecto y seguridad defienden A.**
  - Es la única barrera del núcleo que sigue valiendo con Bash o con un sandbox débil.
  - Prepara el sitio para el token de escritura, que llevaría `servidor` o un tercer uid `publicador`.
  - Separa en los dos sentidos.
  - Cuesta unos 18 MB de RAM y menos de 0,20 USD al mes.
- **El abogado del diablo defiende E más D.**
  - `SECRETO_AGENTE` vale casi nada para un atacante: `claude` no tiene red, y el «sí» entra por la PWA.
  - A pone la defensa más cara en el secreto menos valioso.
  - A trae problemas sin resolver:
    - un socket que el propio `agente` controla;
    - supervisar dos procesos sin dejar root esperando;
    - git con dos dueños en la bóveda (`safe.directory`, grupo y umask, y el `chown` del arranque);
    - en F3 vive en código que Giskard reescribe.
  - E elimina el objetivo con unas 30 líneas de `node:crypto`, sin depender del uid.
- **El punto de choque es la bóveda.** Para A hay que decidir antes quién es dueño de qué en `/datos/repos/boveda`. Eso está ligado a la decisión pendiente «Cómo escribe el agente en la bóveda». Seguridad y el arquitecto lo ven resoluble. El abogado del diablo lo ve como la parte que más se rompe.

## Recomendación (de Claude, no del consejo)

E ahora, como cierre de F1.13, y A como condición previa a dos cosas:
- que entre un token de escritura en el contenedor del agente;
- que `claude` tenga Bash.

Las dos se deciden junto con «Cómo escribe el agente en la bóveda».

1. **E en F1.13.** El servidor interno verifica firmas Ed25519 con la clave pública del servicio web (`CLAVE_PUBLICA_WEB`, que no es secreta).
   - La firma incluye la hora con una ventana corta, un nonce que el servidor recuerda durante esa ventana, el método, la ruta y el hash del cuerpo.
   - La clave privada vive solo en el servicio web (F2.2). Se quita `SECRETO_AGENTE`.
   - Así lo que `claude` pueda leer del servidor deja de servir para hacerse pasar por la web, con el uid que sea.
2. **Lo bueno de B y del consejo, también en F1.13:**
   - `claude` se lanza con un entorno en lista blanca;
   - `deny` explícito de Edit y Write sobre `/proc/**` y `/sys/**`;
   - una prueba del enlace simbólico hacia `/proc`.
3. **A, cuando de verdad proteja algo,** que es un token de escritura o Bash. Entonces hay que resolver antes:
   - quién crea el socket y con qué dueño;
   - la supervisión con fallo rápido y sin root;
   - los dueños en la bóveda;
   - una prueba en Railway de que `agente` no lee el `environ` ni el `mem` de `servidor`.

   Hasta entonces, «antes de F2.6» se cumple con E si F2.6 no mete ningún token de escritura en el contenedor del agente. Si lo mete, A pasa a ser obligatoria antes de F2.6.

Por qué: E quita el valor del secreto, que es la amenaza real de F1.13, a coste casi cero y sin tocar la bóveda. A merece la pena, pero su parte difícil depende de una decisión que aún no está tomada, y hacerla ahora a ciegas sería rehacerla después.

## Preguntas para la persona

1. ¿E ahora y A cuando llegue un token de escritura o Bash? ¿O prefieres A ya, como pide la decisión del 2026-12-06?
2. Con E, la decisión de permisos del 2026-12-06 cambia de «antes de F2.6 se separa el uid» a «antes de un token de escritura o de Bash». ¿Te parece bien?
3. ¿Decidimos ya «Cómo escribe el agente en la bóveda», que es lo que fija si F2.6 necesita A?

---

## Respuesta completa del arquitecto

Partimos de esto. Hoy el entrypoint quita `GITHUB_TOKEN_LECTURA` después de sincronizar, pero el proceso Node se queda con `SECRETO_AGENTE` y con `CLAUDE_CODE_OAUTH_TOKEN`. Además, la decisión de permisos del 2026-12-06 dice que «antes de F2.6 se separa el uid», y la pendiente dice que «solo queda abierto cómo». Por eso D supone reabrir una decisión ya tomada, no elegir entre opciones.

Mientras `claude` no tenga Bash ni WebFetch, no puede usar el secreto, pero sí puede sacarlo. Puede escribirlo en una nota de la bóveda, que se sube a GitHub, o decirlo en la respuesta, que acaba en los registros y en la PWA. Con Bash (F3.4) ya podría llamar directamente a `railway.internal:8090`. El riesgo crece cuando llegan las aprobaciones de RS5. Si el servidor acepta del servicio web un «sí» autenticado solo con `SECRETO_AGENTE`, quien tenga el secreto puede aprobar.

### A. Dos uids sin privilegios

**Cómo encaja**
- Es la única opción que sigue valiendo en F3.4. Entre uids distintos, `/proc/<pid>/environ` y `/proc/<pid>/mem` quedan cerrados por los permisos normales del núcleo y por ptrace, aunque haya Bash o un sandbox débil.
- Cumple otra condición pendiente: la decisión de GitHub pide sacar el token de escritura (`boveda-giskard`) del entorno de `agente` «en cuanto el diseño lo permita». Con A, ese token lo lleva `servidor`.
- Separa en los dos sentidos: `servidor` deja de tener la credencial de Claude.
- PWA, Tauri y reloj no cambian, porque solo hablan con el servicio web. La pieza de RS2 tampoco: A no condiciona dónde vive.
- En F3, el lanzador y el entrypoint pasan a ser piezas que vigilan a Giskard. Hay que añadirlos a la lista de RS1 y a `CODEOWNERS`. `despliegue/**` y `servidor/agente/**` ya están en `ask`.

**El punto difícil es la bóveda.** El servidor tiene que hacer git, borrar y archivar tras el «sí», y quizá escribir la memoria si se elige la opción (b). Por eso necesita escribir en `/datos/repos/boveda`, igual que `claude`. Hay que decidir:
- un grupo compartido, con setgid en las carpetas y `umask 0002` en los dos procesos;
- `safe.directory` en `/etc/gitconfig`, porque si no git se niega con «dubious ownership»;
- rehacer el `find /datos ! -user agente -exec chown`, que hoy pasaría todo a `agente` en cada arranque.

Una variante más limpia: el `.git` (con `--git-dir`) de `servidor` y el árbol de trabajo de `agente`. Esto es lo más difícil de deshacer de A. El resto vive en la imagen y se revierte con un despliegue.

**Coste:** un segundo proceso Node en reposo, unos 18 MB según `costes.md`, menos de 0,20 USD al mes. El lanzador puede ser otro módulo de `/opt/agente`.

**Complejidad:** media, con un protocolo pequeño entre los dos procesos y supervisión.

### B. Mismo uid, secreto fuera del entorno

- `delete process.env.X` no borra el valor de `/proc/<pid>/environ`, que lee la zona original de la pila. El secreto no debe entrar nunca en el entorno de Node.
- Pasarlo por un heredoc no es seguro: según el shell, puede acabar en un archivo temporal.
- `/proc/<pid>/mem` sigue siendo del mismo uid. Que no se pueda leer depende de Yama (`ptrace_scope ≥ 1`; `claude` es hijo del servidor y no puede trazar a su padre) o de `PR_SET_DUMPABLE=0`, que Node no ofrece sin un módulo nativo. Ninguna de las dos cosas está comprobada en Railway.
- El token de escritura de GitHub seguiría junto a `claude`.
- En F3.4 deja de servir y hay que hacer A de todos modos. Es trabajo que se tira.

### C. Servicio de Railway aparte

- Los volúmenes de Railway van a un solo servicio (está en la documentación, hay que confirmarlo). La bóveda tendría que ir con `claude` al servicio runner, y entonces el runner necesita su propio secreto y su propio git tras el «sí». El problema se mueve de sitio: dentro del runner habría que separar uids igualmente.
- Serían tres servicios (web, agente y runner). Eso dispara la revisión de Infrastructure as Code que prevé la decisión de configuración. También añade una variable más en Railway y un despliegue más.
- Coste: de 0,2 a 1 USD al mes en reposo más el volumen. Pesa algo con Hobby, que trae solo 5 USD de uso incluidos.
- Lo más difícil de deshacer: migrar el volumen entre servicios.

### D. Aceptarlo hasta F3.4

- Es lo más barato y se deshace fácil.
- Todo depende de que el `deny` de `Read(//proc/**)` funcione:
  - con enlaces simbólicos que lleguen a la bóveda por un clon (RS9);
  - con Grep y Glob, que usan ripgrep.

  Nada de esto está comprobado. F2.6 lo probaría justo cuando la bóveda ya tenga contenido real.
- Contradice la decisión tomada. Si se elige, hay que hacerlo por `/decidir`.

### Supuestos sin comprobar

1. **tini** solo vigila a un hijo. Reenvía señales a ese hijo, o a su grupo con `-g`. No se entera si muere el otro proceso. Además, si tini corre como `servidor`, no puede mandar señales a procesos de `agente`: hacen falta otro uid igual o `CAP_KILL`.
2. **gosu** debería cargar los grupos adicionales de `/etc/group`. Hay que comprobarlo con `id` dentro del contenedor.
3. **El socket.** Node no ofrece `SO_PEERCRED`, así que la única barrera es el modo de la carpeta y del socket. Hay que comprobar que `servidor` puede hacer `connect` (necesita escritura en el socket) y que nadie más llega. `agente` siempre llegará al socket de su propio lanzador. Hoy no importa, pero con Bash `claude` podría lanzar otro `claude`.
4. **Cómo aísla Railway** (runc, gVisor u otro), y con qué `hidepid` y `ptrace_scope`.
5. **Otras variables del entorno.** Railway inyecta `RAILWAY_*`, y cualquier variable que alguien añada llega a los dos procesos. Hoy el entrypoint funciona con lista negra. Para A conviene una lista blanca por proceso (`env -i` con lo justo).
6. **Los archivos que crean Edit y Write**: si respetan el `umask` del lanzador y qué modo dejan.

### Mi preferencia: A, con estas condiciones

1. **Arranque.**
   - Root prepara el volumen y lanza en segundo plano `gosu agente lanzador`, con una lista blanca que solo incluye la credencial de Claude.
   - Después hace `exec gosu servidor tini -- node …`, con `SECRETO_AGENTE` y nunca la credencial de Claude.
   - No queda ningún proceso root.
   - La supervisión funciona fallando rápido: si se cae el socket, el servidor sale; si se cierra la conexión con el servidor, el lanzador sale. Railway reinicia con «On Failure».
2. **Socket.** Va en `/run/lanzador`, con la carpeta en `0750 agente:servidor` y el socket en `0660`.
   - El lanzador tiene un protocolo cerrado: el prompt por stdin, un id de sesión, `cwd` y argumentos fijos, nada de opciones de permisos ni secretos en argv, y su propio tope de instancias.
3. **Bóveda.** Antes de programar nada, decidir quién es dueño de qué: el grupo compartido o la variante con `--git-dir`. Así se puede contestar a la vez la pendiente «Cómo escribe el agente».
4. **Prueba en `prueba-contenedor.sh` y en Railway.** Como `agente`:
   - leer `environ` y `mem` del servidor falla;
   - no hay ningún proceso con uid 0;
   - `claude` no tiene `SECRETO_AGENTE` ni el token de GitHub.
5. **Lo bueno de B se adopta igualmente:** entorno mínimo para `claude`, y el `deny` de `/proc` se mantiene como una barrera más.
6. **Arquitectura.** La tabla del servicio en `arquitectura.md` y la línea 39 de ese archivo («exec gosu agente tini») se actualizan.

## Respuesta completa de seguridad

No decido. Evalúo cada opción contra RS1–RS12. Solo he leído los archivos, no he ejecutado nada en Railway.

### Qué hace `claude` con el secreto si lo consigue
- Hoy no tiene red ni Bash, así que no puede llamar al servidor con él. La amenaza real es **exfiltrarlo escribiéndolo en la bóveda**. La bóveda se sube a GitHub, y eso rompe RS4 (secretos en el historial de git) de forma irreversible. Habría que rotarlo y reescribir el historial.
- El atacante realista es una inyección de contenido externo (RS9), no un `claude` malicioso.
- Con el secreto en la bóveda, cualquiera con acceso al repositorio o a `railway.internal` podría suplantar a la web. Podría pedirle al servidor acciones que exigen el «sí» por voz (RS5) o acceso a la memoria (RF11).
- En F3.4, con Bash, el secreto se vuelve usable directamente. `claude` podría llamar a `127.0.0.1:8090` o a la red interna haciéndose pasar por la web, que es un salto de privilegio.
- Hay una vía de evasión que conviene probar. `claude` puede escribir en la bóveda, así que puede crear un symlink a `/proc/<pid>/environ`. Después podría intentar leerlo con Read, y el `deny` de `/proc/**` solo se aplica si Claude Code resuelve la ruta antes de comprobarla. No lo he comprobado.

### Opción A: dos uids sin privilegios
- **RS6**: la refuerza. El servidor y `claude` quedan sin root y con uids distintos.
- **RS4**: el secreto del servidor y las credenciales de Claude quedan separados.
- **RS9**: acota el daño de una inyección.
- **RS2**: se cumple si no hay setuid ni capacidades. El Dockerfile ya quita los bits setuid.
- **Qué cierra**: `/proc/<pid>/environ` y `/proc/<pid>/mem` de otro uid exigen `CAP_SYS_PTRACE`. El kernel lo niega aunque el `deny` de Read fallara o se evadiera con un symlink. Es una barrera del kernel y no depende de una regla de Claude Code.
- **Secretos en el uid de `claude`**:
  - `CLAUDE_CODE_OAUTH_TOKEN` sigue en `claude`, porque lo necesita. Solo lo protege el `deny` de `/proc` y de `/datos/claude`. No es un riesgo nuevo, pero es el residual de A.
  - `GITHUB_TOKEN_LECTURA` ya se borra tras el arranque y no llega al entorno del servidor ni de `claude`.
  - Los tokens de escritura futuros **no** deben ir en el uid de `claude`.
- **Puntos a vigilar**:
  - El lanzador debe fijar `cwd`, argumentos y entorno. No debe aceptar flags del servidor ni rutas arbitrarias. Si no, el servidor comprometido controla `claude`.
  - El socket debe ir con modo 0660 y grupo `servidor`, en un directorio que `claude` no pueda recorrer.
  - La bóveda tiene que ser legible por `servidor` y escribible por `agente`. Hay que cuidar permisos y propietarios en `/datos`. El `chown -R agente` actual del entrypoint pisaría eso.
  - El lanzador no debe heredar `SECRETO_AGENTE` en su entorno. Hay que arrancar cada proceso con `env -u`.

### Opción B: mismo uid, secreto fuera del entorno
- **RS4**: cumple a medias. Quita el secreto del entorno, pero sigue en la memoria de un proceso del mismo uid.
- **RS6**: no cumple en el fondo. Sigue sin separación de privilegios entre el servidor y `claude`.
- **Debilidades**:
  - En Node, `delete process.env.X` **no limpia** la zona original de `/proc/pid/environ`. Habría que hacer `exec` con un entorno limpio, y eso sería otra pieza.
  - `ptrace_scope=1` solo restringe `PTRACE_MODE_ATTACH` (el acceso a `mem`). La lectura de `environ` y `fd` es `MODE_READ` y no lo afecta. Que Railway lo aplique no está comprobado, y puede ser gVisor u otro runtime.
  - Todo depende de un único `deny` de Read, sin defensa en profundidad.
- No cierra la amenaza: la deja en manos de una regla de software. Los tokens comparten uid igual que hoy.

### Opción C: servicio aparte para `claude`
- **RS6**: bien por separación de servicios, pero añade un puerto interno nuevo (revisar «no hay puertos expuestos sin necesidad»).
- **RS8 y costes**: sube el gasto (RAM y un servicio más), y hay que preguntarlo antes.
- **Problema de fondo**: el runner también necesitaría un secreto para autenticar al servidor, y `claude` correría con el mismo uid que ese proceso. Es el mismo problema desplazado, salvo que se divida por uids dentro del runner, que es A.
- **Volumen**: el volumen `/datos` y la bóveda viven en un solo servicio. Mover `claude` fuera obliga a replicar o rediseñar la bóveda (RF1, RS7). Es un cambio de arquitectura, no un arreglo de F1.13.
- Es la más cara y no es la que resuelve el problema.

### Opción D: aceptarlo ahora
- Incumple RS6 y RS9 en la práctica, y contradice la decisión ya tomada: «antes de F2.6 se separa el uid (F1.13)».
- Aplazarlo a F3.4 no sirve. F2.6 ya abre la vía de lectura y exfiltración. En F3.4 se añade Bash, que además hace usable el secreto.
- Descartada, salvo como estado transitorio hasta F2.6, que es lo que es hoy.

### Qué pasa en F3.4, con Bash en sandbox
- **Con A**: el sandbox (bubblewrap o seccomp) puede no funcionar en Railway, porque faltan user namespaces sin privilegios. Entonces Bash corre sin aislar, como `agente`. La separación de uids pasa a ser la **única** barrera real entre Bash y el secreto del servidor. Por eso no se debe aceptar el modo débil del sandbox antes de tenerla, como ya dice `decisions.md`.
- **Con B, C o D**: Bash puede leer el secreto o el token con comandos triviales (`cat /proc/*/environ`, etc.), y el `deny` de Read no les afecta.
- **Tokens de escritura de F3.4** (rama de RF6, RS2): no pueden estar en el uid de `claude`.
  - Con A, deben estar en `servidor` o, mejor, en un tercer uid `publicador` que haga el push. Así `claude` produce el commit y otro proceso lo sube.
  - Esa pieza debe subir solo a ramas `feature/*`, nunca a `master` (RS2).
  - Hay que prever esta separación ahora al diseñar el socket y los uids.
- **Con Bash también aparece** la red: sin red de salida, `claude` aún alcanza `localhost:8090`. Sin el secreto recibe 401, que es el efecto buscado.

### Preferencia: A
Condiciones mínimas:
1. Tres uids como máximo (`agente`, `servidor`, y reservar `publicador` para F3.4). No hay setuid ni capacidades. Tras el arranque, ningún proceso corre como root (RS6). `gosu` o `setpriv` hacen la bajada de privilegios.
2. Cada proceso arranca con `env -u` de lo que no necesita. `servidor` no recibe `CLAUDE_CODE_OAUTH_TOKEN` ni `ANTHROPIC_API_KEY`. `agente` no recibe `SECRETO_AGENTE`.
3. El socket Unix va en un directorio solo accesible por `servidor` y el lanzador (0660, grupo `servidor`). El lanzador valida la petición: cwd fijo, argumentos fijos, prompt solo por stdin, entorno en lista blanca.
4. Se mantienen los `deny` de `/proc`, `/sys`, `/etc`, `/run` y `/datos/claude`. Son la segunda capa, porque `CLAUDE_CODE_OAUTH_TOKEN` sigue en el uid de `claude`.
5. Pruebas en `despliegue/agente/tests/prueba-contenedor.sh`:
   - como `agente`, `cat /proc/<pid servidor>/environ` falla;
   - el socket no es accesible desde `agente`;
   - el entorno de `claude` no contiene `SECRETO_AGENTE`;
   - un symlink en la bóveda hacia `/proc` no se lee con Read.
6. Permisos de `/datos`: la bóveda escribible por `agente` y legible por `servidor`. `servidor` no puede escribir en `/datos/claude`. Hay que corregir el `chown` ciego del entrypoint.
7. Verificar en Railway que el contenedor no concede `CAP_SYS_PTRACE` ni `CAP_DAC_READ_SEARCH`, y que el aislamiento de uids se comporta como en Docker local.
8. Apuntar los uids y el cambio en la tabla de `arquitectura.md` y en `decisions.md`, y no activar Bash antes de que A esté probado en Railway.

## Respuesta completa del abogado del diablo

La favorita es A (dos uids).

### 1. Contra A

**Supuestos ocultos**
- **El socket «solo para `servidor`» no existe tal como se describe.** Si el lanzador corre como `agente` y crea el socket, `agente` es su dueño y puede hacerle `chmod` y conectarse. `claude` (o Bash en F3.4) podría lanzar más `claude` y saltarse el tope de instancias y turnos (RS8). Para evitarlo, el socket lo tendría que crear root con un grupo, o el lanzador tendría que comprobar `SO_PEERCRED`, que Node no da de serie.
- **A rompe la frase de `arquitectura.md:39`: «no queda ningún proceso root».** `exec` solo sirve para un proceso. Hay dos salidas:
  - root se queda esperando a los dos hijos;
  - uno arranca en segundo plano sin supervisión y el otro hace `exec`.

  Con la segunda, si muere el lanzador, el servidor sigue respondiendo 204 en `/salud` y Railway no reinicia nada («On Failure» solo actúa si muere el proceso 1). Es un fallo silencioso.
- **Git y dos uids chocan.** En F2.6, el servidor hará git y escribirá la memoria si se elige la opción (b) de la memoria, y `claude` editará la bóveda. Dos uids escribiendo en el mismo árbol traen tres problemas:
  - git ≥ 2.35.2 se niega a trabajar en un repositorio de otro dueño («dubious ownership») salvo con `safe.directory`;
  - hay que decidir grupo, umask y setgid en `/datos/repos/boveda` y en `.git/objects`;
  - el `find … ! -user agente -exec chown` de `entrypoint.sh` pisaría en cada arranque la propiedad de lo que escriba `servidor`.

  Nada de esto está en la opción.

**Complejidad**
- Un protocolo nuevo de procesos por IPC: stdin del prompt, stream-json de vuelta, cancelación, tiempo máximo, matar el grupo de procesos, códigos de salida y relevo de stderr. Es lo que hoy hace `spawn` en una línea, repartido entre dos programas.
- Las pruebas de dos uids no caben en `npm test` del build. Hace falta Docker local o Railway.

**F3 y RF6**
- El lanzador, `entrypoint.sh` y el `Dockerfile` viven en `despliegue/**` y `servidor/agente/**`, que Giskard modificará. Un cambio pequeño («simplifico el arranque, un solo uid») deshace A, y solo lo frena tu revisión del «sí» de RF7.
- La frontera no está en la pieza de RS2, sino en código que el vigilado reescribe. Es el mismo argumento con el que la decisión del 2026-12-06 rechazó los hooks.
- En F3.4, con Bash como `agente`, `claude` controla el lanzador con ptrace o reemplazando su código. A solo protege al servidor.

### 2. ¿Está bien planteado el problema?

**Qué vale `SECRETO_AGENTE` para un atacante.** Hoy, `GET /salud`. En F2.6, pedir lanzamientos y acciones. Para usarlo hay que estar dentro de `railway.internal`.
- `claude` no tiene red.
- Quien ya está en el servicio web tiene el secreto como referencia a la variable.
- Los canales de salida de `claude` (la respuesta a la PWA, las notas de la bóveda) llevan el secreto a donde no sirve.

Valor real: casi nulo hasta F3.4. Entonces, con Bash, `claude` hace `curl localhost:8090`. Pero si el «sí» entra solo por la sesión de la PWA (decisión del 2026-12-06: «nada que `claude` pueda leer sirve para aprobar»), con el secreto solo se piden cosas, no se aprueban. El riesgo de verdad es que la aprobación dependa de `SECRETO_AGENTE`. Eso se arregla en el protocolo, no con uids.

**El secreto más valioso, sin remedio.** `CLAUDE_CODE_OAUTH_TOKEN` está en el propio entorno de `claude` (`/proc/self/environ`):
- vale dinero fuera del contenedor y sale por los mismos canales;
- lo protege solo el mismo `deny` de `/proc` en el que B y D confían;
- ninguna opción lo saca de ahí.

A pone la defensa más cara en el secreto menos valioso, y deja el más valioso con la barrera que llama «insuficiente».

**Lo que sí justificaría separar uids.** Los secretos que tendrá el servidor en F2.6: el token de escritura de `boveda-giskard`/`trantor-giskard` y quizá ElevenLabs. Sería el argumento honesto para A, pero la pregunta no lo plantea así. Antes hay que decidir dónde vive ese token: la decisión pendiente de cómo escribe el agente en la bóveda y la de dónde vive la pieza de RS2.

**Un detalle de los ajustes gestionados.** `managed-settings.json` no niega `Edit(//proc/**)`. Hoy se deniega solo porque `dontAsk` deniega lo que no está permitido. Conviene una regla `deny` explícita.

### 3. Alternativas más baratas

- **E. Firma asimétrica en lugar de secreto compartido.** La web firma cada petición con una clave privada Ed25519, con marca de tiempo, nonce y método+ruta+hash del cuerpo. El servidor interno solo tiene la clave pública.
  - Dentro del contenedor no queda nada que robar para autenticarse, sea cual sea el uid.
  - Son unas 30 líneas con `node:crypto`, sin servicios, sin RAM y sin root.
  - La aprobación de RF7 puede ir firmada también por la web, ligada a la sesión de la PWA.
  - Coste: rotar una clave en lugar de un secreto, y una ventana anti-replay de pocos segundos con nonces en memoria.
- **`PR_SET_DUMPABLE=0` en el servidor.** Pasa `/proc/<pid>/environ` y `/mem` a root, de modo que el mismo uid no puede leerlos. Problemas:
  - Node no expone `prctl`, así que hace falta un addon nativo, que choca con `--ignore-scripts` y con la imagen slim sin compilador;
  - `environ` conserva el valor original aunque se borre de `process.env`, así que hay que combinarlo con B (quitarlo antes del `exec`).

  Es útil como capa extra, no como frontera.
- **Invertir quién lanza a quién (variante barata de C).** El contenedor del agente queda sin secretos de entrada (con E) y sin tokens de escritura. Las acciones con credencial (push, fusión) las hace la pieza de RS2 o la web. Así, uid único más `deny` de `/proc` es aceptable, porque en el contenedor no queda nada más valioso que el token OAuth, que ya era inevitable.

**Recomendación como crítico (no decido):** E más D, revisado en F3.4, y abrir antes la pregunta de dónde vive el token de escritura de F2.6, que es lo que de verdad justificaría A. Si aun así se elige A, debe resolver antes de empezar:
- quién crea el socket y con qué dueño;
- cómo se supervisan los dos procesos sin dejar root esperando;
- `safe.directory` y los permisos compartidos de la bóveda;
- una prueba en Railway que muestre que `agente` no lee `/proc/<pid>/environ` de `servidor`.
