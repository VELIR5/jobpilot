$ErrorActionPreference = "Stop"
$previous = @{}
$root = Join-Path (Split-Path -Parent $PSScriptRoot) "output/isolated-build"
$settings = @{
  JOBPILOT_DATA_DIR = Join-Path $root "data"
  JOBPILOT_UPLOAD_DIR = Join-Path $root "uploads"
  JOBPILOT_CATALOG_SCHEDULER = "0"
  JOBPILOT_ENABLE_CATALOG = "0"
  JOBPILOT_ENABLE_DELIVERY = "0"
  JOBPILOT_PUBLIC_SIGNUP = "0"
  JOBPILOT_SALES = "0"
  JOBPILOT_INVITE_PASSWORD_HASH = "disabled"
  JOBPILOT_OWNER_EMAIL = "fixture@example.invalid"
  NEXT_TELEMETRY_DISABLED = "1"
}
try {
  foreach ($key in $settings.Keys) {
    $previous[$key] = [Environment]::GetEnvironmentVariable($key, "Process")
    [Environment]::SetEnvironmentVariable($key, $settings[$key], "Process")
  }
  npm run check
  if ($LASTEXITCODE -ne 0) { throw "JobPilot checks failed" }
  npm run build
  if ($LASTEXITCODE -ne 0) { throw "JobPilot build failed" }
} finally {
  foreach ($key in $previous.Keys) {
    [Environment]::SetEnvironmentVariable($key, $previous[$key], "Process")
  }
}
