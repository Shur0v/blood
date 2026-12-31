#!/usr/bin/env python3
"""BloodNet's Linux build retention job. Preview by default, delete only with --apply."""
import argparse
import fcntl
import os
from pathlib import Path
import re
import shutil
import stat
import subprocess
import sys
import time

GIB = 1 << 30
DAY = 86400
WWW = Path('/var/www')
APP = WWW / 'bloodnet'
BACKUPS = Path('/var/backups/bloodnet')
DEPLOY_LOCK = Path('/var/lib/bloodnet-static/.deploy.lock')
NEXT_FILES = frozenset("""
app-build-manifest.json app-path-routes-manifest.json build BUILD_ID
build-manifest.json cache diagnostics dynamic-css-manifest.json export-marker.json
export-detail.json fallback-build-manifest.json images-manifest.json next-minimal-server.js.nft.json
next-server.js.nft.json node_modules package.json prerender-manifest.json
react-loadable-manifest.json required-server-files.js required-server-files.json
routes-manifest.json server static trace trace-build turbopack types
""".split())
PROTECTED = {'.keep', 'keep_release', '.git', '.private', 'pg_version', 'user-data',
             '.env', 'uploads-private', 'uploads', 'storage'}
PROTECTED_SUFFIXES = ('.sqlite', '.sqlite3', '.db', '.dump', '.bak', '.key', '.pem',
                      '.sql', '.sql.gz', '.pgdump', '.tar.gz', '.zip')


def check(ok, message):
    if not ok:
        raise RuntimeError(message)


def folder(path):
    return path.is_dir() and path.resolve(strict=True) == path


def regular(path):
    return path.is_file() and path.resolve(strict=True) == path and path.stat().st_size > 0


def built(path):
    return folder(path) and regular(path / 'BUILD_ID') and folder(path / 'server')


def identity(path):
    info = path.lstat()
    return info.st_dev, info.st_ino


def current():
    live = APP / '.next'
    check(built(live), 'Missing or linked live build')
    return identity(live), identity(live / 'BUILD_ID')


def health():
    for service in ('bloodnet-pm2', 'nginx'):
        subprocess.run(['/usr/bin/systemctl', 'is-active', '--quiet', service],
                       check=True, timeout=10)
    response = subprocess.check_output([
        '/usr/bin/curl', '-q', '--noproxy', '*', '--max-time', '6', '-fsS',
        '-H', 'Host: bloodnet.live', '-w', r'\n%{http_code}', 'http://127.0.0.1:3000/api/health'
    ], timeout=10)
    body, code = response.rsplit(b'\n', 1)
    check(code == b'200' and body, 'BloodNet health check failed')


def matching(parent, pattern):
    if not parent.exists():
        return []
    check(folder(parent), f'Unexpected parent {parent}')
    return [p for p in parent.iterdir() if re.fullmatch(pattern, p.name) and folder(p)]


def plan():
    """Only select generated subdirectories, never an entire backup or stage."""
    now = time.time()
    targets = []
    live_time = (APP / '.next/BUILD_ID').stat().st_mtime_ns
    builds = []
    for parent in matching(BACKUPS, r'[A-Za-z0-9][A-Za-z0-9._-]{1,100}'):
        for name in ('previous.next', 'previous-next'):
            path = parent / name
            if built(path) and (path / 'BUILD_ID').stat().st_mtime_ns < live_time:
                builds.append(path)

    builds.sort(key=lambda p: (p / 'BUILD_ID').stat().st_mtime_ns, reverse=True)
    for index, path in enumerate(builds):
        if now - path.parent.stat().st_mtime < DAY:
            continue
        if index == 0:
            # Keep the latest rollback usable. Compiler caches can be regenerated.
            for name in ('webpack', 'turbopack'):
                cache = path / 'cache' / name
                if folder(cache):
                    targets.append((cache, 'cache'))
        else:
            targets.append((path, 'build'))

    for stage in matching(WWW, r'\.bloodnet-stage-[a-zA-Z0-9-]{5,100}'):
        if not regular(stage / 'package.json') or not regular(stage / 'package-lock.json'):
            continue
        if now - stage.stat().st_mtime < 2 * DAY:
            continue
        for name, kind in (('.next', 'build'), ('node_modules', 'deps')):
            path = stage / name
            if folder(path) and now - path.stat().st_mtime >= 2 * DAY:
                targets.append((path, kind))
    return targets


