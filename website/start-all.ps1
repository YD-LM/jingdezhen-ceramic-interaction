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
Write-Host '   瓷映万象 · 网站 + 智能体 一键启动' -ForegroundColor Cyan
Write-Host '  ============================================' -ForegroundColor Cyan
Write-Host ''

Write-Step '[1/5] 检查 Node.js ...'
$nodePath = Resolve-NodePath
if (-not $nodePath) {
  Write-Bad '未找到 Node.js。请先安装 Node.js 18 或更高版本：https://nodejs.org/'
  Write-Host ''
  Read-Host '  按 Enter 退出'
  exit 1
}
Write-Ok ('Node: ' + $nodePath)

Write-Step '[2/5] 检查文件 ...'
$websiteServer = Join-Path $projectRoot 'website-server.mjs'
$agentServer   = Join-Path $projectRoot 'agent-server.mjs'
$keyPath       = Join-Path $projectRoot 'agent-key.txt'
$workspacePath = Join-Path $projectRoot 'agent-workspace.txt'
$siteRoot      = Join-Path (Join-Path $projectRoot '景德镇陶瓷') '景德镇陶瓷'
$missing = New-Object System.Collections.ArrayList
foreach ($p in @($websiteServer, $agentServer, $keyPath, $workspacePath, $siteRoot)) {
  if (-not (Test-Path -LiteralPath $p)) { [void]$missing.Add($p) }
}
if ($missing.Count -gt 0) {
  foreach ($m in $missing) { Write-Bad ('缺少：' + $m) }
  Read-Host '  按 Enter 退出'
  exit 1
}
Write-Ok '文件齐全'

Write-Step '[3/5] 读取密钥配置 ...'
$apiKey      = (Get-Content -LiteralPath $keyPath -Raw).Trim()
$workspaceId = (Get-Content -LiteralPath $workspacePath -Raw).Trim()
if ([string]::IsNullOrWhiteSpace($apiKey) -or $apiKey.StartsWith('<')) {
  Write-Bad 'agent-key.txt 里还没有填写有效的 DashScope Key。'
  Read-Host '  按 Enter 退出'
  exit 1
}
if ([string]::IsNullOrWhiteSpace($workspaceId) -or $workspaceId.StartsWith('<')) {
  Write-Bad 'agent-workspace.txt 里还没有填写有效的 WorkspaceId。'
  Read-Host '  按 Enter 退出'
  exit 1
}
Write-Ok ('Workspace: ' + $workspaceId)

Write-Step '[4/5] 选择端口 ...'
$websitePort = Select-Port 0 @(8081, 8082, 8083, 8088, 5173, 9000, 3000, 5500) '网站端口'
$agentPort   = Select-Port 0 @(8787, 8788, 8789, 8790, 9001) '智能体端口'
if ($websitePort -eq 0 -or $agentPort -eq 0) { Read-Host '  按 Enter 退出'; exit 1 }
Write-Ok ('网站 ' + $websitePort + ' / 智能体 ' + $agentPort)

Write-Step '[5/5] 启动两个服务 ...'
$env:DASHSCOPE_API_KEY = $apiKey
$env:DASHSCOPE_WORKSPACE_ID = $workspaceId
$env:DASHSCOPE_ENABLE_THINKING = 'true'
$env:DASHSCOPE_THINKING_BUDGET = '2048'
$env:AGENT_PORT = "$agentPort"

$agentProcess = Start-Process -FilePath $nodePath -ArgumentList @($agentServer) -WorkingDirectory $projectRoot -WindowStyle Hidden -PassThru
$websiteProcess = Start-Process -FilePath $nodePath -ArgumentList @($websiteServer, $websitePort) -WorkingDirectory $projectRoot -WindowStyle Hidden -PassThru

$agentOk   = Wait-ForPort $agentPort 15000
$websiteOk = Wait-ForPort $websitePort 15000

Write-Host ''
if ($websiteOk) { Write-Ok ('网站：  http://127.0.0.1:' + $websitePort + '/') }
else            { Write-Bad '网站启动失败。' }
if ($agentOk)   { Write-Ok ('智能体：http://127.0.0.1:' + $agentPort + '/api/chat') }
else            { Write-Bad '智能体启动失败。' }

if ($websiteOk -and $agentOk) {
  Start-Process ('http://127.0.0.1:' + $websitePort + '/')
  Write-Host ''
  Write-Host '  两个服务都已就绪，浏览器已打开网站。' -ForegroundColor Cyan
  Write-Host ('  服务进程：网站 ' + $websiteProcess.Id + ' / 智能体 ' + $agentProcess.Id) -ForegroundColor Gray
  Write-Host ''
  exit 0
}

Write-Host ''
Read-Host '  按 Enter 退出'
exit 1
