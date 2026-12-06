# Stack del servidor y de la PWA, y autenticación de RS3

Fecha: 2026-12-06. Responde a la decisión pendiente «Servidor e interfaz» (F2.1) y a F1.7 (RS3, RS4). Se basa en `docs/investigacion/2026-12-06-stack-servidor-y-autenticacion.md`.

## Pregunta

¿Qué stack usan el servidor y la PWA, y cómo se hace el inicio de sesión de RS3?

## Opciones

- **A. FastAPI y una PWA en Vite.**
  - Servidor en Python con WebSockets. La PWA es una SPA estática.
  - Passkeys propias con py_webauthn y sesiones en el volumen.
- **B. Next.js con Better Auth.**
  - Renderizado en servidor (SSR) y un servidor propio para los WebSockets.
  - Better Auth pone las passkeys y el 2FA.
- **C. Node/TypeScript ligero y una PWA en Vite.**
  - Servidor Fastify o Hono con WebSockets. La PWA es una SPA estática.
  - El único inicio de sesión es la passkey, con SimpleWebAuthn. Las sesiones caducan y viven en el volumen.
  - El primer registro se hace con un código de un solo uso guardado en una variable de Railway.
- **D. Como C, con Cloudflare Access delante.**
  - El inicio de sesión lo hace Cloudflare. La app solo lleva una sesión simple.
- **E. Tailscale delante.** La propuso el abogado del diablo durante el análisis.
  - Nada queda expuesto a Internet: el servicio web solo se ve dentro de tu tailnet, con HTTPS en `*.ts.net`.
  - La identidad la pone Tailscale. La app lleva tokens por dispositivo.

## Acuerdos

- **B queda descartada por los tres.**
  - Paga el SSR sin aprovecharlo y obliga a un servidor propio para los WebSockets.
  - Better Auth añade superficie y tiene avisos de seguridad recientes.
  - Una app con SSR solo abre con el servidor encendido, lo que empeora la PWA y Tauri.
- **D no sirve como inicio de sesión principal.**
  - El dominio `*.up.railway.app` entra directo, así que se salta Access.
  - Cloudflare descifra todo el tráfico, voz incluida, lo que choca con RS11.
  - Al reloj le exige un secreto fijo.
  - Como segunda barrera se puede valorar más adelante, aceptando ese riesgo de forma explícita.
- **El servidor debe ser una SPA estática con un servidor ligero.** Las dudas son el lenguaje (A o C) y quién pone la identidad (passkeys propias o Tailscale).
- **El reloj no usará passkeys.** Llevará un token de dispositivo que solo sirve para la voz, caduca y se puede revocar. Se empareja desde una sesión ya iniciada. Las acciones de RS5 se confirman desde un cliente con passkey, no desde el reloj.
- **WebAuthn en el WebView de Tauri hay que probarlo pronto.**
  - En Windows, con WebView2, probablemente funciona. En macOS y Linux está en duda.
  - Si falla, Tauri se empareja como el reloj.
- **El servidor interno del agente no se fía de `railway.internal` por sí sola.** Pide un secreto compartido guardado en una variable (RS4, RS6).
- **La raíz de confianza real es tu cuenta de Railway, y también la de GitHub.** Las dos necesitan 2FA.
- **La voz local no decide el lenguaje.**
  - Piper es un binario y existe `whisper.cpp`, así que se pueden llamar desde cualquier lenguaje.
  - Whisper en Railway costaría 1–2 GB de RAM, unos 10–20 USD/mes, y rompería `costes.md`. Va en el ordenador o en el cliente.

## Desacuerdos

- **Passkeys propias (C) o red privada (E).**
  - El arquitecto y el revisor de seguridad prefieren C con condiciones estrictas.
  - El abogado del diablo prefiere E, por estos motivos:
    - no expone nada;
    - es gratis;
    - no mete código de autenticación en un repositorio que Giskard puede modificar;
    - cubre el reloj y Tauri con un solo mecanismo.
  - En contra de E:
    - Android solo admite una VPN a la vez.
    - Tailscale debe estar siempre activo, con su gasto de batería.
    - El soporte en Wear OS no está comprobado.
    - La clave de Tailscale es un secreto más.
    - Si un día hacen falta webhooks públicos, habrá que abrir algo.
