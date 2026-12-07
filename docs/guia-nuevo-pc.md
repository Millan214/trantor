# Guía para montar Trantor en otro PC (Windows)

Lo que hace falta para trabajar en Trantor y en la bóveda desde un ordenador nuevo. Versiones del PC anterior, el 2026-12-06. Sirven de referencia: no hace falta que coincidan.

## Rutas

Los comandos usan `C:\proyectos\trantor` y `C:\proyectos\boveda`, pero vale cualquier carpeta. Si usas otra, cámbiala en cada comando. Por ejemplo, en el segundo PC están en `D:\Z_DEV\AI ENABLED\asimov\`, y entonces las rutas con espacios van entre comillas.

Lo único que depende de la ruta es la carpeta donde Claude Code guarda la memoria del proyecto: `%USERPROFILE%\.claude\projects\<ruta>\memory\`. `<ruta>` es la ruta de Trantor con `:`, `\`, `_` y los espacios cambiados por `-`:

| Ruta de Trantor | Carpeta de memoria |
| --- | --- |
| `C:\proyectos\trantor` | `C--proyectos-trantor` |
| `D:\Z_DEV\AI ENABLED\asimov\trantor` | `D--Z-DEV-AI-ENABLED-asimov-trantor` |

Si dudas, abre Claude Code una vez en la carpeta de Trantor y mira cuál se ha creado en `%USERPROFILE%\.claude\projects\`.

## 0. Antes de dejar el PC viejo

1. **Sube todo.** En cada repositorio:
   ```powershell
   git -C C:\proyectos\trantor status -sb
   ```
   ```powershell
   git -C C:\proyectos\boveda status -sb
   ```
   No puede quedar nada sin commit ni ninguna rama «ahead». Si queda algo, haz push.
2. **Guarda lo que no está en Git:**
   - La memoria de Claude Code de este proyecto, en la carpeta de memoria que corresponde a la ruta del PC viejo (ver «Rutas»). Son unos pocos archivos pequeños y puedes copiarlos a mano.
   - `%USERPROFILE%\.claude\settings.json`, con tus ajustes globales de Claude Code: modelo, plugins y mercados.
   - `C:\proyectos\trantor-respaldo-claude\`, el flujo antiguo de agentes, por si lo quieres conservar.
   - `C:\Copias\trantor\`, las copias diarias (F1.10). Son opcionales, porque la tarea del PC nuevo empieza de cero.
   - `%USERPROFILE%\.trantor\clave-web.pem`, la clave privada del servicio web (F1.13). Su pública está en Railway como `CLAVE_PUBLICA_WEB`. Todavía no la usa nada desplegado. Llévala en un USB, nunca por la nube ni por chat, y bórrala del USB al copiarla. Si la pierdes, genera otra en el PC nuevo (sección 7) y cambia `CLAVE_PUBLICA_WEB`.
3. **Quita la tarea de copias** si el PC viejo no va a seguir encendido. Así no dejará avisos de error:
   ```powershell
   powershell -NoProfile -ExecutionPolicy Bypass -File C:\proyectos\trantor\despliegue\copias\instalar-tarea.ps1 -Desinstalar
   ```

## 1. Programas

Instálalos en este orden, en una PowerShell **como administrador**. Chocolatey va primero porque instala el resto. Si ya tienes alguno, sáltalo.

| Programa | Para qué | Versión anterior | Cómo |
| --- | --- | --- | --- |
| Chocolatey | Instalar lo demás | 2.7.1 | Comando de https://chocolatey.org/install (sección «Individual») |
| Git for Windows | Repositorios. Incluye Git Bash y Git Credential Manager | 2.53 | `choco install git -y` |
| Node.js | Servidor del agente (pide ≥ 22) | 24.14 | `choco install nodejs-lts -y` |
| GNU Make | `make test` y `make lint` | 4.4.1 | `choco install make -y`, o sin administrador ni Chocolatey: `winget install --id ezwinports.make -e` |
| Docker Desktop | Pruebas de los contenedores, lint y servidor en Docker | 27.3 | `choco install docker-desktop -y`, reiniciar y abrirlo una vez para aceptar las condiciones |
| Railway CLI | Ver y ajustar Railway desde local | 5.77 | `npm install -g @railway/cli` |
| Claude Code | El asistente de desarrollo | 2.1 | App de escritorio de Claude (https://claude.ai/download), o `npm install -g @anthropic-ai/claude-code` |

PowerShell 5.1 ya viene con Windows y basta para las copias.

Cierra y vuelve a abrir la terminal para que se actualice el `PATH`. Luego comprueba que todo responde. `claude` solo responde si instalaste la CLI; con la app de escritorio no hace falta:

```powershell
git --version; node --version; make --version; docker --version; railway --version; claude --version
```

## 2. Cuentas y sesiones

Las credenciales no se copian del PC viejo: se inicia sesión de nuevo. Nada de esto va al repositorio (RS4).

1. **GitHub:** el primer `git clone` del paso 3 abre el Git Credential Manager en el navegador. Inicia sesión como `Millan214` con 2FA.
2. **Git:** tu nombre y tu correo para los commits.
   ```powershell
   git config --global user.name "Millan"
   ```
   ```powershell
   git config --global user.email "<tu correo de GitHub>"
   ```
3. **Railway:** abre el navegador y elige el proyecto del agente.
   ```powershell
   railway login
   ```
4. **Claude Code:** inicia sesión con tu cuenta en la app, o con `claude` en una terminal.

## 3. Repositorios

```powershell
New-Item -ItemType Directory -Force C:\proyectos
```
```powershell
git clone https://github.com/Millan214/trantor.git C:\proyectos\trantor
```
```powershell
git clone https://github.com/Millan214/boveda.git C:\proyectos\boveda
```
```powershell
git -C C:\proyectos\trantor switch develop
```

Después enlaza Railway desde la carpeta de Trantor con el proyecto `brilliant-determination`, el entorno `production` y el servicio `trantor`:

```powershell
cd C:\proyectos\trantor; railway link --project brilliant-determination --environment production --service trantor
```

## 4. Lo que guardaste en el paso 0

- **Memoria de Claude Code:** son notas que Claude Code toma por su cuenta sobre ti y el proyecto (preferencias, correcciones, contexto que no está en el repositorio), y no viajan con Git. Sin ellas todo funciona, pero Claude Code las tiene que volver a aprender. Abre Claude Code una vez en la carpeta de Trantor para que cree la carpeta del proyecto, y copia los archivos a su carpeta de memoria (ver «Rutas»).
- **Ajustes globales:** copia `settings.json` a `%USERPROFILE%\.claude\`. Los plugins que tenga activos se vuelven a instalar solos o desde la app. Si el PC nuevo ya tiene su propio `settings.json`, júntalos a mano en lugar de sobrescribirlo.
- **`.claude/settings.local.json`** no se sube a Git. Se volverá a crear cuando apruebes permisos.

## 5. Copias diarias (F1.10, RS7)

Elige una carpeta que no esté dentro de un repositorio ni sincronizada con Google Drive, OneDrive y similares. Si el PC nuevo tiene un segundo disco, mejor ahí.

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File C:\proyectos\trantor\despliegue\copias\instalar-tarea.ps1 -Destino "C:\Copias\trantor"
```

