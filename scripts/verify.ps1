[CmdletBinding()]
param(
    [ValidateSet('all', 'be', 'fe')][string]$Target = 'all',
    [string]$Filter,
    [string]$FeFilter,
    [switch]$FeBrowser,
    [switch]$Quick,
    [switch]$NoBuild,
    [switch]$Json
)

$ErrorActionPreference = 'Continue'
$root = Split-Path -Parent $PSScriptRoot
$beDir = Join-Path $root 'VanaCosmin.Family'
$feDir = Join-Path $root 'VanaCosmin.Family.FE'

function Invoke-Step([string]$Name, [scriptblock]$Command) {
    $sw = [Diagnostics.Stopwatch]::StartNew()
    $output = (& $Command 2>&1 | Where-Object { "$_" -notmatch '^\s+Passed |^\s*\[\d\d:\d\d:\d\d (INF|DBG)\]' } | Out-String)
    $ok = $LASTEXITCODE -eq 0
    $sw.Stop()
    [pscustomobject]@{ Name = $Name; Ok = $ok; Seconds = [math]::Round($sw.Elapsed.TotalSeconds, 1); Output = $output }
}

function Invoke-Backend {
    Push-Location $beDir
    try {
        $results = @()
        if (-not $NoBuild) {
            $results += Invoke-Step 'be build' { dotnet build VanaCosmin.Family.slnx --nologo -v q -clp:'ErrorsOnly;Summary' }
            if (-not $results[-1].Ok) { return $results }
        }
        $unitArgs = @('test', 'VanaCosmin.Family.UnitTests', '--no-build', '--nologo', '-v', 'q', '--logger', 'console;verbosity=normal')
        if ($Filter) { $unitArgs += @('--filter', $Filter) }
        $results += Invoke-Step 'be test (unit)' { dotnet @unitArgs }
        if (-not $Filter) {
            $results += Invoke-Step 'be test (architecture)' { dotnet test VanaCosmin.Family.ArchitectureTests --no-build --nologo -v q --logger 'console;verbosity=normal' }
        }
        return $results
    }
    finally { Pop-Location }
}

function Invoke-Frontend {
    Push-Location $feDir
    try {
        $results = @()
        $results += Invoke-Step 'fe tsc' { & .\node_modules\.bin\tsc.cmd -b }
        $lintTarget = if ($FeFilter) { $FeFilter } else { '.' }
        $results += Invoke-Step 'fe lint' { & .\node_modules\.bin\eslint.cmd $lintTarget }
        $vitestArgs = @('--run', '--reporter=dot', '--project', 'unit')
        if ($FeFilter) { $vitestArgs += $FeFilter }
        $results += Invoke-Step 'fe test (unit)' { & .\node_modules\.bin\vitest.cmd @vitestArgs }
        if ($FeBrowser) {
            $browserArgs = @('--run', '--reporter=dot', '--project', 'browser')
            if ($FeFilter) { $browserArgs += $FeFilter }
            $results += Invoke-Step 'fe test (browser)' { & .\node_modules\.bin\vitest.cmd @browserArgs }
        }
        if (-not $Quick -and -not $FeFilter) {
            $results += Invoke-Step 'fe build' { npm run build --silent }
        }
        return $results
    }
    finally { Pop-Location }
}

if ($Json) {
    ConvertTo-Json -InputObject @(Invoke-Backend) -Depth 3
    return
}

$total = [Diagnostics.Stopwatch]::StartNew()
switch ($Target) {
    'be' { $all = @(Invoke-Backend) }
    'fe' { $all = @(Invoke-Frontend) }
    'all' {
        $self = $PSCommandPath
        $job = Start-Job -ScriptBlock {
            param($self, $filter, $noBuild)
            $a = @('-NoProfile', '-File', $self, '-Target', 'be', '-Json')
            if ($noBuild) { $a += '-NoBuild' }
            if ($filter) { $a += @('-Filter', $filter) }
            powershell @a
        } -ArgumentList $self, $Filter, ($NoBuild.IsPresent)
        $fe = @(Invoke-Frontend)
        $be = @((Receive-Job $job -Wait -AutoRemoveJob) -join "`n" | ConvertFrom-Json | ForEach-Object { $_ })
        $all = $be + $fe
    }
}

Write-Host ''
foreach ($r in $all) {
    $status = if ($r.Ok) { 'PASS' } else { 'FAIL' }
    Write-Host ('{0}  {1,-24} {2,7}s' -f $status, $r.Name, $r.Seconds)
}
foreach ($r in ($all | Where-Object { -not $_.Ok })) {
    Write-Host "`n===== $($r.Name) =====" -ForegroundColor Red
    $lines = $r.Output -split "`r?`n"
    $failed = $lines | Where-Object { $_ -match '^\s*(FAIL|×|✗)\s|^\s+Failed ' } | Select-Object -Unique
    if ($failed) { ($failed -join "`n") | Write-Host -ForegroundColor Red; Write-Host '' }
    ($lines | Select-Object -Last 80) -join "`n" | Write-Host
}
Write-Host ("`nTotal {0:N0}s" -f $total.Elapsed.TotalSeconds)
if ($all | Where-Object { -not $_.Ok }) { exit 1 }
