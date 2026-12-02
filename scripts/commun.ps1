# Fonctions communes aux scripts de lancement (encodage, messages, lecture du port).
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'   # sinon Invoke-WebRequest est très lent
try { [Console]::OutputEncoding = [System.Text.Encoding]::UTF8 } catch {}
try { [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12 } catch {}

$Racine = Split-Path -Parent $PSScriptRoot
$Outils = Join-Path $Racine 'tools'

function Titre($texte) {
  Write-Host ''
  Write-Host "  $texte" -ForegroundColor Yellow
  Write-Host ('  ' + ('=' * $texte.Length)) -ForegroundColor Yellow
}
function Etape($texte) { Write-Host "`n==> $texte" -ForegroundColor Cyan }
function Info($texte) { Write-Host "    $texte" }
function Erreur($texte) { Write-Host "`nERREUR : $texte" -ForegroundColor Red }

# Port du serveur, lu dans regles/parametres.json (section "serveur").
function Lire-Port {
  try {
    $p = Get-Content -Raw -Encoding UTF8 (Join-Path $Racine 'regles\parametres.json') | ConvertFrom-Json
    if ($p.serveur.port) { return [int]$p.serveur.port }
  } catch {}
  return 3000
}

# Le serveur MD$EB répond-il ?
function Serveur-Repond($port) {
  try {
    Invoke-WebRequest -Uri "http://127.0.0.1:$port/api/etat" -UseBasicParsing -TimeoutSec 3 | Out-Null
    return $true
  } catch { return $false }
}

# Téléchargement avec message clair en cas d'échec.
function Telecharger($url, $destination) {
  Info "Source : $url"
  try {
    Invoke-WebRequest -Uri $url -OutFile $destination -UseBasicParsing
  } catch {
    if (Test-Path $destination) { Remove-Item $destination -Force }
    throw "Téléchargement impossible ($($_.Exception.Message)). Vérifiez votre connexion Internet."
  }
}
