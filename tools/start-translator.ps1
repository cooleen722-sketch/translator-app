param(
  [switch]$Lan,
  [int]$Port = 5173
)

$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot
Set-Location $Root

$BundledNode = Join-Path $Root "runtime\node.exe"
$NodeCommand = $null

if (Test-Path $BundledNode) {
  $NodeCommand = $BundledNode
} elseif (Get-Command node -ErrorAction SilentlyContinue) {
  $NodeCommand = "node"
}

if (-not $NodeCommand) {
  Write-Host ""
  Write-Host "Node.js was not found. Please install Node.js LTS first:" -ForegroundColor Red
  Write-Host "https://nodejs.org/"
  Write-Host ""
  Read-Host "Press Enter to exit"
  exit 1
}

$env:PORT = "$Port"
$env:HOST = if ($Lan) { "0.0.0.0" } else { "127.0.0.1" }
$LocalUrl = "http://localhost:$Port"

Write-Host ""
Write-Host "Starting translator app..." -ForegroundColor Cyan
Write-Host "Local URL: $LocalUrl"

if ($Lan) {
  $ips = Get-NetIPAddress -AddressFamily IPv4 |
    Where-Object { $_.IPAddress -notlike "127.*" -and $_.IPAddress -notlike "169.254.*" } |
    Select-Object -ExpandProperty IPAddress

  if ($ips) {
    Write-Host ""
    Write-Host "LAN URLs:" -ForegroundColor Green
    foreach ($ip in $ips) {
      Write-Host "  http://$ip`:$Port"
    }
    Write-Host "If other users cannot open it, allow Node.js in Windows Firewall."
  }
}

Start-Process powershell -WindowStyle Hidden -ArgumentList @(
  "-NoProfile",
  "-Command",
  "Start-Sleep -Milliseconds 900; Start-Process '$LocalUrl'"
)

Write-Host ""
Write-Host "App is running. Close this window to stop it." -ForegroundColor Yellow
Write-Host ""
& $NodeCommand server.js
