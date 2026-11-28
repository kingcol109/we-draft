# scripts/film-backup/backup-film.ps1
#
# Back up the film to the ICE drive (user, 2026-11-28): every game file and
# the condensed seasons' clips, copied to an external drive that otherwise
# sits unplugged. Run it monthly from "Back up film.bat" on the desktop.
#
#   - Copies only what's new or changed; NEVER deletes anything on the drive
#     (a season condensed on the PC keeps its full games on the drive).
#   - Same folder names and file names as C:\KC Holdings\KC Entertainment, so
#     on any computer: plug in the drive, Film Manager -> Choose folder ->
#     <drive>:\KC Entertainment, and every play opens.
#   - The drive is recognised by "WE-DRAFT FILM ICE.txt" at its root. The
#     first run asks which drive it is and writes that file.
#
#   -DryRun     list what would be copied, copy nothing
#   -Target X:  use this drive (skips looking for the marker)
#   -Only "Film Clips"   just these folders (testing)
param([switch]$DryRun, [string]$Target = "", [string[]]$Only = @())

$ErrorActionPreference = "Stop"
$Source = "C:\KC Holdings\KC Entertainment"
$Marker = "WE-DRAFT FILM ICE.txt"

function Find-IceDrive {
  foreach ($d in Get-PSDrive -PSProvider FileSystem) {
    if ($d.Root -and (Test-Path (Join-Path $d.Root $Marker))) { return $d.Root }
  }
  return $null
}

Write-Host ""
Write-Host "  WE-DRAFT.COM FILM BACKUP" -ForegroundColor Yellow
Write-Host "  ------------------------"

$root = if ($Target) { ($Target.TrimEnd('\', ':') + ":\") } else { Find-IceDrive }
if (-not $root) {
  Write-Host "  No ICE drive found (it has a '$Marker' file at its top)."
  $others = Get-PSDrive -PSProvider FileSystem | Where-Object { $_.Root -ne "C:\" -and $_.Free -gt 0 }
  if (-not $others) { Write-Host "  Plug in the drive and run this again." -ForegroundColor Red; exit 1 }
  Write-Host "  Drives plugged in:"
  $others | ForEach-Object { Write-Host ("    {0}  {1:N0} GB free" -f $_.Root, ($_.Free / 1GB)) }
  $pick = Read-Host "  Which one is the ICE drive? (letter, or Enter to stop)"
  if (-not $pick) { exit 1 }
  $root = $pick.TrimEnd('\', ':') + ":\"
  if (-not (Test-Path $root)) { Write-Host "  $root isn't there." -ForegroundColor Red; exit 1 }
  if (-not $DryRun) { "We-Draft.com film backup drive. Don't delete this file - the backup finds the drive by it.`r`nFirst used: $(Get-Date -Format 'yyyy-MM-dd')" | Set-Content -Encoding utf8 (Join-Path $root $Marker) }
}
$dest = Join-Path $root "KC Entertainment"
Write-Host "  From: $Source"
Write-Host "  To:   $dest"

# What gets copied: every All-22 folder (Al22 2026, All22 store, All22 2024, ...) and Film Clips.
$folders = Get-ChildItem -Directory $Source | Where-Object { $_.Name -match '^(a[l1]{1,2}\s*-?\s*22\b|Film Clips$)' } | Select-Object -ExpandProperty Name
if ($Only) { $folders = $folders | Where-Object { $Only -contains $_ } }
if (-not $folders) { Write-Host "  No film folders found in $Source." -ForegroundColor Red; exit 1 }

# Room on the drive for what's new.
$need = 0
foreach ($f in $folders) {
  Get-ChildItem -File -Recurse (Join-Path $Source $f) | ForEach-Object {
    $rel = $_.FullName.Substring($Source.Length).TrimStart('\')
    $there = Join-Path $dest $rel
    if (-not (Test-Path $there) -or (Get-Item $there).Length -ne $_.Length) { $need += $_.Length }
  }
}
$free = (Get-PSDrive ($root.Substring(0, 1))).Free
Write-Host ("  New / changed: {0:N1} GB   Free on the drive: {1:N1} GB" -f ($need / 1GB), ($free / 1GB))
if (-not $DryRun -and $need -gt $free) { Write-Host "  Not enough room on the drive - nothing copied." -ForegroundColor Red; exit 1 }
if ($need -eq 0) { Write-Host "  Everything is already backed up." -ForegroundColor Green }

$log = Join-Path $root "film-backup-log.txt"
$bad = 0
foreach ($f in $folders) {
  Write-Host ""
  Write-Host "  $f" -ForegroundColor Cyan
  # /E all subfolders, copy new + changed only. Never /MIR or /PURGE: nothing on the drive is ever removed.
  $args = @((Join-Path $Source $f), (Join-Path $dest $f), "/E", "/COPY:DAT", "/DCOPY:T", "/R:2", "/W:5", "/XJ", "/NP", "/NDL", "/NJH")
  if ($DryRun) { $args += "/L" } else { $args += @("/LOG+:$log", "/TEE") }
  & robocopy @args | Out-Host
  if ($LASTEXITCODE -ge 8) { $bad++; Write-Host "  Problems copying $f - see $log" -ForegroundColor Red }
}

Write-Host ""
if ($DryRun) { Write-Host "  Dry run - nothing was copied." -ForegroundColor Yellow }
elseif ($bad) { Write-Host "  Finished with problems in $bad folder(s). Run it again; see $log." -ForegroundColor Red }
else {
  Add-Content -Encoding utf8 (Join-Path $root $Marker) "Backed up: $(Get-Date -Format 'yyyy-MM-dd HH:mm')"
  Write-Host ("  Done - {0:N1} GB copied. The drive can go back in the desk." -f ($need / 1GB)) -ForegroundColor Green
}
