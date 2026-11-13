$ErrorActionPreference = 'Stop'

$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$framework = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319'
$csc = Join-Path $framework 'csc.exe'
$testSource = Join-Path $root 'test\TestWindow.cs'
$testDir = Join-Path $root 'test\bin'
$testExe = Join-Path $testDir 'TestWindow.exe'
$outputPath = Join-Path $testDir 'act-output.txt'
$helperExe = Join-Path $root 'bin\DesktopHelper.exe'

New-Item -ItemType Directory -Force -Path $testDir | Out-Null

if (-not (Test-Path $testExe) -or ((Get-Item $testSource).LastWriteTime -gt (Get-Item $testExe).LastWriteTime)) {
    $compileArgs = @(
        '/nologo',
        '/target:winexe',
        '/platform:x64',
        ('/out:' + $testExe),
        ('/r:' + (Join-Path $framework 'System.dll')),
        ('/r:' + (Join-Path $framework 'System.Core.dll')),
        ('/r:' + (Join-Path $framework 'System.Drawing.dll')),
        ('/r:' + (Join-Path $framework 'System.Windows.Forms.dll')),
        $testSource
    )
    & $csc $compileArgs
    if ($LASTEXITCODE -ne 0) {
        throw "Failed to compile TestWindow"
    }
}

if (-not (Test-Path $helperExe)) {
    & (Join-Path $root 'build.ps1')
}

if (Test-Path $outputPath) {
    Remove-Item $outputPath -Force
}

$testProcess = Start-Process -FilePath $testExe -ArgumentList "`"$outputPath`"" -PassThru
Start-Sleep -Milliseconds 2000

$psi = New-Object System.Diagnostics.ProcessStartInfo
$psi.FileName = $helperExe
$psi.UseShellExecute = $false
$psi.RedirectStandardInput = $true
$psi.RedirectStandardOutput = $true
$psi.RedirectStandardError = $true
$psi.CreateNoWindow = $true
try {
    $psi.StandardOutputEncoding = New-Object System.Text.UTF8Encoding($false)
    $psi.StandardErrorEncoding = New-Object System.Text.UTF8Encoding($false)
} catch {
    # Older hosts.
}

$helper = [System.Diagnostics.Process]::Start($psi)
$stdin = New-Object System.IO.StreamWriter(
    $helper.StandardInput.BaseStream,
    (New-Object System.Text.UTF8Encoding($false))
)
$stdin.AutoFlush = $true
$stdin.NewLine = "`n"

function Send-Rpc {
    param(
        [Parameter(Mandatory = $true)] [int] $Id,
        [Parameter(Mandatory = $true)] [string] $Method,
        [hashtable] $Params
    )

    $payload = @{ jsonrpc = '2.0'; id = $Id; method = $Method }
    if ($null -ne $Params) {
        $payload.params = $Params
    }

    $json = $payload | ConvertTo-Json -Compress -Depth 12
    $stdin.WriteLine($json)

    $line = $helper.StandardOutput.ReadLine()
    if ($null -eq $line) {
        throw "Helper closed stdout during $Method"
    }

    return ($line | ConvertFrom-Json)
}

