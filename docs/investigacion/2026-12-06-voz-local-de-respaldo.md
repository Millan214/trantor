# Voz local de respaldo

Pregunta: ¿qué voz suena cuando se acaban los créditos de ElevenLabs (F2.5, RF3)? Se comparan `speechSynthesis` del navegador en Chrome para Android y en WebView2, Piper en un servicio aparte de Railway y alternativas ligeras actuales.

Responde a la segunda mitad de la decisión pendiente «Voz» de `.claude/decisions.md`: «¿Qué motor local respalda a ElevenLabs (propuesta: Piper)?». Parte de la decisión tomada «ElevenLabs con voz local de respaldo».

## Respuesta corta

- `speechSynthesis` del navegador cuesta 0, no toca Railway y en Android funciona sin conexión si está descargada la voz española del sistema. A cambio, la calidad y las voces dependen de cada dispositivo, y en WebView2 no está documentado qué voces aparecen.
- Piper en Railway da la misma voz en todos los clientes, con voces españolas de licencia libre. Suma un servicio y algo de RAM, y su repositorio activo es GPL-3.0.
- Hay alternativas que corren en el navegador. Las más prometedoras son Piper en WebAssembly y Supertonic 2, que ya habla español, pero ninguna está probada en un móvil para este caso.

## Opciones

| Opción | Qué hace | Coste | Voces en español sin conexión | Calidad y control | Límites | Encaje con Railway y RS |
| --- | --- | --- | --- | --- | --- | --- |
| **A. `speechSynthesis` en Chrome para Android** | La PWA lee el texto con el motor de voz de Android | 0 | Sí, si la voz española del motor (normalmente Google) está descargada en el móvil. `localService` indica si una voz es local | Voz del sistema, aceptable. Control de `rate`, `pitch`, `volume` y voz | Chrome en Android no lista bien las voces: devuelve idiomas, no voces, y puede caer en inglés si falta el paquete. El audio no se puede capturar ni mezclar | Nada en Railway. El texto no sale del móvil si la voz es local (RS11) |
| **A'. `speechSynthesis` en WebView2 (Tauri)** | La misma API en Windows | 0 | Windows 10 y 11 traen voces locales en `es-ES` (Helena, Laura, Pablo). Las voces «Natural» en línea de Edge necesitan red | Las voces clásicas de Windows suenan robóticas. Las «Natural» de Edge están bien, pero son en línea | WebView2 apaga «Read Aloud», pero la página no habla de la API. No hay fuente sobre qué voces ve WebView2 | Nada en Railway. Las voces en línea mandan el texto a Microsoft (RS11) |
| **B. Piper en un servicio aparte de Railway** | `piper-tts[http]` con `python3 -m piper_tts.http_server`. `POST /synthesize` devuelve WAV. El servidor web lo llama por `railway.internal` | Estimación mía: 0,2–0,6 GB de RAM con una voz cargada, ~2–6 USD/mes si queda encendido. La CPU, céntimos | Sí. Nueve voces: `es_ES` (carlfm, davefx, sharvard, mls_9972, mls_10246), `es_MX` (ald, claude) y `es_AR` (daniela). Pesan 21–114 MB | Buena para ser local, mejor que las voces clásicas del sistema. Control de velocidad y variación. Sin streaming en el servidor HTTP | `rhasspy/piper` (MIT) se archivó el 2025-10-06. El activo es `OHF-Voice/piper1-gpl`, con licencia GPL-3.0 | Misma voz en todos los clientes. Sin red externa (RS11). Un servicio más, con su guarda contra dominio público (RS6) y su línea en `arquitectura.md`. Más RAM en `costes.md` |
| **C. Piper en el navegador (WebAssembly)** | Forks de `vits-web` (`@mintplex-labs/piper-tts-web`, `piper-tts-web`, `piper-plus`) con `onnxruntime-web` | 0 | Sí, tras descargar la voz (63 MB las medianas) | Igual que B | Paquetes de terceros poco mantenidos. Un usuario informa de errores al cargar el WASM. Sin pruebas en móvil | Nada en Railway. Todo en el cliente (RS11). Una dependencia más que vigilar |
| **D. Supertonic 2 en el cliente** | Modelo ONNX de 66 M parámetros, 10 voces fijas, habla español | 0 | Sí, tras una descarga de ~305 MB | Muy rápido en CPU de escritorio (factor 0,012–0,015 en un M4 Pro) | Modelo con licencia OpenRAIL-M, con restricciones de uso. Sin cifras en el navegador del móvil | Nada en Railway. Descarga pesada para un respaldo |
| **E. Kokoro-82M** | Modelo Apache-2.0 con voces `ef_dora`, `em_alex` y `em_santa` | 0 | Solo desde Python. `kokoro-js` solo trae voces en inglés | El propio modelo avisa de que el español puede ser «escaso» | No sirve en el navegador para español | Descartado por ahora |

## Detalles

### `speechSynthesis`

- **Voces.** `getVoices()` devuelve lo que ofrece el sistema. En Chrome hay que esperar al evento `voiceschanged` antes de leerlas.
- **Chrome para Android.** Según Readium (datos de abril de 2024):
  - no devuelve las voces instaladas, sino una lista de idiomas y regiones;
  - si el usuario elige un idioma sin paquete, Chrome usa una voz inglesa;
  - `default` no indica la voz preferida.
- **Chrome de escritorio.** Sus voces de Google son todas en línea y fallan con frases de más de ~14 s. En la PWA de escritorio conviene trocear el texto por frases o usar voces del sistema.
- **Edge y Windows.**
  - Edge trae más de 250 voces «Natural», que necesitan red.
  - Windows 11 tiene voces «Natural» que funcionan sin red, pero Chrome y Firefox no las muestran.
  - Las voces clásicas de Windows sí aparecen y funcionan sin red.

