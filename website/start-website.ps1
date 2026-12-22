# 瓷生万象 启动器公共部分
# 编码：UTF-8 with BOM（Windows PowerShell 5.1 才能正确显示中文）
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

try { [Console]::OutputEncoding = [System.Text.Encoding]::UTF8 } catch { }
try { $OutputEncoding = [System.Text.Encoding]::UTF8 } catch { }

$projectRoot = Split-Path -Parent $MyInvocation.MyCommand.Path

function Write-Ok($msg)   { Write-Host ('  [OK]   ' + $msg) -ForegroundColor Green }
function Write-Bad($msg)  { Write-Host ('  [FAIL] ' + $msg) -ForegroundColor Red }
function Write-Warn($msg) { Write-Host ('  [WARN] ' + $msg) -ForegroundColor Yellow }
function Write-Step($msg) { Write-Host ('  ' + $msg) -ForegroundColor Yellow }

function Resolve-NodePath {
  $cmd = Get-Command node -ErrorAction SilentlyContinue
  if ($cmd -and $cmd.Source) { return $cmd.Source }
  $candidates = @(
    (Join-Path $env:ProgramFiles 'nodejs\node.exe'),
    (Join-Path ${env:ProgramFiles(x86)} 'nodejs\node.exe'),
    (Join-Path $env:LOCALAPPDATA 'Programs\nodejs\node.exe'),
    (Join-Path $env:APPDATA 'nvm\current\node.exe')
  )
  foreach ($c in $candidates) {
    if ($c -and (Test-Path -LiteralPath $c)) { return $c }
  }
  return $null
}

# 注意：node 可能只绑到 IPv6 的 ::1（host='localhost' 时常见），
# 只连 127.0.0.1 会误判为"没起来"，所以两个地址都要试。
function Test-PortOpen([int]$port) {
  foreach ($target in @('127.0.0.1', '::1')) {
    $client = New-Object System.Net.Sockets.TcpClient
    $ok = $false
    try {
      $client.Connect($target, $port)
      $ok = $client.Connected
    } catch {
      $ok = $false
    } finally {
      $client.Dispose()
    }
    if ($ok) { return $true }
  }
  return $false
}

# 真正尝试绑定一次。Windows 会由 Hyper-V / WinNAT / Docker 保留某些端口
# （如本机的 80、8080），此时 connect 探测不到占用，但 listen 会直接 EACCES。
function Test-PortBindable([int]$port) {
  foreach ($addr in @([System.Net.IPAddress]::Loopback, [System.Net.IPAddress]::IPv6Loopback)) {
    $listener = $null
    try {
      $listener = New-Object System.Net.Sockets.TcpListener -ArgumentList $addr, $port
      $listener.Start()
    } catch {
      return $false
    } finally {
      if ($listener) { try { $listener.Stop() } catch { } }
    }
  }
  return $true
}

function Get-FreePort([int[]]$candidates) {
  $seen = New-Object System.Collections.ArrayList
  foreach ($p in $candidates) {
    if ($seen -contains $p) { continue }
    [void]$seen.Add($p)
    if (Test-PortBindable $p) { return $p }
  }
  return 0
}

function Wait-ForPort([int]$port, [int]$timeoutMs) {
  $sw = [System.Diagnostics.Stopwatch]::StartNew()
  while ($sw.ElapsedMilliseconds -lt $timeoutMs) {
    if (Test-PortOpen $port) { return $true }
    Start-Sleep -Milliseconds 250
  }
  return (Test-PortOpen $port)
}

function Select-Port([int]$requested, [int[]]$fallbacks, [string]$label) {
  if ($requested -gt 0) {
    if (Test-PortOpen $requested) {
      Write-Warn ($label + ' ' + $requested + ' 已被占用，对应服务可能已经在运行。')
      return $requested
    }
    if (-not (Test-PortBindable $requested)) {
      Write-Warn ($label + ' ' + $requested + ' 被系统保留，无法绑定，自动改用其它端口。')
      $requested = 0
    } else {
      return $requested
    }
  }
  $picked = Get-FreePort $fallbacks
  if ($picked -eq 0) {
    Write-Bad ('找不到可用的' + $label + '，请关闭占用端口的程序后重试。')
    return 0
  }
  return $picked
}

Write-Host ''
Write-Host '  ============================================' -ForegroundColor Cyan
Write-Host '   瓷生万象 · 网站服务启动器' -ForegroundColor Cyan
Write-Host '  ============================================' -ForegroundColor Cyan
Write-Host ''

$requested = 0
if ($args.Count -gt 0 -and $args[0]) { $requested = [int]$args[0] }

Write-Step '[1/4] 检查 Node.js ...'
$nodePath = Resolve-NodePath
if (-not $nodePath) {
  Write-Bad '未找到 Node.js。请先安装 Node.js 18 或更高版本：https://nodejs.org/'
  Write-Host ''
  Read-Host '  按 Enter 退出'
  exit 1
}
Write-Ok ('Node: ' + $nodePath)

Write-Step '[2/4] 检查文件 ...'
$serverPath = Join-Path $projectRoot 'website-server.mjs'
$siteRoot   = Join-Path (Join-Path $projectRoot '景德镇陶瓷') '景德镇陶瓷'
if (-not (Test-Path -LiteralPath $serverPath)) { Write-Bad ('缺少 website-server.mjs：' + $serverPath); Read-Host '  按 Enter 退出'; exit 1 }
if (-not (Test-Path -LiteralPath $siteRoot))   { Write-Bad ('缺少网站目录：' + $siteRoot); Read-Host '  按 Enter 退出'; exit 1 }
Write-Ok ('网站目录：' + $siteRoot)

Write-Step '[3/4] 选择端口 ...'
$websitePort = Select-Port $requested @(8081, 8082, 8083, 8088, 5173, 9000, 3000, 5500) '端口'
if ($websitePort -eq 0) { Read-Host '  按 Enter 退出'; exit 1 }
Write-Ok ('使用端口：' + $websitePort)

Write-Step ('[4/4] 启动网站服务 :' + $websitePort + ' ...')
Start-Process -FilePath $nodePath -ArgumentList @($serverPath, $websitePort) -WorkingDirectory $projectRoot

if (Wait-ForPort $websitePort 15000) {
  Write-Ok ('网站已就绪：http://127.0.0.1:' + $websitePort + '/')
} else {
  Write-Bad '网站未能在 15 秒内启动，请看弹出的 Node.js 窗口里的报错。'
  Read-Host '  按 Enter 退出'
  exit 1
}

Start-Process ('http://127.0.0.1:' + $websitePort + '/')
Write-Host ''
Write-Host ('  网站地址：http://127.0.0.1:' + $websitePort + '/') -ForegroundColor Cyan
Write-Host '  停止服务：关闭弹出的 Node.js 窗口即可。' -ForegroundColor Gray
Write-Host ''
exit 0
