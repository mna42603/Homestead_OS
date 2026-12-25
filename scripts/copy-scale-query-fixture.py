"""Consistent SQLite copy for isolated query QA; never changes the baseline pointer."""
import argparse
import json
import re
import shutil
import socket
import sqlite3
import uuid
from pathlib import Path

parser = argparse.ArgumentParser()
parser.add_argument('--profile', choices=['smoke', '100k', '1m', 'large', 'stress'], default='100k')
args = parser.parse_args()
repo = Path(__file__).resolve().parent.parent
read = lambda path: json.loads(path.read_text(encoding='utf-8-sig'))
source = Path(read(repo / f'artifacts/current-scale-{args.profile}.json')['run']).resolve()
assert source.parent == repo / 'artifacts' and re.fullmatch(r'scale-[a-f0-9]{32}', source.name)
fixture = read(source / 'fixture.json')
assert fixture['syntheticOnly'] is True and fixture['profile'] == args.profile
database = source / 'Data/homestead.db'
assert database.resolve().is_relative_to(source)
assert shutil.disk_usage(repo).free > database.stat().st_size * 2 + 1024**3
root = repo / 'artifacts' / ('scale-' + uuid.uuid4().hex)
(root / 'Data').mkdir(parents=True)
(root / 'App').mkdir()
with sqlite3.connect('file:' + database.as_posix() + '?mode=ro', uri=True) as original:
    with sqlite3.connect(str(root / 'Data/homestead.db')) as copy:
        original.backup(copy)
        assert copy.execute('PRAGMA integrity_check').fetchone()[0] == 'ok'
# Query copies preserve document payload files, not process markers, logs or backups.
documents = source / 'Data/documents'
if documents.exists():
    assert all(path.resolve().is_relative_to(source) and not path.is_symlink() for path in documents.rglob('*'))
    shutil.copytree(documents, root / 'Data/documents')
shutil.copy2(repo / 'artifacts/nightly-cargo/debug/core-api.exe', root / 'App/core-api.exe')
shutil.copytree(repo / 'dist', root / 'App/ui')
with socket.socket() as listener:
    listener.bind(('127.0.0.1', 0))
    port = listener.getsockname()[1]
assert port != 57353
url = f'http://127.0.0.1:{port}'
login = read(source / 'private-login.json')
assert login['url'] == fixture['url']
login['url'] = url
(root / 'private-login.json').write_text(json.dumps(login), encoding='utf-8')
(root / 'fixture.json').write_text(json.dumps({'syntheticOnly': True, 'profile': args.profile, 'url': url, 'queryCopyOf': source.name}), encoding='utf-8')
(repo / 'artifacts/current-work-query-copy.json').write_text(json.dumps({'run': str(root), 'port': port, 'profile': args.profile}), encoding='utf-8')
print(json.dumps({'queryCopyReady': True, 'profile': args.profile, 'integrity': 'ok'}))