### Piper

- **Voces en español.**

  | Voz | Calidad | Tamaño | Licencia del conjunto de datos |
  | --- | --- | --- | --- |
  | `es_ES-davefx-medium` | medium | 63 MB | CC0 |
  | `es_ES-sharvard-medium` | medium, 2 voces | 77 MB | CC BY 3.0 |
  | `es_ES-carlfm-x_low` | x_low | 28 MB | Dominio público |
  | `es_ES-mls_9972-low`, `es_ES-mls_10246-low` | low | 63 MB | CC BY 4.0 |
  | `es_MX-ald-medium` / `x_low` | medium / x_low | 63 / 21 MB | Unlicense |
  | `es_MX-claude-high` | high | 63 MB | Apache-2.0 |
  | `es_AR-daniela-high` | high | 114 MB | CC BY-SA 4.0 |

  `davefx` y `ald` piden Piper 1.5 o posterior.
- **Licencia del motor.** `piper1-gpl` es GPL-3.0. Corriendo como programa aparte en un servicio propio, sin distribuirlo, no obliga a nada en Trantor. Si un día se reparte junto con la app de escritorio o se enlaza como biblioteca, sí.
- **Rendimiento.** No hay cifras oficiales. Un estudio de diciembre de 2025 mide un factor de tiempo real de 0,153 en un i7-1255U con una voz persa: un segundo de audio en 0,15 s. Otras pruebas de terceros dan picos de RAM de 0,5 a 2 GB, pero miden cosas distintas.

## Recomendación (mía)

**`speechSynthesis` del navegador (A y A') como voz de respaldo en F2.5, y Piper (B) solo si la calidad no convence.**

- **Encaja con RF3.** El cambio se hace en el cliente: si el servidor avisa de que no quedan créditos, o ElevenLabs falla, la PWA lee el mismo texto con `speechSynthesis`. El botón de RF3 muestra «ElevenLabs» o «Voz del dispositivo».
- **Cuesta 0** y no añade servicio, RAM ni configuración a Railway.
- **Funciona aunque falle el servidor**, si el texto ya llegó.
- **Condiciones:**
  - elegir la voz por `lang` que empiece por `es` y preferir `localService: true`;
  - trocear por frases para evitar el corte de Chrome de escritorio;
  - en Tauri, comprobar al arrancar qué voces ve WebView2 y, si no hay ninguna `es-*`, mostrarlo en el botón;
  - en el móvil, pedir una vez que se descargue la voz española del motor de Android.
- **Si la calidad no convence,** Piper en un servicio aparte con `es_ES-davefx-medium` (CC0). Antes, medir su RAM en Docker local, como se hizo con el servidor del agente, y apuntarla en `costes.md`.
- **Piper en el navegador (C) o Supertonic 2 (D)** solo si se quiere voz neuronal sin conexión y sin Railway. Primero hay que probarlos en el móvil.

## Sin comprobar

- Qué voces devuelve `getVoices()` dentro de WebView2 y si incluye las «Natural» de Windows 11. Ninguna fuente lo dice.
- Si el motor de Google en Android usa la voz descargada o la de red cuando hay conexión.
- La RAM y la latencia de Piper con una voz española en una vCPU de Railway.
- Si `piper-tts[http]` puede devolver audio por trozos para empezar a sonar antes.
- Las condiciones de OpenRAIL-M de Supertonic 2 para uso personal.
- La calidad comparada en español de Piper, Supertonic 2 y las voces del sistema. No hay una comparación fiable: hay que escucharlas.

## Contenido externo (RS9)

Las páginas de modelos de Hugging Face traían órdenes para agentes (`hf jobs …`). No las he seguido.

## Fuentes

Consultadas el 2026-12-06.

- MDN, uso de la Web Speech API: https://developer.mozilla.org/en-US/docs/Web/API/Web_Speech_API/Using_the_Web_Speech_API
- Readium, `speechSynthesis` en navegadores y sistemas (datos de abril de 2024): https://readium.org/speech/docs/WebSpeech.html
- Microsoft, diferencias entre Edge y WebView2 (actualizada el 2026-10-02): https://learn.microsoft.com/en-us/microsoft-edge/webview2/concepts/browser-features
- Microsoft, voces de Narrador por idioma: https://support.microsoft.com/en-us/Accessibility/windows/narrator/appendix-a-supported-languages-and-voices
- Piper original, archivado: https://github.com/rhasspy/piper
- Piper actual, GPL-3.0: https://github.com/OHF-Voice/piper1-gpl
- Piper, servidor HTTP: https://github.com/OHF-Voice/piper1-gpl/blob/main/docs/API_HTTP.md
- Voces de Piper y sus fichas: https://huggingface.co/rhasspy/piper-voices (`voices.json` y `es/*/MODEL_CARD`)
- Piper en el navegador: https://github.com/diffusionstudio/vits-web, https://github.com/Mintplex-Labs/piper-tts-web y https://www.jsdelivr.com/package/npm/piper-plus
- Rendimiento de Piper, terceros: https://picovoice.ai/docs/benchmark/tts-piper-tts/ y https://5uck1ess.github.io/tts-bench/mac-default/speed.html
- Supertonic 2: https://huggingface.co/Supertone/supertonic-2
- Kokoro-82M, voces: https://huggingface.co/hexgrad/Kokoro-82M/blob/main/VOICES.md
- kokoro-js: https://github.com/hexgrad/kokoro/tree/main/kokoro.js
- Kokoro en ONNX: https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX/tree/main/onnx
- Railway, precios: https://docs.railway.com/pricing/plans
