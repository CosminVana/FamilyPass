param(
    [Parameter(Mandatory)] [ValidateSet('Scan', 'Drop')] [string] $Action,
    [Parameter(Mandatory)] [string] $ConnectionString,
    [string] $NeedlesFile,
    [string] $Database
)

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Data

function Open-Connection([string] $cs) {
    $connection = New-Object System.Data.SqlClient.SqlConnection $cs
    $connection.Open()
    return $connection
}

if ($Action -eq 'Drop') {
    $builder = New-Object System.Data.SqlClient.SqlConnectionStringBuilder $ConnectionString
    $builder['Database'] = 'master'
    $connection = Open-Connection $builder.ConnectionString
    try {
        $name = $Database.Replace(']', ']]')
        $command = $connection.CreateCommand()
        $command.CommandText = "IF DB_ID(@name) IS NOT NULL BEGIN ALTER DATABASE [$name] SET SINGLE_USER WITH ROLLBACK IMMEDIATE; DROP DATABASE [$name]; END"
        [void] $command.Parameters.AddWithValue('@name', $Database)
        [void] $command.ExecuteNonQuery()
    }
    finally { $connection.Dispose() }
    return
}

$needles = @(Get-Content -LiteralPath $NeedlesFile -Encoding UTF8 | Where-Object { $_ -ne '' })
$connection = Open-Connection $ConnectionString
try {
    $columns = New-Object System.Collections.Generic.List[object]
    $query = $connection.CreateCommand()
    $query.CommandText = @"
SELECT c.TABLE_SCHEMA, c.TABLE_NAME, c.COLUMN_NAME, c.DATA_TYPE
FROM INFORMATION_SCHEMA.COLUMNS c
JOIN INFORMATION_SCHEMA.TABLES t ON t.TABLE_SCHEMA = c.TABLE_SCHEMA AND t.TABLE_NAME = c.TABLE_NAME
WHERE t.TABLE_TYPE = 'BASE TABLE'
  AND c.DATA_TYPE IN ('char','varchar','nchar','nvarchar','text','ntext','binary','varbinary','image','xml')
"@
    $reader = $query.ExecuteReader()
    while ($reader.Read()) {
        $columns.Add([pscustomobject]@{ Schema = $reader.GetString(0); Table = $reader.GetString(1); Column = $reader.GetString(2); Type = $reader.GetString(3) })
    }
    $reader.Dispose()

    foreach ($column in $columns) {
        $target = "[$($column.Schema.Replace(']', ']]'))].[$($column.Table.Replace(']', ']]'))]"
        $name = "[$($column.Column.Replace(']', ']]'))]"
        $binary = $column.Type -in @('binary', 'varbinary', 'image')
        for ($i = 0; $i -lt $needles.Count; $i++) {
            $command = $connection.CreateCommand()
            if ($binary) {
                $command.CommandText = "SELECT COUNT(*) FROM $target WHERE CHARINDEX(@utf8, CAST($name AS varbinary(max))) > 0 OR CHARINDEX(@utf16, CAST($name AS varbinary(max))) > 0"
                [void] $command.Parameters.Add('@utf8', [System.Data.SqlDbType]::VarBinary, -1)
                [void] $command.Parameters.Add('@utf16', [System.Data.SqlDbType]::VarBinary, -1)
                $command.Parameters['@utf8'].Value = [System.Text.Encoding]::UTF8.GetBytes($needles[$i])
                $command.Parameters['@utf16'].Value = [System.Text.Encoding]::Unicode.GetBytes($needles[$i])
            }
            else {
                $command.CommandText = "SELECT COUNT(*) FROM $target WHERE CHARINDEX(@needle, CAST($name AS nvarchar(max))) > 0"
                [void] $command.Parameters.Add('@needle', [System.Data.SqlDbType]::NVarChar, -1)
                $command.Parameters['@needle'].Value = $needles[$i]
            }
            $count = [int] $command.ExecuteScalar()
            if ($count -gt 0) {
                Write-Output (@{ table = "$($column.Schema).$($column.Table)"; column = $column.Column; needle = $i; rows = $count } | ConvertTo-Json -Compress)
            }
        }
    }
}
finally { $connection.Dispose() }
