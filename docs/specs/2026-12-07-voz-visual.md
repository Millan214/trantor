# Voz visual: anillo de `voice-ring` alrededor del botón de hablar

Sesión del 2026-12-07. Rama `feature/voz-visual`, sobre `feature/fase-2` con F2.5. La persona pidió usar la librería visual de libraries.dev. En F2.1, `voice-glow` quedó como candidata para el botón de hablar, pero sigue bloqueada por la CSP (ver más abajo), así que se usa `voice-ring`, de la misma librería y del mismo autor. TDD, sin comentarios en el código.

## Paquete

- `voice-ring` **0.2.0**, fijada exacta en `web/package.json`. Licencia MIT (Jakub Antalik, repositorio `Jakubantalik/Libraries.dev`). `package-lock.json` guarda `resolved` y `integrity` (`sha512-o9zpE/SV3OLOezGq8r47l3vuXi2SjlU6UyJxnll6KHpRSbCu3JojAWfT+/b9RD1odZlFqUJ1qXBg8hcusEymPg==`).
- Solo pide `react` y `react-dom` `>=18` como pares. No tiene dependencias ni scripts de instalación (solo `build`, `typecheck` y `prepublishOnly`).
- La copia instalada en `node_modules/voice-ring` es idéntica byte a byte a la que se revisó antes de instalar.

### Revisión del código (RS10)

Se buscó en `dist/index.es.js` y `dist/index.cjs`:

| Qué | Resultado |
| --- | --- |
| `fetch`, `XMLHttpRequest`, `WebSocket`, `EventSource`, `sendBeacon` | nada |
| `eval`, `new Function`, `import()`, `importScripts`, WebAssembly | nada |
| `Worker`, `SharedWorker`, `blob:`, `createObjectURL` | nada |
| Elemento `<style>` (JSX `"style"`, `createElement("style")`), `.sheet`, `insertRule`, `adoptedStyleSheets`, `CSSStyleSheet`, `setAttribute("style")`, `innerHTML`, `textContent =` | nada |
| `localStorage`, `sessionStorage`, `indexedDB`, `document.cookie`, `postMessage` | nada |
| `getUserMedia` | solo dentro de `useMicrophone`, que no usamos |

Para dibujar usa un `<canvas>` 2D (y `OffscreenCanvas` si existe) y una pasada pequeña en WebGL con dos sombreadores fijos, solo para el efecto de lente al borde de la pantalla. Escribe en `element.style` con CSSOM (el `style` de React en el canvas), algo que `style-src 'self'` permite. El canvas lleva `role="img"` y una etiqueta en inglés; lo envolvemos en un `div` con `aria-hidden`. Para analizar abre su propio `AudioContext`, compartido entre sus instancias, con un `AnalyserNode` por stream y nada conectado a la salida.

## CSP

`servidor/web/src/cabeceras.ts`: `default-src 'self'`, `script-src 'self'`, `style-src 'self'`, `worker-src 'self'`, `connect-src 'self' ws(s)://origen`. `voice-ring` no necesita nada más.

Se comprobó así:
- `npm run build` pasa `comprobar-dist`, que ahora también señala cualquier elemento `style` creado desde JavaScript (`fn("style", {…})` con comillas o con acentos graves). La regla salta con los dos `dist` de `voice-glow` 0.5.0 y no con el bundle de la PWA, ni con el `createElement(\`style\`)` interno de react-dom, que solo se usa con `precedence`.
- El build se sirvió en `127.0.0.1` con las cabeceras de `cabecerasDeSeguridad` y se abrió en Chromium. En la consola no aparece ningún «Refused to…», ningún `securitypolicyviolation` y ningún `<style>` en el documento. El canvas pinta en reposo y pasa a `processing` al enviar texto. El único error de consola es el registro del service worker en el navegador integrado de la prueba, que no tiene que ver con la CSP.

## Cómo encaja

- `web/src/componentes/AnilloDeVoz.tsx`: `VoiceRing` de 320 px, `theme="dark"`, el espectro propio del anillo y sin `hoverBend`. Va detrás del botón: el hueco del anillo en reposo (unos 60 px de radio) coincide con el botón, que pasa de 10rem a 7rem. Es el centro visual de la zona de hablar y el botón sigue siendo el mismo `<button>` con su `aria-pressed`.
- `estadoDelAnillo(estado)`:

