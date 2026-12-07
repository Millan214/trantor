# F2.4: voz de salida con ElevenLabs

Plan de la sesión del 2026-12-07. Paso: «Conectar ElevenLabs para la voz de salida» (RF3). Rama `feature/fase-2-4`. TDD (skill `tdd-workflow`), sin comentarios en el código, `make test` y `make lint` en verde al final y un commit por bloque lógico.

Parte de la decisión «ElevenLabs con voz local de respaldo» (2026-12-05) y del informe `docs/investigacion/2026-12-06-elevenlabs-voz-de-salida.md`. La voz local y el botón para elegir son de F2.5: aquí se deja el diseño preparado para esa preferencia, pero no se añade.

## Piezas

- `servidor/web/src/voz/texto-hablado.ts`: `prepararTextoParaVoz(texto, maximo = 600)`.
- `servidor/web/src/voz/cupo.ts`: `CupoDiario({archivo, campo, tope})`, con `CupoDeTranscripcion` (como hasta ahora) y `CupoDeVoz` encima.
- `servidor/web/src/voz/sintetizador.ts` (interfaz y `ErrorDeSintesis`), `servidor/web/src/voz/elevenlabs-tts.ts` (`crearSintetizadorElevenLabs`) y `servidor/web/src/voz/vigia.ts` (`VigiaDeCreditos`).
- `servidor/web/src/voz/registro-voz.ts`: también los eventos de síntesis.
- `servidor/web/src/protocolo.ts`: mensajes `voz`, `voz-fin` y `voz-no`, y `MOTIVOS_SIN_VOZ`.
- `servidor/web/src/conversacion/socket.ts`: `hablar(id, texto)` tras cada `respuesta`.
- `web/`: `conexion.ts` recibe tramas binarias, `voz/altavoz.ts` reproduce con Web Audio, `maquina.ts` y `useVoz.ts` llevan el estado de la voz y `BotonHablar` lo enseña.
- `despliegue/`: variables nuevas, validación en `arrancar.sh`, fuera del entorno de `tailscaled`, y el agente las rechaza.

## Diseño

### Dónde se sintetiza

En el servidor web. La clave no sale de él (RS4) y la PWA no habla con ElevenLabs: el audio llega por el WebSocket que ya existe, en tramas binarias. Así la CSP no cambia: ni `blob:`, ni `data:`, ni `elevenlabs` en `connect-src` o `media-src`. Una prueba de `cabeceras.test.ts` falla si alguno aparece.

### Petición a ElevenLabs

- `POST https://api.elevenlabs.io/v1/text-to-speech/{voz}/stream?output_format=mp3_44100_64`.
- Cuerpo exacto: `{"text", "model_id": "eleven_flash_v2_5", "language_code": "es"}`. Sin `voice_settings` ni `enable_logging` (este último solo vale en Enterprise).
- Cabeceras `xi-api-key`, `content-type: application/json` y `accept: audio/mpeg`. `redirect: "error"`.
- La respuesta debe ser `audio/mpeg`, 1 MiB como mucho (unos 2 min a 64 kbps; 600 caracteres son unos 40 s). Se lee a trozos y se pasa tal cual.
- Señal del turno más un plazo propio (`plazoMs`, 20 s por defecto, hasta el primer byte y para toda la respuesta).
- Errores con `ErrorDeSintesis.fallo`: 401 y 402 → `sin-creditos`; 429 → `limitada`; 5xx y red → `no-disponible`; plazo → `tiempo`; otro estado, otro tipo o demasiado grande → `respuesta`.
- Lee la cabecera `character-cost` si viene, solo para el registro.

### Texto que se manda (RS9, RS11)

Solo la respuesta que ve la persona, preparada con `prepararTextoParaVoz`:

