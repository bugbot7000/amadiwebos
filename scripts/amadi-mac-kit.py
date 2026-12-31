"""Amadi: put the Mac installer together on Linux, so that no Mac has to be free on GitHub.

Needs build/cytv/payload (scripts/build-cytv.py --payload-only) and uv. Makes
dist/cytv-amadi-macos.zip: a `cytv` command with its own Python and libraries for
Apple Silicon Macs. `--target linux` makes the same thing for a test on this computer.
"""
import argparse
from pathlib import Path
import shutil
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
TARGETS = {'mac': ('cpython-3.12-macos-aarch64-none', 'aarch64-apple-darwin'),
           'linux': ('cpython-3.12-linux-x86_64-gnu', 'x86_64-unknown-linux-gnu')}
START = '''#!/bin/sh
# Amadi TV installer. Keep the cytv-app folder beside this file.
here=$(cd "$(dirname "$0")" && pwd) || exit 1
app="$here/cytv-app"
unset PYTHONHOME
PYTHONPATH="$app:$app/site" PYTHONNOUSERSITE=1 PYTHONDONTWRITEBYTECODE=1 \\
  exec "$app/python/bin/python3.12" -s -m cytv "$@"
'''


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--target', choices=TARGETS, default='mac')
    target = parser.parse_args().target
    python, platform = TARGETS[target]
    kit = ROOT / 'build/amadi-kit' / target
    shutil.rmtree(kit, ignore_errors=True)
    app = kit / 'cytv-app'
    app.mkdir(parents=True)
    store = kit.parent / 'python'
    subprocess.run(['uv', 'python', 'install', '--no-bin', '--install-dir', str(store), python], check=True)
    found = [path for path in store.glob('cpython-3.12.*') if path.is_dir() and not path.is_symlink()
             and ('macos' in path.name) == (target == 'mac')]
    if len(found) != 1:
        raise SystemExit('Expected one Python, found ' + str(found))
    shutil.copytree(found[0], app / 'python', symlinks=True,
                    ignore=shutil.ignore_patterns('__pycache__', 'include', 'share', 'test', 'EXTERNALLY-MANAGED'))
    subprocess.run(['uv', 'pip', 'install', '--python', sys.executable, '--target', str(app / 'site'), '--python-platform', platform,
                    '--python-version', '3.12', '--only-binary', ':all:',
                    '-r', str(ROOT / 'cytv/requirements.txt')], check=True)
    shutil.copytree(ROOT / 'cytv', app / 'cytv', ignore=shutil.ignore_patterns('__pycache__', 'tv'))
    from cytv.tv_sources import stage_sources
    stage_sources(app / 'cytv/tv')
    shutil.copytree(ROOT / 'build/cytv/payload', app / 'build/cytv/payload')
    start = kit / 'cytv'
    start.write_text(START)
    start.chmod(0o755)
    if target == 'linux':
        for check in ('--version', '--check-payload', '--check-runtime'):
            subprocess.run([str(start), check], check=True, cwd='/')
        return
    output = ROOT / 'dist/cytv-amadi-macos.zip'
    output.parent.mkdir(exist_ok=True)
    output.unlink(missing_ok=True)
    subprocess.run(['zip', '-q', '-r', '-y', '-1', str(output), 'cytv', 'cytv-app'], cwd=kit, check=True)
    print(output, output.stat().st_size)


if __name__ == '__main__':
    main()
