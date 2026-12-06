# Copias de seguridad de la bóveda y recuperación del volumen (RS7)

Consulta del 2026-12-06 para F1.10. Pregunta: qué opciones hay para tener copias de `Millan214/boveda` fuera de GitHub y cómo se recupera el volumen `/datos` de Railway si falla.

## Respuesta corta

La bóveda ya existe en dos sitios: GitHub y la copia de trabajo de tu ordenador. Si se pierde `/datos`, el arranque la vuelve a clonar. Lo que de verdad falta es una tercera copia que no dependa de GitHub ni de Railway. La más barata y simple es un `git bundle --all` diario desde tu ordenador, programado con el Programador de tareas. Si quieres además una copia fuera de casa, se puede subir cifrada con restic a Backblaze B2 o Cloudflare R2, gratis por debajo de 10 GB. Las copias de volumen de Railway solo sirven para recuperar `/datos` dentro del mismo proyecto: no cuentan como copia «más allá de GitHub», porque mueren con el volumen y con la cuenta.

## Qué se pierde hoy si falla el volumen

| Qué hay en `/datos` | Si se pierde |
| --- | --- |
| `/datos/repos/boveda` y `/datos/repos/trantor` | Nada: el arranque los vuelve a clonar con `GITHUB_TOKEN_LECTURA` (F1.5). |
| Cambios del agente aún no subidos (cuando escriba, F2.6) | Se pierden. La ventana es el tiempo entre que escribe y que sube a `boveda-giskard`. |
| `/datos/claude` (configuración y sesiones de Claude Code) | Se pierden el historial de sesiones y los ajustes de usuario. La credencial sigue en las variables. Los ajustes que importan están en la imagen (`managed-settings.json`). |

Así que el plan para cuando falle el volumen es, sobre todo, un procedimiento de redespliegue. La pérdida de datos la evita que el agente suba pronto, no una copia del volumen.

## Opciones

| Opción | Qué hace | Coste | Límites | Ventana de pérdida | Encaje con Railway y RS |
| --- | --- | --- | --- | --- | --- |
| **A. Copias de volumen de Railway** | Instantáneas incrementales del volumen entero. Horarios diaria (se guarda 6 días), semanal (27 días) y mensual (89 días), combinables. También hay copias manuales. | Como el volumen: 0,15 USD/GB al mes, solo por los datos propios de cada copia. Para unos pocos MB, céntimos. | Solo se restauran en el mismo proyecto y entorno. No se pueden descargar. «Wiping a volume deletes all backups». Se restaura el volumen entero, no archivos sueltos. Las manuales, hasta el 50 % del tamaño del volumen. | Hasta 24 h de `/datos` con la diaria. | Recupera `/datos/claude` y lo no subido. **No cumple RS7 sola**: depende de la cuenta de Railway y del volumen. Cada cambio de ajustes va a la tabla de `arquitectura.md`. |
| **B. Copia en tu ordenador** | El Programador de tareas ejecuta cada día un script que hace `git fetch` de `boveda` y `git bundle create … --all` en otra carpeta o disco, con fecha y rotación. Con `StartWhenAvailable`, si el PC estaba apagado, se ejecuta al encenderlo. | 0 | Solo copia lo que está en GitHub y solo cuando el PC está encendido. El bundle no guarda configuración, hooks ni cambios sin confirmar. | Hasta lo que tarde en encenderse el PC, más un día. | Credencial: la de git que ya tienes en casa, sin token nuevo (RS4). Fuera del alcance de Giskard (RS2). Lo restaura `git clone copia.bundle boveda`. |
| **C. Almacenamiento de objetos con restic** | restic cifra en el cliente y sube instantáneas deduplicadas a B2 o R2, desde tu ordenador. | **B2:** 10 GB gratis y después 6,95 USD/TB al mes; descarga gratis hasta 3 veces lo guardado. **R2:** 10 GB-mes gratis, después 0,015 USD/GB; 1 M de operaciones de clase A gratis; sin coste de salida. Una bóveda de texto cabe gratis en los dos. | Si se pierde la contraseña de restic, se pierden las copias. Con la API S3 de B2, restic deja archivos ocultos, y hay que poner reglas de ciclo de vida. | La de la tarea que suba, como en B. | Copia fuera de GitHub, de Railway y de casa. Credencial nueva (RS4): clave limitada a un bucket. En B2, Object Lock con retención por defecto impide borrar lo subido con esa clave. Nunca en el entorno de `agente` (RS2, RS6). |
| **D. restic desde Railway** | Igual que C, pero lanzado por el servicio del agente. | Igual que C, más algo de CPU. | El agente tendría una credencial de escritura en el destino. | Horas. | **No encaja**: pone un secreto más al alcance de `claude` y de código que Giskard puede modificar (RS2, RS4, RS6). Solo tendría sentido en un servicio aparte, y eso se decidiría con la pieza de RS2. |