- **TypeScript (C) o Python (A).**
  - El arquitecto elige TypeScript:
    - la imagen del agente ya lleva Node 22 por Claude Code, así que habría un solo runtime;
    - SimpleWebAuthn sirve tanto en el servidor como en el navegador.
  - El revisor de seguridad considera A y C equivalentes en seguridad. C le parece algo mejor por tener menos superficie de integración.
  - El abogado del diablo dice que debe decidir el lenguaje que lees y revisas con soltura, porque eres tú quien dice «sí» a los diffs de RF6 y RF7. Tus indicios (PySpark) apuntan a Python.
- **El código de autenticación dentro de Trantor.**
  - El abogado del diablo lo ve en tensión con RS2: el asistente no debe poder tocar las piezas que lo vigilan.
  - El arquitecto y el revisor de seguridad no entran en ello. Proponen pruebas primero y una revisión de seguridad en cada cambio.

## Recomendación (mía)

**Stack:** opción C, una SPA estática en Vite con un servidor Node/TypeScript ligero. Si lees Python con mucha más soltura que TypeScript, entonces A. Las dos encajan igual en el resto del sistema.

**Inicio de sesión:** passkeys propias, como en C, más tokens de dispositivo para el reloj y, si hace falta, para Tauri. Prefiero C a E porque E te obliga a llevar siempre una VPN en el móvil y no sabemos si funciona en el reloj. Tailscale puede añadirse más adelante como segunda barrera.

Condiciones:

1. **Dominio propio antes de registrar la primera passkey.** Las passkeys quedan atadas al dominio. El dominio `*.up.railway.app` se retira o se bloquea. Cuesta unos 10–15 USD al año.
2. **Sesiones.**
   - Token aleatorio, guardado como hash en el volumen.
   - Cookie `__Host-` con `HttpOnly`, `Secure` y `SameSite=Strict`.
   - Caducidad absoluta y por inactividad, y rotación al iniciar sesión.
3. **WebSockets.**
   - Al abrirse se comprueban la sesión y el `Origin` contra una lista cerrada.
   - Nunca llevan el token en la URL.
   - Se cierran cuando la sesión caduca o se revoca.
4. **Passkeys.**
   - Verificación de usuario obligatoria, desafíos de un solo uso y límite de intentos.
   - Al menos dos passkeys registradas, por ejemplo el móvil y una llave física.
   - Una passkey nueva solo se puede añadir con la sesión ya iniciada.
5. **Primer registro y recuperación.**
   - Un código de un solo uso en una variable de Railway, que caduca, se compara en tiempo constante, no sale en los logs y se borra después de usarlo.
   - Nada de recuperación por correo ni por SMS.
   - 2FA en Railway y en GitHub.
6. **Revocación.** Una pantalla para ver y cerrar sesiones y tokens, también los WebSockets abiertos. Registro de inicios de sesión, registros y revocaciones (RS8).
7. **El código de autenticación protegido como las piezas que vigilan a Giskard.**
   - Va en su propia carpeta, en `ask` en los permisos, como `.github/`.
   - Ningún cambio ahí se fusiona por voz (RF7) sin que lo revises desde casa.
   - Se aplican `tdd-workflow` y `/revisar-seguridad` en cada cambio.
8. **Política de seguridad de contenido (CSP) estricta y sin scripts de terceros.** Una XSS en la PWA equivale a controlar al agente.
9. **Servidor interno del agente.** Solo en `railway.internal`, con un secreto compartido en una variable.
10. **Antes de cerrar F2.1, una prueba rápida.**
    - Una passkey en Tauri con WebView2 cargando la URL remota.
    - La versión de SimpleWebAuthn, confirmada en npm.

Coste: el servicio web, entre 100 y 200 MB, unos 1–2 USD/mes, más el dominio. Cabe en el plan Pro.

