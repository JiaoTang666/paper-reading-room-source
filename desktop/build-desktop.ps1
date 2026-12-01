$ErrorActionPreference = 'Stop'
$projectDir = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location -LiteralPath $projectDir
$pythonExe = Join-Path $projectDir '.venv\Scripts\python.exe'
if (-not (Test-Path -LiteralPath $pythonExe)) { throw '请先创建 .venv 并安装 requirements-build.txt。' }
$buildRoot = Join-Path $projectDir ('build-output-' + [guid]::NewGuid().ToString('N').Substring(0,8))
& $pythonExe -m PyInstaller --noconsole --onedir --name Zhijian --icon (Join-Path $projectDir 'zhijian.ico') `
  --workpath (Join-Path $buildRoot 'work') --distpath (Join-Path $buildRoot 'dist') --specpath $buildRoot `
  --add-data "$(Join-Path $projectDir 'ui');ui" --add-data "$(Join-Path $projectDir 'licenses');licenses" --add-data "$(Join-Path $projectDir 'zhijian.ico');." `
  --add-data "$(Join-Path $projectDir '使用说明.md');." --add-data "$(Join-Path $projectDir '第三方组件说明.md');." `
  --add-data "$(Join-Path $projectDir 'pdfmath_worker.py');." --add-data "$(Join-Path $projectDir 'pdfmath_api_worker.py');." `
  --collect-all webview --collect-all pythonnet --hidden-import webview.platforms.edgechromium `
  --hidden-import webview.platforms.winforms --hidden-import clr_loader desktop_app.py
if ($LASTEXITCODE -ne 0) { throw '桌面应用打包失败。' }
Write-Output ('桌面程序已构建：' + (Join-Path $buildRoot 'dist\Zhijian\Zhijian.exe'))
