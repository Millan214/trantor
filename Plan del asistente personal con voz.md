# Plan del asistente personal con voz

Dec 5, 2026 · @Millán

## Visión

Un asistente personal con voz que trabaja sobre una bóveda de notas de segundo cerebro, corre igual en Railway y en el ordenador, y se maneja desde el móvil, el escritorio y el reloj.

Sirve para dos cosas a la vez: capturar y ordenar ideas con la metodología PARA, y pedirle trabajo sobre tus proyectos ("en este proyecto, hazme tal cosa") sin estar delante del ordenador. Si se lo pides, también se mejora a sí mismo: desarrolla la mejora en una rama, la prueba y te pregunta por voz si la aplica.

El primer proyecto que se construye con este sistema es el propio código del asistente y de sus apps.

## Nombres

El asistente se llama Giskard y el proyecto Trantor, los dos de forma provisional; el resto de nombres de la saga de Isaac Asimov queda como candidatos por si cambia la decisión.

### Asistente

| Nombre | Qué es en la saga | Estado |
| --- | --- | --- |
| Giskard | Robot telépata que protege a la humanidad | Nombre provisional del asistente |
| Daneel | R. Daneel Olivaw, el robot que sirve a la humanidad durante veinte mil años | Candidato |
| Hari | Hari Seldon, el matemático que desarrolló la psicohistoria y fundó ambas Fundaciones | Candidato |
| Olivaw | Apellido de Daneel | Candidato |
| Susan | Susan Calvin, la robopsicóloga | Idea suelta, sin preseleccionar |

### Proyecto

| Nombre | Qué es en la saga | Estado |
| --- | --- | --- |
| Trantor | Planeta capital del Imperio y centro administrativo de la galaxia | Nombre provisional del proyecto |
| Terminus | Planeta donde nace la Fundación | Descartado por ahora: coincide con una aplicación que quizá se use en este sistema |
| Aurora | El más antiguo y poderoso de los mundos espaciales, de donde salen los robots | Candidato |
| Gaia | Planeta de mente colectiva; también se sugirió para el asistente | Candidato |
| Segunda Fundación | Facción cuyos miembros, entrenados en ciencia mental, guardan y corrigen el Plan | Candidato |
| Galaxia | Versión de Gaia del tamaño de la galaxia | Candidato |

Los datos de la saga vienen de una búsqueda y de memoria, sin comprobar libro a libro.

## Arquitectura

La bóveda vive en un repositorio privado de GitHub, Railway guarda su copia maestra en un volumen, y cada dispositivo trabaja sobre su copia y sincroniza con pull y push.

- **Bóveda:** estructura PARA con prefijos numéricos: 00 Inbox, 01 Projects, 02 Areas, 03 Resources y 04 Archive. Un archivo de instrucciones en la raíz (AGENTS.md o CLAUDE.md) le dice al agente que guarde todo primero en 00 Inbox y que lo depure solo cuando se lo pidas.
- **Local primero:** en casa el asistente trabaja sobre tu copia local y hace push al terminar. Desde el móvil trabaja el agente de Railway en su propia rama y tú fusionas desde casa. Regla fija: pull antes de trabajar, push al acabar.
- **Railway como servidor ligero:** guarda repositorios, bóveda y Claude Code. PySpark y las cargas pesadas se siguen ejecutando en tu ordenador.
- **Contenedor:** Railway ejecuta contenedores, no máquinas virtuales completas, y lo instalado a mano se pierde al redesplegar. Claude Code y las herramientas van en la imagen o en la plantilla, y solo el volumen persiste.
- **Proyectos locales:** los que hoy solo viven en tu ordenador se suben antes a repositorios privados de GitHub.

&#91;embedded content: arquitectura · 3 clientes, 1 servidor, bóveda y GitHub\]

Cada cliente habla con el servidor de Railway, que accede al agente y a la bóveda; GitHub sincroniza la bóveda con tu ordenador.

## Requisitos funcionales

Once requisitos definen qué hace el asistente en voz, apps, autoevolución y modos de trabajo.