| Fase / voz | `state` | Qué lo mueve |
| --- | --- | --- |
| `escuchando` | `listening` | el `MediaStream` del micrófono que ya da `useVoz` (nunca `useMicrophone`) |
| `enviando`, `transcribiendo`, `pensando` | `processing` | el movimiento de trabajo del anillo |
| `reposo` con la voz `hablando` (ElevenLabs) | `speaking` | `level` = `Altavoz.nivel()` |
| `reposo` con la voz `hablando` (voz del móvil) | `speaking` | `nivelSintetico`: dos senos suaves entre 0,2 y 0,6, porque `speechSynthesis` no da audio |
| lo demás (`reposo`, `pidiendo-permiso`, `error`, voz `preparando`) | `idle` | la respiración lenta del anillo |

- `Altavoz.nivel()` (`web/src/voz/altavoz.ts`): un `AnalyserNode` (fftSize 1024) creado una vez por contexto. La fuente se conecta a `destination` como antes y, además, al analizador, que no se conecta a nada. La reproducción no cambia. Devuelve `min(1, RMS × 4)` mientras suena y 0 si no suena nada, sin Web Audio o tras `callar`.
- `useVoz` expone `nivelDelAltavoz()`. El anillo lo lee en cada fotograma con un getter, sin volver a pintar React.
- **Menos movimiento:** `web/src/animaciones.ts` (`useAnimaciones`, `animacionesPermitidas`) es el único sitio que decide si hay animación. Hoy sigue `prefers-reduced-motion: reduce` y, cuando lo pide, el anillo recibe `paused`. El interruptor de RF10 se enchufará ahí.
- **CSS:** desaparecen `.aura-anillo` y las animaciones `latido` y `respiracion`. Se queda el bloque global de `prefers-reduced-motion`.

## Por qué no `thinking-orbs`

Mete un elemento `<style>` en el documento, que `style-src 'self'` bloquea.

## `voice-glow`: sigue bloqueada

`voice-glow` 0.5.0 pinta todo su aspecto con una hoja de estilos que genera en tiempo de ejecución, para cada instancia (con el id de `useId`, el radio medido, el tema y las props). La mete como un elemento `<style>` desde JSX: `te("style", { children: … })` en `dist/index.es.js` y `X.jsx("style", …)` en `dist/index.cjs`. `style-src 'self'` lo bloquea y el brillo no se vería. La función que genera la hoja no se exporta. Ya estaba descartada en F2.2 («queda para decidir»). Opciones para la persona:

1. Añadir `'unsafe-inline'` a `style-src` (o a `style-src-elem`). Es lo más sencillo, pero debilita la CSP de toda la PWA (RS3).
2. Un hash `'sha256-…'` de la hoja. Solo vale si se fijan todas las props, el tema y `borderRadius`, y si el id de `useId` no cambia: cualquier cambio en el árbol borra el brillo sin avisar. Es frágil incluso con una prueba que lo vigile.
3. Parchear el paquete para que meta su CSS con una hoja construible (`adoptedStyleSheets`), que la CSP no bloquea. A cambio, mantenemos un parche sobre código de terceros (RS10).
4. Quedarse sin `voice-glow`: `voice-ring` cubre el botón y un brillo propio en CSS se puede mover con las mismas fuentes de nivel.

## Pruebas

- `tests/altavoz.test.ts`: el nivel es 0 sin sonar. Se mide con un analizador que no toca la reproducción (fuente → `destination` y analizador; el analizador no va a ninguna parte). Vuelve a 0 al acabar o al callar, y el analizador se reutiliza.
- `tests/anillo-de-voz.test.tsx`: la tabla de estados, el nivel según la fuente, el rango del nivel sintético, `animacionesPermitidas` y `useAnimaciones` (sigue los cambios y deja de escuchar al desmontar), que el anillo sea decorativo y se pause con menos movimiento, que siga las fases dentro de `BotonHablar` y que `useVoz` dé el nivel del altavoz.
- `tests/animacion.test.tsx`: las dependencias permitidas son `react`, `react-dom` y `voice-ring` (fijada a `0.2.0`). Siguen prohibidos `voice-glow`, `useMicrophone`, `hoverBend`, el `style={…}` de React y `innerHTML`. Solo `AnilloDeVoz.tsx` importa `voice-ring`.
- `tests/comprobar-dist.test.ts`: la regla nueva del elemento `style` creado desde JS.
- `tests/preparacion.ts`: en jsdom, `HTMLCanvasElement.getContext` devuelve `null`, y el anillo no dibuja.

## Pendiente

- Probarlo en el móvil: el anillo escuchando y hablando con ElevenLabs y con la voz del móvil, y el rendimiento en reposo.
- En iOS, `voice-ring` abre un segundo `AudioContext` (el suyo, para analizar el micrófono) además del del altavoz. Hay que comprobar en Safari que escuchar no apaga ni silencia la voz de salida.
