# build.ps1 - builds the Windows installer (on Windows, or by .github/workflows/release.yml)
#   powershell -ExecutionPolicy Bypass -File installer\build.ps1 -Version 1.0.0
# Needs: Node.js 22 (64-bit, 22.13 or later) and Inno Setup 6. Result: dist\PriceChangeExplainerExtended-Setup-<version>.exe
param([string]$Version = "1.0.0")
$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot
Set-Location $Root
$Version = $Version.TrimStart("v")

Write-Host "1/5 Installing packages"
npm ci --no-audit --no-fund
if ($LASTEXITCODE -ne 0) { throw "npm ci failed" }

Write-Host "2/5 Tests (sample data, stand-in AI model; no cost)"
npm test
if ($LASTEXITCODE -ne 0) { throw "Tests failed; installer not built." }

Write-Host "3/5 Production build"
npm run build
if ($LASTEXITCODE -ne 0) { throw "Build failed" }

Write-Host "4/5 Collecting the files: Node.js runtime, built app, sample data, launcher"
if (Test-Path build) { Remove-Item build -Recurse -Force }
New-Item -ItemType Directory build\node, build\app | Out-Null
Copy-Item (Get-Command node).Source build\node\node.exe
Copy-Item .output build\app\.output -Recurse
Copy-Item sample_data build\app\sample_data -Recurse
Copy-Item installer\launcher.mjs build\launcher.mjs
New-Item -ItemType Directory build\scripts | Out-Null
Copy-Item scripts\db-tools.mjs, scripts\backup.mjs, scripts\restore.mjs build\scripts\
Copy-Item LICENSE build\LICENSE.txt
# Nothing secret or private may be inside
if (Get-ChildItem build -Recurse -Force -Include ".env", "*.sqlite", "settings.json", "app-secret.txt") { throw "A secret or a database is in the build folder" }
$hit = Get-ChildItem build\app\.output -Recurse -File -Include *.mjs,*.js,*.json,*.txt | Select-String -Pattern "sk-[A-Za-z0-9_-]{20,}" -List
if ($hit) { throw "Something that looks like an API key is in the build: $($hit.Path)" }
$boms = (Get-ChildItem "build\app\sample_data\company_files\Old Product Bom" -Filter *.xlsx).Count
if ($boms -gt 3) { throw "More than 3 products in the sample data" }
& build\node\node.exe --version

Write-Host "5/5 Making the installer (Inno Setup)"
$iscc = @("${env:ProgramFiles(x86)}\Inno Setup 6\ISCC.exe", "$env:ProgramFiles\Inno Setup 6\ISCC.exe", "$env:LOCALAPPDATA\Programs\Inno Setup 6\ISCC.exe") |
        Where-Object { Test-Path $_ } | Select-Object -First 1
if (-not $iscc) { throw "Inno Setup 6 not found (https://jrsoftware.org/isdl.php)" }
& $iscc "/DAppVersion=$Version" installer\PriceChangeExplainerExtended.iss
if ($LASTEXITCODE -ne 0) { throw "Inno Setup failed" }
Write-Host "Done: dist\PriceChangeExplainerExtended-Setup-$Version.exe"