## Recomendación (mía)

1. **B ya**, como copia principal fuera de GitHub. Es gratis, no añade credenciales y queda fuera del alcance de Giskard. Bundle diario con 30 días de rotación, en una carpeta que no sea `C:\proyectos\boveda`, mejor en otro disco o en uno externo. Debería incluir también `trantor`.
2. **A, solo la diaria**, para recuperar `/datos` rápido. Es casi gratis y la activas en la pestaña Backups del servicio. No cuenta para RS7.
3. **C con B2 y Object Lock**, si quieres una copia fuera de casa. Restic desde tu ordenador y clave limitada al bucket, sin `deleteFiles` ni `bypassGovernance`. La contraseña de restic se guarda en tu gestor de contraseñas, nunca en la bóveda ni en Railway. Es un servicio nuevo con cuenta tuya, pero sin gasto mientras se quede por debajo de 10 GB.
4. **El plan para cuando falle el volumen** se escribe como procedimiento: restaurar la copia diaria de Railway o, si no hay, crear un volumen vacío y redesplegar, y el arranque vuelve a clonar. Tiene que quedar dentro del procedimiento la regla de que el agente sube lo que escribe al terminar cada petición (decisión pendiente «Cómo escribe el agente en la bóveda»).
5. **Probar la restauración una vez**: clonar un bundle en una carpeta temporal y restaurar una copia de Railway en el entorno.

## Sin comprobar

- ~~**Qué planes de Railway tienen copias de volumen.**~~ Comprobado el 2026-12-06: la mutación `volumeInstanceBackupScheduleUpdate` de la API responde «Manual backups and backup schedules are only available for Pro workspaces», y el espacio de trabajo está en Hobby.
- **La retención de Railway.** La página de volúmenes dice 6, 27 y 89 días. Las guías de Postgres y MySQL hablan de 1 y 3 meses para la semanal y la mensual. Manda lo que diga el panel.
- **Si borrar el servicio, y no solo limpiar el volumen, borra las copias.** No está documentado.
- **Si una clave de B2 con `writeFiles` y sin `deleteFiles` puede borrar por nombre con la API S3.** La documentación de B2 se contradice. Object Lock lo cubre en cualquier caso, pero hay que probar la clave antes de fiarse.
- **El precio de B2** viene sobre todo de terceros, que coinciden en la subida de mayo de 2026 a 6,95 USD/TB. No he abierto la página oficial de precios entera.
- **El modo «append-only» de restic** sobre S3 solo aparece en consejos del foro, no en la documentación oficial.

## Fuentes

Todas consultadas el 2026-12-06.

- Railway, Backups: https://docs.railway.com/volumes/backups
- Railway, Point-in-Time Recovery: https://docs.railway.com/volumes/point-in-time-recovery
- Railway, Plans: https://docs.railway.com/pricing/plans
- Railway Central Station, Volume Backups: https://station.railway.com/feedback/volume-backups-e599f60e
- Railway, Back Up and Restore Postgres: https://docs.railway.com/guides/postgres-backups-restores
- Backblaze, B2 Cloud Storage Pricing: https://www.backblaze.com/cloud-storage/pricing
- Upstash, Backblaze B2 Pricing Explained (octubre de 2026): https://upstash.com/blog/backblaze-b2-pricing-explained-2026
- Backblaze, Application Key Capabilities: https://www.backblaze.com/docs/cloud-storage-application-key-capabilities
- Backblaze, S3-Compatible App Keys: https://www.backblaze.com/docs/cloud-storage-s3-compatible-app-keys
- Backblaze, Object Lock: https://www.backblaze.com/blog/digging-deeper-into-object-lock/
- Cloudflare, R2 Pricing: https://developers.cloudflare.com/r2/pricing/
- Cloudflare, R2 Authentication: https://developers.cloudflare.com/r2/api/tokens/
- Cloudflare, R2 S3: https://developers.cloudflare.com/r2/get-started/s3/
- restic, Preparing a new repository: https://restic.readthedocs.io/en/stable/030_preparing_a_new_repo.html
- restic forum, Securing Restic Backups with S3 Backend: https://forum.restic.net/t/securing-restic-backups-with-s3-backend/5185?page=2
- Microsoft, StartWhenAvailable: https://learn.microsoft.com/en-us/openspecs/windows_protocols/ms-tsch/b719cf7d-27f3-4605-b7ec-68715b166ec7
- Microsoft, New-ScheduledTaskSettingsSet: https://learn.microsoft.com/en-us/powershell/module/scheduledtasks/new-scheduledtasksettingsset
- Git, git-bundle: https://git-scm.com/docs/git-bundle
