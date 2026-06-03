$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot
$Dist = Join-Path $Root "dist"
$PackageName = "translator-portable"
$PackageDir = Join-Path $Dist $PackageName
$RuntimeDir = Join-Path $PackageDir "runtime"
$ZipPath = Join-Path $Dist "$PackageName.zip"

Set-Location $Root

$nodeCommand = Get-Command node -ErrorAction SilentlyContinue
if (-not $nodeCommand) {
  throw "Node.js was not found on this computer. Install Node.js LTS first, then run this packaging tool again."
}

$nodeExe = $nodeCommand.Source
if (-not (Test-Path $nodeExe)) {
  throw "Cannot find node.exe."
}

if (-not (Test-Path $Dist)) {
  New-Item -ItemType Directory -Path $Dist | Out-Null
}

if (Test-Path $PackageDir) {
  $resolvedPackageDir = (Resolve-Path $PackageDir).Path
  $resolvedRoot = (Resolve-Path $Root).Path
  if (-not $resolvedPackageDir.StartsWith($resolvedRoot)) {
    throw "package path is outside project root."
  }
  Remove-Item -LiteralPath $PackageDir -Recurse -Force
}

if (Test-Path $ZipPath) {
  Remove-Item -LiteralPath $ZipPath -Force
}

New-Item -ItemType Directory -Path $PackageDir | Out-Null
New-Item -ItemType Directory -Path $RuntimeDir | Out-Null

$fixedItems = @(
  "package.json",
  "server.js",
  "README.md",
  "vercel.json",
  "api",
  "public",
  "tools"
)

foreach ($item in $fixedItems) {
  $source = Join-Path $Root $item
  if (Test-Path $source) {
    Copy-Item -LiteralPath $source -Destination $PackageDir -Recurse
  }
}

Get-ChildItem -LiteralPath $Root -Filter "*.bat" | ForEach-Object {
  Copy-Item -LiteralPath $_.FullName -Destination $PackageDir
}

Get-ChildItem -LiteralPath $Root -Filter "*.txt" | ForEach-Object {
  Copy-Item -LiteralPath $_.FullName -Destination $PackageDir
}

Copy-Item -LiteralPath $nodeExe -Destination (Join-Path $RuntimeDir "node.exe")

$nodeDir = Split-Path -Parent $nodeExe
Get-ChildItem -LiteralPath $nodeDir -File -Include "*.dll", "icudtl.dat" -ErrorAction SilentlyContinue | ForEach-Object {
  Copy-Item -LiteralPath $_.FullName -Destination $RuntimeDir
}

$innerBuildScript = Join-Path $PackageDir "tools\build-portable.ps1"
if (Test-Path $innerBuildScript) {
  Remove-Item -LiteralPath $innerBuildScript -Force
}

$innerPackageScript = Join-Path $PackageDir "tools\make-package.ps1"
if (Test-Path $innerPackageScript) {
  Remove-Item -LiteralPath $innerPackageScript -Force
}

Compress-Archive -LiteralPath $PackageDir -DestinationPath $ZipPath -Force

Write-Host ""
Write-Host "Portable package created:" -ForegroundColor Green
Write-Host $ZipPath
Write-Host ""
Write-Host "Send this zip file to other Windows users. They can unzip it and double-click the startup bat file."
