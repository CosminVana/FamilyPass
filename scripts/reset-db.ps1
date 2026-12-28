[CmdletBinding()]
param(
    [switch]$DryRun,
    [switch]$Force
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$solution = Join-Path $root 'VanaCosmin.Family'
$apiDir = Join-Path $solution 'VanaCosmin.Family.Api'
$emailDir = Join-Path $apiDir 'App_Data\Emails'
$efArgs = @('-p', 'VanaCosmin.Family.Persistence', '-s', 'VanaCosmin.Family.Api', '--no-build')

$env:ASPNETCORE_ENVIRONMENT = 'Development'
$env:DOTNET_ENVIRONMENT = 'Development'

function Invoke-Native([string]$What, [scriptblock]$Command) {
    $output = & $Command 2>&1
    if ($LASTEXITCODE -ne 0) {
        $output | ForEach-Object { Write-Host $_ }
        throw "$What failed (exit code $LASTEXITCODE)."
    }
    return $output
}

function Test-ApiRunning {
    foreach ($port in 7011, 5273) {
        $client = [Net.Sockets.TcpClient]::new()
        try {
            $client.Connect('localhost', $port)
            return $true
        }
        catch { }
        finally { $client.Dispose() }
    }
    return $false
}

function Test-LocalServer([string]$DataSource) {
    $hostName = ($DataSource -replace '^(tcp|np|lpc):', '' -split '[\\,]')[0].Trim()
    $local = @('.', '(local)', 'localhost', '127.0.0.1', '::1', $env:COMPUTERNAME)
    return $hostName -eq '(localdb)' -or ($local | Where-Object { $_ -ieq $hostName })
}

Push-Location $solution
try {
    if (-not $DryRun) {
        if (Test-ApiRunning) {
            throw 'The API is running (port 7011 or 5273 answers). Stop it first (Enter in the start.ps1 window).'
        }
        Write-Host 'Building the API...'
        Invoke-Native 'dotnet build' { dotnet build VanaCosmin.Family.Api --nologo -v q } | Out-Null
    }

    $info = Invoke-Native 'dotnet ef dbcontext info' { dotnet ef dbcontext info @efArgs }
    $dataSource = ($info | Where-Object { "$_" -match '^Data source:\s*(.+)$' } | ForEach-Object { $Matches[1].Trim() }) | Select-Object -First 1
    $database = ($info | Where-Object { "$_" -match '^Database name:\s*(.+)$' } | ForEach-Object { $Matches[1].Trim() }) | Select-Object -First 1
    if (-not $dataSource -or -not $database) {
        $info | ForEach-Object { Write-Host $_ }
        throw 'Could not read the database from the API configuration.'
    }
    if (-not (Test-LocalServer $dataSource)) {
        throw "Refusing: '$dataSource' is not this machine. This script only resets a local development database."
    }

    $emails = @(Get-ChildItem $emailDir -File -ErrorAction SilentlyContinue)

    Write-Host ''
    Write-Host 'This permanently deletes:' -ForegroundColor Yellow
    Write-Host "  - database '$database' on '$dataSource' (all accounts, vaults, items, audit and logs)"
    Write-Host "  - $($emails.Count) development email(s) in $emailDir"
    Write-Host 'and recreates the database empty, with every migration applied.'
    Write-Host ''

    if ($DryRun) {
        Write-Host 'Dry run: nothing was changed.'
        return
    }
    if (-not $Force) {
        $answer = Read-Host "Type the database name ($database) to continue"
        if ($answer -cne $database) {
            Write-Host 'Cancelled: nothing was changed.'
            return
        }
    }

    Write-Host 'Dropping the database...'
    Invoke-Native 'dotnet ef database drop' { dotnet ef database drop --force @efArgs } | Out-Null

    Write-Host 'Applying all migrations...'
    Invoke-Native 'dotnet ef database update' { dotnet ef database update @efArgs } | Out-Null

    $emails | Remove-Item -Force

    Write-Host ''
    Write-Host "Done: '$database' is empty and up to date. Start the apps with .\scripts\start.ps1 and register." -ForegroundColor Green
}
catch {
    Write-Host $_.Exception.Message -ForegroundColor Red
    exit 1
}
finally {
    Pop-Location
}
