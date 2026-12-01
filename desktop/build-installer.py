"""Generate a non-recursive uninstall list and compile the Windows installer."""
import argparse
from pathlib import Path
import subprocess

parser=argparse.ArgumentParser()
parser.add_argument('application_dir',type=Path)
args=parser.parse_args()
root=Path(__file__).resolve().parent
app=args.application_dir.resolve()
if not app.is_relative_to(root) or not (app/'Zhijian.exe').is_file():raise SystemExit('Invalid packaged application directory')
runtime=root/'build-tools'/'WebView2Runtime-x64.exe'
compiler=root/'build-tools'/'nsis-3.13'/'makensis.exe'
if not runtime.is_file() or runtime.stat().st_size<100_000_000 or not compiler.is_file():raise SystemExit('Missing verified WebView2 runtime or NSIS compiler')
release=root/'release';release.mkdir(exist_ok=True)
output=release/'Zhijian-Setup-0.1.0.exe'
if output.exists():raise SystemExit('Installer already exists; choose a new release name instead of overwriting')
def nsis_path(path):return str(path).replace('$','$$')
files=sorted((p for p in app.rglob('*') if p.is_file()),key=lambda p:str(p))
dirs=sorted((p for p in app.rglob('*') if p.is_dir()),key=lambda p:len(p.parts),reverse=True)
for path in files+dirs:
 if not path.resolve().is_relative_to(app):raise SystemExit('Unexpected path outside application directory')
lines=['; Only files installed by this package are removed. User data is outside $INSTDIR.']
lines += [f'Delete "$INSTDIR\\{nsis_path(p.relative_to(app))}"' for p in files]
lines += [f'RMDir "$INSTDIR\\{nsis_path(p.relative_to(app))}"' for p in dirs]
uninstall=root/'build-tools'/'uninstall-files.nsh';uninstall.write_text('\ufeff'+'\n'.join(lines)+'\n',encoding='utf-8')
args=[str(compiler),'/V2',f'/DAPP_ROOT={app}',f'/DPROJECT_DIR={root}',f'/DRUNTIME_FILE={runtime}',f'/DUNINSTALL_FILES={uninstall}',f'/DOUTPUT_FILE={output}',str(root/'installer.nsi')]
subprocess.run(args,check=True,cwd=root)
print('Installer created:',output)
