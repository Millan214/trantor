param(
    [Parameter(Mandatory = $true)][string]$Destino,
    [Parameter(Mandatory = $true)][string]$Repositorios,
    [int]$Dias = 30,
    [int]$Minimo = 7,
    [int]$Atraso = 3,
    [string]$Aviso = [Environment]::GetFolderPath('Desktop'),
    [int]$Segundos = 600
)

$ErrorActionPreference = 'Stop'
$env:GIT_TERMINAL_PROMPT = '0'
$env:GCM_INTERACTIVE = 'never'
$env:GIT_ASKPASS = ''
$env:SSH_ASKPASS = ''
$env:GIT_ALLOW_PROTOCOL = 'https:file'
$hoy = Get-Date -Format 'yyyy-MM-dd'
$errores = New-Object System.Collections.Generic.List[string]
$archivoAviso = 'ERROR-COPIAS.txt'

function Hide-Credenciales([string]$texto) {
    $texto -replace '://[^/\s]*@', '://***@'
}

function Write-Registro([string]$texto) {
    $linea = '{0} {1}' -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), (Hide-Credenciales $texto)
    Add-Content -Path (Join-Path $Destino 'copias.log') -Value $linea -Encoding UTF8
    Write-Host $linea
}

function Invoke-Git([string[]]$argumentos) {
    $proceso = New-Object System.Diagnostics.Process
    $proceso.StartInfo.FileName = 'git'
    $proceso.StartInfo.Arguments = ($argumentos | ForEach-Object { '"' + (($_ -replace '(\\*)"', '$1$1\"') -replace '(\\+)$', '$1$1') + '"' }) -join ' '
    $proceso.StartInfo.UseShellExecute = $false
    $proceso.StartInfo.RedirectStandardOutput = $true
    $proceso.StartInfo.RedirectStandardError = $true
    $proceso.StartInfo.CreateNoWindow = $true
    [void]$proceso.Start()
    $salida = $proceso.StandardOutput.ReadToEndAsync()
    $errorEstandar = $proceso.StandardError.ReadToEndAsync()
    if (-not $proceso.WaitForExit($Segundos * 1000)) {
        $proceso.Kill()
        throw "git $($argumentos[0]) no terminó en $Segundos segundos"
    }
    $proceso.WaitForExit()
    if ($proceso.ExitCode -ne 0) {
        throw "git $($argumentos -join ' ') falló ($($proceso.ExitCode)): $($errorEstandar.Result.Trim())"
    }
    $salida.Result
}

