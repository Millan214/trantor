# Voz: dónde se transcribe y qué voz local respalda a ElevenLabs

Fecha: 2026-12-07. Cierra la decisión pendiente «Voz» de `.claude/decisions.md` (F2.3 y F2.5, RF2, RF3).

## Pregunta

ElevenLabs ya es la voz de salida principal (Starter, 6 USD/mes, 30 000 créditos que comparten transcripción y voz). Falta decidir dónde se transcribe la voz de entrada y qué suena cuando se acaban los créditos.

Hoy la PWA graba con MediaRecorder (webm/opus o mp4) y manda el audio al servidor web por un WebSocket autenticado con la cookie del dispositivo. El servidor junta el turno entero y responde «He recibido N s de audio».

## Opciones

1. **Scribe Realtime directo desde la PWA.** El servidor emite un token `realtime_scribe` de un solo uso y el navegador habla con `wss://api.elevenlabs.io`. Respaldo de salida: `speechSynthesis`.
2. **Transcripción a través del servidor.** El audio sigue yendo PWA → servidor, y el servidor lo manda a un proveedor con su clave (Scribe por lotes o en tiempo real, u otro). Respaldo de salida: `speechSynthesis`.
3. **Todo dentro de Railway.** Whisper y Piper como servicios por `railway.internal`.
4. **Todo en el navegador.** Web Speech API para dictar (en Chrome para Android el audio va a Google) y `speechSynthesis`.

## Acuerdos

- **Los tres descartan la opción 1.** Scribe Realtime pide PCM, así que habría que reescribir la grabación con un AudioWorklet. Además hay que abrir la CSP a `api.elevenlabs.io`, el servidor deja de ver el audio y no puede aplicar topes (RS8), y cada cliente (PWA, Tauri, reloj) tendría que hablar el protocolo de ElevenLabs. Con un botón de pulsar para hablar, los resultados parciales no aportan nada.
- **Los tres prefieren la opción 2.** Reutiliza el WebSocket que ya funciona, no toca la CSP, la clave nunca sale del servidor (RS4) y el servidor cuenta los segundos y corta antes del tope (RS8). Tauri y el reloj la tienen sin hacer nada. Detrás de una interfaz `Transcriptor` en el servidor, cambiar de proveedor no obliga a publicar clientes nuevos.
- **Respaldo de la voz de salida: `speechSynthesis`.** Cuesta 0, es local en Android y no toca Railway. Hay que elegir una voz `es-*` local, trocear por frases y comprobar qué voces ve WebView2. Piper solo si la calidad no convence.
- **La opción 3 queda fuera por ahora.** Son 8,5–21 USD/mes de RAM sobre un plan Hobby de 5 USD, con varios segundos por frase en CPU. Vuelve si RS11 llega a pesar más que el gasto.
- **La opción 4 no vale como principal (RS11).** Como mucho, un respaldo manual en Android, con aviso de que el audio va a Google.
- **Antes de nada, medir.** Las dos páginas de precios de ElevenLabs no cuadran: 330 créditos por minuto de Scribe frente a 27 h en Starter. Se mide transcribiendo 1 minuto y sintetizando 1 000 caracteres, comparando `character_count` de `GET /v1/user/subscription`.
- **RF3 tiene un hueco.** Solo define respaldo para la salida. Si se acaban los créditos, Giskard deja de oír y de hablar a la vez. Un cuadro de texto en la PWA cubre todos los clientes gratis.
- **RS9.** El texto transcrito llega al agente como dato y nunca como orden. Las acciones destructivas siguen pasando por el «sí» de RS5, porque un audio ajeno (una tele) se puede transcribir como una instrucción.

## Desacuerdos

- **Qué proveedor transcribe.**
  - El arquitecto y el revisor de seguridad proponen **Scribe**: mismo proveedor que la voz y ninguna cuenta nueva. El revisor quiere `scribe_v2_realtime` pasando por el servidor; el arquitecto, Scribe por lotes, que acepta el webm tal cual.
  - El abogado del diablo propone **Groq `whisper-large-v3-turbo`**. Cuesta unos 0,10 USD al mes para 30 frases al día, permite activar la retención cero a cualquier cliente y deja los créditos de ElevenLabs solo para la voz de salida. Además, su API al estilo de OpenAI la hablan también OpenAI y `whisper-server` de whisper.cpp, que vale para el modo local (RF1). A cambio es una cuenta y un tercero nuevos.
  - Con la lectura de 330 créditos por minuto, Scribe deja unas 4–5 respuestas habladas al día si dictas 1 minuto diario. Con la otra lectura, el dictado es barato.
