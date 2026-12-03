# MD$EB - ouvre le jeu sur Internet via un tunnel Cloudflare gratuit (appelé par tunnel.bat).
#
# Par défaut : « quick tunnel », sans compte Cloudflare ; l'adresse change à chaque lancement.
# Facultatif : adresse FIXE (tunnel nommé). Il faut un compte Cloudflare gratuit et un nom de
# domaine ; créez le tunnel dans le tableau de bord Cloudflare (Zero Trust > Networks > Tunnels),
# copiez son jeton dans tools\tunnel-jeton.txt et son adresse (https://jeu.mondomaine.fr) dans
# tools\tunnel-adresse.txt. tunnel.bat utilise alors ce tunnel. Pas à pas : docs/ADMIN.md.
. (Join-Path $PSScriptRoot 'commun.ps1')

$Cloudflared = Join-Path $Outils 'cloudflared.exe'
$Journal = Join-Path $Outils 'cloudflared.log'
$Processus = $null

# Lit un fichier même s'il est en cours d'écriture par un autre programme.
function Lire-Partage($chemin) {
  try {
    $flux = [System.IO.File]::Open($chemin, 'Open', 'Read', 'ReadWrite')
    try { return (New-Object System.IO.StreamReader($flux)).ReadToEnd() } finally { $flux.Dispose() }
  } catch { return '' }
}

try {
  Set-Location $Racine
  Titre 'MD$EB - tunnel pour jouer à distance'

  # --- 1. cloudflared --------------------------------------------------------
  if (-not (Test-Path $Cloudflared)) {
    Etape 'Téléchargement de cloudflared (une seule fois, environ 60 Mo)'
    New-Item -ItemType Directory -Force -Path $Outils | Out-Null
    Telecharger 'https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-windows-amd64.exe' $Cloudflared
    Info 'cloudflared installé dans tools\cloudflared.exe'
  }

  # --- 2. Le serveur doit tourner -----------------------------------------
  $Port = Lire-Port
  if (-not (Serveur-Repond $Port)) {
    throw "Le serveur MD`$EB ne répond pas sur le port $Port. Lancez d'abord start.bat, puis relancez tunnel.bat."
  }

  # --- 3a. Tunnel à adresse fixe (facultatif) ---------------------------------
  $FichierJeton = Join-Path $Outils 'tunnel-jeton.txt'
  if (Test-Path $FichierJeton) {
    $Jeton = (Get-Content $FichierJeton -Raw).Trim()
    $FichierAdresse = Join-Path $Outils 'tunnel-adresse.txt'
    $AdresseFixe = if (Test-Path $FichierAdresse) { (Get-Content $FichierAdresse -Raw).Trim() } else { '(voir tools\tunnel-adresse.txt)' }
    Etape 'Ouverture du tunnel à adresse fixe (tools\tunnel-jeton.txt)'
    Info "Adresse du jeu : $AdresseFixe"
    Info "Dans le tableau de bord Cloudflare, le tunnel doit pointer vers http://127.0.0.1:$Port"
    try { Set-Clipboard -Value $AdresseFixe } catch {}
    Info 'Laissez cette fenêtre ouverte. Ctrl+C pour fermer le tunnel.'
    # Le jeton passe par une variable d'environnement (il n'apparaît pas dans la liste des processus).
    $env:TUNNEL_TOKEN = $Jeton
    $Processus = Start-Process -FilePath $Cloudflared -PassThru -NoNewWindow -ArgumentList @('tunnel', '--no-autoupdate', 'run')
    Wait-Process -Id $Processus.Id
    Write-Host "`n    Le tunnel s'est fermé. (Jeton invalide ? Supprimez tools\tunnel-jeton.txt pour revenir au tunnel rapide.)" -ForegroundColor DarkYellow
    return
  }

  # --- 3b. Tunnel rapide (par défaut) -------------------------------------------
  Etape 'Ouverture du tunnel Cloudflare (10 à 30 secondes)'
  if (Test-Path $Journal) { Remove-Item $Journal -Force }
  $Processus = Start-Process -FilePath $Cloudflared -PassThru -NoNewWindow `
    -ArgumentList @('tunnel', '--no-autoupdate', '--url', "http://127.0.0.1:$Port") `
    -RedirectStandardError $Journal -RedirectStandardOutput (Join-Path $Outils 'cloudflared-sortie.log')

  $Adresse = $null
  for ($i = 0; $i -lt 90 -and -not $Adresse; $i++) {
    Start-Sleep -Seconds 1
    if ($Processus.HasExited) { break }
    $m = [regex]::Match((Lire-Partage $Journal), 'https://[a-z0-9-]+\.trycloudflare\.com')
    if ($m.Success) { $Adresse = $m.Value }
  }
  if (-not $Adresse) {
    (Lire-Partage $Journal) -split "`n" | Select-Object -Last 15 | ForEach-Object { Write-Host "    $_" -ForegroundColor DarkGray }
    throw "Impossible d'obtenir une adresse de tunnel. Vérifiez votre connexion Internet et réessayez. (Si un fichier config.yml existe dans $env:USERPROFILE\.cloudflared, renommez-le.)"
  }
  try { Set-Clipboard -Value $Adresse } catch {}

  Write-Host ''
  Write-Host '  ================================================================' -ForegroundColor Green
  Write-Host '   Adresse à envoyer à vos amis (déjà copiée dans le presse-papiers) :' -ForegroundColor Green
  Write-Host ''
  Write-Host "      $Adresse" -ForegroundColor White
  Write-Host ''
  Write-Host '   Elle marche sur PC et sur smartphone, depuis n''importe où.' -ForegroundColor Green
  Write-Host '   ATTENTION : cette adresse CHANGE à chaque lancement de tunnel.bat.' -ForegroundColor Yellow
  Write-Host '  ================================================================' -ForegroundColor Green
  Write-Host ''
  Info 'Laissez cette fenêtre ouverte : la fermer coupe l''accès de vos amis (le jeu continue sur ce PC).'
  Info 'Ctrl+C pour fermer le tunnel.'
  Wait-Process -Id $Processus.Id
  Write-Host "`n    Le tunnel s'est fermé." -ForegroundColor DarkYellow
}
catch {
  Erreur $_.Exception.Message
}
finally {
  if ($Processus -and -not $Processus.HasExited) { Stop-Process -Id $Processus.Id -Force -ErrorAction SilentlyContinue }
}
