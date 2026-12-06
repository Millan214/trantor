# Tailscale en Railway para el acceso a la app

Pregunta: ¿funciona Tailscale dentro de un contenedor de Railway, en modo userspace, sin root, con la clave en una variable y `tailscale serve` dando HTTPS en `*.ts.net`? ¿Se instala una PWA desde una dirección `*.ts.net` en Chrome de Android? ¿Cómo llega un reloj con Wear OS?

Responde a la decisión pendiente «Acceso a la app (RS3, F1.7)» de `.claude/decisions.md`.

## Respuesta corta

Probablemente sí, pero ninguna fuente oficial lo confirma para Railway.

- **Railway** documenta un «Tailscale Forwarder» que reenvía TCP sin HTTPS. Sin HTTPS, la PWA no tiene service worker ni micrófono.
- **La vía útil** es otra: `tailscaled` en modo userspace dentro del propio servicio web, con `tailscale serve` haciendo de proxy HTTPS hacia el servidor en `localhost`. Hay ejemplos que funcionan sin root, aunque fuera de Railway.
- **El reloj:** no hay app de Tailscale para Wear OS. Tendría que hablar con el móvil, y que fuera el móvil quien llegue al servidor.

## Opciones

| Opción | Qué hace | HTTPS para la PWA | Coste | Límites | Encaje con Railway y RS |
| --- | --- | --- | --- | --- | --- |
| **A. `tailscaled` userspace + `tailscale serve` en el servicio web** | El contenedor web se une a la tailnet como una máquina más. `serve` termina el HTTPS con un certificado de Let's Encrypt para `<máquina>.<tailnet>.ts.net` y reenvía al servidor en `localhost` | Sí. Certificado válido y renovación a cargo de `serve` | Plan Personal gratis (6 usuarios, dispositivos ilimitados, uso no comercial). Unos 30–50 MB más de RAM | El modo userspace es más lento, pero sobra para una sola persona. No hay documentación oficial que confirme `serve` en userspace dentro de Railway. Una entrada técnica de un tercero lo muestra funcionando sin root | RS3: entras con tu cuenta, cada dispositivo se aprueba y las claves caducan. RS4: la clave de autenticación va en una variable de Railway. RS6: sin root y sin dominio público. El estado de `tailscaled` necesita volumen o una clave nueva en cada redespliegue |
| **B. Tailscale Forwarder de Railway** | Un servicio aparte que se une a la tailnet y reenvía puertos TCP a `<servicio>.railway.internal` | **No.** Es TCP sin cifrar hasta la app: `http://forwarder:puerto` | Un servicio más (~50 MB) | Documentado por Railway. Sin HTTPS, Chrome no deja usar el service worker ni el micrófono | Bien para acceder a una base de datos. No sirve para la PWA |
| **C. Subnet router de Railway** | Anuncia la red privada de Railway a la tailnet | No, por la misma razón que B | Un servicio más | Mismo problema de HTTPS | No sirve para la PWA |
| **D. Sin Tailscale: passkeys en la dirección de Railway** | La opción C de la decisión del stack | Sí, con el HTTPS de Railway | 0 | Expuesto a Internet. Las passkeys quedan atadas a `*.up.railway.app` | Es el plan B ya previsto |

## PWA en `*.ts.net`

- **HTTPS.** Con MagicDNS y certificados HTTPS activados en la consola de Tailscale, la máquina recibe un certificado de Let's Encrypt real. El navegador lo trata como cualquier web segura, y eso basta para el service worker, el micrófono y WebAuthn.
- **Instalación desde el menú.** Chrome dejó de exigir un service worker con manejador `fetch` para instalar desde el menú a partir de la versión 108 en móvil. Para que aparezca el aviso automático de instalación todavía lo pedía.
- **Nombres públicos.** Todos los certificados quedan en los registros públicos de Certificate Transparency, así que el nombre de la máquina en `ts.net` es público. El contenido no, y Tailscale usa nombres de tailnet aleatorios en parte por eso. Conviene que el nombre de la máquina no revele nada.
- **Móvil.** El móvil necesita la app de Tailscale activa para llegar a la dirección. Si se desconecta, la PWA no carga, salvo lo que guarde en caché.

## Reloj (Wear OS)

- No he encontrado app de Tailscale para Wear OS, ni oficial ni en su gestor de incidencias.
- La vía que no depende de eso: la app del reloj habla con la app del móvil (Wearable Data Layer de Android) y la app del móvil habla con el servidor. Encaja con lo ya decidido, el token de dispositivo de solo voz, emparejado desde el móvil.
- Queda abierto si el tráfico del reloj, cuando pasa por el móvil, usa la VPN de Tailscale del móvil.

## Recomendación (mía)

**Opción A, pero con una prueba antes de decidir del todo.** Desplegar en Railway un servicio mínimo que:

