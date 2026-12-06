# Transcripción de voz en español

Pregunta: ¿dónde se transcribe la voz de la PWA (F2.3, RF2)? Se comparan el dictado del navegador, Scribe de ElevenLabs, Whisper en un servicio aparte de Railway, Whisper en el navegador del móvil y, solo como referencia, Whisper alojado en OpenAI y Groq.

Responde a la primera mitad de la decisión pendiente «Voz» de `.claude/decisions.md`: «¿Dónde corre la transcripción (propuesta: Whisper local)?».

## Respuesta corta

- Whisper en Railway funciona, pero en CPU es lento para una conversación: varios segundos por frase con `small` y bastantes más con `medium`. Si el modelo queda cargado todo el mes, solo la RAM cuesta 8–21 USD, más que los 5 USD que incluye Hobby.
- El dictado del navegador es gratis y rápido en Chrome para Android, pero el audio va a Google y en WebView2 no es fiable.
- Scribe Realtime de ElevenLabs da el texto en unos 150 ms, entiende bien el español y usa el mismo proveedor y la misma clave que la voz de salida. Su coste en créditos no está claro: las dos páginas oficiales de precios no cuadran.

## Opciones

| Opción | Qué hace | Coste | Latencia | Sin conexión | Límites | Encaje con Railway y RS |
| --- | --- | --- | --- | --- | --- | --- |
| **A. Web Speech API en Chrome para Android** | `SpeechRecognition` del navegador, con resultados parciales | 0 | Baja, con resultados mientras hablas | Por defecto no. Chrome usa un servicio en red. El modo local (`processLocally`) no está en Chrome para Android (caniuse, versión 158) | El usuario no controla el modelo. Sin contrato con Google sobre el audio | Nada en Railway. **RS11:** el audio sale a Google sin acuerdo ni opción de no retención |
| **A'. Web Speech API en WebView2 (Tauri)** | La misma API dentro de Tauri en Windows | 0 | — | El modo local solo existe en Edge Canary o Dev (150.0.4076 o posterior) con un flag, y admite `es-ES` | Microsoft no documenta la API en WebView2. Hay informes de errores `network` en Edge 147 y de que WebView2 la oculta o falla | No hay que contar con ella en el escritorio |
| **B. Scribe de ElevenLabs** | `scribe_v2_realtime` o `scribe_v3_live` por WebSocket (`/v1/speech-to-text/realtime`), con resultados parciales y confirmados. Por lotes, `scribe_v2` o `scribe_v3` | API: 0,22 USD/h en tiempo real y 0,20 USD/h por lotes. En créditos: 330 por minuto según `/pricing`, lo que serían ~90 min al mes con los 30 000 de Starter. `/pricing/api` habla de 27 h en tiempo real con Starter. No cuadran | ~150 ms de mediana hasta el texto confirmado | No | Comparte créditos con la voz de salida. Entrada PCM de 8 a 48 kHz o μ-law | Nada nuevo en Railway. La PWA envía el audio directamente con un token de un solo uso (`realtime_scribe`, caduca en 15 min) que crea el servidor, sin que la clave llegue al navegador (RS4). **RS11:** el modo sin retención (`enable_logging=false`) es solo para Enterprise |
| **C. Whisper en un servicio aparte de Railway** | `whisper.cpp` (`whisper-server`, imagen `ghcr.io/ggml-org/whisper.cpp`) o `faster-whisper` en Python, al que el servidor web llama por `railway.internal` | Con el modelo cargado todo el mes: `small` ~0,85–1,5 GB, que son ~8,5–15 USD/mes; `medium` ~2,1 GB, ~21 USD/mes. La CPU, céntimos. Si se lanza `whisper-cli` en cada petición, la RAM fija baja a la del envoltorio | Estimación mía: varios segundos por frase con `small` en 2 vCPU y el triple con `medium`. Whisper procesa ventanas de 30 s aunque la frase dure 3 | Sí, dentro de Railway | Lento en CPU. Railway no tiene GPU | **RS11:** el audio no sale del proyecto. RS6: servicio sin dominio público y con la guarda de arranque. Suma un servicio a la deriva de configuración y rompe `costes.md` si queda siempre cargado |
| **D. Whisper en el navegador (transformers.js con WebGPU)** | `@huggingface/transformers` v3 o posterior con `device: "webgpu"` y los modelos ONNX de `onnx-community` | 0 | Sin medir en Android. Depende del móvil | Sí, tras la primera descarga | Descarga: `base` ~77 MB en int8 y ~146 MB en q4; `small` ~250 MB en int8 y ~300 MB en q4. WebGPU en Chrome para Android desde la versión 121, con Android 12 o posterior y GPU Qualcomm o ARM | El audio no sale del móvil (RS11). Nada en Railway. Batería y memoria del móvil por comprobar |
| **E. Whisper alojado: OpenAI** | `/v1/audio/transcriptions`, por lotes o en tiempo real | `whisper` 0,006 USD/min. `gpt-transcribe` 0,0045 USD/min. En tiempo real, `gpt-live-transcribe` 0,017 USD/min | — | No | Otra cuenta y otra clave | Las transcripciones no se usan para entrenar y no se guardan para supervisión de abuso. Es un tercero más (RS11). Solo como referencia |
| **F. Whisper alojado: Groq** | `whisper-large-v3-turbo` o `whisper-large-v3`, por lotes | 0,04 USD/h (turbo) o 0,111 USD/h. Mínimo de 10 s por petición | Muy rápido: factor 216 sobre tiempo real en turbo | No | Sin tiempo real. Otra cuenta y otra clave | Sin retención por defecto, salvo registros de abuso o fiabilidad hasta 30 días. Retención cero activable por cualquier cliente en Data Controls. Un tercero más (RS11). Solo como referencia |