def references(targets):
    """Protect targets referenced by processes, mounts, links or service settings."""
    blocked = set()
    if not targets:
        return blocked
    names = {p: os.fsencode(p) for p in targets}

    def scan(data):
        blocked.update(p for p, key in names.items() if key in data)

    for base in ('/etc/nginx', '/etc/systemd/system', '/etc/cron.d', '/usr/local/sbin'):
        for directory, _, files in os.walk(base):
            for name in files:
                path = Path(directory) / name
                if not path.is_symlink() and path.is_file() and path.stat().st_size < 2**20:
                    scan(path.read_bytes())
    for base in (WWW, APP):
        for path in base.iterdir():
            if path.is_symlink():
                scan(os.fsencode(path.resolve()))
    for line in Path('/proc/self/mountinfo').read_bytes().splitlines():
        scan(line.split()[4])
    for proc in Path('/proc').glob('[0-9]*'):
        if proc.name == str(os.getpid()):
            continue
        try:
            for link in [proc / 'exe', proc / 'cwd', proc / 'root', *(proc / 'fd').iterdir()]:
                try:
                    scan(os.fsencode(os.readlink(link)))
                except (FileNotFoundError, ProcessLookupError):
                    pass
            scan((proc / 'maps').read_bytes())
            scan((proc / 'cmdline').read_bytes())
        except (FileNotFoundError, ProcessLookupError):
            continue
    return blocked


def inspect_tree(path, kind):
    check(path.is_absolute() and folder(path), 'Invalid target')
    dev, ino = identity(path)
    check(dev == WWW.stat().st_dev, 'Other filesystem')
    if kind == 'build':
        check(path.name in ('.next', 'previous.next', 'previous-next') and built(path)
              and {x.name for x in path.iterdir()} <= NEXT_FILES, 'Unknown build layout')
    elif kind == 'deps':
        check(path.name == 'node_modules', 'Unknown dependency directory')
    elif kind == 'cache':
        check(path.name in ('webpack', 'turbopack') and path.parent.name == 'cache',
              'Unknown cache')
    else:
        raise RuntimeError('Unknown target type')
    check(not any(os.path.lexists(p / '.keep') for p in path.parents), 'Pinned')
    total = 0
    pending = [path]
    while pending:
        with os.scandir(pending.pop()) as entries:
            for entry in entries:
                name = entry.name.lower()
                check(name not in PROTECTED and not name.startswith('.env.')
                      and not name.endswith(PROTECTED_SUFFIXES), 'Sensitive or pinned content')
                info = entry.stat(follow_symlinks=False)
                check(info.st_dev == dev, 'Nested filesystem')
                if stat.S_ISDIR(info.st_mode):
                    pending.append(Path(entry.path))
                elif stat.S_ISREG(info.st_mode):
                    total += info.st_blocks * 512
                elif not stat.S_ISLNK(info.st_mode):
                    raise RuntimeError('Special file')
    return (dev, ino), total


def remove_checked(path, snapshot):
    check(shutil.rmtree.avoids_symlink_attacks, 'Requires descriptor-safe deletion')
    check(folder(path) and folder(path.parent), 'Changed path')
    fd = os.open(path.parent, os.O_DIRECTORY | os.O_NOFOLLOW | os.O_RDONLY)
    try:
        info = os.stat(path.name, dir_fd=fd, follow_symlinks=False)
        check(stat.S_ISDIR(info.st_mode) and (info.st_dev, info.st_ino) == snapshot,
              'Target changed')
        shutil.rmtree(path.name, dir_fd=fd)
    finally:
        os.close(fd)


def process(apply):
    health()
    baseline = current()
    targets = plan()
    protected = references([p for p, _ in targets])
    count = 0
    for path, kind in targets:
        if path in protected:
            print('Protected reference', path)
            continue
        try:
            snapshot, size = inspect_tree(path, kind)
        except RuntimeError as exc:
            print('Protected', path, exc)
            continue
        if apply:
            health()
            check(current() == baseline, 'Active build changed')
            check(path not in references([path]), 'New reference appeared')
            remove_checked(path, snapshot)
        count += 1
        print('Removed' if apply else 'Would remove', kind, round(size / GIB, 3), 'GiB', path)
    health()
    check(current() == baseline, 'Active build changed')
    print('BloodNet health OK, targets', count)


def main():
    args = argparse.ArgumentParser(allow_abbrev=False)
    args.add_argument('--apply', action='store_true')
    options = args.parse_args()
    check(os.geteuid() == 0, 'Run as root to check all process references')
    before = shutil.disk_usage('/')
    # Use the same existing lock as deploy/deploy.sh, without creating or truncating it.
    with os.fdopen(os.open(DEPLOY_LOCK, os.O_RDONLY | os.O_NOFOLLOW), 'rb') as lock:
        check(stat.S_ISREG(os.fstat(lock.fileno()).st_mode), 'Invalid lock')
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            print('Deployment in progress, skipping this run')
            return 0
        process(options.apply)
    after = shutil.disk_usage('/')
    print(f'Used {after.used/GIB:.3f} GiB, free {after.free/GIB:.3f} GiB, '
          f'net free change {(after.free-before.free)/GIB:.3f} GiB')
    usage = after.used / after.total
    if usage >= 0.8 and options.apply:
        priority = 'crit' if usage >= 0.9 else 'warning'
        subprocess.run(['/usr/bin/logger', '-p', 'daemon.' + priority, '-t',
                        'bloodnet-storage', f'Root disk {usage:.1%} full'], check=True)
    return 2 if usage >= 0.9 else 0


if __name__ == '__main__':
    sys.exit(main())
