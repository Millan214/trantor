# F2.3: transcripción en el servidor con Scribe y cuadro de texto de respaldo

Plan de la sesión del 2026-12-07. Paso: «Transcribir la voz en el servidor web». Rama `feature/fase-2-3`. TDD (skill `tdd-workflow`), sin comentarios en el código, `make test` y `make lint` en verde al final y un commit por bloque lógico.

Decisión de partida: `.claude/decisions.md` (2026-12-07, voz) y `docs/decisiones/2026-12-07-voz-transcripcion-y-respaldo.md`. Medido en la cuenta: Scribe v2 por lotes gasta ~17 créditos por minuto y tarda 1,6 s para 53 s de audio. El saldo de créditos tarda minutos en moverse, así que el servidor cuenta los segundos por su cuenta.

## Piezas

- `servidor/web/src/protocolo.ts`: mensaje `texto`, estado `transcribiendo`, mensaje `transcripcion` y cinco códigos de error nuevos.
- `servidor/web/src/voz/`: `cupo.ts` (tope diario), `transcriptor.ts` (interfaz y error tipado), `scribe.ts` (ElevenLabs) y `registro-voz.ts` (una línea por uso).
- `servidor/web/src/conversacion/`: el manejador recibe texto, no audio; `socket.ts` transcribe antes de pensar y acepta turnos escritos.
- `web/`: fase `transcribiendo`, «Has dicho: …» y `CuadroDeTexto`.
- `despliegue/`: variables nuevas, validación en `arrancar.sh`, fuera del entorno de `tailscaled`, y el agente las rechaza.

## Diseño

### Protocolo

- **Cliente, nuevo:** `{tipo:"texto", id, proyecto, texto}` con esas claves exactas. `texto` de 1 a `MAXIMO_TEXTO` = 2000 caracteres (contados con `Array.from`) y sin caracteres de control salvo `\n` ni invisibles de formato (U+200B–U+200F, U+202A–U+202E, U+2060–U+2069, U+FEFF y sustitutos sueltos: se rechazan); se normaliza a NFC. La PWA los quita antes de enviar. `MAXIMO_MENSAJE` pasa de 1024 a 8192 bytes. `LIMITES.bytesPorTurno` baja de 2 MiB a 1 MiB: 120 s caben hasta unos 70 kbps.
- **Servidor:** `ESTADOS` = `recibiendo | transcribiendo | pensando`. `{tipo:"transcripcion", id, texto}` se manda antes de `pensando`.
- **Errores nuevos** con su frase en `MENSAJES_DE_ERROR`:
  - `sin-voz`: menos de 0,5 s de audio o transcripción vacía;
  - `transcripcion-fallida`: 429, 5xx, tiempo agotado o respuesta mal formada;
  - `sin-creditos`: 401 o 402 de ElevenLabs;
  - `tope-diario`: se ha llegado a `MINUTOS_STT_DIARIOS`;
  - `sin-transcriptor`: no hay `CLAVE_ELEVENLABS_STT`.
- `CODIGOS_CON_RESPALDO` = esos cinco. Con cualquiera, la PWA abre el cuadro de texto.

### Variables (RS4)

- `CLAVE_ELEVENLABS_STT`, opcional. Sin ella el servidor arranca y cada turno de voz responde `sin-transcriptor`. Formato `[A-Za-z0-9_-]`, de 20 a 200 caracteres. Los errores nunca enseñan el valor. Es una clave solo con Speech to Text y su propio tope de créditos en ElevenLabs.
- `MINUTOS_STT_DIARIOS`, opcional, entero de 1 a 120, por defecto 10.
- Solo en el servicio web. `arrancar-red.sh` las quita del entorno de `tailscaled` y el agente se niega a arrancar si las tiene.

### Cupo diario (RS8)

`CupoDeTranscripcion` en `/datos/web/consumo-stt.json` (0600, temporal y `rename`, carpeta comprobada con `comprobarCarpeta` y lectura con `leerSinEnlaces`). El día es el de Europe/Madrid (`Intl`). Antes de llamar a Scribe reserva `max(ceil(ms/1000), ceil(bytes/2000))` segundos: el tiempo de reloj del turno o lo que duraría ese audio a 16 kbps, lo que sea mayor. ElevenLabs cobra la duración real del audio, y sin la cuenta por bytes un cliente podría mandar 1 MiB en un segundo. La PWA pide a `MediaRecorder` 16 kbps (`audioBitsPerSecond`), así que con webm/opus la estimación casi coincide; si Safari graba AAC a más, se cuenta de más (falla cerrado). Riesgo que queda: un cliente que codifique a menos de 16 kbps puede gastar hasta ~2 veces lo contado por turno; el tope de créditos propio de la clave en ElevenLabs es la última barrera. Si no caben, `tope-diario`.

