@echo off
chcp 65001 >nul
setlocal
title JXG GPT Image Creator Installer
set "JXG_SELF=%~f0"
powershell.exe -NoProfile -ExecutionPolicy Bypass -Command "$t=[IO.File]::ReadAllText($env:JXG_SELF,[Text.Encoding]::UTF8);$m='#'+'PSBEGIN';$i=$t.LastIndexOf($m);if($i -lt 0){Write-Host 'Installer payload missing';exit 2};Invoke-Expression($t.Substring($i+$m.Length))"
set "RC=%ERRORLEVEL%"
if not "%RC%"=="0" echo.& echo Installation failed. Exit code: %RC%
if not defined JXG_NONINTERACTIVE pause
exit /b %RC%
#PSBEGIN
# JXG GPT Image Creator installer for Windows (runs as the payload of this .bat).
# It downloads the release assets from the CNB mirror, verifies SHA256, copies
# them into <Vault>/.obsidian/plugins/jxgai-image-creator and enables the plugin.
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
try { [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12 } catch {}

$Version    = '2.0.10'
$PluginId   = 'jxgai-image-creator'
$PluginName = 'JXG GPT Image Creator'
$BaseUrl    = "https://cnb.cool/dazhizn.ocg/jxgai-image-creator/-/releases/download/$Version"
$Files = @(
    @{ Name = 'manifest.json'; SHA256 = '8691351c7f3b24efe7eaa44453a1af1e20b1e182df739d0551255242bd733fbf' },
    @{ Name = 'main.js';       SHA256 = '494557ddef049003143d7dff376eafb4a8032c6a5581ae224b6072c7aed32b76' },
    @{ Name = 'styles.css';    SHA256 = '7384eec55cb31fcb5c6dc7193977f23a312141e9b65a77107da9a68f21fb7873' }
)
$NonInteractive = [bool]$env:JXG_NONINTERACTIVE

function Fail([string]$Message) {
    Write-Host ""
    Write-Host "[失败] $Message" -ForegroundColor Red
    exit 1
}

Write-Host "============================================"
Write-Host " $PluginName 一键安装器 (Windows)"
Write-Host " 版本: $Version   下载源: CNB 镜像"
Write-Host "============================================"

# ---------- 1. 选择 Vault ----------
$vaults = @()
if ($env:JXG_VAULT_PATH) {
    $vaults = @([pscustomobject]@{ Path = $env:JXG_VAULT_PATH.Trim().Trim('"'); Open = $true })
} else {
    $cfgPath = Join-Path $env:APPDATA 'obsidian\obsidian.json'
    if (Test-Path -LiteralPath $cfgPath) {
        try {
            $cfg = Get-Content -LiteralPath $cfgPath -Raw -Encoding UTF8 | ConvertFrom-Json
            foreach ($p in $cfg.vaults.PSObject.Properties) {
                if ($p.Value -and $p.Value.path) {
                    $vaults += [pscustomobject]@{ Path = [string]$p.Value.path; Open = [bool]$p.Value.open }
                }
            }
        } catch {
            Write-Host "[警告] 无法读取 Obsidian 配置：$($_.Exception.Message)" -ForegroundColor Yellow
        }
    }
}

if ($vaults.Count -eq 0) {
    if ($NonInteractive) { Fail "未找到 Obsidian Vault。请设置 JXG_VAULT_PATH 后重试。" }
    Write-Host "未自动找到 Obsidian 仓库。"
    $inputPath = Read-Host "请输入 Vault 文件夹完整路径（包含 .obsidian 的文件夹）"
    if (-not $inputPath) { Fail "未输入 Vault 路径。" }
    $vaults = @([pscustomobject]@{ Path = $inputPath.Trim().Trim('"'); Open = $true })
}

$vault = $null
if ($vaults.Count -eq 1) {
    $vault = $vaults[0]
} else {
    $defaultIndex = 0
    for ($i = 0; $i -lt $vaults.Count; $i++) {
        if ($vaults[$i].Open) { $defaultIndex = $i; break }
    }
    Write-Host "检测到多个 Vault："
    for ($i = 0; $i -lt $vaults.Count; $i++) {
        $suffix = ''
        if ($vaults[$i].Open) { $suffix = ' (当前打开)' }
        Write-Host ("  [{0}] {1}{2}" -f ($i + 1), $vaults[$i].Path, $suffix)
    }
    if ($NonInteractive) {
        $vault = $vaults[$defaultIndex]
    } else {
        $sel = Read-Host ("请输入要安装的序号（直接回车 = {0}）" -f ($defaultIndex + 1))
        if (-not $sel) {
            $idx = $defaultIndex
        } else {
            $num = 0
            if (-not [int]::TryParse($sel, [ref]$num) -or $num -lt 1 -or $num -gt $vaults.Count) {
                Fail "无效的序号：$sel"
            }
            $idx = $num - 1
        }
        $vault = $vaults[$idx]
    }
}

$vaultPath = $vault.Path
if (-not (Test-Path -LiteralPath $vaultPath -PathType Container)) { Fail "Vault 路径不存在：$vaultPath" }
$obsidianDir = Join-Path $vaultPath '.obsidian'
if (-not (Test-Path -LiteralPath $obsidianDir -PathType Container)) { Fail "该文件夹不是 Obsidian Vault（缺少 .obsidian）：$vaultPath" }
Write-Host "目标 Vault：$vaultPath"

# ---------- 2. 确认 Obsidian 已退出 ----------
if (Get-Process -Name 'Obsidian' -ErrorAction SilentlyContinue) {
    if ($NonInteractive) { Fail "检测到 Obsidian 正在运行，请先完全退出 Obsidian 后重试。" }
    Write-Host "[!] 检测到 Obsidian 正在运行。" -ForegroundColor Yellow
    Write-Host "    请先完全退出 Obsidian（任务栏/托盘图标右键退出），否则配置可能被覆盖、插件也不会立即生效。"
    while (Get-Process -Name 'Obsidian' -ErrorAction SilentlyContinue) {
        $ans = Read-Host "退出 Obsidian 后按回车继续（输入 Q 取消安装）"
        if ($ans -match '^[Qq]$') { Fail "已取消安装。" }
    }
}

# ---------- 3. 下载并校验 ----------
$tmpDir = Join-Path $env:TEMP ("jxg-install-" + [Guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $tmpDir | Out-Null
try {
    foreach ($f in $Files) {
        $url  = "$BaseUrl/$($f.Name)"
        $dest = Join-Path $tmpDir $f.Name
        Write-Host "下载 $($f.Name) ..."
        try {
            Invoke-WebRequest -Uri $url -OutFile $dest -UseBasicParsing -TimeoutSec 90
        } catch {
            Fail "下载失败：$url`n$($_.Exception.Message)`n请检查网络后重试。"
        }
        $actual = (Get-FileHash -LiteralPath $dest -Algorithm SHA256).Hash.ToLower()
        if ($actual -ne $f.SHA256) { Fail "校验失败：$($f.Name) 的 SHA256 不匹配（下载可能被中断或文件被篡改）。" }
    }

    $manifest = Get-Content -LiteralPath (Join-Path $tmpDir 'manifest.json') -Raw -Encoding UTF8 | ConvertFrom-Json
    if ($manifest.id -ne $PluginId -or $manifest.version -ne $Version) {
        Fail "manifest.json 与预期不符（id=$($manifest.id), version=$($manifest.version)）。"
    }

    # ---------- 4. 复制到插件目录（保留已有 data.json 等用户数据） ----------
    $pluginDir = Join-Path $obsidianDir "plugins\$PluginId"
    if (-not (Test-Path -LiteralPath $pluginDir)) {
        New-Item -ItemType Directory -Path $pluginDir -Force | Out-Null
    }
    foreach ($f in $Files) {
        Copy-Item -LiteralPath (Join-Path $tmpDir $f.Name) -Destination (Join-Path $pluginDir $f.Name) -Force
    }

    # ---------- 5. 合并写入 community-plugins.json ----------
    $listPath = Join-Path $obsidianDir 'community-plugins.json'
    $list = @()
    if (Test-Path -LiteralPath $listPath) {
        $raw = Get-Content -LiteralPath $listPath -Raw -Encoding UTF8
        if ($raw -and $raw.Trim()) {
            try {
                $parsed = $raw | ConvertFrom-Json
            } catch {
                Fail "无法解析 community-plugins.json，请先手动检查该文件：$listPath"
            }
            if ($null -ne $parsed) {
                if ($parsed -is [System.Array]) { $list = @($parsed) } else { $list = @($parsed) }
            }
        }
    }
    $changed = $false
    if ($list -notcontains $PluginId) {
        $list += $PluginId
        $changed = $true
    }
    if ($changed -or -not (Test-Path -LiteralPath $listPath)) {
        $jsonOut = ConvertTo-Json -InputObject @($list) -Depth 4
        [IO.File]::WriteAllText($listPath, $jsonOut, (New-Object System.Text.UTF8Encoding($false)))
    }

    Write-Host ""
    Write-Host "[完成] $PluginName $Version 已安装到：" -ForegroundColor Green
    Write-Host "       $pluginDir"
    if ($changed) { Write-Host "       已在 community-plugins.json 中启用该插件。" }
    Write-Host ""
    Write-Host "下一步："
    Write-Host "  1. 启动 Obsidian。"
    Write-Host "  2. 若插件未自动启用：设置 → 第三方插件 → 关闭受限模式 → 在已安装插件中启用 $PluginName。"
    Write-Host "  3. 点击左侧 Ribbon「GPT Image 创作」，或在命令面板运行 JXG GPT Image Creator 相关命令。"
    Write-Host ""
    Write-Host "以后更新：重新下载并运行新版安装器即可（会保留插件设置）。"
} finally {
    if (Test-Path -LiteralPath $tmpDir) { Remove-Item -LiteralPath $tmpDir -Recurse -Force -ErrorAction SilentlyContinue }
}