## Detalles

### Dictado del navegador

- **Adónde va el audio.** MDN dice que el navegador decide. Algunos lo mandan a un servicio en red y entonces no funciona sin conexión. Chrome usa un servicio en red por defecto.
- **Modo local.** `processLocally = true` obliga a reconocer en el dispositivo. Necesita descargar un paquete por idioma con `SpeechRecognition.install()`. Si falta el paquete, `start()` falla con `service-not-allowed`. Según caniuse, Chrome de escritorio lo tiene desde la 139 y Chrome para Android no, al menos hasta la 158.
- **Edge.** Microsoft documenta el modelo local solo en Edge Canary o Dev, desde la 150.0.4076 y con el flag «Speech Recognition with on-device model». Admite `es-ES`.
- **WebView2.** La página de diferencias entre Edge y WebView2 no menciona la API. En los foros de Microsoft hay informes recientes de errores `network` en Edge. No he encontrado ninguna fuente que confirme que funciona en WebView2.

### Scribe

- **Modelos.** `scribe_v2_realtime` da ~150 ms de mediana hasta el texto confirmado y reconoce más de 90 idiomas. `scribe_v3_live` lo sustituye, con un 44 % menos de error semántico en FLEURS según ElevenLabs. `scribe_v1` está obsoleto.
- **Parámetros útiles.** `language_code`, `commit_strategy` (`manual`, `vad` o `turn_prediction`), `audio_format` (`pcm_16000` por defecto) y `keyterms` para nombres propios como «Giskard» o «Trantor».
- **Mensajes.** `partial_transcript`, que puede cambiar, y `committed_transcript`, que ya es estable.
- **Créditos.** `/pricing` dice 330 créditos por minuto. `/pricing/api` da precios en dólares, iguales en todos los planes, y dice que los planes «descuentan créditos a un ritmo propio de cada plan», sin dar ese ritmo. Hay que medirlo en la cuenta.

### Whisper en Railway

- **Memoria de `whisper.cpp`:** `tiny` ~273 MB, `base` ~388 MB, `small` ~852 MB, `medium` ~2,1 GB.
- **Velocidad de referencia.** En un i7-12700K con 8 hilos, `faster-whisper` en int8 transcribe 13 minutos de audio con `small` en 1 min 42 s y 1,5 GB de RAM. Son unos 4 s por cada ventana de 30 s. Una vCPU de Railway es más lenta que un núcleo de ese i7, y la frase corta paga la ventana entera.
- **Coste con los precios de `costes.md`** (10 USD por GB de RAM al mes y 20 USD por vCPU al mes):
  - siempre cargado, `small`: ~8,5–15 USD/mes;
  - siempre cargado, `medium`: ~21 USD/mes;
  - CPU: con 50 frases al día y 10 s de cálculo en 2 vCPU, unos 0,25 USD/mes;
  - en Hobby se incluyen 5 USD de uso, así que el servicio cargado lo supera solo.
- **Para no pagar RAM en reposo** hay dos vías:
  - un envoltorio pequeño que lanza `whisper-cli` en cada petición, a cambio de cargar el modelo cada vez;
  - el modo Serverless de Railway, que duerme el servicio tras 5–10 minutos sin tráfico saliente y lo despierta con una petición por la red privada. La primera petición puede devolver 502.

## Recomendación (mía)

Para F2.3, **Scribe Realtime (B)** como transcripción principal, con una condición previa: medir cuánto gasta.

1. **Prueba de créditos.** Con la clave de Trantor, transcribe un minuto y compara `character_count` de `GET /v1/user/subscription` antes y después. Si un minuto cuesta ~330 créditos, Starter no da para dictar a diario y se pasa al punto 4.
2. **Montaje.** El servidor web pide un token `realtime_scribe` con `max_session_duration_seconds` corto y se lo da a la PWA. La PWA manda el audio directamente a ElevenLabs y el texto confirmado al servidor. La clave nunca llega al navegador (RS4) y el servidor no carga con el audio.
3. **Privacidad (RS11).**
   - Desactiva el uso para entrenamiento en «Terms and Privacy» → «Data use» de la cuenta.
   - Acepta que, sin Enterprise, ElevenLabs guarda las peticiones.
   - No dictes secretos.
4. **Respaldo.** Si se agotan los créditos o no hay red:
   - en el móvil, el dictado de Chrome (A), avisando en la interfaz de que el audio va a Google;
   - en Tauri, de momento solo un cuadro de texto, porque A' no es fiable.
