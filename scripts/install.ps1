$ErrorActionPreference = "Stop"
if (-not (Test-Path .env)) {
  Copy-Item .env.example .env
}
npm ci
if ($LASTEXITCODE -ne 0) { throw "Dependency installation failed" }
npm run db:push
if ($LASTEXITCODE -ne 0) { throw "Database initialization failed" }
Write-Host "JobPilot dependencies and database initialized. Configure verified login and site access, run npm run preflight, then run .\scripts\start.ps1"
