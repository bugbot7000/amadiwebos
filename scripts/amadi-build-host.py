import importlib.util
import json
import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT), str(ROOT / 'root-edition'), str(ROOT / 'scripts')]
spec = importlib.util.spec_from_file_location('build_cytv', ROOT / 'scripts/build-cytv.py')
bc = importlib.util.module_from_spec(spec)
spec.loader.exec_module(bc)
payload = (ROOT / 'build/cytv/payload').resolve()
bc.package.verify_payload(payload)
bc.verify_release_versions(payload, json.loads((ROOT / 'release-versions.json').read_text()))
print('Reused TV files verified:', payload, flush=True)
if '--all' in sys.argv[1:]:
    # Amadi: console installer (dist/cytv) and the windowed app (dist/desktop/cytv.app).
    bc.build_host(payload, True)
elif '--desktop' in sys.argv[1:]:
    # Amadi: build only the windowed app (cytv.app on a Mac), not the console installer.
    from desktop_packaging import build_desktop
    from cytv import __version__
    environment = dict(os.environ, PYINSTALLER_CONFIG_DIR=str(ROOT / 'build/cytv/pyinstaller-cache'))
    build_desktop(ROOT, payload, environment, __version__)
else:
    bc.build_host(payload, False)