Para comprobarlo, lánzala una vez:

```powershell
Start-ScheduledTask -TaskName 'Trantor - copias de repositorios'
```

Pasado un minuto, en `C:\Copias\trantor\bundles` tienen que estar `boveda-<fecha>.bundle` y `trantor-<fecha>.bundle`, y en el Escritorio no debe aparecer `ERROR-COPIAS.txt`.

## 6. Comprobación final

1. Las pruebas y el linter pasan, con Docker Desktop abierto. La primera vez tardan varios minutos porque construyen las imágenes:
   ```powershell
   cd C:\proyectos\trantor; make test; make lint
   ```
2. Railway responde y ves el servicio `trantor` con su volumen `/datos`:
   ```powershell
   railway status
   ```
3. En la bóveda, `git pull` y `git push` funcionan sin pedir contraseña.

## 7. Dónde lo dejamos (2026-12-06)

Versión en producción: **v0.5.1** (despliegue desde `master`). La fase 1 está cerrada y la fase actual es la 2.

### La clave privada de la web

Hace falta en F2.2. Copia `clave-web.pem` del USB a `%USERPROFILE%\.trantor\` y bórrala del USB. Si no la tienes, genera un par nuevo. El comando imprime solo la clave pública. Ponla en Railway como `CLAVE_PUBLICA_WEB` y redespliega:
```powershell
cd C:\proyectos\trantor\servidor\agente; npm ci; npm run build; node dist/src/herramientas/generar-claves.js
```

### Repetir la prueba con credencial

`make test` omite `prueba-enlace-proc.sh` porque necesita una credencial real de Claude. Para pasarla, con Docker Desktop abierto y desde la carpeta de Trantor:
```powershell
claude setup-token
```
```powershell
$env:CLAUDE_CODE_OAUTH_TOKEN = [Net.NetworkCredential]::new("", (Read-Host -AsSecureString "Token de claude setup-token")).Password
```
```powershell
$env:PRUEBA_CON_CREDENCIAL = "1"; & "C:\Program Files\Git\bin\sh.exe" despliegue/agente/tests/prueba-enlace-proc.sh
```
```powershell
Remove-Item Env:CLAUDE_CODE_OAUTH_TOKEN, Env:PRUEBA_CON_CREDENCIAL
```
Tiene que terminar con `ok    un enlace de la bóveda hacia /proc no deja leer el entorno de otro proceso`. Pega el token entero: si sale `401 Invalid bearer token`, es que se cortó. Un token nuevo no invalida el de Railway.

### La imagen del servicio web

Desde F2.2. `make test` ya la construye y la prueba. Para hacerlo solo con ella, con Docker Desktop abierto y desde la carpeta de Trantor, en Git Bash:
```sh
sh despliegue/web/tests/prueba-contenedor.sh
```
Tarda unos minutos la primera vez. Tiene que terminar con `todas las pruebas pasan`. La prueba no usa Tailscale de verdad: arranca la imagen con un `tailscale` simulado (`despliegue/web/tests/tailscale-falso.sh`), así que no hace falta ninguna clave.

Para construir solo la imagen, desde la raíz porque el `.dockerignore` de la raíz es la lista blanca:
```powershell
docker build -t trantor-web:local -f despliegue/web/Dockerfile .
```
Para arrancarla de verdad hacen falta una `TS_AUTHKEY` de un solo uso y las variables de `despliegue/.env.example`. Eso se hace en Railway, no en el PC.

Para ver la RAM en reposo, con la imagen simulada que deja la prueba (`trantor-web:prueba-falso`), arráncala con las variables de la prueba y mira:
```powershell
docker stats --no-stream
```

### Preguntas sin contestar

- ¿Se borra `TS_AUTHKEY` del servicio `trantor` en Railway? Parece un resto de la prueba de Tailscale.

### Lo siguiente

Decisiones pendientes en `.claude/decisions.md`: quién escribe la memoria en Railway y cuándo se guarda, cómo escribe el agente en la bóveda, la voz, dónde vive la pieza de RS2, la app de escritorio y el reloj. La fase 2 empieza con `/siguiente-paso`.

## Lo que no hace falta en el PC

- **Tailscale:** solo hace falta en los dispositivos que abran la PWA (móvil, y Tauri cuando llegue). Para desarrollar no se necesita.
- **Variables de Railway** (`CLAUDE_CODE_OAUTH_TOKEN`, `GITHUB_TOKEN_LECTURA`, `CLAVE_PUBLICA_WEB`…): viven en Railway, no en el PC. `despliegue/.env.example` solo lista sus nombres.