1. **Mismo asistente en la nube y en local.** Corre igual en Railway y en tu ordenador, con la misma bóveda como fuente de verdad.
2. **Entrada de voz.** Una web instalable (PWA) con botón de hablar transcribe tu voz y se la manda al agente indicando en qué proyecto estás: "guarda esta idea en el inbox" o "en este proyecto, haz esto".
3. **Salida de voz.** ElevenLabs como motor principal mientras queden créditos y voz local de respaldo cuando se agoten. Un botón visible en la app permite elegir y saber cuál está sonando.
4. **Escritorio.** Una app Tauri que carga esa misma PWA y añade acceso acotado a tus carpetas locales y a git.
5. **Reloj.** Una app nativa mínima en Kotlin, como segunda parte de la app de Android, al final del proyecto.
6. **Autoevolución.** A petición, el asistente desarrolla una mejora en su propio repositorio, en una rama, y ejecuta las pruebas.
7. **Despliegue por voz.** Te lee un resumen corto del cambio y pregunta si lo aplica. Con tu sí fusiona la rama, Railway redespliega y la app muestra un botón de refrescar. La versión anterior queda guardada para volver atrás con otra orden de voz. En el escritorio, la parte nativa usa el actualizador integrado de Tauri.
8. **Modo consejo.** Por voz, reparte una decisión importante entre varias instancias de Claude con enfoques distintos, como arquitecto, crítico de seguridad y abogado del diablo, y lee un resumen con acuerdos y desacuerdos. El resultado completo queda en la bóveda. Está inspirado en [Claude Council](https://www.claudemod.com/mods/claude-council), que solo funciona en terminal y escritorio de Claude Code.
9. **Modelos de otras empresas, opcionales.** Solo se usan si lo pides en esa consulta, con confirmación por voz. Incluye la revisión opcional del cambio por un segundo modelo antes de fusionar.
10. **Temas.** Selector por botón y por voz, cada tema con pareja clara y oscura. El tema inicial es Star Chart Night, con Star Chart para ventana clara. Cada tema es un fondo animado con imagen fija de respaldo, hay un interruptor para apagar la animación y ahorrar batería, y los temas son datos, no código del núcleo. El modelo de referencia es el plugin [Theme Examples](https://www.claudemod.com/mods/theme-examples), de licencia Apache 2.0.
11. **Memoria entre conversaciones.** El asistente recuerda lo hablado en conversaciones anteriores y lo guarda en la bóveda, no solo las notas que le dictas.

## Requisitos de seguridad

La seguridad forma parte de la arquitectura, no es solo una revisión de código: el asistente nunca puede tocar las piezas que lo vigilan.

1. **Puerta de seguridad.** Antes de fusionar, el plugin [Claude Security](https://www.claudemod.com/mods/claude-security) escanea los cambios de la rama en GitHub Actions y bloquea la fusión si hay fallos graves. Se escanean los cambios, no el repositorio entero, para ahorrar tokens.
2. **Piezas separadas.** Una pieza pequeña y estable hace la fusión y el redespliegue, fuera del código que el asistente puede modificar. El asistente no edita la puerta de seguridad, el flujo de Actions ni sus propios permisos, y la rama principal está protegida.
3. **Autenticación seria** en la web y en las apps: inicio de sesión real, passkey o segundo factor y sesiones que caducan. Una URL secreta no basta.
4. **Secretos** solo como variables de entorno de Railway, nunca en repositorios, bóveda ni historial de git. Los tokens de GitHub llevan permisos mínimos, limitados a los repositorios necesarios, y son rotables. La clave que firma las versiones del actualizador de Tauri no vive en el servidor del asistente.
5. **Permisos del agente.** Se define qué hace solo y qué exige tu confirmación por voz: borrar, fusionar, desplegar o tocar algo fuera de la bóveda.
6. **Mínimo privilegio.** El agente corre sin root, la web y el agente son servicios separados y no hay puertos expuestos sin necesidad. La plantilla Linux de Railway entra como root, así que hay que cambiarlo.
7. **Copias de seguridad** de la bóveda más allá de GitHub, y un plan para cuando falle el volumen.
8. **Control de gasto y registro.** Límite de uso duro en Railway, registro de lo que hace el agente y alertas ante algo anormal.
9. **Contenido externo.** Lo que el agente lea de fuera, como recortes web, nunca cuenta como una orden tuya.
10. **Política de plugins.** Lista cerrada, versiones fijadas, y el asistente no instala plugins ni cambia sus claves. Antes de instalar uno se ejecuta `claude plugin validate`.
11. **Datos que salen a terceros.** Los modelos de otras empresas y la revisión por un segundo modelo reciben solo lo que aceptas en esa consulta, nunca secretos ni contenido sensible.
12. **Puente de Tauri acotado.** Los comandos nativos solo acceden a las carpetas de proyectos permitidas y solo desde la dirección de tu servidor. La interfaz funciona también sin ellos, como en el móvil.

## Tecnología

Tres piezas de interfaz comparten un mismo servidor: una PWA para el móvil, Tauri para el escritorio y una app Kotlin para el reloj.

| Pieza | Tecnología | Función |
| --- | --- | --- |
| Móvil (Android) | PWA | Interfaz principal con botón de hablar. Se instala desde el navegador y se actualiza al redesplegar. |
| Escritorio | Tauri | Ventana que carga la misma PWA desde el servidor y añade comandos nativos en Rust para carpetas locales y git. |
| Reloj | Kotlin, app nativa | App mínima que graba la voz y habla con el mismo servidor. |

La PWA es una sola base de código para móvil y escritorio. En el móvil se abre sin los comandos nativos, así que la interfaz tiene que funcionar también sin ellos. Como la ventana de Tauri carga la página desde el servidor, no abre sin conexión salvo que se guarde algo en caché.

Propuestas todavía sin confirmar:

- Servidor en Python con FastAPI y WebSockets para la conexión en tiempo real.
- PWA hecha con Next.js o React.
- Transcripción local con Whisper y voz local de respaldo con Piper, además de ElevenLabs.

## Fases

Railway va primero y el reloj va al final; entre medias, primero la voz mínima y después la autoevolución.

1. **Railway.** Servidor, bóveda, repositorios, autenticación y secretos bien puestos desde el principio, más la memoria entre conversaciones guardada en la bóveda.
2. **Asistente de voz mínimo en la web del móvil.** Botón de hablar, ElevenLabs para la voz, y el agente de Railway lee y escribe en la bóveda. Sin autoevolución todavía.
3. **Autoevolución.** Con la puerta de seguridad y el despliegue por voz ya en pie.
4. **Modo consejo, app de escritorio y temas.**

Al final de todo: conectar el smartwatch, como segunda parte de la app de Android.

## Progreso

Los agentes marcan cada paso al terminarlo, siguiendo el orden de las fases.

### Fase 1: Railway y bóveda

- [ ] Subir a repositorios privados de GitHub los proyectos que solo están en el ordenador, sin claves ni archivos de datos pesados.
- [ ] Crear el repositorio de la bóveda con la estructura PARA, de 00 Inbox a 04 Archive.
- [ ] Escribir el archivo de instrucciones en la raíz de la bóveda: captura en 00 Inbox, depuración solo bajo petición, pull antes de trabajar y push al acabar.
- [ ] Desplegar el servidor en Railway con volumen y Claude Code en la imagen.
- [ ] Clonar la bóveda y los repositorios en el volumen.
- [ ] Configurar el límite de uso duro de Railway.
- [ ] Poner autenticación y variables de entorno antes de exponer nada.
- [ ] Ejecutar el agente sin root y en un servicio separado de la web.
- [ ] Definir los permisos del agente: qué hace solo y qué exige confirmación.
- [ ] Configurar las copias de seguridad de la bóveda.
- [ ] Probar el ciclo local primero: trabajar en casa, push, y pull en Railway.
- [ ] Implementar la memoria entre conversaciones guardada en la bóveda.

### Fase 2: asistente de voz mínimo

- [ ] Confirmar el stack del servidor y de la interfaz.
- [ ] Crear la PWA con botón de hablar y selección de proyecto.
- [ ] Conectar la transcripción de la voz.
- [ ] Conectar ElevenLabs para la voz de salida.
- [ ] Añadir la voz local de respaldo y el botón para elegir entre ElevenLabs y voz local.
- [ ] Hacer que el agente de Railway lea y escriba en la bóveda desde la PWA.
- [ ] Probar en el móvil el ciclo completo: hablar, guardar en el inbox y recibir la respuesta hablada.

### Fase 3: autoevolución

- [ ] Montar la pieza pequeña y estable de fusión y redespliegue, fuera del código que el asistente puede modificar.
- [ ] Proteger la rama principal.
- [ ] Montar el escaneo de Claude Security sobre los cambios, en GitHub Actions.
- [ ] Hacer que el asistente desarrolle mejoras en una rama y ejecute las pruebas.
- [ ] Implementar el despliegue por voz: resumen, confirmación, fusión, redespliegue y botón de refrescar.
- [ ] Guardar la versión anterior y probar la vuelta atrás por voz.
- [ ] Fijar la política de plugins: lista cerrada y versiones fijadas.

### Fase 4: modo consejo, escritorio y temas

- [ ] Implementar el modo consejo con instancias de Claude.
- [ ] Añadir los modelos de otras empresas como opción y la revisión del cambio por un segundo modelo.
- [ ] Crear la app de escritorio con Tauri cargando la PWA, con comandos nativos acotados.
- [ ] Configurar el actualizador de Tauri con la clave de firma fuera del servidor del asistente.
- [ ] Implementar los temas: selector, Star Chart Night y Star Chart, e interruptor de animación.

### Al final: reloj

- [ ] Decidir el modelo de reloj.
- [ ] Crear la app Kotlin mínima conectada al servidor.

## Costes y límites

Con poca RAM y casi nada de CPU, el servidor debería caber dentro de los 20 dólares de uso que incluye el plan Pro de Railway. Es una estimación propia: un contenedor con Claude Code que use alrededor de 1 GB de RAM todo el mes y poca CPU saldría en unos 10 a 15 dólares.

| Concepto | Precio | Nota |
| --- | --- | --- |
| Plan Pro de Railway | 20 USD/mes | Incluye 20 USD de uso; si te quedas por debajo, solo pagas la suscripción |
| RAM | 10 USD por GB al mes | Se cobra lo que realmente se usa |
| CPU | 20 USD por vCPU al mes | Se cobra lo que realmente se usa |
| Volumen | 0,15 USD por GB al mes | Bóveda y repositorios clonados |
| Salida de red | 0,05 USD por GB |  |
| Máquinas virtuales de Railway (sandboxes) | 50 USD por GB de RAM y 50 USD por vCPU al mes | Más caras que un contenedor; no usarlas para algo siempre encendido |

Precios de la [documentación de Railway](https://docs.railway.com/pricing/plans), consultados el 5 de diciembre de 2026.

- **Límite de gasto:** configurar el límite de uso duro de Railway antes de dejar nada encendido.
- **ElevenLabs:** el plan de pago más barato tiene créditos limitados; la voz local de respaldo cubre cuando se agoten.
- **Tokens:** los escaneos de seguridad y el modo consejo consumen tokens. El escaneo se limita a los cambios de cada rama.

## Decisiones pendientes y siguiente paso

Quedan cinco decisiones abiertas, y el siguiente paso es empezar la fase uno.

- **Reloj:** modelo concreto y alcance de la app Kotlin.
- **Servidor e interfaz:** confirmar FastAPI con WebSockets y Next.js o React.
- **Claude Code en Railway:** si inicia sesión con tu cuenta o con una clave de API, y cómo cuenta el consumo. [Remote Control](https://code.claude.com/docs/en/remote-control) en ese servidor serviría de apoyo temporal, pero sin voz y sin comprobar en Railway.
- **App de escritorio:** diseño más allá de que Tauri cargue la PWA.
- **Voz:** dónde corre la transcripción (propuesta: Whisper local) y qué motor local respalda a ElevenLabs.

Primeros pasos de la fase uno:

- [ ] Subir a repositorios privados de GitHub los proyectos que solo están en el ordenador, revisando antes que no haya claves ni archivos de datos pesados.
- [ ] Crear el repositorio de la bóveda con la estructura PARA y el archivo de instrucciones.
- [ ] Desplegar el servidor en Railway con volumen, Claude Code en la imagen y el límite de gasto duro.
- [ ] Poner autenticación y variables de entorno antes de exponer nada.

## Fuentes

- [Railway: planes y precios](https://docs.railway.com/pricing/plans)
- [Claude Code: Remote Control](https://code.claude.com/docs/en/remote-control)
- [Claude Security (ClaudeMod)](https://www.claudemod.com/mods/claude-security)
- [Claude Council (ClaudeMod)](https://www.claudemod.com/mods/claude-council)
- [Theme Examples (ClaudeMod)](https://www.claudemod.com/mods/theme-examples)

Lo que dice el documento sobre contenedores y volúmenes de Railway viene de extractos de búsqueda, como la [plantilla Linux de Railway](https://railway.com/deploy/linux), sin abrir la página completa.
