# Deezi Street Radar - local server for Windows (PowerShell). Opens Chrome/Edge at http://localhost:8080
param([int]$Port = 8080)
Set-Location -Path $PSScriptRoot
$py = Get-Command py -ErrorAction SilentlyContinue
if (-not $py) { $py = Get-Command python -ErrorAction SilentlyContinue }
if (-not $py) {
  Write-Host "Python not found. Installing with winget..."
  winget install -e --id Python.Python.3.12 --accept-source-agreements --accept-package-agreements
  $py = Get-Command py -ErrorAction SilentlyContinue
  if (-not $py) { Write-Host "Open a new PowerShell window and run this again."; exit 1 }
}
Start-Process "http://localhost:$Port"
Write-Host "Deezi Street Radar running at http://localhost:$Port  (Ctrl+C to stop)"
& $py.Source -m http.server $Port --bind 127.0.0.1