## Preguntas para la persona

1. ¿Lees y revisas con más soltura TypeScript, Python o los dos? Si es Python, la recomendación pasa a la opción A.
2. ¿Aceptas comprar un dominio propio, unos 10–15 USD al año?
3. ¿Usas otra VPN en el móvil, o te parecería bien llevar Tailscale siempre activo? Si te parece bien, E pasa a ser una alternativa seria.
4. ¿Tienen 2FA tus cuentas de Railway y GitHub?
5. ¿Te vale que el reloj use un token de dispositivo que solo sirve para la voz?
6. ¿Proteges el código de autenticación como `.github/`, de modo que Giskard no pueda fusionarlo por voz?

## Decisión

Tomada por la persona el 2026-12-06, después del consejo.

- **Stack:** TypeScript en todo.
  - Servidor Node ligero (Fastify o Hono) con WebSockets.
  - PWA en React como SPA estática, con Vite y `vite-plugin-pwa`.
  - Sin Next.js y sin SSR.
  - El servidor interno del agente también va en Node.
- **Acceso (RS3): sigue pendiente, a falta de comprobarlo.**
  - Propuesta: Tailscale delante y nada público.
  - Identidad con GitHub, que necesita 2FA.
  - Dentro de la app, un token por dispositivo que caduca y se puede revocar.
  - Passkeys solo si algún día hay que abrir algo a Internet, y entonces con dominio propio.
  - Antes hay que comprobar:
    - que Tailscale funciona en un contenedor de Railway;
    - que la PWA se instala desde `*.ts.net`;
    - si el reloj llega por Tailscale o a través del móvil.
  - Si falla, se vuelve a la opción C: passkeys sobre la dirección de Railway.
- **Acceso, decidido después de la prueba el 2026-12-06:** Tailscale delante, como en la propuesta. La prueba en Railway funcionó: certificado válido en `*.ts.net`, PWA instalada y micrófono en el móvil. Detalle en `docs/investigacion/2026-12-06-tailscale-en-railway.md`.
- **Respuestas de la persona:**
  - Lee mejor TypeScript.
  - No quiere dominio propio.
  - No usa otra VPN en el móvil.
  - El reloj irá con token de dispositivo.
  - El 2FA de GitHub y de Railway estaba desactivado; hay que activarlo antes de exponer nada.

## Respuestas completas

### Arquitecto

Recomendación: opción C, con condiciones.

**Encaje por pieza**

- **Servidor interno del agente (RS6).**
  - A: Python en el agente, aunque la imagen ya necesita Node 22 por Claude Code.
  - B: Node.
  - C: el mismo Node que ya lleva la imagen, así que hay un solo runtime.
  - D: igual que C.
- **PWA y Tauri.**
  - A y C: una SPA estática.
  - B: con SSR, la app no abre sin el servidor encendido, y los WebSockets solo funcionan con un servidor propio.
  - D: no se ha comprobado que el manifiesto, el service worker y los WebSockets funcionen detrás de Access.
- **Passkeys.**
  - A: una librería en Python para el servidor y otra en JS para el navegador.
  - B: Better Auth, con avisos de seguridad recientes.
  - C: SimpleWebAuthn tanto en el servidor como en el navegador.
  - D: las pone Cloudflare.
- **Reloj.**
  - A, B y C: un token de dispositivo.
  - D: un service token de Access, que es un secreto fijo.
- **ElevenLabs:** no hay diferencias. Se usa un WebSocket desde el servidor, con la clave en una variable.
- **Whisper y Piper:** el ecosistema es de Python. En B, C y D irían en un proceso aparte.

**Reloj.** No debería depender de passkeys en Wear OS, que no he podido comprobar. Lo sólido es emparejarlo desde la PWA ya autenticada: la PWA muestra un código y el reloj recibe un token de dispositivo. Ese token caduca, se puede revocar y solo da acceso a la voz. Las acciones de RS5 que exigen confirmación se confirman en el móvil. Este diseño vale para A, B y C. En D empeora, porque Access le pide al reloj un secreto estático que no caduca solo.

