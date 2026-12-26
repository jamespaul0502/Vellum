# Locate Visual Studio 2022 vcvars64.bat, import MSVC/Windows SDK environment variables,
# and execute the passed command while propagating its exit code.

$ErrorActionPreference = 'Stop'

if ($args.Count -lt 1) {
    Write-Error 'Usage: .\scripts\tauri-with-msvc.ps1 <command> [args...]'
    exit 1
}

function Find-VcVars64 {
    $candidates = @(
        'D:\App\Microsoft Visual Studio\2022\Community\VC\Auxiliary\Build\vcvars64.bat',
        'D:\App\Microsoft Visual Studio\2022\Professional\VC\Auxiliary\Build\vcvars64.bat',
        'D:\App\Microsoft Visual Studio\2022\Enterprise\VC\Auxiliary\Build\vcvars64.bat',
        'D:\App\Microsoft Visual Studio\2022\BuildTools\VC\Auxiliary\Build\vcvars64.bat',
        'C:\Program Files\Microsoft Visual Studio\2022\Community\VC\Auxiliary\Build\vcvars64.bat',
        'C:\Program Files\Microsoft Visual Studio\2022\Professional\VC\Auxiliary\Build\vcvars64.bat',
        'C:\Program Files\Microsoft Visual Studio\2022\Enterprise\VC\Auxiliary\Build\vcvars64.bat',
        'C:\Program Files (x86)\Microsoft Visual Studio\2022\BuildTools\VC\Auxiliary\Build\vcvars64.bat'
    )

    foreach ($candidate in $candidates) {
        if (Test-Path -LiteralPath $candidate) {
            return $candidate
        }
    }

    $vswhereCandidates = @(
        (Join-Path ${env:ProgramFiles(x86)} 'Microsoft Visual Studio\Installer\vswhere.exe'),
        (Join-Path $env:ProgramFiles 'Microsoft Visual Studio\Installer\vswhere.exe')
    )

    foreach ($vswhere in $vswhereCandidates) {
        if ($vswhere -and (Test-Path -LiteralPath $vswhere)) {
            $installPath = & $vswhere -latest -products * -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath 2>$null
            if ($installPath) {
                $vcPath = Join-Path $installPath.Trim() 'VC\Auxiliary\Build\vcvars64.bat'
                if (Test-Path -LiteralPath $vcPath) {
                    return $vcPath
                }
            }
        }
    }

    return $null
}

$vcvarsPath = Find-VcVars64
if (-not $vcvarsPath) {
    Write-Error 'Could not locate Visual Studio 2022 vcvars64.bat. Ensure VS 2022 C++ Build Tools are installed.'
    exit 1
}

$envLines = & cmd.exe /s /c "`"$vcvarsPath`" >nul 2>&1 && set"
if ($LASTEXITCODE -ne 0) {
    Write-Error "Failed to initialize MSVC environment via $vcvarsPath (exit code $LASTEXITCODE)."
    exit $LASTEXITCODE
}

foreach ($line in $envLines) {
    $eqIndex = $line.IndexOf('=')
    if ($eqIndex -gt 0) {
        $name = $line.Substring(0, $eqIndex)
        $value = $line.Substring($eqIndex + 1)
        if ($name -and -not $name.StartsWith('=')) {
            [Environment]::SetEnvironmentVariable($name, $value, 'Process')
        }
    }
}

$command = $args[0]
$rest = @()
if ($args.Count -gt 1) {
    $rest = $args[1..($args.Count - 1)]
}

$ErrorActionPreference = 'Continue'
& $command @rest
$exitCode = $LASTEXITCODE
if ($null -eq $exitCode) {
    $exitCode = 0
}
exit $exitCode
