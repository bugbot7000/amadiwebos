#!/usr/bin/env python3
"""Amadi CI: build the cytv installer around TV files reused from an earlier build.

The TV files (build/cytv/payload) are restored from the CI cache only when nothing they're
built from has changed; they are checked again here before use."""
import importlib.util
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT), str(ROOT / 'root-edition')]
spec = importlib.util.spec_from_file_location('build_cytv', ROOT / 'scripts/build-cytv.py')
bc = importlib.util.module_from_spec(spec)
spec.loader.exec_module(bc)
payload = (ROOT / 'build/cytv/payload').resolve()
bc.package.verify_payload(payload)
bc.verify_release_versions(payload, json.loads((ROOT / 'release-versions.json').read_text()))
print('Reused TV files verified:', payload, flush=True)
bc.build_host(payload, False)