**Sin devolución (decisión de seguridad, falla cerrado):** lo reservado no se devuelve aunque Scribe falle o el turno se cancele. El saldo de ElevenLabs tarda minutos en moverse y no se sabe si una petición fallida llegó a cobrarse, así que es mejor quedarse corto que pasarse.

**Archivo ilegible (falla cerrado):** si `consumo-stt.json` está corrupto, el día de hoy cuenta como agotado (se guarda con la marca `ilegible`, también tras reiniciar) y al día siguiente vuelve a empezar. Al cliente le llega `tope-diario`, pero el registro dice `"motivo":"cupo-ilegible"` para distinguirlo. Los turnos escritos siguen.

### Transcriptor

- Interfaz `Transcriptor { transcribir(audio, formato, señal) }` y `ErrorDeTranscripcion` con `fallo`: `sin-creditos`, `limitada`, `no-disponible`, `tiempo`, `respuesta`.
- `crearTranscriptorScribe({clave, fetch, plazoMs: 30000})`: `POST https://api.elevenlabs.io/v1/speech-to-text`, cabecera `xi-api-key`, `FormData` con `file` (Blob del tipo grabado, `turno.webm` o `turno.mp4`), `model_id=scribe_v2`, `language_code=spa`, `tag_audio_events=false`, `diarize=false`. `AbortSignal.any` con el plazo. 401 y 402 → `sin-creditos`; 429 → `limitada`; 5xx y red → `no-disponible`. Respuesta de 256 KiB como mucho, `application/json`, con `text` de tipo texto; se quitan los caracteres de control y los invisibles de formato, se normaliza a NFC, se recorta y se corta a `MAXIMO_TEXTO`. Vacío → `sin-voz`.
- **`keyterms` fuera por ahora.** La documentación dice «lista de textos» pero no cómo va en multipart, y además cobra un 20 % más por petición. Se prueba en la cuenta antes de añadirlo.

### Turno

- `ManejadorDeTurno` recibe `PeticionDeTurno {id, proyecto, dispositivo, texto, origen: "voz" | "texto"}`.
- Voz, al recibir `fin`: menos de 0,5 s → `sin-voz`; sin transcriptor → `sin-transcriptor`; el cupo no da → `tope-diario`; si no, `estado: transcribiendo`, transcribe con la señal del turno, manda `transcripcion`, `estado: pensando`, manejador y `respuesta`. El `pensarMs` de siempre cubre las dos esperas y cerrar el socket cancela la llamada.
- Texto: mismas comprobaciones que `inicio` (turno abierto, turnos por minuto y proyecto) y directo a `pensando`. Las dos rutas comparten `responder`.
- Provisional (hasta F2.6): «Anotado para «X». El asistente responderá en F2.6.». La transcripción solo viaja como dato (RS9).
- Registro (RS8): una línea por uso en stdout, `voz: {"evento":"transcrita"|"rechazada","motivo","dispositivo","segundos","ms","hoy"}`. Nunca el texto ni la clave.

### PWA

- `conexion.ts` entiende `transcripcion` y el estado `transcribiendo`.
- `maquina.ts`: fase `transcribiendo`, campos `transcripcion` y `escribir`; eventos `transcripcion` y `texto-enviado`; `error-de-turno` lleva el `codigo` y abre `escribir` si está en `CODIGOS_CON_RESPALDO`.
- `useVoz.ts`: `enviarTexto(texto)`.
- `componentes/CuadroDeTexto.tsx`: `textarea` con `maxLength` = `MAXIMO_TEXTO` y botón «Enviar». Sale cuando `escribir` o con el botón fijo «Escribir».
- «Has dicho: …» solo como texto de React. Sin estilos en línea (CSP).

### Red

node llama a `https://api.elevenlabs.io` directamente. `tailscaled` en userspace no toca el tráfico de salida de los procesos, así que no pasa por la tailnet.

## Sin comprobar hasta probar en la cuenta

1. Cómo va `keyterms` en multipart.
2. Que Scribe acepte el `audio/mp4` de Safari y el webm/opus de Chrome tal cual.
3. Si una clave sin créditos responde 401 o 402 (se tratan igual).
4. La latencia real desde Railway.