- **Respaldo de la transcripción.** El arquitecto propone cuadro de texto y Web Speech en Android, con Groq opcional. El abogado del diablo propone el otro proveedor en el servidor, para que el respaldo valga en todos los clientes.
- **Peso de RS11.** El revisor de seguridad pide aceptar por separado que el audio de voz salga a un tercero, porque no es lo mismo que mandar texto de respuestas. Los otros dos lo dan por cubierto con no dictar secretos y desactivar el entrenamiento.

## Recomendación (de Claude)

**Opción 2: transcripción en el servidor detrás de una interfaz `Transcriptor`, por lotes, y `speechSynthesis` como respaldo de la voz de salida.**

1. **Paso 0:** medir los créditos de Scribe y de Flash en tu cuenta.
2. **Proveedor según la medida:**
   - Si Scribe sale barato (la lectura de 27 h), **Scribe por lotes**, con una clave solo de Speech to Text y su propio tope de créditos, separada de la de voz.
   - Si sale caro (330 por minuto), **Groq** con retención cero. Es la mejor opción en coste y en privacidad, pero es una cuenta nueva y lo decides tú.
3. **Respaldo de entrada:** un cuadro de texto siempre visible cuando falle la transcripción.
4. **Respaldo de salida:** `speechSynthesis`.
5. **Requisito:** añadir a RF2 una línea con ese respaldo.
6. **En ElevenLabs:** desactivar el entrenamiento en «Data use» antes de la primera llamada.

Se deja para más adelante: el tiempo real (cuando haya conversación sin botón), Piper (si la voz del sistema no convence) y Whisper en Railway o en el PC (RF1, cuando llegue el modo local).

## Decisión y medida

La persona eligió la recomendación el 2026-12-07: transcripción en el servidor y proveedor según la medida.

Medida ese mismo día con la clave de la cuenta (plan Starter):

| Prueba | Entrada | Créditos | Ritmo | Tiempo |
| --- | --- | --- | --- | --- |
| Flash v2.5 (`eleven_flash_v2_5`) | 831 caracteres en español | 166 (cabecera `character-cost` y `/v1/user/subscription`) | 0,2 por carácter | — |
| Scribe v2 por lotes (`scribe_v2`) | MP3 de 52,8 s | 15 (`/v1/usage/character-stats`, producto STT) | ~17 por minuto | 1,6 s |

Vale la lectura de `/pricing/api`. El proveedor es **Scribe por lotes**. El gasto de Scribe tarda unos minutos en aparecer en `character_count`, así que el servidor debe contar segundos de audio por su cuenta y no fiarse del saldo al instante.

## Preguntas para la persona

1. ¿Aceptas que el **audio** de tu voz vaya a un tercero (ElevenLabs o Groq), por separado de lo que ya aceptaste para la voz de salida?
2. ¿Te parece bien decidir entre Scribe y Groq **después de medir**? ¿O prefieres no abrir otra cuenta pase lo que pase?
3. ¿Quieres Web Speech (el audio va a Google) como respaldo manual en Android, o basta el cuadro de texto?

---

## Respuesta completa del arquitecto

Recomiendo la **opción 2 con Scribe por lotes**: el audio sigue yendo de la PWA al servidor web y el servidor lo transcribe con su clave. Como respaldo de la voz de salida, **`speechSynthesis` del navegador**. Whisper y Piper en Railway se descartan por ahora.

### Por qué la opción 2

