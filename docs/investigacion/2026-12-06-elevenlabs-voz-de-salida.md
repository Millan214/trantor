# ElevenLabs para la voz de salida

Pregunta: ¿cómo se conecta ElevenLabs como voz principal (F2.4, RF3)? Modelos, streaming por WebSocket desde Node, planes, claves restringidas, consulta de créditos para el cambio automático a la voz local y retención de datos (RS4, RS8, RS11).

Parte de la decisión tomada «ElevenLabs con voz local de respaldo» (2026-12-05). Completa lo que ya decía `docs/investigacion/2026-12-06-stack-servidor-y-autenticacion.md` sobre el WebSocket.

## Respuesta corta

- `eleven_flash_v2_5` por el WebSocket `stream-input` es la opción para hablar en tiempo real. Tarda unos 100 ms, habla español y por API cuesta 0,5 créditos por carácter. Los modelos v3 y v4 no se aceptan en ese WebSocket.
- Starter cuesta 6 USD al mes con 30 000 créditos, unos 60 000 caracteres de Flash. Son unas 7 respuestas de 300 caracteres al día.
- Cada clave se limita por endpoint, con un tope de créditos propio y una caducidad. Los créditos que quedan se calculan con `GET /v1/user/subscription`, y el agotamiento llega como `402 insufficient_credits`.
- Sin Enterprise no hay modo sin retención: ElevenLabs guarda el texto y el audio en Estados Unidos. Se puede desactivar que los use para entrenar.

## Opciones

### Modelos

| Modelo | Latencia (mediana) | Español | Créditos por carácter (API) | Precio API | WebSocket `stream-input` | Para qué |
| --- | --- | --- | --- | --- | --- | --- |
| `eleven_flash_v2_5` | ~100 ms | Sí (32 idiomas) | 0,5 | 0,04 USD / 1 000 car. | Sí, el recomendado | Conversación |
| `eleven_v4_turbo` | ~100 ms | Sí (90+) | 0,5 (Turbo) | 0,04 USD / 1 000 car. | **No**: el endpoint rechaza los `eleven_v4*`. Solo por HTTP o por el WebSocket de Text to Dialogue | Más expresivo en tiempo real |
| `eleven_v3_conversational` | ~165 ms | Sí (70+) | 0,5 | 0,04 USD / 1 000 car. | **No** (`eleven_v3*` rechazado) | Conversación expresiva por otras vías |
| `eleven_multilingual_v2` | Mayor que Flash | Sí (29) | 1 | 0,08 USD / 1 000 car. | Sí, y es el modelo por defecto si no se indica | Textos largos, más estable |
| `eleven_v4` / `eleven_v3` | Sin cifra | Sí | 1 | 0,08 USD / 1 000 car. | **No** | Máxima calidad, sin prisa |
| `eleven_turbo_v2_5` | — | Sí | 0,5 | — | — | Obsoleto: usar Flash v2.5 |

ElevenLabs no publica una medida de calidad por idioma. Flash prioriza la velocidad y v4 la calidad.

### Planes

| Plan | USD/mes | Créditos/mes | Flash por API (0,5 cr./car.) | Notas |
| --- | --- | --- | --- | --- |
| Free | 0 | 10 000 | ~20 000 car. | Sin licencia comercial. Las voces de la Voice Library no se usan por API |
| Starter | 6 (1 USD el primer mes) | 30 000 | ~60 000 car. | Licencia comercial. Los créditos sin usar se acumulan hasta dos meses |
| Creator | 22 (11 USD el primer mes) | 121 000 | ~242 000 car. | |
| Pro | 99 | 600 000 | ~1,2 M car. | |

- **Al agotar los créditos.** Las suscripciones nuevas ya no tienen excedente automático. Se recargan con saldo de pago por uso, que caduca a los 12 meses. Con el saldo a cero y sin recarga automática, el servicio se para, sin deuda. Para RF3 está bien: no hay gasto sorpresa (RS8).
- **Cifras que no cuadran.** `/pricing/api` habla de 150 000 caracteres de Flash incluidos en el plan de 6 USD, y no de 60 000. Dice que cada plan descuenta créditos «a su propio ritmo», sin darlo. Ver «Sin comprobar».

### Claves de API

| Restricción | Qué permite | Dónde se configura | Para Trantor |
| --- | --- | --- | --- |
| **Alcance por endpoint** | Cada función con «Access» o «No Access» (Text to Speech, Speech to Text, Dubbing…). Para los recursos User, Workspace e History, el changelog de 2024 habla de «Read» o «Read and Write». Un tercero dice que hoy User solo tiene «No Access» o «Access» | https://elevenlabs.io/app/settings/api-keys, al crear o editar la clave | Solo Text to Speech, Speech to Text si se usa Scribe, y User para leer los créditos. Nada más |
| **Tope de créditos por clave** | Un límite propio de créditos para esa clave | En la misma página | Un tope algo por debajo del plan, para que una clave filtrada no vacíe la cuenta (RS8) |
| **IP permitidas** | De 1 a 100 IP o rangos públicos. Desde otra IP, 403 | En la misma página | **No sirve en Hobby:** Railway solo da IP de salida fijas en Pro |
| **Caducidad** | Solo en claves de usuario: «Expire After» de 15 minutos a 30 días, o «Never» (por defecto). Caducada, 401 | Al crear o editar | Rotación a mano, como el resto de secretos (RS4) |
| **Cuentas de servicio** | Claves que no dependen de una persona y no caducan | Workspace settings → Service Accounts. Solo para clientes con varios puestos | No aplica con un solo puesto |
| **Tokens de un solo uso** | `POST /v1/single-use-token/{tipo}`, con tipo `tts_websocket`, `realtime_scribe` o `batch_scribe`. Caducan en 15 min y se gastan al usarse | Los crea el servidor con la clave | Permiten que la PWA hable con ElevenLabs sin ver la clave |

