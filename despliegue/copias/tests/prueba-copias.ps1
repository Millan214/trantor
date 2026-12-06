$ErrorActionPreference = 'Stop'

$script = Join-Path $PSScriptRoot '..\copiar-repositorios.ps1'
$raiz = Join-Path ([System.IO.Path]::GetTempPath()) ("prueba-copias-" + [guid]::NewGuid().ToString('N'))
$fallos = 0

function Invoke-Git {
    $anterior = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    $salida = & git @args 2>&1
    $ErrorActionPreference = $anterior
    if ($LASTEXITCODE -ne 0) { throw "git $args falló: $salida" }
    $salida
}

function Assert-Cierto([bool]$condicion, [string]$mensaje) {
    if ($condicion) {
        Write-Host "ok: $mensaje"
    } else {
        Write-Host "FALLA: $mensaje"
        $script:fallos++
    }
}

function New-Origen([string]$nombre) {
    $ruta = Join-Path $raiz "origenes\$nombre"
    Invoke-Git init -q -b master $ruta | Out-Null
    Add-Commit $ruta 'primera'
    Invoke-Git -C $ruta tag v1 | Out-Null
    $ruta
}

function Add-Commit([string]$repositorio, [string]$texto) {
    Set-Content -Path (Join-Path $repositorio 'nota.md') -Value $texto -Encoding ASCII
    Invoke-Git -C $repositorio add nota.md | Out-Null
    Invoke-Git -C $repositorio -c user.name=prueba -c user.email=prueba@example.invalid commit -q -m $texto | Out-Null
}

function Invoke-Copia([string[]]$repositorios, [string]$destinoCopia = $destino) {
    & powershell -NoProfile -ExecutionPolicy Bypass -File $script -Destino $destinoCopia -Repositorios ($repositorios -join ',') -Aviso $aviso *> $null
    $LASTEXITCODE
}

function Get-RutaBundle([string]$nombre, [string]$fecha) {
    Join-Path $destino "bundles\$nombre-$fecha.bundle"
}

function Get-NotaRestaurada([string]$bundle) {
    $restaurado = Join-Path $raiz ("restaurado-" + [guid]::NewGuid().ToString('N'))
    Invoke-Git clone -q $bundle $restaurado | Out-Null
    $nota = Get-Content -Path (Join-Path $restaurado 'nota.md') | Select-Object -First 1
    $etiquetas = @(Invoke-Git -C $restaurado tag)
    [pscustomobject]@{ Nota = $nota; Etiquetas = $etiquetas }
}

function New-BundleFalso([string]$nombre, [datetime]$fecha) {
    $ruta = Get-RutaBundle $nombre ($fecha.ToString('yyyy-MM-dd'))
    Copy-Item (Get-RutaBundle 'boveda' $hoy) $ruta
    $ruta
}

