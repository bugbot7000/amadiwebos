"""The quick path replaces only Home, keeps the TV's app list and stops on any doubt."""
import hashlib
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from cytv import amadi_quick, package, state
from cytv.operations import HOME

SCRIPT = 'window.TV_APPS = {"apps": []};\nwindow.CYTVNoRootConnection = "developer-mode";\n'


def home(version='1.2.3'):
    app = amadi_quick.APP
    return package.ipk(HOME, version, {
        app + 'appinfo.json': json.dumps({'id': HOME, 'version': version}).encode(),
        app + 'amadi.js': b'new', app + 'apps.js': b'default',
        app + 'ribbon-companion/files/apps.js': b'default'}, shared_directories=True)


class Remote:
    def __init__(self, version='1.2.3', amadi=b'new'):
        self.version, self.amadi, self.calls, self.sent, self.commands = version, amadi, [], None, []

    def luna(self, uri, payload, terminal=None, timeout=30):
        self.calls.append((uri.rsplit('/', 1)[1], payload))
        return {'returnValue': True, 'apps': [{'id': HOME, 'version': self.version}]}

    def upload(self, path, data, mode):
        self.sent = (path, data)

    def run(self, command):
        self.commands.append(command)
        return hashlib.sha256(self.amadi).hexdigest() + '  x\n' if command.startswith('sha256sum') else ''

    def close(self):
        self.closed = True


class Quick(unittest.TestCase):
    def go(self, remote, *, saved=True):
        with tempfile.TemporaryDirectory() as folder, \
                patch('cytv.single_tile_setup.read_app_file', return_value=SCRIPT):
            file = Path(folder) / 'home.ipk'
            file.write_bytes(home())
            if saved:
                state.Store(folder).save(state.target('192.0.2.7', 'no-root', 9922))
            return amadi_quick.main([str(file), '--data-dir', folder], write=lambda *_: None,
                                    connect=lambda *_, **__: remote)

    def test_sends_home_with_the_tvs_own_apps(self):
        remote = Remote()
        self.assertEqual(self.go(remote), 0)
        files = package.data_files(remote.sent[1])
        self.assertEqual(files[amadi_quick.APP + 'apps.js'].decode(), SCRIPT)
        self.assertEqual(files[amadi_quick.APP + 'ribbon-companion/files/apps.js'], b'window.TV_APPS = {"apps": []};\n')
        self.assertEqual([name for name, _ in remote.calls], ['listApps', 'install', 'launch'])
        self.assertEqual(remote.calls[1][1]['ipkUrl'], remote.sent[0])
        self.assertIn('rm -f ' + remote.sent[0], remote.commands)
        self.assertTrue(remote.closed)

    def test_another_version_is_left_alone(self):
        remote = Remote(version='1.2.2')
        self.assertEqual(self.go(remote), 1)
        self.assertIsNone(remote.sent)

    def test_old_files_after_install_are_reported(self):
        remote = Remote(amadi=b'old')
        self.assertEqual(self.go(remote), 1)
        self.assertNotIn('launch', [name for name, _ in remote.calls])

    def test_unknown_tv_is_refused(self):
        remote = Remote()
        self.assertEqual(self.go(remote, saved=False), 1)
        self.assertEqual(remote.calls, [])


if __name__ == '__main__':
    unittest.main()
