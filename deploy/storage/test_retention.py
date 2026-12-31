"""Linux fixtures for BloodNet build retention. No changes to the installed app."""
from contextlib import ExitStack, redirect_stdout
from io import StringIO
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parent))
import retention as r


class RetentionTests(unittest.TestCase):
    def setUp(self):
        stack = ExitStack()
        self.addCleanup(stack.close)
        root = Path(stack.enter_context(tempfile.TemporaryDirectory()))
        self.app = root / 'www/bloodnet'
        self.backups = root / 'backups'
        stack.enter_context(patch.multiple(r, APP=self.app, WWW=self.app.parent,
                                         BACKUPS=self.backups))
        self.probe = stack.enter_context(patch.object(r, 'health'))
        self.live = self.build(self.app / '.next', 100)
        self.old = self.build(self.backups / 'older/previous-next', 10)
        self.new = self.build(self.backups / 'newer/previous.next', 20)
        self.cache = self.new / 'cache/webpack'
        self.stage = self.app.parent / '.bloodnet-stage-example'
        self.deps = self.stage / 'node_modules'
        self.deps.mkdir(parents=True)
        for name in ('package.json', 'package-lock.json', '.env'):
            (self.stage / name).write_text('fixture')
        os.utime(self.deps, (1, 1))
        os.utime(self.stage, (1, 1))

    def build(self, path, timestamp):
        (path / 'server').mkdir(parents=True)
        (path / 'cache/webpack').mkdir(parents=True)
        (path / 'BUILD_ID').write_text(str(timestamp))
        os.utime(path / 'BUILD_ID', (timestamp, timestamp))
        (path.parent / 'database.dump').write_text('preserve')
        os.utime(path.parent, (1, 1))
        return path

    def run_job(self, apply):
        with patch.object(r, 'references', return_value=set()), redirect_stdout(StringIO()):
            r.process(apply)

    def test_preview_apply_and_repeat(self):
        expected = {(self.old, 'build'), (self.cache, 'cache'), (self.deps, 'deps')}
        self.assertEqual(set(r.plan()), expected)
        self.run_job(False)
        self.assertEqual(set(r.plan()), expected)
        self.run_job(True)
        self.assertEqual(r.plan(), [])
        self.assertTrue(r.built(self.live))
        self.assertTrue(r.built(self.new))
        self.assertFalse(self.old.exists())
        self.assertFalse(self.cache.exists())
        self.assertFalse(self.deps.exists())
        self.assertTrue((self.stage / '.env').is_file())
        for parent in (self.old.parent, self.new.parent):
            self.assertEqual((parent / 'database.dump').read_text(), 'preserve')

    def test_recent_and_future_builds(self):
        self.build(self.backups / 'future/previous.next', 200)
        os.utime(self.old.parent, None)
        os.utime(self.stage, None)
        self.assertEqual(r.plan(), [(self.cache, 'cache')])

    def test_skip_sensitive_or_unknown_content(self):
        for name in ('user.sqlite', '.env', 'private.pem', 'PG_VERSION', 'db.dump', '.keep'):
            with self.subTest(name=name):
                f = self.deps / name
                f.touch()
                with self.assertRaises(RuntimeError):
                    r.inspect_tree(self.deps, 'deps')
                f.unlink()
        (self.old / 'unexpected').touch()
        (self.new.parent / '.keep').touch()
        (self.deps / 'public/uploads').mkdir(parents=True)
        self.run_job(True)
        self.assertTrue(all(p.exists() for p in (self.old, self.cache, self.deps)))

    def test_symlink_and_directory_swap(self):
        keep = self.stage / 'persistent'
        keep.mkdir()
        (keep / 'test').touch()
        (self.deps / 'link').symlink_to(keep)
        snapshot, _ = r.inspect_tree(self.deps, 'deps')
        moved = self.stage / 'moved'
        self.deps.rename(moved)
        self.deps.symlink_to(keep)
        with self.assertRaises(RuntimeError):
            r.remove_checked(self.deps, snapshot)
        self.deps.unlink()
        self.deps.mkdir()
        with self.assertRaises(RuntimeError):
            r.remove_checked(self.deps, snapshot)
        r.remove_checked(moved, snapshot)
        self.assertTrue((keep / 'test').exists())

    def test_failed_probe_aborts(self):
        self.probe.side_effect = [None, RuntimeError('unhealthy')]
        with self.assertRaises(RuntimeError):
            self.run_job(True)
        self.assertTrue(self.old.exists())

    def test_deploy_race_aborts(self):
        with patch.object(r, 'current', side_effect=['before', 'after']):
            with self.assertRaisesRegex(RuntimeError, 'Active build changed'):
                self.run_job(True)
        self.assertTrue(self.old.exists())

    def test_in_use_by_process(self):
        proc = subprocess.Popen(['/usr/bin/sleep', '10'], cwd=self.deps)
        try:
            self.assertIn(self.deps, r.references([self.deps]))
        finally:
            proc.terminate()
            proc.wait()


if __name__ == '__main__':
    unittest.main()