**Voz local.** Whisper en Railway es caro: un modelo pequeño necesita del orden de 1 GB de RAM, unos 10 USD/mes, y rompe el presupuesto de `costes.md`. Lo razonable es que corra en el ordenador o en el cliente. Si algún día va al servidor, debe ser un servicio Python interno aparte. Así que el argumento de Python a favor de A pesa poco ahora.

**Tauri (RS12).** La capability `remote.urls` funciona igual con cualquier stack. El riesgo está en otro sitio: no sé si WebAuthn funciona en un webview que carga una URL remota. En Windows, con WebView2, probablemente sí. En macOS (WKWebView) y Linux (WebKitGTK) es dudoso. Si falla, Tauri se empareja como el reloj.

**Coste.**
- A y C: el servicio web ocupa entre 100 y 200 MB, unos 1–2 USD/mes, y cabe en el plan Pro.
- B: algo más de RAM sin ganar nada a cambio.
- D: Cloudflare es gratis, pero obliga a que el dominio pase por Cloudflare.
- En todas hace falta un dominio propio, unos 10–15 USD al año.

**Qué es difícil de deshacer.**
1. **El dominio de las passkeys.** Si se registran sobre `*.up.railway.app` y luego cambia el dominio, todas dejan de servir. Hay que fijar el dominio propio antes de registrar la primera.
2. **El lenguaje del servidor y del servidor interno del agente.** Cambiarlo supone reescribirlo todo.
3. **SSR o SPA estática.** Pasar de una a otra es caro.
4. **Lo fácil de cambiar:** la librería de passkeys, el formato de sesión y añadir Cloudflare más adelante.

**Por qué no B ni D.**
- B paga el SSR sin usarlo, necesita un servidor propio para los WebSockets y añade la superficie de Better Auth.
- D sirve como capa externa, no como inicio de sesión principal. Railway mantiene el dominio `*.up.railway.app`, que entra directo sin pasar por Cloudflare. Si la app se fía solo de Access, ese dominio es un bypass. Además complica el reloj y la instalación de la PWA.

**Condiciones que pondría a C.**
1. Dominio propio desde F1.7, con el RP ID de las passkeys atado a él. El dominio generado por Railway se retira en cuanto esté montado.
2. Sesiones con un token aleatorio guardado como hash en el volumen. Cookie `HttpOnly`, `Secure` y `SameSite=Strict`. Caducidad absoluta y por inactividad.
3. Al abrir un WebSocket se comprueban la sesión y el `Origin`, para evitar el secuestro entre sitios.
4. Primer registro con un código de un solo uso que caduca y que se borra de Railway después de usarlo.
5. Añadir una passkey nueva exige estar autenticado y volver a confirmar. Se registran al menos dos, por ejemplo el móvil y una llave física.
6. Tokens de dispositivo para el reloj, y para Tauri si WebAuthn falla. Con alcance limitado, caducidad, rotación y una lista que se puede revocar desde la PWA.
7. El servidor interno del agente no se fía solo de `railway.internal`: pide un secreto compartido en una variable (RS4, RS6).
8. Antes de cerrar F2.1, una prueba de passkey en Tauri con WebView2 cargando la URL remota, y la versión de SimpleWebAuthn fijada tras comprobarla en npm.
9. Whisper y Piper fuera del servicio web. Si llegan al servidor, en un servicio Python interno, con su RAM añadida a `costes.md`.
10. Cloudflare Access, más adelante y solo como segunda barrera. La app valida su cabecera `Cf-Access-Jwt-Assertion`.

**Riesgos.**
- La autenticación hecha en casa. Mitigación: pruebas primero y `security-reviewer` en cada cambio de esa parte.
- Perder las passkeys te deja fuera. Mitigación: la segunda passkey y el código de arranque.
- WebAuthn en los webviews de macOS y Linux. Mitigación: el emparejamiento.
- Si la voz local acaba en el servidor, habrá dos lenguajes y un servicio más.
- La RAM de Claude Code sigue sin medir, y pesa más en el coste que el stack.

