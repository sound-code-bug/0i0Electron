$ErrorActionPreference = 'Stop'

$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$exe = Join-Path $root 'bin\DesktopHelper.exe'

if (-not (Test-Path $exe)) {
    & (Join-Path $root 'build.ps1')
}

$psi = New-Object System.Diagnostics.ProcessStartInfo
$psi.FileName = $exe
$psi.UseShellExecute = $false
$psi.RedirectStandardInput = $true
$psi.RedirectStandardOutput = $true
$psi.RedirectStandardError = $true
$psi.CreateNoWindow = $true
try {
    $psi.StandardOutputEncoding = New-Object System.Text.UTF8Encoding($false)
    $psi.StandardErrorEncoding = New-Object System.Text.UTF8Encoding($false)
} catch {
    # Older PowerShell hosts do not expose these properties.
}

$process = [System.Diagnostics.Process]::Start($psi)

function Send-Rpc {
    param(
        [Parameter(Mandatory = $true)] $Process,
        [Parameter(Mandatory = $true)] [int] $Id,
        [Parameter(Mandatory = $true)] [string] $Method,
        [hashtable] $Params
    )

    $payload = @{
        jsonrpc = '2.0'
        id = $Id
        method = $Method
    }
    if ($null -ne $Params) {
        $payload.params = $Params
    }

    $json = $payload | ConvertTo-Json -Compress -Depth 8
    $Process.StandardInput.WriteLine($json)
    $Process.StandardInput.Flush()

    $line = $Process.StandardOutput.ReadLine()
    if ($null -eq $line) {
        throw "Helper closed stdout while handling $Method"
    }

    return ($line | ConvertFrom-Json)
}

try {
    $ping = Send-Rpc -Process $process -Id 1 -Method 'ping'
    Write-Host ("ping: ok={0} pid={1} version={2} secure_desktop={3}" -f `
        $ping.result.ok, $ping.result.pid, $ping.result.version, $ping.result.secure_desktop)

    $observe = Send-Rpc -Process $process -Id 2 -Method 'observe' -Params @{
        include_screenshot = $false
        max_elements = 40
        max_depth = 5
    }
    if ($observe.result.ok) {
        $data = $observe.result.data
        $app = if ($data.foreground) { $data.foreground.app } else { '(none)' }
        Write-Host ("observe: secure={0} app={1} elements={2} uia_error={3}" -f `
            $data.secure_desktop, $app, $data.elements.Count, $data.uia_error)
        if ($data.elements.Count -gt 0) {
            $roles = $data.elements | Group-Object role | Sort-Object Count -Descending
            foreach ($role in ($roles | Select-Object -First 5)) {
                Write-Host ("  role {0} = {1}" -f $role.Name, $role.Count)
            }
        }
    } else {
        Write-Warning ("observe failed: " + ($observe | ConvertTo-Json -Compress -Depth 6))
    }

    $windows = Send-Rpc -Process $process -Id 3 -Method 'windows.list'
    if ($windows.result.ok) {
        $list = $windows.result.data.windows
        Write-Host ("windows.list: count={0}" -f $list.Count)
        foreach ($window in ($list | Select-Object -First 3)) {
            Write-Host ("  app={0} class={1} bounds={2}x{3}" -f `
                $window.app, $window.class_name, $window.bounds.width, $window.bounds.height)
        }
    } else {
        Write-Warning ("windows.list failed: " + ($windows | ConvertTo-Json -Compress -Depth 6))
    }

    Send-Rpc -Process $process -Id 4 -Method 'shutdown' | Out-Null
} finally {
    $process.StandardInput.Close()
    $process.WaitForExit(5000) | Out-Null
    $stderr = $process.StandardError.ReadToEnd()
    if ($stderr.Trim().Length -gt 0) {
        Write-Host '--- helper stderr ---'
        Write-Host $stderr.Trim()
    }
}
