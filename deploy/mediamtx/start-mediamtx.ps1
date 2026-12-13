$ErrorActionPreference = 'Stop'

$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$binary = Join-Path $scriptDir 'mediamtx.exe'
$config = Join-Path $scriptDir 'mediamtx.yml'
$releaseApi = 'https://api.github.com/repos/bluenviron/mediamtx/releases/latest'

if (-not (Test-Path -LiteralPath $binary)) {
  Write-Host 'Downloading the latest free MediaMTX Windows release from GitHub...'
  $release = Invoke-RestMethod -Uri $releaseApi
  $asset = $release.assets | Where-Object { $_.name -match '^mediamtx_v.*_windows_amd64\.zip$' } | Select-Object -First 1
  if (-not $asset) { throw 'Could not find the Windows amd64 MediaMTX release asset.' }
  $archive = Join-Path $scriptDir $asset.name
  $unpack = Join-Path $scriptDir 'unpacked'
  Invoke-WebRequest -Uri $asset.browser_download_url -OutFile $archive
  Expand-Archive -LiteralPath $archive -DestinationPath $unpack -Force
  $downloadedBinary = Get-ChildItem -LiteralPath $unpack -Filter 'mediamtx.exe' -Recurse | Select-Object -First 1
  if (-not $downloadedBinary) { throw 'The downloaded archive did not contain mediamtx.exe.' }
  Copy-Item -LiteralPath $downloadedBinary.FullName -Destination $binary -Force
  Remove-Item -LiteralPath $archive -Force
  Remove-Item -LiteralPath $unpack -Recurse -Force
}

$addresses = Get-NetIPAddress -AddressFamily IPv4 |
  Where-Object { $_.IPAddress -notlike '127.*' -and $_.PrefixOrigin -ne 'WellKnown' } |
  Select-Object -ExpandProperty IPAddress -Unique

Write-Host ''
Write-Host 'MediaMTX is starting. For a phone on the same Wi-Fi, set Relay HLS base URL to:'
foreach ($address in $addresses) { Write-Host "  http://${address}:8888" }
Write-Host 'The WHIP publisher URL on this PC is http://127.0.0.1:8889'
Write-Host 'Keep this window open while streaming. Windows Firewall may ask to allow private-network access.'
Write-Host ''

& $binary $config
