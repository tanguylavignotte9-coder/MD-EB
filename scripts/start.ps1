# MD$EB - démarrage du serveur (appelé par start.bat).
#  1. télécharge Node.js portable dans .\tools s'il manque (rien n'est installé sur le système) ;
#  2. installe / met à jour les dépendances (dossier node_modules) ;
#  3. démarre le serveur et ouvre le navigateur.
. (Join-Path $PSScriptRoot 'commun.ps1')

# Version de Node.js utilisée (LTS). Pour la changer : modifier cette ligne, relancer start.bat.
$NodeVersion = 'v24.22.3'
$Arch = if ($env:PROCESSOR_ARCHITECTURE -eq 'ARM64') { 'arm64' } else { 'x64' }
$NomNode = "node-$NodeVersion-win-$Arch"
$DossierNode = Join-Path $Outils $NomNode
$Node = Join-Path $DossierNode 'node.exe'
$Npm = Join-Path $DossierNode 'npm.cmd'

try {
  Set-Location $Racine
  Titre 'MD$EB - serveur de jeu'

  # --- 1. Node.js portable ----------------------------------------------
  if (-not (Test-Path $Node)) {
    Etape "Téléchargement de Node.js $NodeVersion portable (une seule fois, environ 35 Mo)"
    New-Item -ItemType Directory -Force -Path $Outils | Out-Null
    $Zip = Join-Path $Outils "$NomNode.zip"
    Telecharger "https://nodejs.org/dist/$NodeVersion/$NomNode.zip" $Zip

    Etape "Vérification de l'intégrité du fichier (SHA-256)"
    $Sommes = (Invoke-WebRequest -Uri "https://nodejs.org/dist/$NodeVersion/SHASUMS256.txt" -UseBasicParsing).Content
    $Ligne = ($Sommes -split "`n") | Where-Object { $_ -match [regex]::Escape("$NomNode.zip") } | Select-Object -First 1
    $Attendu = ($Ligne -split '\s+')[0].Trim().ToLower()
    $Obtenu = (Get-FileHash -Path $Zip -Algorithm SHA256).Hash.ToLower()
    if (-not $Attendu -or $Attendu -ne $Obtenu) {
      Remove-Item $Zip -Force
      throw 'Le fichier téléchargé est corrompu (empreinte différente). Relancez start.bat.'
    }
    Info 'Empreinte correcte.'

    Etape 'Décompression'
    $Tar = Join-Path $env:SystemRoot 'System32\tar.exe'
    if (Test-Path $Tar) {
      & $Tar -xf $Zip -C $Outils
      if ($LASTEXITCODE -ne 0) { throw 'La décompression a échoué.' }
    } else {
      Expand-Archive -Path $Zip -DestinationPath $Outils -Force
    }
    Remove-Item $Zip -Force
    if (-not (Test-Path $Node)) { throw "Node.js introuvable après décompression ($Node)." }
    Info "Node.js installé dans tools\$NomNode"
  }
  $env:PATH = "$DossierNode;$env:PATH"
  $env:npm_config_cache = Join-Path $Outils 'npm-cache'   # le cache npm reste dans le dossier du jeu
  $env:npm_config_update_notifier = 'false'

  # --- 2. Dépendances --------------------------------------------------------
  Etape 'Installation / mise à jour des dépendances'
  & $Npm install --omit=dev --no-audit --no-fund --loglevel=error
  if ($LASTEXITCODE -ne 0) {
    if (Test-Path (Join-Path $Racine 'node_modules\ws')) {
      Write-Host '    Mise à jour impossible (pas de connexion ?) : on continue avec les dépendances déjà présentes.' -ForegroundColor DarkYellow
    } else {
      throw "L'installation des dépendances a échoué. Vérifiez votre connexion Internet puis relancez start.bat."
    }
  } else {
    Info 'Dépendances à jour.'
  }

  # --- 3. Serveur --------------------------------------------------------------
  $Port = Lire-Port
  if (Serveur-Repond $Port) {
    Write-Host "`n    MD`$EB tourne déjà sur ce PC : ouverture du navigateur." -ForegroundColor Green
    Start-Process "http://localhost:$Port"
    exit 0
  }
  Etape "Démarrage du serveur sur http://localhost:$Port"
  Info 'Le navigateur va s''ouvrir tout seul. Laissez cette fenêtre ouverte tant que vous jouez.'
  Info 'Pour inviter des amis : double-cliquez sur tunnel.bat.'
  Info 'Pour arrêter le serveur proprement : Ctrl+C dans cette fenêtre.'
  Write-Host ''

  # Ouvre le navigateur dès que le serveur répond (petite tâche de fond, 90 s au plus).
  Start-Job -ArgumentList $Port -ScriptBlock {
    param($port)
    for ($i = 0; $i -lt 90; $i++) {
      try {
        Invoke-WebRequest -Uri "http://127.0.0.1:$port/api/etat" -UseBasicParsing -TimeoutSec 2 | Out-Null
        Start-Process "http://localhost:$port"
        return
      } catch { Start-Sleep -Seconds 1 }
    }
  } | Out-Null

  # Boucle de relance : si le serveur PLANTE (code 1), on le relance après 10 secondes ; la
  # partie reprend depuis la dernière sauvegarde (au pire quelques minutes perdues). Le détail
  # du plantage est dans logs\serveur.log. Trop de plantages rapprochés (5 en 10 minutes) :
  # on abandonne, pour ne pas tourner en rond. Arrêt normal (Ctrl+C, code 0), port pris (2)
  # ou démarrage impossible (3) : pas de relance.
  $Plantages = New-Object System.Collections.Generic.List[datetime]
  while ($true) {
    & $Node --disable-warning=ExperimentalWarning (Join-Path $Racine 'server\main.js')
    $Code = $LASTEXITCODE
    Get-Job | Remove-Job -Force -ErrorAction SilentlyContinue
    if ($Code -eq 0) { exit 0 }
    if ($Code -ne 1) { throw "Le serveur s'est arrêté (code $Code). Lisez le message ci-dessus (et logs\serveur.log)." }
    $Maintenant = Get-Date
    $Plantages.Add($Maintenant)
    while ($Plantages.Count -gt 0 -and ($Maintenant - $Plantages[0]).TotalMinutes -gt 10) { $Plantages.RemoveAt(0) }
    if ($Plantages.Count -ge 5) { throw 'Le serveur a planté 5 fois en 10 minutes : relance abandonnée. Lisez logs\serveur.log, puis relancez start.bat.' }
    Write-Host "`n    Le serveur a planté (détails dans logs\serveur.log). Relance dans 10 secondes... (Ctrl+C pour annuler)" -ForegroundColor DarkYellow
    Start-Sleep -Seconds 10
  }
}
catch {
  Erreur $_.Exception.Message
  exit 1
}