## Detalles

### Streaming por WebSocket desde Node

- **Dirección.** `wss://api.elevenlabs.io/v1/text-to-speech/{voice_id}/stream-input?model_id=eleven_flash_v2_5&output_format=…`. Hay hosts regionales: `api.us`, `api.eu.residency`, `api.in.residency` y `api.sg.residency`.
- **Clave.** En la cabecera `xi-api-key`, como hace el ejemplo oficial en TypeScript con el paquete `ws`. También puede ir en el primer mensaje.
- **Mensajes:**
  1. el primero lleva `text: " "` y, si hace falta, `voice_settings` (`stability`, `similarity_boost`, `style`, `use_speaker_boost` y `speed` de 0,7 a 1,2) y `generation_config.chunk_length_schedule`, por defecto `[120, 160, 250, 290]`;
  2. luego, trozos de texto que acaban en espacio, con `flush: true` al final de cada turno;
  3. `text: ""` cierra.
- **Respuestas.** Llega `audio` en base64 (MP3 por defecto), con `alignment` opcional, hasta un mensaje con `isFinal: true`.
- **Tiempos.** La conexión se cierra tras 20 s sin texto (`inactivity_timeout`, máximo 180). Con un espacio se mantiene abierta. El primer audio no se genera hasta reunir 120 caracteres, salvo con `flush` o un `chunk_length_schedule` más bajo.
- **Encaje.** El servidor web recibe el texto de `claude` a trozos, lo manda al WebSocket y reenvía el audio a la PWA por su propio WebSocket. La alternativa es un token `tts_websocket` para que la PWA se conecte directamente.

### Créditos que quedan, para RF3

- **Consulta.** `GET https://api.elevenlabs.io/v1/user/subscription` con `xi-api-key` devuelve:
  - `character_count` (usados) y `character_limit` (límite del periodo); lo que queda es la resta;
  - `next_character_count_reset_unix`, que dice cuándo se renuevan.
  No existe un campo de «créditos restantes».
- **En tiempo real.** Cuando no hay créditos, la API responde `402` con `code: "insufficient_credits"`. Por concurrencia o ritmo, `429` (`concurrent_limit_exceeded`, `rate_limit_exceeded`). El campo `status` está obsoleto: hay que usar `code`. Algunas páginas de ayuda antiguas hablan de `quota_exceeded` con 401.
- **Propuesta de cambio automático:**
  - consultar la suscripción al arrancar y cada pocos minutos;
  - pasar a la voz local si lo que queda baja de un umbral, por ejemplo la longitud de una respuesta;
  - pasar también, y anotarlo (RS8), ante un `402`, un `401` o un cierre del WebSocket con error;
  - volver a ElevenLabs cuando `next_character_count_reset_unix` haya pasado y la consulta lo confirme.

### Retención de datos (RS11)

- **Modo sin retención.** Se activa con `enable_logging=false` en cada petición, y cubre `/v1/text-to-speech/`, el WebSocket de texto a voz y `/v1/speech-to-text/`. **Solo para algunos clientes Enterprise**, sobre todo de sanidad y banca.
- **Sin ese modo:**
  - el historial de generaciones está activado;
  - se puede borrar por API, pero los registros de depuración y moderación pueden conservar datos, y las copias duran hasta 30 días;
  - la política de privacidad (actualizada el 2026-12-04) no da plazo para el texto ni para el audio. Solo dice que lo que generan sobre tu voz se guarda como mucho 3 años desde la última interacción.
- **Entrenamiento.** ElevenLabs usa las entradas y salidas para investigar y entrenar sus modelos por interés legítimo. Se desactiva en «Terms and Privacy» → «Data use» de la cuenta, y solo vale desde ese momento.
- **Ubicación.** Los datos se guardan en Estados Unidos. Para el EEE, el responsable es ElevenLabs Poland sp. z o.o.

## Recomendación (mía)

