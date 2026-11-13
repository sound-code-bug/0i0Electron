$ErrorActionPreference = 'Stop'

$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$framework = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319'
$csc = Join-Path $framework 'csc.exe'
$wpf = Join-Path $framework 'WPF'

if (-not (Test-Path $csc)) {
    throw "Cannot find csc.exe at $csc. Install the .NET Framework 4.x developer tools."
}

$outDir = Join-Path $root 'bin'
New-Item -ItemType Directory -Force -Path $outDir | Out-Null
$out = Join-Path $outDir 'DesktopHelper.exe'
$sources = @(
    Get-ChildItem -Path $root -Filter '*.cs' -File |
        Sort-Object Name |
        ForEach-Object { $_.FullName }
)

if ($sources.Count -eq 0) {
    throw "No C# sources found in $root"
}

$references = @(
    (Join-Path $framework 'System.dll'),
    (Join-Path $framework 'System.Core.dll'),
    (Join-Path $framework 'System.Drawing.dll'),
    (Join-Path $framework 'System.Windows.Forms.dll'),
    (Join-Path $framework 'System.Web.Extensions.dll'),
    (Join-Path $wpf 'WindowsBase.dll'),
    (Join-Path $wpf 'UIAutomationClient.dll'),
    (Join-Path $wpf 'UIAutomationTypes.dll')
)

foreach ($reference in $references) {
    if (-not (Test-Path $reference)) {
        throw "Missing reference assembly: $reference"
    }
}

$arguments = @(
    '/nologo',
    '/target:exe',
    '/platform:x64',
    '/optimize+',
    '/langversion:5',
    '/utf8output',
    ('/out:' + $out)
)

foreach ($reference in $references) {
    $arguments += ('/r:' + $reference)
}

$arguments += $sources

& $csc $arguments
if ($LASTEXITCODE -ne 0) {
    throw "csc failed with exit code $LASTEXITCODE"
}

Write-Host "Built $out"