### Revisor de seguridad

Prefiero la opción C, con condiciones. D queda descartada como capa principal.

**Evaluación contra RS.**
- **A.**
  - RS3: bien, pero las sesiones y la librería del navegador se hacen a mano.
  - RS4 y RS6: bien.
  - RS9, RS11 y RS12: neutro.
- **B.**
  - RS3: bien, aunque Better Auth tiene historial de avisos (2FA saltable, IDOR en passkeys).
  - RS4: bien.
  - RS6: peor, porque el SSR y el servidor propio ensanchan la superficie.
  - RS9, RS11 y RS12: neutro.
- **C.**
  - RS3: bien, con la superficie mínima de una sola librería de WebAuthn.
  - RS4 y RS6: bien.
  - RS9, RS11 y RS12: neutro.
- **D.**
  - RS3: el factor se delega a un tercero.
  - RS4: añade credenciales de Cloudflare.
  - RS6: bien.
  - RS9: neutro.
  - RS11: peor.
  - RS12: complica el origen.

Observaciones:
- **RS9 y RS12 no dependen del stack.** RS12 se cumple con la capability de Tauri v2 en `remote.urls`, limitada a la URL del servidor. RS9 depende del diseño del agente, no de esta elección.
- **D choca con RS11.** Cloudflare Access ve todo el tráfico, conversaciones y voz incluidas, porque hace de proxy que descifra. Es un tercero con acceso a contenido sensible, y RS11 pide que los terceros reciban solo lo aceptado. Además, el investigador no ha comprobado que los WebSockets ni la instalación de la PWA funcionen detrás de Access. Como segunda barrera es aceptable más adelante, si ese riesgo se acepta de forma explícita.
- **A y C son equivalentes en seguridad.** C gana en que el servidor y el navegador comparten lenguaje y librería (SimpleWebAuthn), lo que reduce los errores de integración. Es un criterio de menor superficie, no una vulnerabilidad de A.
- **B es la peor.** Tiene más superficie, añade dependencias de autenticación con historial de fallos y no aporta nada para un solo usuario.

**Condiciones para C.**

*Passkeys y sesiones (RS3).*
- `origin` y `rpID` fijos desde una variable de entorno. `userVerification: required`.
- Cookie `HttpOnly; Secure; SameSite=Strict` con prefijo `__Host-`.
- Caducidad absoluta corta (entre 7 y 30 días) y caducidad por inactividad.
- El identificador de sesión rota al iniciar sesión.
- En el volumen se guarda solo el hash del identificador de sesión, no el valor en claro. Así, una copia del volumen no sirve para suplantar.
- Contador de firmas, y desafíos de un solo uso que caducan en uno o dos minutos.
- Límite de intentos en los endpoints de inicio de sesión y de registro.

*WebSockets, CSRF y orígenes.*
- Validar la cabecera `Origin` en el handshake contra una lista cerrada. Es la defensa contra el secuestro de WebSocket entre sitios. `SameSite=Strict` ayuda, pero no basta como única defensa.
- Autenticar en el handshake con la cookie. Nada de token en la URL, porque acaba en los registros.
- Cerrar el socket cuando la sesión caduque o se revoque. Comprobar la sesión en cada mensaje sensible, no solo al conectar.
- CSRF en las peticiones HTTP que cambian estado: `SameSite=Strict` más comprobación de `Origin` y de `Content-Type: application/json`.
- CSP estricta y sin scripts de terceros. Una XSS en la PWA equivale a controlar al agente.

*Arranque del primer registro.*
- El código de un solo uso se compara en tiempo constante, caduca y se invalida tras usarse.
- Tras registrar la primera passkey, el endpoint de registro se cierra. Añadir passkeys nuevas solo con sesión iniciada.
- Mientras no haya passkey y la variable siga puesta, el servicio es vulnerable a quien llegue primero. Hay que registrar justo después de desplegar y retirar la variable.
- El código no debe aparecer en los registros.

