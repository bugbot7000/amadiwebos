"""Amadi: build only the home screen package, for `cytv quick`."""
import importlib.util
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT), str(ROOT / 'root-edition'), str(ROOT / 'scripts')]
spec = importlib.util.spec_from_file_location('build_cytv', ROOT / 'scripts/build-cytv.py')
build = importlib.util.module_from_spec(spec)
spec.loader.exec_module(build)
launcher, renewal = build.no_root_home_sources()
home, _ = build.build_no_root_home(launcher, renewal, '1920x1080')
output = ROOT / 'dist/amadi-home.ipk'
output.parent.mkdir(exist_ok=True)
output.write_bytes(home)
print(output, len(home))
