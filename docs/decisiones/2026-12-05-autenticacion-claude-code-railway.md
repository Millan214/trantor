# Autenticación de Claude Code en Railway

Fecha: 2026-12-05. Responde a la decisión pendiente «Claude Code en Railway» de `.claude/decisions.md` y bloquea F1.4. Base: `docs/investigacion/2026-12-05-claude-code-en-railway.md`.

## Pregunta

¿Cómo se autentica Claude Code en el contenedor de Railway?

## Opciones

- **A. Suscripción.** Token de un año de `claude setup-token` en `CLAUDE_CODE_OAUTH_TOKEN`. CLI sin modificar (`claude -p`), sin Agent SDK. Gasta los límites Pro/Max: ventana de 5 horas y semanal, compartidos con claude.ai.
- **B. Clave de API.** `ANTHROPIC_API_KEY`, pago por token y límite de gasto en la Console.
- **C. Híbrido.** A por defecto y una clave de API de respaldo que se activa a mano cuando se agotan los límites. Nunca las dos variables a la vez, porque la clave tiene prioridad.
- **D. Posponer.** Sin Claude Code en Railway; Remote Control en el ordenador de casa.

## Acuerdos

- **D no sirve tal cual.** Deja el servidor sin agente, no tiene voz (RF2) y rompe RF1 y el orden de fases.
- **Nunca el Agent SDK con el token de suscripción.** El servidor llama al CLI sin modificar. Esto es lo difícil de deshacer, no la variable.
- **Las dos variables no pueden convivir.** Si `ANTHROPIC_API_KEY` está puesta, se paga por token sin avisar. Una regla escrita no basta: el arranque debe negarse a seguir si encuentra las dos.
- **RF8 y RF6 gastan mucho.** Varias instancias o tareas largas pueden agotar la ventana de 5 horas, que además compartes con claude.ai y con tu Claude Code de casa.
- **Hay que registrar cada invocación** de `claude -p` con hora y duración, y la vía de autenticación usada (RS8).
- **La credencial solo la ve el proceso del agente**, no la web (RS6). Un prompt injection puede leer el entorno, así que lo que protege es acotar lo que la credencial permite, más el usuario sin root y la red de salida limitada.

## Desacuerdos

| Quién | Prefiere | Por qué |
| --- | --- | --- |
| Arquitecto | C | Arranca sin coste extra y deja pasar a B sin rediseñar. Condiciones: CLI detrás de una interfaz propia, arranque que rechaza las dos variables, y tope de instancias y turnos en RF8 y RF6 con aviso por voz |
| Seguridad | A, con B preparada sin activar (C estricto) | Un token robado cuesta 0 USD: el daño es agotar tus límites, no una factura. La clave de respaldo, en un workspace aparte con límite bajo (p. ej. 10 USD/mes) y guardada fuera de Railway. Rotar el token cada 3–6 meses |
| Abogado del diablo | Contra A. Propone aplazar el agente en Railway y, cuando haga falta, B | El riesgo no es solo el token: si Anthropic ve abuso, actúa sobre tu cuenta personal entera. Los límites compartidos pueden cortar un despliegue por voz a medias. La vuelta atrás de RF7 no puede depender del modelo. El token caduca sin aviso. En fase 1 basta un servicio pequeño, sin modelo, que guarde en el inbox; casa procesa el inbox con tu Claude Code |

Punto de fondo del desacuerdo: si la zona gris de las condiciones de uso pone en riesgo tu cuenta personal. Seguridad y arquitecto la ven defendible con el CLI sin modificar y uso personal; el abogado del diablo, no.

## Recomendación (mía)

**C, con las condiciones de los tres:**

1. El servidor llama al CLI sin modificar detrás de una interfaz propia. Nunca el Agent SDK con el token.
2. Solo `CLAUDE_CODE_OAUTH_TOKEN` en Railway. El arranque se niega a seguir si también está `ANTHROPIC_API_KEY`.
3. La clave de respaldo, en un workspace aparte con límite bajo en la Console, guardada fuera de Railway hasta que haga falta.
4. Rotar el token cada 6 meses, con recordatorio, y alerta antes de que caduque.
5. La vuelta atrás de RF7 no depende del modelo: un botón o una orden fija que no pase por Claude.
6. RF8 y RF6 con tope de instancias y turnos y aviso cuando se acerque el límite. Si los límites se quedan cortos, el modo consejo pasa a B antes que el resto.
7. Revisar la decisión si Anthropic cambia las condiciones o aclara el uso en servidores.

La idea del abogado del diablo de empezar por una captura en el inbox sin modelo es buena aunque se elija C: es lo más barato y probaría la bóveda y Railway antes de meter Claude Code.

## Preguntas para la persona

1. ¿Aceptas el riesgo de la zona gris sobre tu cuenta personal (A o C), o prefieres pagar por token desde el principio (B)?
2. ¿Cuánto usas ya los límites de tu suscripción en claude.ai y en Claude Code de casa? Si sueles llegar al tope, A y C se quedan cortas.
3. ¿Qué límite de gasto mensual aceptarías para la clave de API?
4. ¿Te interesa que F1.4 empiece por la captura sin modelo y deje Claude Code para después?

