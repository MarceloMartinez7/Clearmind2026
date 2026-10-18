param(
  [Parameter(Mandatory=$true)][string]$CredentialsPath,
  [Parameter(Mandatory=$true)][string]$AppUrl,
  [string]$ProjectRef = 'rispvpeiqpozmraudouh'
)
$ErrorActionPreference = 'Stop'
$taskAppUri = [Uri]$AppUrl
if ($taskAppUri.Scheme -ne 'https' -and -not ($taskAppUri.Scheme -eq 'http' -and $taskAppUri.Host -in @('localhost','127.0.0.1'))) { throw 'Usá HTTPS o localhost.' }
$taskOrigin = $taskAppUri.GetLeftPart([UriPartial]::Authority)
$taskGoogleCredentials = Get-Content -Raw -LiteralPath $CredentialsPath | ConvertFrom-Json
$taskWeb = $taskGoogleCredentials.web
if (-not $taskWeb.client_id -or -not $taskWeb.client_secret) { throw 'Se necesitan credenciales OAuth de tipo Aplicación web.' }
$taskSecretList = & npx --yes supabase secrets list --project-ref $ProjectRef --output json
if ($LASTEXITCODE -ne 0) { throw 'No se pudo consultar la configuración de Supabase.' }
$taskSecrets = ($taskSecretList -join "`n") | ConvertFrom-Json
$taskValues = @(
  "GOOGLE_CALENDAR_APP_URL=$taskOrigin",
  "GOOGLE_CALENDAR_CLIENT_ID=$($taskWeb.client_id)",
  "GOOGLE_CALENDAR_CLIENT_SECRET=$($taskWeb.client_secret)"
)
# Preserve the existing encryption key: rotation requires reauthorizing every connection.
if (-not ($taskSecrets | Where-Object name -eq 'GOOGLE_CALENDAR_ENCRYPTION_KEY')) {
  $taskValues += "GOOGLE_CALENDAR_ENCRYPTION_KEY=$([Convert]::ToBase64String([Security.Cryptography.RandomNumberGenerator]::GetBytes(32)))"
}
$taskTempPath = Join-Path ([IO.Path]::GetTempPath()) "clearmind-google-$([Guid]::NewGuid()).env"
try {
  [IO.File]::WriteAllLines($taskTempPath, $taskValues, [Text.UTF8Encoding]::new($false))
  & npx --yes supabase secrets set --project-ref $ProjectRef --env-file $taskTempPath
  if ($LASTEXITCODE -ne 0) { throw 'No se pudo guardar la configuración.' }
} finally { if (Test-Path -LiteralPath $taskTempPath) { Remove-Item -LiteralPath $taskTempPath -Force } }
Write-Output "URL de retorno para Google: $taskOrigin/google-calendar-callback.html"
