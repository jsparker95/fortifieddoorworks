import contextlib
from datetime import datetime, timedelta, timezone
import importlib.util
import io
import json
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

SPEC = importlib.util.spec_from_file_location("release", Path(__file__).resolve().parents[1]
                                             / "scripts/production-release.py")
release = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(release)


class ProductionRelease(unittest.TestCase):
    def setUp(self):
        stack = contextlib.ExitStack()
        self.addCleanup(stack.close)
        directory = stack.enter_context(tempfile.TemporaryDirectory())
        cwd = os.getcwd()
        self.addCleanup(os.chdir, cwd)
        os.chdir(directory)
        release.git("init", "--quiet", "-b", "main", "repo")
        release.git("init", "--quiet", "--bare", "origin")
        os.chdir("repo")
        release.git("remote", "add", "origin", "../origin")
        self.base = self.commit("base.txt", "base")
        release.git("push", "--quiet", "origin", "main")
        self.pulls = {}
        self.statuses = {}
        self.deployments = {}
        self.calls = []
        self.checks = {}
        self.output = Path(directory) / "github-output"
        stack.enter_context(patch.dict(os.environ, {"GITHUB_OUTPUT": str(self.output),
                                                   "GITHUB_STEP_SUMMARY": "", "GITHUB_RUN_ID": "123"}))
        stack.enter_context(patch.object(release, "api", side_effect=self.api))

    def commit(self, path, content):
        file = Path(path)
        file.parent.mkdir(parents=True, exist_ok=True)
        file.write_text(content)
        release.git("add", path)
        release.git("commit", "--quiet", "-m", content)
        return release.git("rev-parse", "HEAD")

    def add(self, number, sha):
        release.git("push", "--quiet", "origin", f"+{sha}:refs/pull/{number}/head")
        self.pulls[number] = {
            "number": number, "state": "open", "draft": False,
            "base": {"ref": "main"}, "head": {"sha": sha, "repo": {"full_name": release.REPO}},
            "labels": [{"name": release.QUEUE}],
        }
        self.statuses.setdefault(sha, []).append({
            "context": release.LOCAL_CHECK, "state": "success",
            "created_at": (datetime.now(timezone.utc) - timedelta(seconds=5)).isoformat(),
        })

    def api(self, path, *, paginate=False, method="GET", payload=None):
        self.calls.append(path)
        if path.startswith("pulls?"):
            return list(self.pulls.values())
        if path.startswith("pulls/"):
            return self.pulls[int(path.split("/")[1])]
        if path.startswith("commits/"):
            return {"statuses": self.statuses.get(path.split("/")[1], [])}
        if path == "check-runs" and method == "POST":
            self.checks[payload["head_sha"]] = payload
            return {}
        if path.startswith("statuses/") and method == "POST":
            self.statuses.setdefault(path.split("/")[1], []).insert(0, payload)
            return {}
        if path.startswith("deployments?"):
            sha = path.split("sha=")[1].split("&")[0]
            return self.deployments.get(sha, [])
        if path == "deployments/1/statuses":
            return [{"creator": {"login": "vercel[bot]"}, "state": "success"}]
        self.fail(f"Unexpected API call {path}")

    def mock_live(self, *, fail=None):
        def verify(sha, *, seconds):
            if sha == fail or fail == "after-push" and seconds:
                raise RuntimeError("Production did not verify")
        return patch.object(release, "verify_live", side_effect=verify)

    def test_empty_queue_does_not_prepare_or_verify_application(self):
        with patch.object(release, "verify_live") as verify:
            release.plan("", scheduled=True)
        verify.assert_not_called()
        self.assertIn("has_work=false", self.output.read_text())
        self.assertEqual(self.calls, ["pulls?state=open&base=main&per_page=100"])
        self.assertEqual(release.main_head(), self.base)

    def test_nightly_batches_changes_into_one_verified_commit(self):
        first = self.commit("one.txt", "one")
        self.add(1, first)
        release.git("checkout", "--quiet", "--detach", self.base)
        second = self.commit("two.txt", "two")
        self.add(2, second)
        with self.mock_live():
            release.plan("", scheduled=True)
            snapshot = [[1, first], [2, second]]
            self.assertIn(json.dumps(snapshot, separators=(",", ":")), self.output.read_text())
            tree = release.combine(self.base, snapshot)
            release.publish(self.base, snapshot, tree)
            batch = release.main_head()
            self.assertEqual(release.git("rev-parse", f"{batch}^"), self.base)
            self.assertEqual(release.git("show", f"{batch}:one.txt"), "one")
            self.assertEqual(release.git("show", f"{batch}:two.txt"), "two")
            self.assertEqual(release.commit_status(batch, release.VERIFIED)["state"], "success")
            self.assertEqual(self.checks[batch]["name"], "verify")
            self.assertEqual(self.checks[batch]["conclusion"], "success")
            release.plan("", scheduled=True)
        self.assertTrue(self.output.read_text().endswith("has_work=false\n"))

    def test_manual_snapshot_excludes_updates_and_new_prs(self):
        initial = self.commit("one.txt", "initial")
        self.add(1, initial)
        snapshot = release.capture()
        updated = self.commit("one.txt", "updated")
        self.add(1, updated)
        release.git("checkout", "--quiet", "--detach", self.base)
        late = self.commit("late.txt", "late")
        self.add(2, late)
        with self.mock_live():
            release.plan(json.dumps(snapshot), scheduled=False)
            release.publish(self.base, snapshot, release.combine(self.base, snapshot))
        batch = release.main_head()
        self.assertEqual(release.git("ls-tree", "--name-only", batch), "base.txt\none.txt")
        self.assertEqual(release.git("show", f"{batch}:one.txt"), "initial")
        next_tree = release.combine(batch, [[1, updated], [2, late]])
        self.assertEqual(release.git("show", f"{next_tree}:one.txt"), "updated")
        self.assertEqual(release.git("show", f"{next_tree}:late.txt"), "late")

    def test_updated_pr_waits_for_new_local_attestation(self):
        initial = self.commit("one.txt", "initial")
        self.add(1, initial)
        updated = self.commit("one.txt", "updated")
        self.add(1, updated)
        del self.statuses[updated]
        self.assertEqual(release.capture(), [])
        self.assertTrue(release.is_queued(self.pulls[1]))

    def test_withdrawal_and_rewritten_history_stop_before_push(self):
        initial = self.commit("one.txt", "initial")
        self.add(1, initial)
        snapshot = [[1, initial]]
        tree = release.combine(self.base, snapshot)
        self.pulls[1]["labels"] = []
        with self.assertRaisesRegex(RuntimeError, "withdrawn"):
            release.publish(self.base, snapshot, tree)
        release.git("checkout", "--quiet", "--detach", self.base)
        replacement = self.commit("one.txt", "rewritten")
        self.add(1, replacement)
        with self.assertRaisesRegex(RuntimeError, "rewrote"):
            release.publish(self.base, snapshot, tree)
        self.assertEqual(release.main_head(), self.base)

    def test_combined_conflict_and_migration_hold_preserve_queue(self):
        first = self.commit("base.txt", "one")
        self.add(1, first)
        release.git("checkout", "--quiet", "--detach", self.base)
        second = self.commit("base.txt", "two")
        self.add(2, second)
        with contextlib.redirect_stderr(io.StringIO()), self.assertRaisesRegex(RuntimeError, "conflicts"):
            release.combine(self.base, [[1, first], [2, second]])
        self.assertEqual(release.main_head(), self.base)
        migration_path = "supabase/migrations/20261229000000_add.sql"
        migration = self.commit(migration_path, "select 1;")
        self.add(3, migration)
        tree = release.combine(self.base, [[3, migration]])
        with self.assertRaisesRegex(RuntimeError, "Verify .* on production Supabase"):
            release.check_migrations(self.base, tree)
        attestation = {"project": "psgdgzzmvdftxjaxyqtu",
                       "files": {migration_path: release.git("rev-parse", f"{tree}:{migration_path}")}}
        with patch.dict(os.environ, {"PRODUCTION_MIGRATIONS_VERIFIED": json.dumps(attestation)}):
            release.check_migrations(self.base, tree)

    def test_failed_deployment_retains_batch_and_reconciles_only_after_verification(self):
        sha = self.commit("one.txt", "one")
        self.add(1, sha)
        snapshot = release.capture()
        tree = release.combine(self.base, snapshot)
        with self.mock_live(fail="after-push"), self.assertRaisesRegex(RuntimeError, "did not verify"):
            release.publish(self.base, snapshot, tree)
        pending = release.main_head()
        self.assertEqual(release.commit_status(pending, release.VERIFIED), {})
        self.assertEqual(release.capture(), snapshot)
        with self.mock_live(fail=pending), self.assertRaisesRegex(RuntimeError, "did not verify"):
            release.plan("", scheduled=True)
        with self.mock_live():
            release.plan("", scheduled=True)
        self.assertEqual(release.commit_status(pending, release.VERIFIED)["state"], "success")
        self.assertTrue(self.output.read_text().endswith("has_work=false\n"))

    def test_live_smoke_accepts_public_root_with_or_without_trailing_slash(self):
        self.deployments[self.base] = [{"id": 1, "creator": {"login": "vercel[bot]"}}]
        class Response(io.BytesIO):
            status = 200

            def __init__(self, url, content=b""):
                super().__init__(content)
                self.url = url

        def fetch(request, *, timeout):
            if isinstance(request, str):
                return Response(release.ORIGIN)
            return Response(request.full_url, f"{self.base}\n".encode())

        with patch.object(release, "urlopen", side_effect=fetch):
            release.verify_live(self.base, seconds=0)

    def test_verified_revert_returns_abandoned_commits_to_queue(self):
        sha = self.commit("one.txt", "one")
        self.add(1, sha)
        snapshot = release.capture()
        tree = release.combine(self.base, snapshot)
        with self.mock_live(fail="after-push"), self.assertRaisesRegex(RuntimeError, "did not verify"):
            release.publish(self.base, snapshot, tree)
        pending = release.main_head()
        recovery = release.git(
            "commit-tree", f"{self.base}^{{tree}}", "-p", pending,
            stdin=f"{release.RECOVERY_TITLE}\n\nFortified-Abandons: {pending}\n",
        )
        release.git("push", "--quiet", "origin", f"{recovery}:refs/heads/main")
        with self.mock_live():
            release.plan("[]", scheduled=False)
            self.assertEqual(release.commit_status(recovery, release.VERIFIED)["state"], "success")
            self.assertEqual(release.commit_status(pending, release.VERIFIED), {})
            release.plan("", scheduled=True)
        self.assertTrue(self.output.read_text().endswith("has_work=true\n"))

    def test_main_advance_rejects_stale_checked_candidate(self):
        change = self.commit("one.txt", "queued")
        self.add(1, change)
        snapshot = [[1, change]]
        tree = release.combine(self.base, snapshot)
        release.git("checkout", "--quiet", "--detach", self.base)
        advanced = self.commit("other.txt", "other")
        release.git("push", "--quiet", "origin", f"{advanced}:refs/heads/main")
        with self.assertRaisesRegex(RuntimeError, "main advanced"):
            release.publish(self.base, snapshot, tree)
        self.assertEqual(release.main_head(), advanced)


if __name__ == "__main__":
    unittest.main()