---

## Respuestas completas

### Arquitecto

**Qué cambia en el sistema.** La variable de autenticación cuesta poco de cambiar. Lo que cuesta deshacer es cómo llama el servidor al agente. Si el servidor se construye sobre el Agent SDK, la opción A queda descartada: la investigación dice que el SDK con token de suscripción es terreno no aclarado. Si el servidor lanza `claude -p` como subproceso, las opciones A, B y C siguen abiertas. La PWA, Tauri y el reloj no se enteran, porque solo hablan con el servidor.

**A. Suscripción.** Coste: 0 USD extra sobre lo que ya calcula `costes.md`. A favor de las condiciones de uso: Giskard solo trabaja cuando le hablas, y eso se parece más a «uso individual» que a un bot desatendido. Problemas: el modo consejo (RF8) lanza al menos 3 instancias y la autoevolución (RF6) hace tareas largas con pruebas, así que las dos agotan rápido la ventana de 5 horas, que además compartes con claude.ai. Cuando se agota, el asistente se queda mudo en todos los clientes, reloj incluido, sin manera de pasar a otra vía. La zona gris de un servidor siempre encendido sigue sin resolver. Deshacer: fácil.

**B. Clave de API.** A favor: condiciones de uso claras, sin ventanas de uso, y permite el Agent SDK. Coste: añade una línea de gasto sin techo propio, que RF8 multiplica por el número de instancias. Hace falta un límite en la Console, igual que RS8 pide en Railway, y anotarlo en `costes.md`. Aún no hay cifra: habría que medirla. Deshacer: fácil, pero el gasto ya hecho no se recupera.

**C. Híbrido.** Es lo que recomienda la investigación. Riesgo principal: que las dos variables queden puestas a la vez; como la clave tiene prioridad, pagarías por token sin enterarte. Fricción: cambiar una variable en Railway redespliega, y cada redespliegue deja un rato sin servicio. Mitigación: que el arranque del contenedor se niegue a seguir si encuentra las dos variables, y registrar con qué vía se autentica cada petición (RS8). Con eso, el cambio es un gesto consciente desde el panel de Railway.

**D. Posponer.** Rompe el orden de fases: bloquea F1.4 y, detrás, toda la fase 2. Remote Control no tiene voz, así que no cubre RF2. Necesita `/login`, con la credencial en el disco de casa. Además, RF1 pide el mismo asistente en la nube y en local. Solo tiene sentido si las condiciones de uso te parecen un riesgo inaceptable.

**Preferencia: C, con tres condiciones.**
1. El servidor llama al CLI sin modificar (`claude -p`) detrás de una interfaz propia, nunca al Agent SDK con el token. Es la parte difícil de deshacer, y así A y B siguen intercambiables.
2. El arranque se niega a seguir si están las dos variables, y el registro anota qué vía se usó en cada petición.
3. El modo consejo y la autoevolución tienen un tope de instancias y de turnos, y avisan por voz cuando se acerca el límite de la suscripción. Así la clave de API es un respaldo de verdad y no el camino normal.

Por qué C: arranca sin coste extra; nada en el diseño impide pasarse del todo a B si Anthropic aclara que un servidor siempre encendido no entra en la suscripción o si los límites se quedan cortos; y evita los dos puntos sin vuelta atrás, que son construir sobre el SDK con el token y guardar credenciales en el volumen. Queda pendiente la valoración de la persona sobre la zona gris de las condiciones de uso.

### Revisor de seguridad

Dos riesgos son comunes a todas las opciones. Con prompt injection (RS9), cualquier credencial en el entorno es legible: `env`, `/proc/self/environ` y un `curl` de salida la exfiltran. Por eso RS4 y RS5 se cumplen mejor limitando lo que la credencial puede hacer que ocultándola.

| Opción | Techo de daño si se filtra o la abusa un injection | Rotación | RS8 | Condiciones de Anthropic |
| --- | --- | --- | --- | --- |
| A. Token de suscripción | Es de inferencia, de un año y de alcance limitado. No da acceso a la cuenta ni a pagos. Quien lo robe gasta tus límites Pro/Max: el daño es un DoS sobre tu claude.ai, no dinero. No se puede acotar por proyecto ni gasto | Revocar y regenerar a mano. Un año es mucho tiempo expuesto | Techo económico 0 USD, pero RS8 no tiene un límite propio que configurar. Solo se ve el agotamiento | Zona gris para un servidor desatendido. Con el CLI sin modificar y uso personal es defendible. Con el SDK, no |
| B. Clave de API | Cuesta dinero real. El techo es el límite de gasto de la Console, duro y configurable. Puede ir en un workspace propio solo para Giskard; revocar y rotar es fácil | Buena: varias claves, workspaces | Mejor cumplimiento: límite duro más registro por clave | Vía prevista para automatización y productos. Sin ambigüedad |
| C. Híbrido | El techo de A más el de B si la clave de respaldo está puesta. El cambio manual es una superficie operativa: si se olvida quitar una variable, la clave pasa por encima del token y se gasta dinero sin avisar | Dos credenciales que rotar | Hay que vigilar cuál está activa | Igual que A mientras use A |
| D. Posponer | Sin credencial en la nube. Lo más seguro para RS4 y RS6 | Nada que rotar | Nada que controlar | Remote Control usa `/login` y tu sesión personal. Uso normal |

