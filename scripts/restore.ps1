# MD$EB - restauration d'une sauvegarde (appelé par restore.bat).
# Le serveur doit être ARRÊTÉ. La partie actuelle est conservée à côté, au cas où.
. (Join-Path $PSScriptRoot 'commun.ps1')

try {
  Set-Location $Racine
  Titre 'MD$EB - restaurer une sauvegarde'

  $Port = Lire-Port
  if (Serveur-Repond $Port) { throw 'Le serveur tourne encore. Arrêtez-le (Ctrl+C dans la fenêtre de start.bat), puis relancez restore.bat.' }

  $Dossier = Join-Path $Racine 'backups'
  $Fichiers = @(Get-ChildItem -Path $Dossier -Filter 'mdeb-*.sqlite' -ErrorAction SilentlyContinue | Sort-Object Name -Descending)
  if ($Fichiers.Count -eq 0) { throw 'Aucune sauvegarde dans le dossier backups.' }

  Write-Host "`n  Sauvegardes disponibles (la plus récente en premier) :`n"
  for ($i = 0; $i -lt $Fichiers.Count; $i++) {
    $taille = '{0:N1} Mo' -f ($Fichiers[$i].Length / 1MB)
    Write-Host ("   [{0,2}]  {1}   ({2})" -f ($i + 1), $Fichiers[$i].Name, $taille)
  }
  $Choix = Read-Host "`n  Numéro de la sauvegarde à restaurer (Entrée pour annuler)"
  if (-not $Choix) { Write-Host '  Annulé.'; exit 0 }
  $n = 0
  if (-not [int]::TryParse($Choix, [ref]$n) -or $n -lt 1 -or $n -gt $Fichiers.Count) { throw 'Numéro invalide.' }
  $Source = $Fichiers[$n - 1].FullName

  $Base = Join-Path $Racine 'data\mdeb.sqlite'
  New-Item -ItemType Directory -Force -Path (Join-Path $Racine 'data') | Out-Null
  if (Test-Path $Base) {
    $Copie = Join-Path $Racine ('data\mdeb-avant-restauration-' + (Get-Date -Format 'yyyy-MM-dd_HH\hmm') + '.sqlite')
    Move-Item $Base $Copie -Force
    Info "Partie actuelle mise de côté : $(Split-Path -Leaf $Copie)"
  }
  foreach ($suffixe in '-wal', '-shm') { if (Test-Path "$Base$suffixe") { Remove-Item "$Base$suffixe" -Force } }
  Copy-Item $Source $Base
  Write-Host "`n  Sauvegarde restaurée : $(Split-Path -Leaf $Source)" -ForegroundColor Green
  Info 'Relancez start.bat : le serveur rattrapera le temps écoulé depuis cette sauvegarde.'
}
catch {
  Erreur $_.Exception.Message
  exit 1
}
