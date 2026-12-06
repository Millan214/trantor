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

- **Servidor interno del agente (F1.8):** el proceso Node en reposo usa unos 18 MB, medido en Docker local el 2026-12-06. Son menos de 0,20 USD al mes.
- **Límite de gasto:** el límite de uso duro de Railway se configura antes de dejar nada encendido.
- **ElevenLabs:** el plan de pago más barato tiene créditos limitados; la voz local cubre cuando se agotan.
- **Tokens:** el escaneo de seguridad y el modo consejo consumen tokens. El escaneo se limita a los cambios de cada rama.

Cuando una propuesta cambie estos números (más RAM, otro servicio, otra API de pago), dilo con la cifra.