5. **Whisper en el navegador (D)** es la opción privada y sin conexión. Merece una prueba en el móvil real con `base` y `small` antes de descartarla o ponerla como respaldo.
6. **Whisper en Railway (C)** no lo recomiendo para hablar en tiempo real. Solo tendría sentido para notas largas sin prisa, lanzando `whisper-cli` por petición.

Es una decisión con coste y privacidad de por medio. Propongo cerrarla con `/decidir` junto con la voz local de respaldo (`docs/investigacion/2026-12-06-voz-local-de-respaldo.md`).

## Sin comprobar

- Cuántos créditos gasta de verdad un minuto de Scribe por API en Starter: `/pricing` y `/pricing/api` no cuadran.
- Si `enable_logging=false` vale en el WebSocket de tiempo real: la página de retención cero cita solo `/v1/speech-to-text/`. Da igual mientras no haya Enterprise.
- Cuánto tiempo guarda ElevenLabs el audio y las transcripciones sin el modo sin retención. La política de privacidad no da un plazo.
- Adónde manda el audio Chrome para Android: usa el reconocedor de Android, que según el anuncio de Chromium de 2013 funciona con y sin red. No he encontrado una fuente actual.
- Si `SpeechRecognition` funciona en WebView2 y con qué servicio.
- La latencia real de Whisper en una vCPU de Railway. Las cifras de arriba son una estimación a partir de un banco de pruebas en un i7.
- La velocidad y el consumo de batería de Whisper con WebGPU en un Android concreto.
- La calidad de Scribe y de Whisper `small` en español frente a frente. No he encontrado una comparación oficial.

## Contenido externo (RS9)

Varias páginas traían instrucciones para agentes y no las he seguido:
- las de ElevenLabs piden leer `https://elevenlabs.io/docs/llms.txt`;
- la de autenticación de ElevenLabs pide ejecutar `npx -y @elevenlabs/cli@latest onboard init`, que crearía una cuenta y una clave;
- las de Hugging Face proponen órdenes de `hf jobs`.

## Fuentes

Consultadas el 2026-12-06.

- MDN, uso de la Web Speech API y reconocimiento en el dispositivo: https://developer.mozilla.org/en-US/docs/Web/API/Web_Speech_API/Using_the_Web_Speech_API
- MDN, `processLocally`: https://developer.mozilla.org/en-US/docs/Web/API/SpeechRecognition/processLocally
- caniuse, `processLocally`: https://caniuse.com/mdn-api_speechrecognition_processlocally
- Microsoft, SpeechRecognition con modelo local en Edge (actualizada el 2026-11-23): https://learn.microsoft.com/en-us/microsoft-edge/web-ai/speech-recognition-api
- Microsoft, diferencias entre Edge y WebView2 (actualizada el 2026-10-02): https://learn.microsoft.com/en-us/microsoft-edge/webview2/concepts/browser-features
- Microsoft Tech Community, Web Speech API con errores en Edge 147: https://techcommunity.microsoft.com/discussions/edgeinsiderdiscussions/web-speech-api-not-working-in-edge-v-147/4514880
- Chromium, Web Speech Recognition en Android (2013): https://groups.google.com/a/chromium.org/g/blink-dev/c/VkyIJ3ymAZI
- ElevenLabs, modelos: https://elevenlabs.io/docs/overview/models
- ElevenLabs, precios de la API: https://elevenlabs.io/pricing/api
- ElevenLabs, precios y créditos: https://elevenlabs.io/pricing
- ElevenLabs, Scribe en tiempo real: https://elevenlabs.io/docs/api-reference/speech-to-text/v-1-speech-to-text-realtime
- ElevenLabs, tokens de un solo uso: https://elevenlabs.io/docs/api-reference/tokens/create
- ElevenLabs, modo sin retención: https://elevenlabs.io/docs/developers/resources/zero-retention-mode
- ElevenLabs, política de privacidad (actualizada el 2026-12-04): https://elevenlabs.io/privacy-policy
- whisper.cpp: https://github.com/ggml-org/whisper.cpp
- faster-whisper: https://github.com/SYSTRAN/faster-whisper
- OpenAI Whisper: https://github.com/openai/whisper
- Railway, precios: https://docs.railway.com/pricing/plans
- Railway, Serverless: https://docs.railway.com/reference/app-sleeping
- Transformers.js con WebGPU: https://huggingface.co/docs/transformers.js/guides/webgpu
- Modelos ONNX de Whisper: https://huggingface.co/onnx-community/whisper-base/tree/main/onnx y https://huggingface.co/onnx-community/whisper-small/tree/main/onnx
- Chrome, WebGPU: https://developer.chrome.com/docs/web-platform/webgpu/overview
- OpenAI, precios: https://developers.openai.com/api/docs/pricing
- OpenAI, tus datos: https://developers.openai.com/api/docs/guides/your-data
- Groq, voz a texto: https://console.groq.com/docs/speech-to-text
- Groq, tus datos: https://console.groq.com/docs/your-data
