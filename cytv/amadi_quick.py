"""Amadi: send only a new home screen to a TV that already has the full install.

    ./cytv quick amadi-home.ipk [--host 192.168.2.50]

Uses the saved Developer Mode connection. The Home Helper, its pairing and the TV's list of
apps stay as they are. A TV on another Clean Your TV version needs the full installer.
"""
import argparse
import getpass
import hashlib
import json
from pathlib import Path
import sys
from types import SimpleNamespace
import uuid

from . import package, state
from .errors import UserError
from .operations import BASE, HOME

APP = 'usr/palm/applications/' + HOME + '/'
TEMP = '/media/developer/temp'


def refresh_saved_apps(raw, script):
    """Put the TV's own list of apps into the new home screen package."""
    files = package.data_files(raw)
    if json.loads(files.get(APP + 'appinfo.json', b'null') or b'null') is None or APP + 'amadi.js' not in files:
        raise UserError('This file is not the Amadi home screen.')
    if not script.startswith('window.TV_APPS = '):
        raise UserError('The list of apps on the TV could not be read. Use the full installer.')
    files[APP + 'apps.js'] = script.encode()
    companion = APP + 'ribbon-companion/files/apps.js'
    if companion in files:
        files[companion] = script.split('\nwindow.CYTVNoRootConnection', 1)[0].encode() + b'\n'
    return package.repack(raw, files, shared_directories=True), files


def choose(store, host, ask, write):
    saved = [p for p in store.profiles() if p['edition'] == 'no-root' and not p.get('connection')]
    if host:
        saved = [p for p in saved if p['host'] == host]
    if not saved:
        raise UserError('This TV is not saved on this computer. Use the full installer once first.')
    if len(saved) == 1:
        return saved[0]
    for index, profile in enumerate(saved, 1):
        write(f"  {index}. {profile['host']}")
    answer = ask('TV number: ').strip()
    if not answer.isdecimal() or not 1 <= int(answer) <= len(saved):
        raise UserError('No TV chosen. Nothing was sent.')
    return saved[int(answer) - 1]


def send(remote, raw, write):
    from .single_tile_setup import read_app_file
    apps = {app.get('id'): app.get('version')
            for app in remote.luna('com.webos.applicationManager/dev/listApps', {}).get('apps') or []}
    version = json.loads(package.data_files(raw)[APP + 'appinfo.json'])['version']
    if apps.get(HOME) != version:
        raise UserError(f'The TV has version {apps.get(HOME) or "none"}, this home screen is for {version}. '
                        'Use the full installer. Nothing was sent.')
    script = read_app_file(SimpleNamespace(remote=remote), HOME, 'apps.js', inventory=True)
    data, files = refresh_saved_apps(raw, script)
    target = TEMP + '/amadi-' + uuid.uuid4().hex + '.ipk'
    write('Sending the home screen…')
    try:
        remote.upload(target, data, 0o644)
        write('Installing…')
        remote.luna('com.webos.appInstallService/dev/install',
                    {'id': HOME, 'ipkUrl': target, 'subscribe': True}, terminal='installed', timeout=180)
    finally:
        remote.run('rm -f ' + target)
    digest = remote.run('sha256sum ' + BASE + '/applications/' + HOME + '/amadi.js').split(' ')[0].strip()
    if digest != hashlib.sha256(files[APP + 'amadi.js']).hexdigest():
        raise UserError('The TV still shows the old home screen files. Use the full installer.')
    remote.luna('com.webos.applicationManager/launch', {'id': HOME})
    write('Done. The new home screen is open on the TV.')


def main(argv, *, ask=input, write=print, secret=getpass.getpass, connect=None):
    parser = argparse.ArgumentParser(prog='cytv quick')
    parser.add_argument('file', type=Path)
    parser.add_argument('--host')
    parser.add_argument('--data-dir', type=Path)
    args = parser.parse_args(argv)
    try:
        raw = args.file.read_bytes()
        store = state.Store(args.data_dir)
        profile = choose(store, args.host, ask, write)
        if store.pending(profile):
            raise UserError('An earlier install on this TV did not finish. Use the full installer. Nothing was sent.')
        if connect is None:
            from .transport import SSH
            connect = SSH.connect
        write('Connecting to ' + profile['host'] + '…')
        # The TV must be the one saved by the full installer; a new identity is never accepted here.
        remote = connect(profile, store.device_path(profile), secret, lambda *_: False, persist=False)
        try:
            send(remote, raw, write)
        finally:
            remote.close()
    except (UserError, OSError, ValueError, KeyError, RuntimeError) as error:
        print('Not done: ' + str(error), file=sys.stderr)
        return 1
    return 0