1. quita los caracteres de control (los saltos pasan a espacio) y los invisibles de formato, y normaliza a NFC;
2. quita las marcas de markdown (`#`, `*`, `_`, `` ` ``, `>`, `[texto](url)` → `texto`, viñetas al principio de línea);
3. junta los espacios y recorta;
4. si pasa de `maximo` (600) caracteres, corta en el último final de frase (`.`, `!`, `?`, `…`) antes del límite y, si no hay ninguno, en el último espacio.

La longitud se cuenta como `max(Array.from(texto).length, texto.length)`: ElevenLabs puede contar unidades UTF-16 y así se cuenta de más, nunca de menos. Texto vacío tras prepararlo → no se habla, no se registra nada y no se manda ni `voz` ni `voz-no`: tras la `respuesta` no llega nada más de ese turno.

**Riesgo aceptado (RS11).** Todo lo que diga el agente, también contenido de la bóveda que cite en la respuesta, puede llegar a ElevenLabs dentro de esos 600 caracteres y quedar guardado allí (sin modo sin retención fuera de Enterprise). Se acepta para F2.4; F2.5 permitirá elegir la voz local.

### Cupo diario de voz (RS8)

`CupoDiario` generaliza el cupo de F2.3: `{archivo, campo, tope}`. `CupoDeTranscripcion` es `consumo-stt.json`, campo `segundos`, tope `minutos × 60`, con el mismo formato de archivo que hasta ahora (prueba de regresión que lee un archivo antiguo). `CupoDeVoz` es `consumo-tts.json`, campo `caracteres`, tope `CARACTERES_TTS_DIARIOS`. Mismas reglas: día de Madrid, 0600, temporal y `rename`, ilegible → agotado hoy, se reserva antes de llamar y no se devuelve.

### Vigía de créditos

`VigiaDeCreditos` consulta `GET https://api.elevenlabs.io/v1/user/subscription` al arrancar y cada 10 min. Lo que queda es `character_limit - character_count`. Estados:

- `disponible`: queda 240 o más;
- `agotado`: queda menos de 240, o hubo un 402 (o 401) al sintetizar; la marca del 402 dura hasta la siguiente consulta correcta que haya empezado después de ella (un 402 que llega con una consulta en marcha no lo borra esa consulta);
- `desconocido`: todavía no ha habido ninguna consulta correcta. No bloquea: se intenta sintetizar y el cupo propio sigue mandando.

Una consulta que falla o no se entiende no cambia nada: se queda lo último que se supo y la marca de un 402 sigue.

Con `agotado`, el turno no llama a ElevenLabs y responde `voz-no` con `sin-creditos`. La clave necesita el permiso de lectura de User para esa consulta; si no lo tiene, el vigía queda en `desconocido`.

### Protocolo

Tras `respuesta`, si la voz está activa:

- `{tipo:"voz", id, formato:"audio/mpeg"}`;
- tramas binarias de 16 KiB como mucho, con el audio tal cual llega;
- `{tipo:"voz-fin", id, bytes}`.

Si no se puede hablar: `{tipo:"voz-no", id, motivo}` con `MOTIVOS_SIN_VOZ` = `sin-creditos | tope-diario | fallida | sin-sintetizador`. No es un error de turno: la respuesta ya llegó y el turno está cerrado. Si se corta a mitad de audio, llega `voz-no` con `fallida` en lugar de `voz-fin`.

Un turno nuevo (`inicio` o `texto`), `cancelar` o cerrar el socket aborta la síntesis en curso con su propio `AbortController`; tras abortar no se manda nada más de esa voz, tampoco `voz-no`. Se envía con contrapresión: cada trama espera al callback de `socket.send`. La PWA descarta las tramas binarias que no siguen a una cabecera `voz` vigente.

Las tramas binarias no llevan id: se basan en que cada socket tiene como mucho una voz en curso y en que el WebSocket entrega en orden. Por eso el servidor corta la voz anterior antes de empezar otra. La PWA compara los bytes recibidos con los de `voz-fin` y, si no coinciden, no reproduce nada y avisa como `fallida` (RS9).

**F2.5.** La preferencia de voz (ElevenLabs, local o callada) irá en el mensaje del cliente o en el dispositivo; `hablar` ya recibe la decisión de si hablar y los motivos están en `MOTIVOS_SIN_VOZ` para que la PWA use la voz local cuando llegue `voz-no`.

### Variables (RS4)

Solo en el servicio web:

- `CLAVE_ELEVENLABS_TTS`, opcional. Mismo formato que la de STT (`[A-Za-z0-9_-]`, de 20 a 200). Se rechaza si es igual a `CLAVE_ELEVENLABS_STT`: cada clave con su alcance (Text to Speech y User) y su tope de créditos. Sin ella, cada respuesta lleva `voz-no` con `sin-sintetizador`.
- `VOZ_ELEVENLABS`, `^[A-Za-z0-9]{16,40}$`, obligatoria si hay clave.
- `CARACTERES_TTS_DIARIOS`, entero de 100 a 20000, por defecto 3000 (unos 1500 créditos al día con Flash).

Los errores nunca enseñan el valor. `arrancar-red.sh` quita la clave del entorno de `tailscaled` y el agente se niega a arrancar si la tiene. Al arrancar, `voz: síntesis activa` o `voz: síntesis desactivada`.

### Registro (RS8)

Una línea por respuesta con voz activa: `voz: {"evento":"hablada"|"sin-hablar","motivo","dispositivo","caracteres","creditos","bytes","ms","hoy"}`. `creditos` es la cabecera `character-cost` o `null`; `hoy` son los caracteres del día. Nunca el texto ni la clave.

### PWA

- `conexion.ts`: `binaryType = "arraybuffer"`, `alAudio(trozo)` para las tramas binarias, y entiende `voz`, `voz-fin` y `voz-no`.
- `voz/altavoz.ts`: Web Audio. `desbloquear()` es síncrono y reproduce un búfer de una muestra en silencio dentro del gesto (Safari en iOS lo exige). `empezar(id)`, `agregar(trozo)` (1 MiB como mucho; si pasa, se descarta esa voz), `terminar()` (`decodeAudioData` y `AudioBufferSourceNode`) y `callar()`. El audio se trata como bytes no fiables: solo lo decodifica el navegador, sin `blob:` ni `<audio>`.
- `maquina.ts`: campos `voz` (`callada | preparando | hablando`) y `avisoDeVoz`.
- `useVoz.ts`: `pulsar` y `enviarTexto` llaman a `desbloquear()` y `callar()` de forma síncrona antes de cualquier `await`.
- `BotonHablar`: «Giskard está hablando…» mientras suena y el aviso de `voz-no`. Sin estilos en línea (CSP).

## Sin comprobar hasta probar en la cuenta y en un móvil

1. Que `language_code: "es"` se acepte con `eleven_flash_v2_5` en el endpoint `/stream`.
2. Que llegue la cabecera `character-cost` y cuánto cobra de verdad un carácter de Flash.
3. Si la consulta de suscripción funciona con una clave restringida a Text to Speech y User.
4. Que Safari en iOS reproduzca tras `desbloquear()` aunque la respuesta tarde varios segundos en llegar.
5. La latencia real desde Railway hasta el primer sonido.

## Voces elegidas por la persona (2026-12-07)

`VOZ_ELEVENLABS` en el servicio web es `aPujh6S6yqHdNZ7Rn18L`, narrador de España, la voz por defecto. Otras voces que le gustan, para un selector futuro:

| Voice ID | Cómo es |
| --- | --- |
| `QtPMrakdgePQIUwOX7Ut` | Narrador grave, España |
| `PRfCKe8kdrG3nuXOAnoH` | Oscura, de monstruo |
| `QK4xDwo9ESPHA4JNUpX3` | Argentina |
