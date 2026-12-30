[CmdletBinding()]
param(
    [switch]$SaveToken
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$project = 'CosminVana_FamilyPass'
$api = 'https://sonarcloud.io/api'
$pageSize = 500
$tokenFile = Join-Path $env:LOCALAPPDATA 'FamilyPass\sonar-token.txt'
$severityOrder = 'BLOCKER', 'CRITICAL', 'MAJOR', 'MINOR', 'INFO', 'HIGH', 'MEDIUM', 'LOW'
$kinds = @{ BUG = 'Bug'; VULNERABILITY = 'Vulnerability'; CODE_SMELL = 'Maintainability' }
$kindOrder = 'Vulnerability', 'Hotspot', 'Bug', 'Maintainability'

function ConvertTo-PlainText([securestring]$Secret) {
    [Net.NetworkCredential]::new('', $Secret).Password
}

function Test-Token([string]$Token) {
    $answer = Invoke-RestMethod -Uri "$api/authentication/validate" -Headers @{ Authorization = "Bearer $Token" } -TimeoutSec 60
    $answer.valid
}

function Save-Token {
    $secret = Read-Host 'Paste the Sonar token (it stays hidden)' -AsSecureString
    $token = ConvertTo-PlainText $secret
    if (-not $token) { throw 'No token was entered.' }
    if (-not (Test-Token $token)) { throw 'Sonar does not accept this token. Nothing was saved.' }
    New-Item -ItemType Directory -Force (Split-Path $tokenFile) | Out-Null
    ConvertFrom-SecureString $secret | Set-Content $tokenFile -Encoding ascii
    Write-Host "Saved for this Windows account only, encrypted: $tokenFile"
}

function Get-Token {
    if (-not (Test-Path $tokenFile)) {
        throw 'There is no Sonar token yet. Run .\scripts\sonar-findings.ps1 -SaveToken once.'
    }
    ConvertTo-PlainText (Get-Content $tokenFile | ConvertTo-SecureString)
}

function Get-Sonar([string]$Path) {
    $response = Invoke-WebRequest -Uri "$api/$Path" -Headers $headers -UseBasicParsing -TimeoutSec 60
    [Text.Encoding]::UTF8.GetString($response.RawContentStream.ToArray()) | ConvertFrom-Json
}

function Get-AllPages([string]$Path, [string]$Property) {
    $page = 1
    do {
        $answer = Get-Sonar "$Path&ps=$pageSize&p=$page"
        $answer.$Property
        $more = $page * $pageSize -lt $answer.paging.total
        $page++
    } while ($more)
}

function New-Finding($Source, [string]$Kind, [string]$Severity, [string]$Rule) {
    $place = $Source.component.Substring($Source.component.IndexOf(':') + 1)
    if ($Source.line) { $place = "${place}:$($Source.line)" }
    [pscustomobject]@{
        Kind = $Kind
        Severity = $Severity
        Rule = $Rule
        Place = $place
        Message = $Source.message -replace '\s+', ' ' -replace '\|', '\|'
    }
}

if ($SaveToken) {
    Save-Token
    return
}

$token = Get-Token
if (-not (Test-Token $token)) {
    throw 'Sonar does not accept the token, it may have expired. Create a new one and run .\scripts\sonar-findings.ps1 -SaveToken.'
}
$headers = @{ Authorization = "Bearer $token" }
$analysis = (Get-Sonar "project_branches/list?project=$project").branches | Where-Object isMain
$gate = (Get-Sonar "qualitygates/project_status?projectKey=$project").projectStatus
$languages = (Get-Sonar "measures/component?component=$project&metricKeys=ncloc_language_distribution").component.measures.value

$findings = @(
    Get-AllPages "issues/search?componentKeys=$project&resolved=false" 'issues' |
        ForEach-Object { New-Finding $_ $kinds[$_.type] $_.severity $_.rule }
    Get-AllPages "hotspots/search?projectKey=$project&status=TO_REVIEW" 'hotspots' |
        ForEach-Object { New-Finding $_ 'Hotspot' $_.vulnerabilityProbability $_.ruleKey }
) | Sort-Object { $kindOrder.IndexOf($_.Kind) }, { $severityOrder.IndexOf($_.Severity) }, Rule, Place

"## Sonar findings: $(@($findings).Count) open"
''
"- Quality gate: $($gate.status)"
"- Analysed: $($analysis.name) at ``$($analysis.commit.sha.Substring(0, 7))``, $($analysis.analysisDate)"
if ($languages) { "- Lines by language: $($languages -replace ';', ', ')" }
$gate.conditions | Where-Object status -EQ 'ERROR' | ForEach-Object {
    "- Gate condition not met: $($_.metricKey) is $($_.actualValue), limit $($_.errorThreshold)"
}
''
if ($findings) {
    '| Kind | Severity | Rule | Place | Message |'
    '|---|---|---|---|---|'
    $findings | ForEach-Object { "| $($_.Kind) | $($_.Severity) | $($_.Rule) | $($_.Place) | $($_.Message) |" }
}
