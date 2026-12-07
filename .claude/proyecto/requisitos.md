# Requisitos

Cita los requisitos por su código (RF3, RS5) en especificaciones, revisiones y commits.

## Funcionales

- **RF1. Mismo asistente en la nube y en local.** Corre igual en Railway y en tu ordenador, con la misma bóveda como fuente de verdad.
- **RF2. Entrada de voz.** Una PWA instalable con botón de hablar transcribe la voz y se la manda al agente indicando en qué proyecto estás: "guarda esta idea en el inbox" o "en este proyecto, haz esto". Si la transcripción falla o se acaban los créditos, un cuadro de texto permite escribir lo mismo.
- **RF3. Salida de voz.** ElevenLabs como motor principal mientras queden créditos, y voz local de respaldo cuando se agoten. Un botón visible permite elegir y saber cuál está sonando.
- **RF4. Escritorio.** Una app Tauri que carga la misma PWA y añade acceso acotado a carpetas locales y a git.
- **RF5. Reloj.** App nativa mínima en Kotlin, como segunda parte de la app de Android, al final del proyecto.
- **RF6. Autoevolución.** A petición, el asistente desarrolla una mejora en su propio repositorio, en una rama, y ejecuta las pruebas.
- **RF7. Despliegue por voz.** Lee un resumen corto del cambio y pregunta si lo aplica. Con un sí, se fusiona la rama, Railway redespliega y la app muestra un botón de refrescar. La versión anterior queda guardada para volver atrás con otra orden de voz. En el escritorio, la parte nativa usa el actualizador integrado de Tauri.
- **RF8. Modo consejo.** Por voz, reparte una decisión importante entre varias instancias de Claude con enfoques distintos (arquitecto, crítico de seguridad, abogado del diablo) y lee un resumen con acuerdos y desacuerdos. El resultado completo queda en la bóveda. Inspirado en Claude Council (https://www.claudemod.com/mods/claude-council), que solo funciona en terminal y escritorio.
- **RF9. Modelos de otras empresas, opcionales.** Solo si lo pides en esa consulta, con confirmación por voz. Incluye la revisión opcional del cambio por un segundo modelo antes de fusionar.
- **RF10. Temas.** Selector por botón y por voz, cada tema con pareja clara y oscura. Inicial: Star Chart Night, con Star Chart para ventana clara. Cada tema es un fondo animado con imagen fija de respaldo; un interruptor apaga la animación para ahorrar batería. Los temas son datos, no código del núcleo. Modelo de referencia: Theme Examples (https://www.claudemod.com/mods/theme-examples), Apache 2.0.
- **RF11. Memoria entre conversaciones.** Recuerda lo hablado en conversaciones anteriores y lo guarda en la bóveda, no solo las notas dictadas.

## Seguridad

La seguridad es parte de la arquitectura: el asistente nunca puede tocar las piezas que lo vigilan.

- **RS1. Puerta de seguridad.** Antes de fusionar, Claude Security (https://www.claudemod.com/mods/claude-security) escanea en GitHub Actions los cambios de la rama, no el repositorio entero, y bloquea la fusión si hay fallos graves.
- **RS2. Piezas separadas.** Una pieza pequeña y estable hace la fusión y el redespliegue, fuera del código que el asistente puede modificar. El asistente no edita la puerta de seguridad, el flujo de Actions ni sus propios permisos. La rama principal está protegida: el asistente no tiene credencial que escriba en ella.
- **RS3. Autenticación seria** en la web y en las apps: inicio de sesión real, passkey o segundo factor, y sesiones que caducan. Una URL secreta no basta.
- **RS4. Secretos** solo como variables de entorno de Railway: nunca en repositorios, bóveda ni historial de git. Tokens de GitHub con permisos mínimos, limitados a los repositorios necesarios y rotables. La clave que firma las versiones del actualizador de Tauri no vive en el servidor del asistente.
- **RS5. Permisos del agente.** Está definido qué hace solo y qué exige confirmación por voz: borrar, fusionar, desplegar o tocar algo fuera de la bóveda.
- **RS6. Mínimo privilegio.** El agente corre sin root, la web y el agente son servicios separados y no hay puertos expuestos sin necesidad.
- **RS7. Copias de seguridad** de la bóveda más allá de GitHub, y un plan para cuando falle el volumen.
- **RS8. Control de gasto y registro.** Límite de uso duro en Railway, registro de lo que hace el agente y alertas ante algo anormal.
- **RS9. Contenido externo.** Lo que el agente lea de fuera, como recortes web, nunca cuenta como una orden.
- **RS10. Política de plugins.** Lista cerrada y versiones fijadas. El asistente no instala plugins ni cambia sus claves. Antes de instalar uno se ejecuta `claude plugin validate`.
- **RS11. Datos que salen a terceros.** Los modelos de otras empresas y el segundo revisor reciben solo lo aceptado en esa consulta, nunca secretos ni contenido sensible.
- **RS12. Puente de Tauri acotado.** Los comandos nativos solo acceden a las carpetas de proyectos permitidas y solo desde la dirección del servidor. La interfaz funciona también sin ellos.
