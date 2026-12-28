"""Read completed FGO responses from Reqable for Windows or a local export."""
import base64
import os
import re
from pathlib import Path
from urllib.parse import unquote_to_bytes

from capture_addon import MAX, decode


def sources(home):
    folders = [(home / 'Chaldea', re.compile(r'topLogin(?:[-_].*)?\.json', re.I))]
    if os.getenv('APPDATA'):
        folder = Path(os.environ['APPDATA']) / 'Reqable' / 'capture'
        folders.append((folder, re.compile(r'\d+-\d+-\d+-res-extract-body\.reqable')))
    files = {}
    for folder, pattern in folders:
        if not folder.is_dir() or folder.is_symlink() or folder.is_junction():
            continue
        with os.scandir(folder) as entries:
            for entry in entries:
                if not pattern.fullmatch(entry.name) or not entry.is_file(follow_symlinks=False):
                    continue
                try:
                    info = entry.stat(follow_symlinks=False)
                except FileNotFoundError:
                    continue
                files[Path(entry.path)] = (info.st_mtime_ns, info.st_size)
    return files


def is_login(prefix):
    # Reqable 3.2 writes the CN response as URL-escaped Base64. Test the
    # envelope before reading the rest of a potentially unrelated response.
    prefix = prefix.lstrip()
    if prefix.startswith(b'eyJyZXNwb25zZSI6'):
        encoded = unquote_to_bytes(re.sub(rb'%[\da-fA-F]?$', b'', prefix))
        prefix = base64.b64decode(encoded[:len(encoded) // 4 * 4], validate=True)
    return (re.match(rb'\{\s*"response"\s*:\s*\[', prefix)
            and re.search(rb'"nid"\s*:\s*"login"', prefix)
            and re.search(rb'"resCode"\s*:\s*("00"|"0"|0)\s*[,}]', prefix))


def read_snapshot(path, signature):
    if not 0 < signature[1] <= MAX or path.is_symlink():
        return None
    try:
        with path.open('rb', buffering=0) as stream:
            first = stream.read(32)
            if not re.match(rb'\s*(?:eyJyZXNwb25zZSI6|\{\s*"response"\s*:)', first):
                return None
            prefix = first + stream.read(8192 - len(first))
            if len(prefix) > signature[1] or not is_login(prefix):
                return None
            raw = prefix + stream.read(signature[1] - len(prefix) + 1)
            info = os.fstat(stream.fileno())
        if (info.st_mtime_ns, len(raw)) != signature:
            return None
        snapshot = decode(raw)
        # A Chaldea statistics-only file lacks bond ranks and is never an account.
        rows = snapshot['cache']['replaced']['userSvtCollection']
        if any(row.get('status') == 2 and 'friendshipRank' in row for row in rows):
            return snapshot
    except PermissionError:
        # On Windows a writer can hold an exclusive handle after the size settles.
        raise
    except (OSError, ValueError, TypeError, AttributeError, KeyError, RecursionError):
        # Partial writes and unrelated files must not interrupt a pending import.
        return None


def latest(files, seen=None):
    for path, signature in sorted(files.items(), key=lambda item: item[1][0], reverse=True):
        try:
            snapshot = read_snapshot(path, signature)
        except PermissionError:
            continue
        if seen is not None:
            seen[path] = signature
        if snapshot:
            return snapshot


class Watch:
    """A single read request. Only a new, stable file can satisfy the request."""

    def __init__(self, home):
        self.home = home
        self.seen = sources(home)
        self.pending = {}

    def poll(self):
        current = sources(self.home)
        changed = {p: sig for p, sig in current.items() if self.seen.get(p) != sig}
        ready = {p: sig for p, sig in changed.items() if self.pending.get(p) == sig}
        self.pending = changed
        return latest(ready, self.seen)
