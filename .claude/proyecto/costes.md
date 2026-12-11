# Costes y límites

El servidor debería caber en los 20 USD de uso que incluye el plan Pro de Railway. Estimación propia: un contenedor con Claude Code, ~1 GB de RAM todo el mes y poca CPU, saldría en 10–15 USD.

| Concepto | Precio | Nota |
| --- | --- | --- |
| Plan Pro de Railway | 20 USD/mes | Incluye 20 USD de uso |
| RAM | 10 USD por GB al mes | Se cobra lo usado |
| CPU | 20 USD por vCPU al mes | Se cobra lo usado |
| Volumen | 0,15 USD por GB al mes | Bóveda y repositorios |
| Salida de red | 0,05 USD por GB | |
| Máquinas virtuales (sandboxes) | 50 USD por GB de RAM y 50 USD por vCPU al mes | No usarlas para algo siempre encendido |

Precios de https://docs.railway.com/pricing/plans, consultados el 2026-12-05.

- **Plan actual: Hobby.** La API de Railway lo confirma el 2026-12-06. Hobby cuesta 5 USD al mes con 5 USD de uso incluidos y volúmenes de hasta 5 GB, y no tiene copias del volumen ni programadas ni manuales. La tabla de arriba y la decisión del 2026-12-05 cuentan con Pro.
- **Copias del volumen (Pro):** se cobran como el volumen, 0,15 USD por GB al mes, solo por los datos propios de cada copia. Con `/datos` en ~112 MB, son céntimos.
- **Copias en tu ordenador (F1.10):** gratis.

- **Servidor interno del agente (F1.8):** el proceso Node en reposo usa unos 18 MB, medido en Docker local el 2026-12-06. Son menos de 0,20 USD al mes.
- **Servicio web (F2.2):** medido en Docker local el 2026-12-07 con `docker stats`, en reposo y tras 40 s.
  - El contenedor con un `tailscale` simulado usa 43 MiB. De eso, el proceso `node` del servidor tiene unos 31 MiB de memoria anónima, y el `tailscaled` simulado, que también es un `node`, unos 9 MiB.
  - El `tailscaled` real, sin sesión, usa 6,4 MiB. Con sesión, con el netstack en userspace y la conexión a DERP, usará más: no se puede medir sin un nodo real.
  - Estimación: 50–80 MB, unos 0,5–0,8 USD al mes. Es menos que los 80–120 MB de la especificación. La RAM real se mira en Railway.
  - **Medido en Railway el 2026-12-07** con `railway metrics`: 63 MB en reposo, 68 MB de media y 84 MB de máximo en la primera hora. Unos 0,7 USD al mes.
- **`claude -p` en el agente (F2.6):** sin servicio nuevo. **Medido en Railway el 2026-12-11** con `railway metrics`: el agente usa unos 25 MB en reposo tras arrancar, con picos de 200–500 MB durante un turno. Con la primera versión se quedaba en 380 MB después de cada turno; desde que el lanzador mata el grupo de `claude` también cuando termina bien, se queda en unos 100 MB, alrededor de 1 USD al mes. Lo que queda por encima del reposo parece caché de archivos y memoria de `node`; no se ha podido mirar dentro del contenedor. Cada turno gasta del plan de la suscripción de Claude; con `ANTHROPIC_API_KEY` de respaldo, el agente para en 2 USD al día. `TURNOS_DIARIOS` (100 por defecto) limita los turnos.
- **Límite de gasto:** el límite de uso duro de Railway se configura antes de dejar nada encendido.
- **ElevenLabs:** el plan de pago más barato, Starter, cuesta 6 USD al mes con 30 000 créditos; `eleven_flash_v2_5` gasta 0,5 por carácter por API. Al agotarse no hay excedente automático, y la voz local cubre. Detalle y cifras por comprobar en `docs/investigacion/2026-12-06-elevenlabs-voz-de-salida.md` (precios consultados el 2026-12-06). Medido en la cuenta el 2026-12-07: Flash gasta 0,2 créditos por carácter (no 0,5) y Scribe v2 por lotes unos 17 créditos por minuto de audio; con 30 000 créditos caben 10 min de dictado al día y unas 14 respuestas de 300 caracteres.
- **Whisper en Railway, si llegara:** con el modelo cargado todo el mes, `small` ocupa ~0,85–1,5 GB (8,5–15 USD/mes) y `medium` ~2,1 GB (~21 USD/mes). Ver `docs/investigacion/2026-12-06-transcripcion-de-voz.md`.
- **Tokens:** el escaneo de seguridad y el modo consejo consumen tokens. El escaneo se limita a los cambios de cada rama.

Cuando una propuesta cambie estos números (más RAM, otro servicio, otra API de pago), dilo con la cifra.
