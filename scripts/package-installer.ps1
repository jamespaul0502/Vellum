param(
    [ValidateSet('nsis', 'msi', 'all')]
    [string]$Bundles = 'nsis',
    [string]$OutputDir = '',
    [switch]$IncludePortable,
    [switch]$SkipTypecheck
)

$ErrorActionPreference = 'Stop'

$projectRoot = Split-Path -Parent $PSScriptRoot
$frontendDir = Join-Path $projectRoot 'frontend'
$msvcWrapper = Join-Path $projectRoot 'scripts\tauri-with-msvc.ps1'
$tauriBin = Join-Path $frontendDir 'node_modules\.bin\tauri.cmd'

if (-not $OutputDir) {
    $OutputDir = Join-Path $projectRoot 'release'
} elseif (-not [System.IO.Path]::IsPathRooted($OutputDir)) {
    $OutputDir = Join-Path $projectRoot $OutputDir
}

if (-not (Test-Path -LiteralPath $msvcWrapper)) {
    Write-Error "Missing MSVC wrapper script: $msvcWrapper"
    exit 1
}

if (-not (Test-Path -LiteralPath $tauriBin)) {
    Write-Error "Missing Tauri CLI at $tauriBin. Run 'pnpm --dir frontend install' first."
    exit 1
}

New-Item -ItemType Directory -Path $OutputDir -Force | Out-Null

Push-Location $projectRoot
try {
    if (-not $SkipTypecheck) {
        Write-Host '[1/3] Running TypeScript typecheck...' -ForegroundColor Cyan
        & pnpm --dir $frontendDir typecheck
        if ($LASTEXITCODE -ne 0) {
            throw "pnpm typecheck failed with exit code $LASTEXITCODE"
        }
    }

    $tauriArgs = @($tauriBin, 'build')
    if ($Bundles -ne 'all') {
        $tauriArgs += @('--bundles', $Bundles)
    }

    Write-Host "[2/3] Building Vellum Windows installer (bundles: $Bundles)..." -ForegroundColor Cyan
    & powershell -NoProfile -ExecutionPolicy Bypass -File $msvcWrapper @tauriArgs
    if ($LASTEXITCODE -ne 0) {
        throw "tauri build failed with exit code $LASTEXITCODE"
    }

    Write-Host "[3/3] Collecting installer artifacts into $OutputDir..." -ForegroundColor Cyan
    $pkg = Get-Content -LiteralPath (Join-Path $frontendDir 'package.json') -Raw | ConvertFrom-Json
    $version = $pkg.version
    $bundleRoot = Join-Path $projectRoot 'src-tauri\target\release\bundle'
    $collected = @()

    $nsisDir = Join-Path $bundleRoot 'nsis'
    if (Test-Path -LiteralPath $nsisDir) {
        foreach ($item in (Get-ChildItem -LiteralPath $nsisDir -Filter "*_${version}_*.exe" -File)) {
            $dest = Join-Path $OutputDir $item.Name
            Copy-Item -LiteralPath $item.FullName -Destination $dest -Force
            $collected += Get-Item -LiteralPath $dest
        }
    }

    if ($Bundles -eq 'msi' -or $Bundles -eq 'all') {
        $msiDir = Join-Path $bundleRoot 'msi'
        if (Test-Path -LiteralPath $msiDir) {
            foreach ($item in (Get-ChildItem -LiteralPath $msiDir -Filter "*_${version}_*.msi" -File)) {
                $dest = Join-Path $OutputDir $item.Name
                Copy-Item -LiteralPath $item.FullName -Destination $dest -Force
                $collected += Get-Item -LiteralPath $dest
            }
        }
    }

    if ($IncludePortable) {
        $exePath = Join-Path $projectRoot 'src-tauri\target\release\vellum.exe'
        if (Test-Path -LiteralPath $exePath) {
            $portableName = "Vellum_${version}_x64-portable.exe"
            $dest = Join-Path $OutputDir $portableName
            Copy-Item -LiteralPath $exePath -Destination $dest -Force
            $collected += Get-Item -LiteralPath $dest
        }
    }

    if ($collected.Count -eq 0) {
        throw "No installer artifacts were found under $bundleRoot"
    }

    Write-Host ''
    Write-Host 'Package complete! Output artifacts:' -ForegroundColor Green
    foreach ($file in $collected) {
        $sizeMb = [Math]::Round($file.Length / 1MB, 2)
        $hash = (Get-FileHash -LiteralPath $file.FullName -Algorithm SHA256).Hash
        Write-Host ("  - {0} ({1} MB)" -f $file.FullName, $sizeMb)
        Write-Host ("    SHA256: {0}" -f $hash)
    }
} finally {
    Pop-Location
}
