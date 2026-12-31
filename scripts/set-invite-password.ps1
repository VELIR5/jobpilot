$ErrorActionPreference = "Stop"
Write-Host "The shared access gate now uses npm run gate:set. No invitation or session keys will be changed."
node "$PSScriptRoot/set-gate.mjs"
if ($LASTEXITCODE -ne 0) { throw "Access gate setup failed" }
