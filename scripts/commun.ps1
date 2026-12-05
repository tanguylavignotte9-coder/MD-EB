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

# Node.js portable (dossier tools\) : le télécharge s'il manque et renvoie le chemin de node.exe.
# La version est celle de start.ps1 (une seule ligne à changer pour tous les lanceurs).
# Utilisé par banc.ps1 ; start.ps1 garde sa propre copie (inchangée).
function Installer-Node {
  $version = 'v24.22.3'
  try {
    $l = Select-String -Path (Join-Path $PSScriptRoot 'start.ps1') -Pattern "^\s*\`$NodeVersion\s*=\s*'([^']+)'" | Select-Object -First 1
    if ($l) { $version = $l.Matches[0].Groups[1].Value }
  } catch {}
  $arch = if ($env:PROCESSOR_ARCHITECTURE -eq 'ARM64') { 'arm64' } else { 'x64' }
  $nom = "node-$version-win-$arch"
  $dossier = Join-Path $Outils $nom
  $node = Join-Path $dossier 'node.exe'
  if (Test-Path $node) { return $node }
  Etape "Téléchargement de Node.js $version portable (une seule fois, environ 35 Mo)"
  New-Item -ItemType Directory -Force -Path $Outils | Out-Null
  $zip = Join-Path $Outils "$nom.zip"
  Telecharger "https://nodejs.org/dist/$version/$nom.zip" $zip
  $sommes = (Invoke-WebRequest -Uri "https://nodejs.org/dist/$version/SHASUMS256.txt" -UseBasicParsing).Content
  $ligne = ($sommes -split "`n") | Where-Object { $_ -match [regex]::Escape("$nom.zip") } | Select-Object -First 1
  $attendu = ($ligne -split '\s+')[0].Trim().ToLower()
  if (-not $attendu -or $attendu -ne (Get-FileHash -Path $zip -Algorithm SHA256).Hash.ToLower()) {
    Remove-Item $zip -Force
    throw 'Le fichier téléchargé est corrompu (empreinte différente). Relancez.'
  }
  $tar = Join-Path $env:SystemRoot 'System32\tar.exe'
  if (Test-Path $tar) { & $tar -xf $zip -C $Outils; if ($LASTEXITCODE -ne 0) { throw 'La décompression a échoué.' } }
  else { Expand-Archive -Path $zip -DestinationPath $Outils -Force }
  Remove-Item $zip -Force
  if (-not (Test-Path $node)) { throw "Node.js introuvable après décompression ($node)." }
  Info "Node.js installé dans tools\$nom"
  return $node
}