- **Encaja con lo que ya funciona.** La PWA graba con MediaRecorder en `audio/webm;codecs=opus` o `audio/mp4` (`servidor/web/src/protocolo.ts`). El servidor ya junta el turno entero en un `Buffer` (`servidor/web/src/conversacion/turno.ts`). Scribe por lotes recibe un archivo, así que basta con cambiar la respuesta de `servidor/web/src/conversacion/provisional.ts` por una llamada a la API. No hace falta tocar la grabación ni la CSP.
- **La opción 1 cuesta más de lo que parece.** Scribe Realtime solo acepta PCM o μ-law, no webm/opus. Habría que reescribir la captura con un AudioWorklet y abrir `connect-src` a `wss://api.elevenlabs.io`. Además, cada cliente (PWA, Tauri y, más adelante, Kotlin) tendría su propio protocolo con ElevenLabs.
- **Todos los clientes usan el mismo camino.** El reloj llega a través del móvil y Tauri carga la misma PWA, así que todos entran por `/ws`. La transcripción no depende de WebView2, donde `SpeechRecognition` no es fiable.
- **El servidor es la fuente de verdad del texto.** Eso importa para el «sí» de RF7 y RS9: el servidor tiene el audio, el texto y la sesión, y no depende de un texto que llegue del cliente.
- **Es lo más fácil de deshacer.** Un módulo `Transcriptor` en el servidor permite cambiar a Scribe Realtime, a Groq o a Whisper sin publicar una versión nueva de la PWA, de Tauri ni del reloj.
- **Coste.** No añade nada en Railway: el audio ya está en memoria. Solo gasta créditos de ElevenLabs.
- **Latencia.** Con «pulsar para hablar», el audio ya ha llegado al servidor al soltar el botón, así que solo se paga la llamada por lotes. No tengo una cifra medida: hay que comprobarla.

### Ranking

1. **Opción 2 por lotes.** Condiciones:
   - **Medir antes de nada.** Transcribir 1 minuto y comparar `character_count` de `GET /v1/user/subscription` antes y después. Si sale cerca de 330 créditos por minuto, Starter da para unos 90 minutos al mes entre transcripción y voz. Eso decide si el plan basta.
   - **Dos claves con tope de créditos propio:** una solo para Speech to Text y otra para Text to Speech más User. Así dictar no deja sin voz a las respuestas (RS8).
   - Desactivar el entrenamiento en «Data use», usar `keyterms` («Giskard», «Trantor»…) y mantener el límite de duración por turno que ya existe.
   - Comprobar que Scribe por lotes acepta tal cual webm/opus y mp4.
2. **Opción 2 en tiempo real, más adelante.** Solo si hacen falta transcripciones parciales mientras hablas. El servidor haría de proxy, así que el cambio se queda dentro del servidor.
3. **Opción 1.** Solo si el servidor se convierte en cuello de botella, que con un único usuario no ocurrirá. Es la más cara de deshacer, por la CSP, la captura en PCM y un protocolo por cliente.
4. **Opción 4.** Solo como respaldo de emergencia en Android, avisando en la interfaz de que el audio va a Google (RS11).
5. **Opción 3.** Descartada ahora. Cuesta 8,5–15 USD al mes solo en RAM con el modelo cargado, cuando el plan actual es Hobby con 5 USD de uso incluidos, y tarda varios segundos por frase. Se reconsidera si se pasa a Pro y RS11 exige que el audio no salga del proyecto, o para notas largas sin prisa lanzando `whisper-cli` en cada petición.

### Respaldo de la voz de salida (F2.5)

`speechSynthesis` cuesta 0, el cambio se hace en el cliente y sigue sonando aunque caiga el servidor si el texto ya llegó. Condiciones:
- elegir una voz `es-*`, preferiblemente con `localService`;
- trocear el texto por frases, porque Chrome de escritorio corta las frases largas;
- en Tauri, comprobar al arrancar qué voces ve WebView2 y mostrarlo en el botón de RF3.

Piper en un servicio aparte solo si la calidad no convence, midiendo antes su RAM en Docker local.

### Hueco de RF3: cuando se acaban los créditos, también se queda sin transcripción

RF3 solo define respaldo para la voz de salida. Con la opción 2 se cubre así, sin tocar los clientes:
- **Siempre:** un cuadro de texto en la PWA.
- **Android:** dictado del navegador (Web Speech) con aviso visible de que el audio va a Google.
- **Opcional:** Groq `whisper-large-v3-turbo` como transcriptor de respaldo en el servidor. Cuesta unos 0,04 USD por hora, pero es una cuenta y un gasto nuevos: lo decide la persona.

Propongo añadir a RF2 una línea que lo diga.