try {
    $observation = $null
    $edit = $null
    $foregroundApp = ''

    for ($attempt = 0; $attempt -lt 15; $attempt += 1) {
        $observe = Send-Rpc -Id ($attempt + 1) -Method 'observe' -Params @{
            include_screenshot = $false
            max_elements = 100
            max_depth = 6
        }

        if (-not $observe.result.ok) {
            throw ("observe failed: " + ($observe | ConvertTo-Json -Compress -Depth 6))
        }

        $observation = $observe.result.data
        $foregroundApp = if ($observation.foreground) { $observation.foreground.app } else { '' }
        if ($foregroundApp -ne 'TestWindow.exe') {
            Start-Sleep -Milliseconds 250
            continue
        }

        $edit = $observation.elements |
            Where-Object { $_.role -eq 'Edit' } |
            Select-Object -First 1
        if ($null -eq $edit) {
            $edit = $observation.elements |
                Where-Object { $_.name -eq '0i0 Test Input' } |
                Select-Object -First 1
        }
        if ($null -ne $edit) {
            break
        }

        Start-Sleep -Milliseconds 250
    }

    Write-Host ("foreground: {0}" -f $foregroundApp)
    Write-Host ("walker: {0}" -f $observation.walker)
    if ($foregroundApp -ne 'TestWindow.exe') {
        throw "TestWindow is not foreground (got '$foregroundApp')"
    }
    if ($null -eq $edit) {
        throw "Edit element not found. Elements: " + (($observation.elements | ForEach-Object { "$($_.role):$($_.name)" }) -join ', ')
    }

    Write-Host ("edit element: {0} role={1} name={2}" -f $edit.id, $edit.role, $edit.name)

    $text = 'Hello 0i0 中文输入'
    $type = Send-Rpc -Id 2 -Method 'act' -Params @{
        observation_id = $observation.observation_id
        action = 'type'
        element_id = $edit.id
        text = $text
        wait_ms = 300
        observe_after = $true
    }
    if (-not $type.result.ok) {
        throw ("type failed: " + ($type | ConvertTo-Json -Compress -Depth 6))
    }

    $afterType = $type.result.data.observation
    $afterTypeEdit = $afterType.elements |
        Where-Object { $_.role -eq 'Edit' } |
        Select-Object -First 1
    if ($null -eq $afterTypeEdit) {
        throw "Edit element disappeared after type"
    }

    $key = Send-Rpc -Id 3 -Method 'act' -Params @{
        observation_id = $afterType.observation_id
        action = 'key'
        keys = @('ctrl', 'a')
        wait_ms = 150
        observe_after = $true
    }
    if (-not $key.result.ok) {
        throw ("key failed: " + ($key | ConvertTo-Json -Compress -Depth 6))
    }

    $afterKey = $key.result.data.observation
    $afterKeyEdit = $afterKey.elements |
        Where-Object { $_.role -eq 'Edit' } |
        Select-Object -First 1
    if ($null -eq $afterKeyEdit) {
        throw "Edit element disappeared after key"
    }

    $replacement = 'Replaced 中文'
    $replace = Send-Rpc -Id 4 -Method 'act' -Params @{
        observation_id = $afterKey.observation_id
        action = 'type'
        element_id = $afterKeyEdit.id
        text = $replacement
        wait_ms = 300
        observe_after = $true
    }
    if (-not $replace.result.ok) {
        throw ("replace failed: " + ($replace | ConvertTo-Json -Compress -Depth 6))
    }

    $afterReplace = $replace.result.data.observation
    $button = $afterReplace.elements |
        Where-Object { $_.role -eq 'Button' -and $_.name -eq 'Save' } |
        Select-Object -First 1
    if ($null -eq $button) {
        $button = $afterReplace.elements |
            Where-Object { $_.role -eq 'Button' } |
            Select-Object -First 1
    }
    if ($null -eq $button) {
        Write-Host ("after replace elements: {0}, uia_error={1}" -f $afterReplace.elements.Count, $afterReplace.uia_error)
        $afterReplace.elements | ForEach-Object {
            Write-Host ("  {0} role={1} name={2}" -f $_.id, $_.role, $_.name)
        }
        throw "Save button not found"
    }

    Write-Host ("button element: {0} role={1} name={2}" -f $button.id, $button.role, $button.name)

    $click = Send-Rpc -Id 5 -Method 'act' -Params @{
        observation_id = $afterReplace.observation_id
        action = 'click'
        element_id = $button.id
        wait_ms = 300
        observe_after = $false
    }
    if (-not $click.result.ok) {
        throw ("click failed: " + ($click | ConvertTo-Json -Compress -Depth 6))
    }

    $testProcess.WaitForExit(5000) | Out-Null
    if (-not (Test-Path $outputPath)) {
        throw "Test output file was not created"
    }

    $actual = [System.IO.File]::ReadAllText(
        $outputPath,
        [System.Text.Encoding]::UTF8).TrimEnd("`r", "`n")
    Write-Host ("output length: {0}" -f $actual.Length)
    if ($actual -ne $replacement) {
        throw "Text mismatch: expected '$replacement', got '$actual'"
    }

    Write-Host "ACT TEST PASSED"

    Send-Rpc -Id 6 -Method 'shutdown' | Out-Null
} finally {
    try { $stdin.Close() } catch {}
    try { $helper.StandardInput.Close() } catch {}
    try { $helper.WaitForExit(3000) | Out-Null } catch {}
    try {
        if (-not $testProcess.HasExited) {
            $testProcess.Kill()
        }
    } catch {}

    $stderr = ''
    try { $stderr = $helper.StandardError.ReadToEnd() } catch {}
    if ($stderr.Trim().Length -gt 0) {
        Write-Host '--- helper stderr ---'
        Write-Host $stderr.Trim()
    }
}
