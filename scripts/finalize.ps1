[CmdletBinding()]
param(
    [ValidateSet('all', 'be', 'fe')][string]$Target = 'all',
    [switch]$Check
)

$ErrorActionPreference = 'Continue'
$root = Split-Path -Parent $PSScriptRoot
$beDir = Join-Path $root 'VanaCosmin.Family'
$feDir = Join-Path $root 'VanaCosmin.Family.FE'

function Invoke-Step([string]$Name, [scriptblock]$Command) {
    $sw = [Diagnostics.Stopwatch]::StartNew()
    $output = (& $Command 2>&1 | Out-String)
    $ok = $LASTEXITCODE -eq 0
    $sw.Stop()
    [pscustomobject]@{ Name = $Name; Ok = $ok; Seconds = [math]::Round($sw.Elapsed.TotalSeconds, 1); Output = $output }
}

$textExtensions = '.cs', '.csproj', '.slnx', '.props', '.targets', '.json', '.ts', '.tsx', '.js', '.mjs', '.css', '.html', '.md', '.ps1', '.yml', '.yaml', '.editorconfig'
$skippedFolders = '\bin\', '\obj\', '\node_modules\', '\dist\', '\coverage\', '\.git\', '\.vs\', '\.vitest-attachments\', '\Migrations\', '\App_Data\'

function Invoke-LineEndings {
    $sw = [Diagnostics.Stopwatch]::StartNew()
    $fixed = [Collections.Generic.List[string]]::new()
    $files = Get-ChildItem -LiteralPath $root -Recurse -File -Force | Where-Object {
        $path = $_.FullName
        ($textExtensions -contains $_.Extension.ToLowerInvariant() -or $_.Name -eq '.editorconfig') -and
        -not ($skippedFolders | Where-Object { $path.Contains($_) })
    }

    $latin1 = [Text.Encoding]::GetEncoding(28591)
    foreach ($file in $files) {
        $bytes = [IO.File]::ReadAllBytes($file.FullName)
        if ([Array]::IndexOf($bytes, [byte]10) -lt 0) { continue }

        $text = $latin1.GetString($bytes)
        $converted = [regex]::Replace($text, "(?<!\r)\n", "`r`n")
        if ($converted -ceq $text) { continue }

        $fixed.Add($file.FullName.Substring($root.Length + 1))
        if (-not $Check) { [IO.File]::WriteAllBytes($file.FullName, $latin1.GetBytes($converted)) }
    }
    $sw.Stop()

    $verb = if ($Check) { 'need CRLF' } else { 'converted to CRLF' }
    $output = if ($fixed.Count -gt 0) { "$($fixed.Count) file(s) $verb`n" + ($fixed -join "`n") } else { 'all files use CRLF' }
    [pscustomobject]@{ Name = 'line endings (CRLF)'; Ok = (-not $Check -or $fixed.Count -eq 0); Seconds = [math]::Round($sw.Elapsed.TotalSeconds, 1); Output = $output }
}

function Invoke-Backend {
    Push-Location $beDir
    try {
        [string[]]$verify = if ($Check) { '--verify-no-changes' } else { @() }
        Invoke-Step 'be format whitespace' { dotnet format VanaCosmin.Family.slnx whitespace --no-restore @verify }
        Invoke-Step 'be format style' { dotnet format VanaCosmin.Family.slnx style --severity warn --no-restore @verify }
    }
    finally { Pop-Location }
}

function Invoke-Frontend {
    Push-Location $feDir
    try {
        if ($Check) {
            Invoke-Step 'fe prettier' { npx --no-install prettier --check "src/**/*.{ts,tsx,json}" }
            Invoke-Step 'fe eslint' { npx --no-install eslint . }
        }
        else {
            Invoke-Step 'fe prettier' { npx --no-install prettier --write "src/**/*.{ts,tsx,json}" --log-level warn }
            Invoke-Step 'fe eslint --fix' { npx --no-install eslint . --fix }
        }
    }
    finally { Pop-Location }
}

$total = [Diagnostics.Stopwatch]::StartNew()
$results = @(Invoke-LineEndings)
if ($Target -in 'all', 'be') { $results += @(Invoke-Backend) }
if ($Target -in 'all', 'fe') { $results += @(Invoke-Frontend) }

foreach ($r in $results) {
    $status = if ($r.Ok) { 'PASS' } else { 'FAIL' }
    '{0}  {1,-24} {2,5}s' -f $status, $r.Name, $r.Seconds
}
foreach ($r in $results | Where-Object { -not $_.Ok }) {
    "`n===== $($r.Name) ====="
    ($r.Output -split "`r?`n" | Select-Object -Last 80) -join "`n"
}
"`nTotal $([math]::Round($total.Elapsed.TotalSeconds))s"

if ($results | Where-Object { -not $_.Ok }) { exit 1 }
