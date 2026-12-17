# 라온트리 원가 계산기 윈도우 자동 업데이트 (Start.bat 이 켤 때 부름)
# 새 버전이 있으면 묻고, 확인값(SHA256)이 맞을 때만 폴더의 RaontreeCost.html 을 새 것으로 바꿔 넣는다.
# 받는 주소는 우리 저장소 releases 로만 제한. 시험에서만 RAONTREE_UPDATE_TEST=1 로 다른 주소 허용.
param([Parameter(Mandatory = $true)][string]$Dir)
$ErrorActionPreference = 'Stop'
try { [Console]::OutputEncoding = [Text.Encoding]::UTF8 } catch {}
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$Repo = 'raon-easypaster/raontree-cost-calculator'
$Api = "https://api.github.com/repos/$Repo/releases/latest"
$Dl = "https://github.com/$Repo/releases/download"
if ($env:RAONTREE_UPDATE_TEST -eq '1') {
  if ($env:RAONTREE_UPDATE_API) { $Api = $env:RAONTREE_UPDATE_API }
  if ($env:RAONTREE_UPDATE_DL) { $Dl = $env:RAONTREE_UPDATE_DL }
}
$Asset = 'RaontreeCost-app.html'
$Html = Join-Path $Dir 'RaontreeCost.html'
$MaxBytes = 20MB

function Get-AppVersion([string]$Path) {
  if (-not (Test-Path -LiteralPath $Path)) { return '0.0.0' }
  $m = Select-String -LiteralPath $Path -Pattern '<meta name="app-version" content="(\d+\.\d+\.\d+)"' -List
  if ($m) { return $m.Matches[0].Groups[1].Value } else { return '0.0.0' }
}

try {
  $cur = Get-AppVersion $Html
  $tag = ''
  try {
    $rel = Invoke-RestMethod -Uri $Api -TimeoutSec 8 -Headers @{ 'User-Agent' = 'RaontreeCost-Updater'; Accept = 'application/vnd.github+json' }
    $tag = ([string]$rel.tag_name) -replace '^v', ''
  } catch {
    # API 횟수 제한(시간당 60번)에 걸리면 releases/latest 페이지가 넘겨 주는 주소(.../tag/v버전)로 알아냄
    $page = Invoke-WebRequest -Uri "https://github.com/$Repo/releases/latest" -UseBasicParsing -TimeoutSec 8
    $final = if ($page.BaseResponse.ResponseUri) { [string]$page.BaseResponse.ResponseUri } else { [string]$page.BaseResponse.RequestMessage.RequestUri }
    if ($final -match '/tag/v?(\d+\.\d+\.\d+)$') { $tag = $Matches[1] }
  }
  if ($tag -notmatch '^\d+\.\d+\.\d+$') { exit 0 }
  if ([version]$tag -le [version]$cur) { exit 0 }

  Write-Host ''
  Write-Host "  새 버전 v$tag 이 있습니다. (지금 v$cur)  New version available."
  Write-Host '  자료는 그대로 남습니다.'
  $ans = Read-Host '  지금 업데이트할까요? Update now? [Y/n]'
  if ($ans -match '^(n|no|아니)') { exit 0 }

  $tmp = Join-Path $Dir '.update-tmp'
  if (Test-Path -LiteralPath $tmp) { Remove-Item -LiteralPath $tmp -Recurse -Force }
  New-Item -ItemType Directory -Path $tmp | Out-Null
  try {
    Write-Host '  받는 중... Downloading...'
    $sums = Join-Path $tmp 'SHA256SUMS.txt'
    $file = Join-Path $tmp $Asset
    Invoke-WebRequest -Uri "$Dl/v$tag/SHA256SUMS.txt" -OutFile $sums -UseBasicParsing -TimeoutSec 120
    Invoke-WebRequest -Uri "$Dl/v$tag/$Asset" -OutFile $file -UseBasicParsing -TimeoutSec 300
    if ((Get-Item -LiteralPath $file).Length -gt $MaxBytes) { throw '받은 파일이 너무 큽니다' }
    $want = ''
    foreach ($line in Get-Content -LiteralPath $sums) {
      $p = $line -split '\s+'
      if ($p.Count -ge 2 -and ($p[1] -eq $Asset -or $p[1] -eq "*$Asset")) { $want = $p[0].ToLower() }
    }
    $got = (Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash.ToLower()
    if (-not $want -or $want -ne $got) { throw '받은 파일의 확인값이 맞지 않아 설치하지 않았어요 (checksum mismatch)' }
    if ((Get-AppVersion $file) -ne $tag) { throw "받은 파일의 버전이 $tag 이 아니라서 설치하지 않았어요" }

    # 예전 버전 한 벌 보관 (가장 최근 것만)
    $bk = Join-Path $Dir 'previous'
    if (-not (Test-Path -LiteralPath $bk)) { New-Item -ItemType Directory -Path $bk | Out-Null }
    Get-ChildItem -LiteralPath $bk -Filter '*.html' | Remove-Item -Force
    if (Test-Path -LiteralPath $Html) { Copy-Item -LiteralPath $Html -Destination (Join-Path $bk "RaontreeCost-v$cur.html") }
    # 같은 폴더에서 바꿔 넣기 (파일 경로가 그대로라 브라우저 자료도 그대로)
    Move-Item -LiteralPath $file -Destination $Html -Force
    Write-Host "  v$tag 설치했습니다. Installed."
  } finally {
    if (Test-Path -LiteralPath $tmp) { Remove-Item -LiteralPath $tmp -Recurse -Force }
  }
} catch {
  # 인터넷이 없거나 실패해도 지금 버전은 그대로 열림
  if ($_.Exception.Message -match '확인값|버전|큽니다') {
    Write-Host "  업데이트하지 못했어요: $($_.Exception.Message)"
    Start-Sleep -Seconds 4
  }
}
exit 0