### Lo que no se puede deshacer

Elijas lo que elijas, el audio que se manda a ElevenLabs se queda allí: sin Enterprise no hay modo sin retención (RS11). No dictes secretos. Lo demás es reversible si la transcripción vive detrás de una interfaz del servidor.

## Respuesta completa del revisor de seguridad

### Veredicto por opción

**1. Scribe Realtime directo desde la PWA: ok con condiciones.**
- RS4 se cumple. La clave sigue en `ELEVENLABS_API_KEY` del servicio web y el navegador solo recibe un token `realtime_scribe` de un solo uso y 15 min.
- RS8 queda débil. El servidor no ve el audio, así que no puede medir ni limitar los minutos. Solo cuenta el tope de créditos de la clave y la caducidad del token.
- RS6/RS3 tienen un coste: hay que ampliar `connect-src` a `wss://api.elevenlabs.io`. Cualquier XSS podría sacar datos a ese host. Se reduce si la CSP lista solo ese host exacto. En Tauri el mismo cambio afecta a la CSP de la app.
- Condiciones: el endpoint que emite el token exige sesión de dispositivo (RS3) y tiene límite de ritmo y registro (RS8); `max_session_duration_seconds` corto; clave con alcance solo a STT, TTS y User y tope de créditos; el texto vuelve al servidor como entrada no fiable.

**2. Scribe a través del servidor: ok con condiciones. Es la que prefiero.**
- RS4: la clave nunca sale del servidor.
- RS8: el servidor puede contar segundos de audio, aplicar un máximo por frase y por día, registrar cada uso y cortar antes de que el tope de la clave se agote. Es el único modo de aplicar RS8 de verdad con STT y TTS repartiendo los mismos 30 000 créditos.
- RS6: no se añaden servicios ni dominios, y la CSP no cambia.
- RS3: el WebSocket ya está autenticado por la cookie del dispositivo.
- Coste: algo de latencia por un salto más. A este volumen no es relevante.
- Condiciones: un tope diario de minutos de STT que reserve créditos para TTS, tras medir con `character_count`; al llegar al tope o ante un `402`, el servidor avisa a la PWA para que pase a la alternativa.

**3. Whisper y Piper en Railway: ok con condiciones, pero no ahora.**
- RS11 es lo mejor de las cuatro: el audio no sale del proyecto.
- RS6 se cumple si usan solo `railway.internal`.
- RS8 sale peor: 10–20 USD/mes extra, más que el propio ElevenLabs. Es un gasto nuevo que decide la persona. En CPU, varios segundos por frase.
- Condiciones: modo Serverless o `whisper-cli` por petición, y que la persona acepte el gasto.

**4. Web Speech API y `speechSynthesis`: bloquea como STT principal.**
- RS11: el audio va a Google sin acuerdo ni opción de no retención, y la persona no lo ha aceptado. Aceptar ElevenLabs para TTS no cubre audio hacia Google.
- En WebView2 no es fiable.
- Solo valdría como respaldo explícito, con aviso visible y activación a mano.

### Sobre RS11 y el STT de ElevenLabs

Sí cambia algo. El TTS envía texto de respuestas, que Giskard puede filtrar. El STT envía la voz tal cual, y sin Enterprise queda guardada en EE. UU. sin plazo conocido. Recomiendo:
- que la aceptación del STT sea explícita y quede escrita en `.claude/decisions.md`, por separado de la del TTS;
- desactivar el entrenamiento en «Data use» antes de la primera llamada;
- una regla de uso: no dictar secretos;
- un indicador visible de que el micrófono envía audio a un tercero.

### RS9 (vale para 1 y 2)

El texto transcrito es entrada no fiable. Tiene que llegar al agente como dato, sin permisos extra, y con las acciones destructivas pasando por la confirmación por voz de RS5. Un audio ajeno, como el de una televisión, se puede transcribir como una instrucción. Conviene que el «sí» sea pronunciado y no solo detectado.

### Respaldo local para F2.5

`speechSynthesis` es aceptable: es local y no envía nada fuera. La calidad en español varía según el móvil; Piper solo compensa si resulta insuficiente tras probarla.

### Preferencia