1. arranque `tailscaled --tun=userspace-networking` como usuario sin root, con `TS_AUTHKEY` en una variable y el estado en su volumen;
2. ejecute `tailscale serve` hacia un servidor de prueba en `localhost`;
3. se abra desde el móvil con Tailscale activo, en `https://<máquina>.<tailnet>.ts.net`, comprobando el certificado, el micrófono y la instalación de la PWA.

Si funciona, el acceso queda así:
- Tailscale delante, sin dominio público.
- La identidad es tu cuenta de GitHub, que necesita 2FA.
- Cada dispositivo lleva un token propio dentro de la app.
- El reloj llega a través del móvil.

Si no funciona, se pasa a la opción D, la de passkeys.

Condiciones para A:
- **Clave de autenticación.** Que sea de un solo uso o etiquetada, con caducidad, y que solo se use la primera vez.
- **Tus dispositivos.** Que caduquen las claves de nodo y que haya que aprobar cada dispositivo nuevo.
- **El servidor.** Desactivar la caducidad de clave solo para él.
- **ACL.** Que solo tus dispositivos lleguen al puerto 443 del servidor.
- **Funnel.** Nunca `tailscale funnel`, que lo publicaría en Internet.
- **El servicio del agente.** No entra en la tailnet. Solo el servicio web habla con él, por `railway.internal`.

## Resultado de la prueba (2026-12-06)

La prueba está en `despliegue/prueba-tailscale` y se desplegó como servicio `prueba-tailscale` en Railway, desde la rama `feature/f1-7-prueba-tailscale`. Funcionó:

- `tailscaled` arrancó en modo userspace con un usuario sin root (uid 1001). Entró en la tailnet con una clave de un solo uso, sin aprobación manual.
- `tailscale serve` quedó «tailnet only» y confirmó que Funnel no estaba activo.
- El certificado de Let's Encrypt se emitió por DNS-01 en unos 35 segundos.
- Desde el móvil, con Tailscale conectado y en Chrome, todas las comprobaciones salieron en verde: HTTPS, contexto seguro, service worker y passkeys disponibles. La PWA se instaló, abrió como app y el micrófono funcionó.

Queda resuelto lo que estaba sin comprobar sobre `serve` en Railway y sobre instalar la PWA desde `*.ts.net`. Sigue abierto lo del reloj.

## Sin comprobar

- Que `tailscale serve` funcione en modo userspace **dentro de Railway**. Las fuentes oficiales no lo dicen, y un hilo antiguo de Railway habla de problemas con conexiones hacia la tailnet.
- Cómo se comporta `TS_SERVE_CONFIG` con el modo userspace: la documentación oficial y la referencia de `containerboot` se contradicen.
- Si Chrome en Android sigue pidiendo un manejador `fetch` para el aviso automático de instalación. La fuente no tiene fecha.
- Si el reloj, conectado por el móvil, usa la VPN del móvil.
- Los límites del plan Personal que vienen de fuentes de terceros: 50 recursos etiquetados y 1.000 minutos de nodos efímeros al mes.

## Fuentes

Consultadas el 2026-12-06.

- Tailscale, modo userspace para contenedores: https://tailscale.com/docs/concepts/userspace-networking
- Tailscale Serve: https://tailscale.com/kb/1312/serve
- Tailscale con Docker y sus parámetros: https://tailscale.com/kb/1282/docker y https://tailscale.com/docs/features/containers/docker/docker-params
- Referencia de `containerboot`: https://pkg.go.dev/tailscale.com/cmd/containerboot
- Tailscale, certificados HTTPS: https://tailscale.com/kb/1153/enabling-https/
- Tailscale, certificados TLS (blog): https://tailscale.com/blog/tls-certs
- Tailscale, precios: https://tailscale.com/pricing/
- Tailscale, planes gratuitos: https://tailscale.com/kb/1154/free-plans
- Tailscale, cambio de precios de abril de 2026: https://tailscale.com/blog/pricing-v4
- Railway, Tailscale Forwarder: https://docs.railway.com/guides/set-up-a-tailscale-forwarder
- Railway, subnet router: https://docs.railway.com/guides/set-up-a-tailscale-subnet-router
- Plantilla de Tailscale en Railway: https://railway.com/deploy/tailscale-vpn
- Railway Station, conexiones salientes hacia la tailnet: https://station.railway.com/questions/allowing-for-outgoing-requests-to-tailsc-0b83d33b
- Railway Station, comunicación interna con Tailscale: https://station.railway.com/questions/railway-tailscale-internal-communication-1aa7024c
- Tailscale sin root con `serve` (tercero): https://dev.to/vast-cow/rootless-tailscale-setup-and-serving-199m
- Chrome, criterios de instalación de PWA: https://developer.chrome.com/blog/update-install-criteria
- Incidencias de Tailscale en GitHub: https://github.com/tailscale/tailscale/issues