D incumple en la práctica RF1 y la fase 1, porque deja el servidor sin agente. Además, `.credentials.json` en disco chocaría con RS4 si se probara en Railway.

**Preferencia: A, con B preparada pero sin activar** (el híbrido C, con disciplina estricta). Es uso personal, individual, no comercial y con el CLI sin modificar; su techo económico es 0 USD, el mejor para RS8; y un robo no genera una factura. Si Anthropic aclarara que un servidor desatendido no cabe en A, pasar a B sin más.

**Medidas mínimas:**
1. Solo `CLAUDE_CODE_OAUTH_TOKEN` en Railway. `ANTHROPIC_API_KEY` nunca coexiste con él; si se activa el respaldo, se retira el token primero.
2. Clave de respaldo en un workspace aparte, con límite de gasto bajo en la Console (por ejemplo 10 USD al mes), guardada fuera de Railway, en un gestor de contraseñas, hasta que haga falta.
3. Rotar el token cada 3 a 6 meses, no cada año. Revocarlo a la primera sospecha.
4. RS5 y RS2: `deny` de lectura sobre `env`, `printenv`, `/proc/*/environ` y `.credentials.json`; `deny` de red de salida salvo dominios permitidos (GitHub y API de Anthropic). Es una barrera más; lo que la hace sólida es el sandbox y el usuario sin root (RS6), porque `deny` no basta contra un injection.
5. La credencial solo llega al proceso de `claude`, no a la web ni a otros servicios. Web y agente en servicios separados (RS6).
6. Registrar cada invocación de `claude -p` con hora y duración (RS8). Alertar ante un pico de uso o un rechazo por límites.
7. No usar el Agent SDK con el token, y revisar la decisión si cambian las condiciones.

Límite de la revisión: no ha comprobado el texto vigente de las condiciones de Anthropic; se basa en la investigación del 2026-12-05.

### Abogado del diablo (contra A)

**Supuestos ocultos.**
1. *Que sea uso individual corriente.* Las condiciones de consumidor prohíben el acceso automatizado salvo con clave de API o «donde lo permitamos explícitamente». El permiso para CI y scripts no cubre un servidor siempre encendido que acepta órdenes por voz, se modifica a sí mismo (RF6) y lanza varias instancias a la vez (RF8). El informe lo deja como zona gris sin comprobar, y la A depende entera de ello.
2. *Que, si sale mal, solo perderías el token.* Si Anthropic decide que es un abuso, actuará sobre tu cuenta personal, que es la misma de claude.ai y de tu Claude Code de casa. Con la B, lo peor es una factura con el techo que tú pongas.
3. *Que los límites bastan.* Se comparten con claude.ai y con tu Claude Code local. Una tarde programando en casa puede vaciar la ventana de 5 horas de Giskard sin que te enteres.

**Cómo falla en la práctica.**
- *RF7 a medias.* Giskard prepara la rama, lee el resumen, dices «sí» y se corta por el límite. Peor: RF7 promete volver atrás «con otra orden de voz»; si entender esa orden pasa por Claude y no quedan límites, no puedes deshacer un despliegue roto. La vuelta atrás no debería depender del modelo.
- *RF8.* Tres instancias en paralelo gastan tres veces más; una consulta al consejo puede comerse la ventana entera, y va también contra el límite semanal.
- *Caducidad.* El token dura un año y nada avisa antes. Va contra RS8, que pide alertas.
- *Política.* Anthropic ya ha cambiado límites y condiciones otras veces; basta otro cambio para que A deje de valer, sin plan B montado.
- *RS8, registro.* Con la suscripción no hay registro de consumo por clave; con B, la Console lo da de serie.
- *C hereda todo esto* y añade un cambio manual que tiene que funcionar justo cuando algo ya ha fallado. La regla de no tener nunca las dos variables no la garantiza nada, y una orden no basta, como dice el propio `decisions.md`.

**Alternativa más simple: aplazar el agente, no la captura.** En la fase 1 Railway no necesita Claude Code. Un servicio pequeño recibe la voz o el texto y lo añade al inbox de la bóveda con un commit: para «guarda esta idea en el inbox» no hace falta modelo. El ordenador de casa procesa el inbox con tu Claude Code y tu `/login`, en línea con «local primero». Desaparece el riesgo de los 4 GB de RAM (unos 40 USD al mes frente a los 10–15 de `costes.md`) y no hay zona gris. Cuando llegue RF6/RF7, Claude Code en Railway con B: clave dedicada, límite duro pequeño en la Console y Sonnet o Haiku por defecto.

**Si aun así se elige A:** alerta de caducidad del token en el mes 11, vuelta atrás de RF7 sin modelo, y RF8 prohibido con el token de suscripción.