try {
    New-Item -ItemType Directory -Path $raiz | Out-Null
    $destino = Join-Path $raiz 'destino'
    $aviso = Join-Path $raiz 'escritorio'
    New-Item -ItemType Directory -Path $aviso | Out-Null
    $hoy = Get-Date -Format 'yyyy-MM-dd'

    $boveda = New-Origen 'boveda'
    $trantor = New-Origen 'trantor.git'

    $codigo = Invoke-Copia @($boveda, $trantor)
    Assert-Cierto ($codigo -eq 0) 'la primera copia termina bien'
    Assert-Cierto (Test-Path (Get-RutaBundle 'boveda' $hoy)) 'crea el bundle de hoy'
    Assert-Cierto (Test-Path (Get-RutaBundle 'trantor' $hoy)) 'quita .git del nombre del repositorio'
    $restaurado = Get-NotaRestaurada (Get-RutaBundle 'boveda' $hoy)
    Assert-Cierto ($restaurado.Nota -eq 'primera') 'el bundle se restaura con git clone'
    Assert-Cierto ($restaurado.Etiquetas -contains 'v1') 'el bundle lleva las etiquetas'
    Assert-Cierto (Test-Path (Join-Path $destino 'copias.log')) 'deja un registro'
    Assert-Cierto (@(Get-ChildItem (Join-Path $destino 'bundles') -Filter '*.tmp').Count -eq 0) 'no deja temporales'

    Add-Commit $boveda 'segunda'
    $codigo = Invoke-Copia @($boveda)
    Assert-Cierto ($codigo -eq 0) 'la segunda copia del día termina bien'
    Assert-Cierto ((Get-NotaRestaurada (Get-RutaBundle 'boveda' $hoy)).Nota -eq 'segunda') 'la segunda copia del día sustituye a la primera'

    $ahora = Get-Date
    $viejos = @(40, 41, 42 | ForEach-Object { New-BundleFalso 'boveda' $ahora.AddDays(-$_) })
    $recientes = @(1..5 | ForEach-Object { New-BundleFalso 'boveda' $ahora.AddDays(-$_) })
    $ajeno = New-BundleFalso 'trantor' $ahora.AddDays(-60)
    $suelto = Join-Path $destino 'bundles\boveda-copia-a-mano.bundle'
    Copy-Item (Get-RutaBundle 'boveda' $hoy) $suelto
    $codigo = Invoke-Copia @($boveda)
    Assert-Cierto ($codigo -eq 0) 'la copia con rotación termina bien'
    Assert-Cierto (-not (Test-Path $viejos[2])) 'borra el más antiguo de más de 30 días'
    Assert-Cierto (Test-Path $viejos[0]) 'conserva al menos 7 aunque tengan más de 30 días'
    Assert-Cierto (@($recientes | Where-Object { Test-Path $_ }).Count -eq 5) 'conserva los recientes'
    Assert-Cierto (Test-Path $ajeno) 'no toca los bundles de otros repositorios'
    Assert-Cierto (Test-Path $suelto) 'no toca archivos que no siguen el patrón'

    $antes = (Get-Item (Get-RutaBundle 'boveda' $hoy)).Length
    $codigo = Invoke-Copia @('file:///C:/no/existe/boveda.git')
    Assert-Cierto ($codigo -ne 0) 'falla si un repositorio no se puede copiar'
    Assert-Cierto (Test-Path (Join-Path $aviso 'ERROR-COPIAS.txt')) 'avisa en el escritorio si falla'
    Assert-Cierto (Test-Path (Join-Path $destino 'ERROR-COPIAS.txt')) 'avisa en el destino si falla'
    Assert-Cierto ((Get-Item (Get-RutaBundle 'boveda' $hoy)).Length -eq $antes) 'un fallo no toca los bundles anteriores'

    Add-Commit $trantor 'tercera'
    $codigo = Invoke-Copia @('file:///C:/no/existe/otro.git', $trantor)
    Assert-Cierto ($codigo -ne 0) 'devuelve error si falla uno de varios'
    Assert-Cierto ((Get-NotaRestaurada (Get-RutaBundle 'trantor' $hoy)).Nota -eq 'tercera') 'sigue con los demás si falla uno'

    $codigo = Invoke-Copia @($boveda, $trantor)
    Assert-Cierto ($codigo -eq 0) 'vuelve a ir bien'
    Assert-Cierto (-not (Test-Path (Join-Path $aviso 'ERROR-COPIAS.txt'))) 'quita el aviso del escritorio cuando va bien'
    Assert-Cierto (-not (Test-Path (Join-Path $destino 'ERROR-COPIAS.txt'))) 'quita el aviso del destino cuando va bien'

    $vacio = Join-Path $raiz 'origenes\vacio'
    Invoke-Git init -q $vacio | Out-Null
    $codigo = Invoke-Copia @($vacio)
    Assert-Cierto ($codigo -ne 0) 'falla con un repositorio vacío'

    $codigo = Invoke-Copia @($boveda) (Join-Path $boveda 'copias')
    Assert-Cierto ($codigo -ne 0) 'rechaza un destino dentro de un repositorio git'
    Assert-Cierto (-not (Test-Path (Join-Path $boveda 'copias'))) 'no crea nada en un destino rechazado'

    $codigo = Invoke-Copia @('https://github.com/x/bov eda.git')
    Assert-Cierto ($codigo -ne 0) 'rechaza un nombre de repositorio no válido'

    $archivo = Join-Path $raiz 'un-archivo'
    Set-Content -Path $archivo -Value 'x'
    $codigo = Invoke-Copia @($boveda) (Join-Path $archivo 'destino')
    Assert-Cierto ($codigo -ne 0) 'falla si no puede crear el destino'
    Assert-Cierto (Test-Path (Join-Path $aviso 'ERROR-COPIAS.txt')) 'avisa en el escritorio si no puede crear el destino'
    Remove-Item (Join-Path $aviso 'ERROR-COPIAS.txt')

    $codigo = Invoke-Copia @('--upload-pack=calc.exe')
    Assert-Cierto ($codigo -ne 0) 'rechaza una URL que empieza por guion'

    $codigo = Invoke-Copia @('https://usuario:secreto@github.com/x/boveda.git')
    Assert-Cierto ($codigo -ne 0) 'rechaza una URL con credenciales'
    Assert-Cierto (-not (Select-String -Path (Join-Path $destino 'copias.log') -Pattern 'secreto' -SimpleMatch -Quiet)) 'no escribe credenciales en el registro'

    $codigo = Invoke-Copia @('ext::calc.exe')
    Assert-Cierto ($codigo -ne 0) 'rechaza protocolos que no son https ni locales'

    $invalido = Join-Path $destino 'bundles\boveda-2026-13-45.bundle'
    Copy-Item (Get-RutaBundle 'boveda' $hoy) $invalido
    $codigo = Invoke-Copia @($boveda)
    Assert-Cierto ($codigo -eq 0) 'un bundle con fecha imposible no rompe la copia'
    Assert-Cierto (Test-Path $invalido) 'no toca el bundle con fecha imposible'
}
finally {
    if (Test-Path $raiz) { Remove-Item -Recurse -Force $raiz }
}

if ($fallos -gt 0) {
    Write-Host "$fallos comprobaciones fallidas"
    exit 1
}
Write-Host 'todas las comprobaciones pasan'
exit 0