*Recuperación si pierdes el móvil.*
- Registrar al menos dos passkeys, una de ellas en el escritorio o en una llave física.
- Recuperar por Railway: una variable de arranque que reabre el registro, con las mismas reglas que el código inicial. El control de la cuenta de Railway pasa a ser el punto crítico, así que exige 2FA en Railway y en GitHub.
- Sin recuperación por correo ni por SMS.

*Revocación.*
- Una pantalla para listar y cerrar sesiones, y un botón para cerrarlas todas con efecto inmediato, WebSockets abiertos incluidos.
- Registro de inicios de sesión, registros y revocaciones (RS8).

*Tauri.*
- Tauri carga la PWA, así que usa la misma cookie y la misma passkey, siempre que el WebView mantenga el dominio del `rpID`. Hay que comprobarlo pronto, porque el soporte de WebAuthn en el WebView de Tauri es desigual según la plataforma.
- Si no funciona, el plan B es abrir el navegador del sistema para iniciar sesión y devolver un token. Eso sería una decisión nueva.
- Los comandos nativos solo se aceptan desde la URL del servidor (RS12).

*Reloj.*
- No tiene una passkey cómoda. Se empareja con un token de dispositivo de larga vida y de un solo propósito, generado desde una sesión iniciada.
- El token se guarda en el Keystore de Android, se revoca por separado y su alcance se limita a la voz.
- Como el agente puede actuar sobre repositorios, las acciones de RS5 deberían exigir confirmación desde un cliente con passkey, no desde el reloj.

*Otros.*
- Servicio web y agente separados (RS6). El servidor interno del agente solo en `agente.railway.internal`, con un secreto compartido o por red privada, nunca en un dominio público.
- Versiones fijadas y `npm audit` en cada cambio (RS10 en espíritu).
- Secretos solo en variables de Railway (RS4) y ninguna clave de ElevenLabs en el navegador.

**Riesgos que quedan.**
- Si alguien roba una sesión activa, controla un agente con acceso a repositorios. RS5 con confirmación y los tokens de mínimo privilegio limitan el daño, pero no lo eliminan.
- La recuperación depende de Railway. Esa cuenta es el eslabón más débil.
- La librería de passkeys es código criptográfico que se integra a mano. Después de escribirlo, `/revisar-seguridad` es obligatorio.
- Las cifras de RAM y la versión de SimpleWebAuthn siguen sin comprobar, pero no afectan a la decisión de seguridad.
- Queda abierto el soporte de WebAuthn en el WebView de Tauri y en el reloj.

### Abogado del diablo

Contra la opción C.

**Supuestos ocultos y fallos.**

1. **«Passkey como único inicio de sesión» es una promesa que el propio plan no puede cumplir.**
   - **Reloj y Tauri.** Una app Kotlin en Wear OS no tiene un flujo de WebAuthn razonable. Habrá que emparejar el reloj desde el móvil y darle un token de dispositivo de larga duración. Lo mismo puede pasar con Tauri: WebView2 en Windows admite WebAuthn, pero en macOS y Linux está por ver. Así que habrá una segunda vía de entrada con tokens, y esa vía, no la passkey, será el punto débil de RS3. C no la diseña.
   - **Recuperación.** Si pierdes el móvil, solo vuelves a entrar con el código de un solo uso en Railway. La raíz de confianza es la cuenta de Railway, y C no exige ni comprueba que tenga 2FA.
   - **Dominio.** El rpID queda atado al dominio: si pasas de `*.up.railway.app` a un dominio propio, todas las passkeys dejan de servir.
   - **Lo de alrededor de la librería.** Lo delicado no es la librería, sino las cookies `Secure`/`HttpOnly`/`SameSite`, la comprobación del origen del WebSocket, la rotación de la sesión y el límite de intentos del código de arranque. Todo eso se programa a mano, y además lo editará Giskard (RF6). El código de autenticación quedaría dentro de lo que el asistente puede modificar, lo que choca con el espíritu de RS2: «el asistente nunca puede tocar las piezas que lo vigilan».
