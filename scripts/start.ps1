[CmdletBinding()]
param(
    [switch]$Browser,
    [switch]$NoWait
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$apiProject = Join-Path $root 'VanaCosmin.Family\VanaCosmin.Family.Api'
$feDir = Join-Path $root 'VanaCosmin.Family.FE'

$apiHttps = 'https://localhost:7011'
$apiHttp = 'http://localhost:5273'
$feUrl = 'http://localhost:5173'

function Test-Port([int]$Port) {
    foreach ($address in [Net.IPAddress]::IPv6Loopback, [Net.IPAddress]::Loopback) {
        $client = [Net.Sockets.TcpClient]::new($address.AddressFamily)
        try {
            $client.Connect($address, $Port)
            return $true
        }
        catch { }
        finally { $client.Dispose() }
    }
    return $false
}

function Wait-Port([string]$Name, [int]$Port, [int]$TimeoutSeconds, $Process) {
    $deadline = (Get-Date).AddSeconds($TimeoutSeconds)
    while ((Get-Date) -lt $deadline) {
        if (Test-Port $Port) { return $true }
        if ($Process.HasExited) { throw "$Name exited with code $($Process.ExitCode) before it was ready. See its window." }
        Start-Sleep -Milliseconds 500
    }
    return $false
}

foreach ($port in 7011, 5173) {
    if (Test-Port $port) { throw "Port $port is already in use. Stop the running app first." }
}

if (-not (Test-Path (Join-Path $feDir 'node_modules'))) {
    Write-Host 'Installing front-end packages (npm ci)...'
    Push-Location $feDir
    try { npm ci; if ($LASTEXITCODE -ne 0) { throw 'npm ci failed.' } } finally { Pop-Location }
}

$env:ASPNETCORE_ENVIRONMENT = 'Development'
$env:ASPNETCORE_URLS = "$apiHttps;$apiHttp"

Write-Host 'Starting the API...'
$api = Start-Process -FilePath 'dotnet' -ArgumentList 'run', '--no-launch-profile' -WorkingDirectory $apiProject -PassThru

Write-Host 'Starting the front-end...'
$fe = Start-Process -FilePath 'cmd.exe' -ArgumentList '/c', 'npm run dev' -WorkingDirectory $feDir -PassThru

try {
    $apiReady = Wait-Port 'API' 7011 120 $api
    $feReady = Wait-Port 'Front-end' 5173 60 $fe

    ''
    '{0,-12} {1,-28} {2}' -f 'Web app', $feUrl, $(if ($feReady) { 'ready' } else { 'NOT READY (see its window)' })
    '{0,-12} {1,-28} {2}' -f 'API', $apiHttps, $(if ($apiReady) { 'ready' } else { 'NOT READY (see its window)' })
    '{0,-12} {1}' -f 'Swagger', "$apiHttps/swagger"
    '{0,-12} {1}' -f 'Emails', 'VanaCosmin.Family\VanaCosmin.Family.Api\App_Data\Emails (.eml files, when EmailConfig:DeliveryMethod is PickupDirectory)'
    ''

    if ($Browser) { Start-Process $feUrl }

    if ($NoWait) { return }

    Read-Host 'Press Enter to stop both apps'
}
finally {
    if (-not $NoWait) {
        foreach ($p in $api, $fe) {
            if ($p -and -not $p.HasExited) { & taskkill /PID $p.Id /T /F | Out-Null }
        }
    }
}
