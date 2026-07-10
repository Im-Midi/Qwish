# v1.4.13 PM 张策：vendor 一键下载脚本（国内源优先 + 国际 fallback）
# NG 在 Windows PowerShell 双击 / 或 cd 到项目根目录跑：
#   powershell -ExecutionPolicy Bypass -File scripts\vendor-download.ps1
#
# 源策略（"国内快+国际友好"）：
#   主源  cdn.staticfile.net  — 七牛云 staticfile.org 后继，国内一档快+全球节点国际可达
#   备 1  cdn.bootcdn.net      — BootCDN（七牛系），国内极快
#   备 2  cdn.jsdelivr.net      — fastly 节点国际超快，国内偶尔卡
#   备 3  cdnjs.cloudflare.com  — 原版国际源（国内可能慢/有时墙）
#
# 每个 vendor 文件按 4 源依次试，第一个成功的存盘

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

# vendor 目录
$VendorDir = Join-Path $PSScriptRoot "..\public\vendor"
if (-not (Test-Path $VendorDir)) {
    New-Item -ItemType Directory -Path $VendorDir | Out-Null
}
$VendorDir = (Resolve-Path $VendorDir).Path

Write-Host ""
Write-Host "==============================================" -ForegroundColor Cyan
Write-Host " Pet Paradise vendor 一键下载（国内源优先）" -ForegroundColor Cyan
Write-Host " vendor 目录: $VendorDir" -ForegroundColor Gray
Write-Host "==============================================" -ForegroundColor Cyan
Write-Host ""

# vendor 清单：[文件名, 4 源列表, 最低 size 字节]
$VendorList = @(
    @{
        Name = "chart.umd.min.js"
        MinSize = 150000
        Sources = @(
            "https://cdn.staticfile.net/Chart.js/4.4.0/chart.umd.min.js"
            "https://cdn.bootcdn.net/ajax/libs/Chart.js/4.4.0/chart.umd.min.js"
            "https://cdn.jsdelivr.net/npm/chart.js@4.4.0/dist/chart.umd.min.js"
            "https://cdnjs.cloudflare.com/ajax/libs/Chart.js/4.4.0/chart.umd.min.js"
        )
    }
)

$AllOK = $true

foreach ($item in $VendorList) {
    $OutPath = Join-Path $VendorDir $item.Name
    Write-Host "[ ] $($item.Name)" -ForegroundColor Yellow -NoNewline

    # 已存在且 size OK 则跳
    if (Test-Path $OutPath) {
        $Existing = (Get-Item $OutPath).Length
        if ($Existing -ge $item.MinSize) {
            Write-Host "`r[OK] $($item.Name) 已存在 ($([math]::Round($Existing/1024,1)) KB) - 跳过" -ForegroundColor Green
            continue
        }
    }

    $Downloaded = $false
    foreach ($Url in $item.Sources) {
        $Host_ = ([Uri]$Url).Host
        Write-Host "`r[..] $($item.Name) 尝试 $Host_ ..." -ForegroundColor Yellow -NoNewline
        try {
            Invoke-WebRequest -Uri $Url -OutFile $OutPath -TimeoutSec 30 -UseBasicParsing
            $Size = (Get-Item $OutPath).Length
            if ($Size -ge $item.MinSize) {
                Write-Host "`r[OK] $($item.Name) ($([math]::Round($Size/1024,1)) KB) 从 $Host_           " -ForegroundColor Green
                $Downloaded = $true
                break
            } else {
                Write-Host "`r[!!] $($item.Name) size 异常 ($Size 字节) 试下一源" -ForegroundColor DarkYellow
                Remove-Item $OutPath -ErrorAction SilentlyContinue
            }
        } catch {
            # 静默失败，试下一源
        }
    }

    if (-not $Downloaded) {
        Write-Host "`r[XX] $($item.Name) 4 源全部失败！请检查网络或手动下载" -ForegroundColor Red
        $AllOK = $false
    }
}

Write-Host ""
if ($AllOK) {
    Write-Host "==============================================" -ForegroundColor Green
    Write-Host " 全部 vendor 下载完成！可以重启 server" -ForegroundColor Green
    Write-Host "==============================================" -ForegroundColor Green
} else {
    Write-Host "==============================================" -ForegroundColor Red
    Write-Host " 部分 vendor 下载失败，请检查上方红色提示" -ForegroundColor Red
    Write-Host "==============================================" -ForegroundColor Red
    exit 1
}
