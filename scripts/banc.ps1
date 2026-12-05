# MD$EB - banc d'équilibrage (appelé par banc.bat).
#  1. vérifie Node.js portable dans .\tools (le télécharge s'il manque, comme start.bat) ;
#  2. démarre la mini-interface du banc sur 127.0.0.1 (port 3210 ou suivant), jamais via le tunnel ;
#  3. ouvre le navigateur. Ctrl+C dans cette fenêtre (ou « Quitter le banc ») arrête tout.
# Le banc ne touche ni à la partie (data\), ni aux sauvegardes (backups\), ni à regles\.
. (Join-Path $PSScriptRoot 'commun.ps1')

try {
  Set-Location $Racine
  Titre 'MD$EB - banc d''équilibrage'
  $Node = Installer-Node
  $env:PATH = "$(Split-Path -Parent $Node);$env:PATH"

  $Port = Lire-Port
  if (Serveur-Repond $Port) {
    Write-Host "`n    Le serveur du jeu tourne (port $Port). Le banc peut tourner en même temps sans toucher à la partie," -ForegroundColor DarkYellow
    Write-Host '    mais il ralentira le jeu : laissez au moins 2 cœurs libres (réglage « Cœurs »).' -ForegroundColor DarkYellow
  }
  Etape 'Démarrage du banc (le navigateur va s''ouvrir)'
  Info 'Laissez cette fenêtre ouverte pendant les passages. Pour arrêter : Ctrl+C ou le bouton « Quitter le banc ».'
  Write-Host ''
  & $Node --disable-warning=ExperimentalWarning (Join-Path $Racine 'scripts\banc.js') --interface
  if ($LASTEXITCODE -ne 0 -and $LASTEXITCODE -ne 130) { throw "Le banc s'est arrêté (code $LASTEXITCODE). Lisez le message ci-dessus." }
}
catch {
  Erreur $_.Exception.Message
  exit 1
}