2. **Dos servicios duplican la superficie, no solo el coste.**
   - RS6 obliga a separar la web del agente, pero entonces hace falta un servidor interno en el agente que lance `claude`. La investigación da por hecho que basta con que esté en `railway.internal`, y no dice cómo se autentica. Cualquier cosa de la red privada del proyecto podría pedirle que ejecute órdenes.
   - Son dos procesos, dos imágenes y dos superficies de ataque para un solo usuario.
   - Las sesiones en un volumen obligan a que el servicio web tenga su propio volumen. Sin comprobar: Railway puede tener un corte breve en cada redespliegue si hay un volumen montado, y RF7 redespliega a menudo.
3. **El lenguaje no lo elige la librería, lo elige quien revisa.** Los únicos indicios sobre ti son PySpark y que lo pesado corre en tu ordenador. Apuntan a Python, no a TypeScript. Si Giskard escribe el código (RF6), lo que importa es que tú puedas leer el diff antes de decir «sí» en RF7. «Un solo lenguaje en cliente y servidor» es una comodidad para el agente, no una garantía de seguridad para ti.
4. **Whisper y Piper empujan hacia Python menos de lo que parece.**
   - Piper es un binario de línea de órdenes y existe `whisper.cpp`, así que los dos se llaman desde cualquier lenguaje.
   - Lo que sí pesa es otra cosa: si la transcripción corre en Railway, un modelo decente necesita entre 1 y 2 GB de RAM y rompe el presupuesto de `costes.md`, sea cual sea el lenguaje.

**Alternativa más simple, E: Tailscale delante y nada expuesto a Internet.**
- El servicio web entra en tu tailnet con `tailscaled` en modo userspace y `tailscale serve`, con HTTPS en `*.ts.net`. Ese HTTPS es lo que la PWA necesita para el service worker y el micrófono.
- No hay ningún puerto público, que es lo más que se puede pedir para RS6.
- La identidad la pone Tailscale: inicio de sesión con tu proveedor (Google o GitHub con 2FA), aprobación de cada dispositivo y caducidad de claves. Se puede defender que esto cumple RS3: inicio de sesión real, segundo factor y caducidad, sin URL secreta.
- Dentro de la app basta un token por dispositivo, revocable, que sirve también para el reloj y para Tauri.
- Coste: 0 USD en el plan personal y unos 30–50 MB más de RAM. Sin dominio, sin Cloudflare y sin código de passkeys en el repositorio que Giskard modifica.
- Las passkeys pueden llegar después, como segunda barrera.

Contras de E, sin comprobar:
- Android solo admite una VPN a la vez.
- Puede gastar más batería.
- Hay que confirmar el soporte de Tailscale en Wear OS.
- La clave de autenticación de Tailscale es un secreto más en Railway (RS4).
- Si algún día hacen falta webhooks entrantes, como los de GitHub para RF7, habrá que abrir un endpoint público aparte.

**Sobre el stack.** Un servidor ligero con una SPA estática de Vite, sea FastAPI o Fastify, en el lenguaje que tú leas con soltura. Con la autenticación fuera del código, la diferencia entre A y C se reduce a eso.

**Preguntas antes de decidir.**
1. ¿Lees y revisas con soltura TypeScript, Python o los dos?
2. ¿Aceptas llevar Tailscale siempre activo en el móvil, o usas otra VPN?
3. ¿Habrá algún día otro usuario, o un acceso desde un dispositivo que no sea tuyo, como un ordenador prestado?
4. ¿Cómo se autentica el reloj? ¿Aceptas un token de dispositivo de larga duración?
5. ¿Tiene 2FA la cuenta de Railway? Es la raíz real en las opciones C y D.
6. ¿El código de autenticación debe quedar fuera de lo que Giskard puede modificar, como la pieza de RS2?
7. ¿Cómo se autentica el servidor interno del agente ante el servicio web?
8. ¿Vas a usar un dominio propio? Si cambia, las passkeys dejan de servir.
9. ¿La transcripción correrá siempre en local, o algún día en Railway?