1. **Modelo:** `eleven_flash_v2_5` por `stream-input`, con `model_id` siempre explícito. Si no se indica, el endpoint usa `eleven_multilingual_v2`, que cuesta el doble. Probar `eleven_v4_turbo` por HTTP si Flash suena plano en español.
2. **Plan:** Starter, de 6 USD al mes. Medir el gasto un mes real y subir a Creator solo si la voz local salta demasiado pronto. Es un gasto nuevo y lo decide la persona.
3. **Clave:**
   - una sola, en `ELEVENLABS_API_KEY` del servicio web, nunca en el del agente ni en la PWA (RS4, RS6). *Nota del 2026-12-07: se sustituyó por dos claves en el servicio web, `CLAVE_ELEVENLABS_STT` (F2.3) y `CLAVE_ELEVENLABS_TTS` (F2.4), cada una con su alcance y su tope de créditos;*
   - alcance: solo Text to Speech, User para la consulta de créditos y Speech to Text si se adopta Scribe;
   - tope de créditos por clave;
   - caducidad: «Never» con rotación a mano, o 30 días si se acepta rotarla cada mes;
   - sin IP permitidas mientras el plan de Railway sea Hobby.
4. **Cambio automático:** como en «Créditos que quedan, para RF3». El botón de RF3 muestra la voz que suena y el motivo del cambio.
5. **Privacidad:** desactivar el entrenamiento en «Data use» antes de la primera llamada. Asumir que el texto de las respuestas queda en ElevenLabs. Si Giskard va a leer en voz alta contenido sensible de la bóveda, decidir antes si eso puede salir (RS11): por ejemplo, que esas respuestas usen siempre la voz local.

## Sin comprobar

- Cuántos caracteres de Flash da de verdad Starter por API: `/pricing` dice 30 000 créditos a 0,5 por carácter (60 000), y `/pricing/api`, 150 000. Se resuelve con una llamada de prueba y `character_count` antes y después.
- El nombre exacto del permiso que necesita `GET /v1/user/subscription` y si hoy es «Access» o «Read». La documentación oficial no lo dice.
- Si el tope de créditos por clave se renueva cada mes o es total, y qué error devuelve al llegar a él.
- Qué error o código de cierre manda el WebSocket `stream-input` cuando se acaban los créditos.
- Los formatos de salida exactos que acepta `output_format` en el WebSocket y si alguno depende del plan. La referencia no los lista.
- Si los hosts de residencia en la UE (`api.eu.residency.elevenlabs.io`) están abiertos a planes de pago normales.
- Que `eleven_v4_turbo` cuente como «Turbo» en el precio, a 0,5 créditos por carácter. Las páginas de precios hablan de «Flash/Turbo» sin nombrar los modelos.
- La calidad de Flash v2.5 frente a v4 Turbo en español. No hay una medida oficial por idioma.

## Contenido externo (RS9)

Las páginas de documentación de ElevenLabs piden a los agentes leer `https://elevenlabs.io/docs/llms.txt`. La de autenticación pide ejecutar `npx -y @elevenlabs/cli@latest onboard init`, que iniciaría sesión o crearía una cuenta y una clave. No he seguido ninguna de las dos.

## Fuentes

Consultadas el 2026-12-06.

- ElevenLabs, modelos: https://elevenlabs.io/docs/overview/models
- ElevenLabs, precios: https://elevenlabs.io/pricing
- ElevenLabs, precios de la API: https://elevenlabs.io/pricing/api
- ElevenLabs, facturación: https://elevenlabs.io/docs/overview/administration/billing
- ElevenLabs, pago por uso: https://elevenlabs.io/docs/overview/administration/pay-as-you-go
- ElevenLabs, WebSocket de texto a voz: https://elevenlabs.io/docs/api-reference/text-to-speech/v-1-text-to-speech-voice-id-stream-input
- ElevenLabs, guía de texto a voz en tiempo real: https://elevenlabs.io/docs/eleven-api/guides/how-to/websockets/realtime-tts
- ElevenLabs, WebSockets de TTS frente a Text to Dialogue: https://elevenlabs.io/docs/eleven-api/guides/how-to/websockets/tts-vs-ttd-websockets
- ElevenLabs, claves de API: https://elevenlabs.io/docs/overview/administration/workspaces/api-keys
- ElevenLabs, autenticación: https://elevenlabs.io/docs/api-reference/authentication
- ElevenLabs, autenticación y gestión de claves (blog, actualizado el 2026-11-03): https://elevenlabs.io/blog/api-authentication-and-key-management
- ElevenLabs, changelog del 2024-12-03: https://elevenlabs.io/docs/changelog/2024/12/3
- ElevenLabs, tokens de un solo uso: https://elevenlabs.io/docs/api-reference/tokens/create
- ElevenLabs, suscripción del usuario: https://elevenlabs.io/docs/api-reference/user/subscription/get
- ElevenLabs, errores: https://elevenlabs.io/docs/eleven-api/resources/errors
- ElevenLabs, errores 400 y 401 (ayuda): https://elevenlabs.io/docs/help-center/technical/api-error-code-400-or-401
- ElevenLabs, modo sin retención: https://elevenlabs.io/docs/developers/resources/zero-retention-mode
- ElevenLabs, política de privacidad (actualizada el 2026-12-04): https://elevenlabs.io/privacy-policy
- Tercero, permiso User de las claves: https://spokenaac.com/blog/elevenlabs-api-key-not-working/
- Railway, IP de salida fijas: https://docs.railway.com/reference/static-outbound-ips