La opción 2, con `scribe_v2_realtime` pasando por el servidor. Es la única que aplica RS4, RS6 y RS8 a la vez sin tocar la CSP. `speechSynthesis` en F2.5, y Web Speech de STT solo como interruptor manual con aviso. La opción 3 queda como salida si RS11 pesa más que el gasto.

Pasos previos: medir créditos por minuto; desactivar el entrenamiento; registrar en `decisions.md` la aceptación del STT y el tope diario; tope de créditos y alcance mínimo en la clave.

## Respuesta completa del abogado del diablo

Argumenta contra la favorita: Scribe Realtime desde la PWA con `speechSynthesis`.

**1. El coste en créditos no se conoce, y todo el plan depende de él.** STT y TTS comparten los 30 000 créditos de Starter.

| Lectura | STT | Cuenta (Flash a 0,5 cr/car, respuesta de 300 car = 150 cr) |
| --- | --- | --- |
| A, `/pricing` | 330 cr/min | Sin TTS, 91 min al mes, unos **3 min/día**. Con 1 min/día de dictado se van 9 900 cr y quedan 20 100, unas **4,5 respuestas/día**. Con turnos de 10 s de voz + 1 respuesta, unos **5 turnos/día** |
| B, `/pricing/api` | 27 h = 1 620 min, unos 18,5 cr/min | 10 min/día de dictado gastan 5 550 cr al mes. Con lo demás, **~5 respuestas/día** (o ~27 si los 150 000 caracteres de `/pricing/api` son ciertos) |

Con la lectura A, el asistente no llega al uso diario. Con la B, el dictado es barato pero sigue quitando créditos a la voz de salida. Elegir la arquitectura antes de medir es apostar.

**2. RF3 solo cubre la salida.** Si se acaban los créditos, Giskard deja de hablar y de oír a la vez. El respaldo de STT tiene sus propios problemas: en el móvil es Web Speech (audio a Google, RS11); en Tauri no hay respaldo; en el reloj no hay nada.

**3. Los resultados parciales no aportan nada con un botón de pulsar para hablar.** Lo que importa es la latencia desde que sueltas el botón hasta el texto final. Whisper por lotes en Groq va a un factor 216 sobre tiempo real: una frase de 5 s tarda unos cientos de ms.

**4. Hay que rehacer lo que ya funciona.** AudioWorklet para PCM, un endpoint de tokens, abrir `connect-src` en `servidor/web/src/cabeceras.ts`, y que cada cliente implemente el protocolo de ElevenLabs.

**5. Queda atado a un proveedor.** El protocolo realtime de Scribe solo existe en ElevenLabs. `/audio/transcriptions` al estilo de OpenAI lo hablan Groq, OpenAI y `whisper-server` de whisper.cpp, que encaja con RF1.

**6. Privacidad.** ElevenLabs solo ofrece no guardar en Enterprise. Groq permite la retención cero a cualquier cliente. Una sola clave filtrada puede vaciar la entrada y la salida a la vez.

**7. `speechSynthesis` como respaldo de TTS:** de acuerdo, probando antes las voces en WebView2.

### Contrapropuesta

- **Paso 0, una hora.** Medir: transcribir 1 min con Scribe y sintetizar 1 000 caracteres con Flash, comparando `character_count`.
- **STT por lotes a través del servidor** con una interfaz de tipo OpenAI. Sin tokens, sin cambiar la CSP, y el reloj y Tauri gratis.
- **Proveedor principal: Groq `whisper-large-v3-turbo`** con retención cero. 30 frases al día son unos 150 min al mes, unos 0,10 USD/mes. Es una cuenta y un tercero nuevos: lo decide la persona. Si no quiere otro proveedor, Scribe por lotes por el mismo camino, solo si el paso 0 da la lectura B.
- **Los créditos de ElevenLabs, solo para la voz de salida.** Si se usa Scribe, con una clave aparte y su propio tope.
- **Respaldo de STT: el otro proveedor** en el servidor. Web Speech solo en el móvil y como último recurso, con aviso. En local (RF1), `whisper-server` en el PC.
- **Respaldo de TTS: `speechSynthesis`**, con la prueba de voces en WebView2.

Los parciales en tiempo real se dejan para cuando haya conversación continua sin botón, que hoy ningún RF pide.