function Get-NombreRepositorio([string]$url) {
    $remoto = $url -match '^https://[A-Za-z0-9.-]+(:\d+)?/[A-Za-z0-9._/-]+$'
    $local = ($url -match '^(file:///)?[A-Za-z]:[\\/]') -and ($url -notmatch '["@]')
    if (-not ($remoto -or $local)) {
        throw 'URL de repositorio no válida: solo https sin credenciales o una ruta local'
    }
    $nombre = ($url.TrimEnd('/', '\') -split '[/\\]')[-1] -replace '\.git$', ''
    if ($nombre -notmatch '^[A-Za-z0-9][A-Za-z0-9._-]*$') {
        throw "nombre de repositorio no válido: $url"
    }
    $nombre
}

function Test-DentroDeRepositorio([string]$ruta) {
    $actual = [System.IO.Path]::GetFullPath($ruta)
    while ($actual) {
        if (Test-Path -LiteralPath (Join-Path $actual '.git')) { return $true }
        if ((Test-Path -LiteralPath (Join-Path $actual 'HEAD')) -and (Test-Path -LiteralPath (Join-Path $actual 'objects'))) { return $true }
        $actual = Split-Path -Parent $actual
    }
    $false
}

function Get-Bundles([string]$carpeta, [string]$nombre) {
    $patron = '^' + [regex]::Escape($nombre) + '-(\d{4}-\d{2}-\d{2})\.bundle$'
    Get-ChildItem -LiteralPath $carpeta -File | ForEach-Object {
        $coincidencia = [regex]::Match($_.Name, $patron)
        $fecha = [datetime]::MinValue
        if ($coincidencia.Success -and [datetime]::TryParseExact($coincidencia.Groups[1].Value, 'yyyy-MM-dd', [Globalization.CultureInfo]::InvariantCulture, [Globalization.DateTimeStyles]::None, [ref]$fecha)) {
            [pscustomobject]@{
                Archivo = $_
                Fecha   = $fecha
            }
        }
    } | Sort-Object Fecha -Descending
}

function Copy-Repositorio([string]$url, [string]$espejos, [string]$bundles) {
    $nombre = Get-NombreRepositorio $url
    $espejo = Join-Path $espejos "$nombre.git"
    if (Test-Path -LiteralPath $espejo) {
        Invoke-Git @('-C', $espejo, 'remote', 'set-url', 'origin', $url) | Out-Null
        Invoke-Git @('-C', $espejo, 'fetch', '--prune', '--quiet', 'origin') | Out-Null
    } else {
        Invoke-Git @('clone', '--mirror', '--quiet', '--', $url, $espejo) | Out-Null
    }
    if (-not (Invoke-Git @('-C', $espejo, 'for-each-ref', '--count=1')).Trim()) {
        throw "$nombre está vacío: no hay nada que copiar"
    }

    $final = Join-Path $bundles "$nombre-$hoy.bundle"
    $temporal = "$final.tmp"
    if (Test-Path -LiteralPath $temporal) { Remove-Item -LiteralPath $temporal -Force }
    try {
        Invoke-Git @('-C', $espejo, 'bundle', 'create', '--quiet', $temporal, '--all') | Out-Null
        Invoke-Git @('-C', $espejo, 'bundle', 'verify', '--quiet', $temporal) | Out-Null
        Move-Item -LiteralPath $temporal -Destination $final -Force
    } finally {
        if (Test-Path -LiteralPath $temporal) { Remove-Item -LiteralPath $temporal -Force }
    }
    Write-Registro "ok: $nombre -> $final"

    $limite = (Get-Date).Date.AddDays(-$Dias)
    Get-Bundles $bundles $nombre | Select-Object -Skip $Minimo | Where-Object { $_.Fecha -lt $limite } | ForEach-Object {
        Remove-Item -LiteralPath $_.Archivo.FullName -Force
        Write-Registro "borrado: $($_.Archivo.Name)"
    }
}

if (Test-DentroDeRepositorio $Destino) {
    Write-Host "error: el destino $Destino está dentro de un repositorio git; elige otra carpeta"
    exit 64
}

$espejos = Join-Path $Destino 'espejos'
$bundles = Join-Path $Destino 'bundles'
try {
    New-Item -ItemType Directory -Force -Path $espejos, $bundles | Out-Null
    if (-not ((Test-Path -LiteralPath $espejos -PathType Container) -and (Test-Path -LiteralPath $bundles -PathType Container))) {
        throw 'no se ha podido crear la carpeta'
    }
} catch {
    $texto = @("Las copias de los repositorios han fallado el $(Get-Date -Format 'yyyy-MM-dd HH:mm').", '', "No se puede usar el destino $Destino : $($_.Exception.Message)", '', 'Vuelve a instalar la tarea con otra carpeta (instalar-tarea.ps1 -Destino ...).')
    if ($Aviso -and (Test-Path -LiteralPath $Aviso)) { Set-Content -LiteralPath (Join-Path $Aviso $archivoAviso) -Value $texto -Encoding UTF8 }
    Write-Host ($texto -join [Environment]::NewLine)
    exit 1
}
Write-Registro "inicio: $Repositorios"

$urls = @($Repositorios -split ',' | ForEach-Object { $_.Trim() } | Where-Object { $_ })
foreach ($url in $urls) {
    try {
        Copy-Repositorio $url $espejos $bundles
    } catch {
        $errores.Add("$url : $($_.Exception.Message)")
        Write-Registro "error: $url : $($_.Exception.Message)"
    }
}

foreach ($url in $urls) {
    try {
        $nombre = Get-NombreRepositorio $url
    } catch {
        continue
    }
    $ultimo = Get-Bundles $bundles $nombre | Select-Object -First 1
    if (-not $ultimo -or $ultimo.Fecha -lt (Get-Date).Date.AddDays(-$Atraso)) {
        $errores.Add("$nombre no tiene ninguna copia de los últimos $Atraso días")
    }
}

$avisos = @(Join-Path $Destino $archivoAviso)
if ($Aviso -and (Test-Path -LiteralPath $Aviso)) { $avisos += Join-Path $Aviso $archivoAviso }

if ($errores.Count -gt 0) {
    $texto = @("Las copias de los repositorios han fallado el $(Get-Date -Format 'yyyy-MM-dd HH:mm').", '') + $errores + @('', "Registro: $(Join-Path $Destino 'copias.log')")
    $texto = $texto | ForEach-Object { Hide-Credenciales $_ }
    foreach ($ruta in $avisos) { Set-Content -LiteralPath $ruta -Value $texto -Encoding UTF8 }
    Write-Registro "fin con $($errores.Count) errores"
    exit 1
}

foreach ($ruta in $avisos) {
    if (Test-Path -LiteralPath $ruta) { Remove-Item -LiteralPath $ruta -Force }
}
Write-Registro 'fin: todo bien'
exit 0
