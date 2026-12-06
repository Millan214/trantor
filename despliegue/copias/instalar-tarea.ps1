param(
    [string]$Destino,
    [string]$Repositorios = 'https://github.com/Millan214/boveda.git,https://github.com/Millan214/trantor.git',
    [string]$Hora = '14:00',
    [string]$NombreTarea = 'Trantor - copias de repositorios',
    [switch]$Desinstalar
)

$ErrorActionPreference = 'Stop'
$carpeta = Join-Path $env:LOCALAPPDATA 'Trantor\copias'
$instalado = Join-Path $carpeta 'copiar-repositorios.ps1'

if ($Desinstalar) {
    if (Get-ScheduledTask -TaskName $NombreTarea -ErrorAction SilentlyContinue) {
        Unregister-ScheduledTask -TaskName $NombreTarea -Confirm:$false
    }
    if (Test-Path -LiteralPath $instalado) { Remove-Item -LiteralPath $instalado -Force }
    Write-Host "Tarea «$NombreTarea» quitada. Las copias de $carpeta y del destino no se tocan."
    exit 0
}

if (-not $Destino) {
    Write-Host 'error: falta -Destino, la carpeta donde se guardan las copias (mejor en otro disco)'
    exit 64
}
$Destino = [System.IO.Path]::GetFullPath($Destino)

New-Item -ItemType Directory -Force -Path $carpeta | Out-Null
Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'copiar-repositorios.ps1') -Destination $instalado -Force
$huella = (Get-FileHash -LiteralPath $instalado -Algorithm SHA256).Hash

$argumentos = '-NoProfile -NonInteractive -ExecutionPolicy Bypass -WindowStyle Hidden -File "{0}" -Destino "{1}" -Repositorios "{2}"' -f $instalado, $Destino, $Repositorios
$accion = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument $argumentos
$disparador = New-ScheduledTaskTrigger -Daily -At $Hora
$ajustes = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Hours 1) -MultipleInstances IgnoreNew
$usuario = New-ScheduledTaskPrincipal -UserId ([System.Security.Principal.WindowsIdentity]::GetCurrent().Name) -LogonType Interactive -RunLevel Limited

Register-ScheduledTask -TaskName $NombreTarea -Action $accion -Trigger $disparador -Settings $ajustes -Principal $usuario -Description 'Copia diaria en bundles de la bóveda y Trantor (RS7). Ver .claude/proyecto/arquitectura.md.' -Force | Out-Null

Write-Host "Tarea «$NombreTarea» instalada: cada día a las $Hora, o al encender si se la salta."
Write-Host "Script instalado: $instalado"
Write-Host "SHA256: $huella"
Write-Host "Destino: $Destino"
Write-Host "Para actualizar el script hay que volver a ejecutar este instalador."
