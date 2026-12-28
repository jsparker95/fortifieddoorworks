"""Capture, combine, and verify Fortified's Git-based production releases."""
import argparse
from datetime import datetime, timezone
import json
import os
import re
import subprocess
import sys
import time
from urllib.parse import urlsplit
from urllib.request import Request, urlopen

REPO = "jsparker95/fortifieddoorworks"
BASE = "main"
QUEUE = "release-ready"
LOCAL_CHECK = "fortified/local-checks"
VERIFIED = "fortified/production-verified"
ORIGIN = "https://fortifieddoors.vercel.app"
RELEASE_PATHS = (".github/workflows", "scripts/production-release.py",
                 "scripts/release-checks.sh", "scripts/write-release-sha.mjs", "vercel.json")
MIGRATION_PATHS = ("database/migrations", "supabase/migrations", "database/schema.sql")
BATCH_TITLE = "Fortified production release"
RECOVERY_TITLE = "Revert unverified Fortified production release"
SHA = re.compile(r"[0-9a-f]{40}")
GIT_IDENTITY = {
    "GIT_AUTHOR_NAME": "github-actions[bot]",
    "GIT_AUTHOR_EMAIL": "41898282+github-actions[bot]@users.noreply.github.com",
    "GIT_COMMITTER_NAME": "github-actions[bot]",
    "GIT_COMMITTER_EMAIL": "41898282+github-actions[bot]@users.noreply.github.com",
}


def command(*args, stdin=None, allow_failure=False):
    result = subprocess.run(args, input=stdin, text=True, stdout=subprocess.PIPE,
                            env={**os.environ, **GIT_IDENTITY})
    if not allow_failure and result.returncode:
        raise RuntimeError(f"{args[0]} {args[1]} failed (exit {result.returncode})")
    return result


def git(*args, stdin=None):
    return command("git", *args, stdin=stdin).stdout.strip()


def api(path, *, paginate=False, method="GET", payload=None):
    args = ["gh", "api", "--method", method, f"repos/{REPO}/{path}"]
    if paginate:
        args += ["--paginate", "--slurp"]
    if payload is not None:
        args += ["--input", "-"]
    result = command(*args, stdin=json.dumps(payload) if payload is not None else None)
    data = json.loads(result.stdout) if result.stdout.strip() else None
    return [entry for page in data for entry in page] if paginate else data


def output(name, value):
    with open(os.environ["GITHUB_OUTPUT"], "a") as destination:
        print(f"{name}={value}", file=destination)


def summary(line):
    print(line, flush=True)
    if path := os.environ.get("GITHUB_STEP_SUMMARY"):
        with open(path, "a") as destination:
            print(line, file=destination)


def is_queued(pr):
    return (pr["state"] == "open" and not pr["draft"] and pr["base"]["ref"] == BASE
            and (pr["head"]["repo"] or {}).get("full_name") == REPO
            and any(label["name"] == QUEUE for label in pr["labels"]))


def commit_status(sha, context):
    statuses = api(f"commits/{sha}/status")["statuses"]
    return next((status for status in statuses if status["context"] == context), {})


def capture():
    captured_at = datetime.now(timezone.utc)
    pulls = api(f"pulls?state=open&base={BASE}&per_page=100", paginate=True)
    snapshot = []
    for pr in sorted(pulls, key=lambda pr: pr["number"]):
        if not is_queued(pr):
            continue
        sha = pr["head"]["sha"]
        status = commit_status(sha, LOCAL_CHECK)
        if status.get("state") == "success" and datetime.fromisoformat(
                status["created_at"].replace("Z", "+00:00")) <= captured_at:
            snapshot.append([pr["number"], sha])
        else:
            print(f"PR #{pr['number']} is queued for local checks on {sha}.", file=sys.stderr)
    return snapshot


def parse_snapshot(value):
    rows = json.loads(value)
    if not isinstance(rows, list) or any(
        not isinstance(row, list) or len(row) != 2
        or type(row[0]) is not int or row[0] < 1
        or not isinstance(row[1], str) or not SHA.fullmatch(row[1]) for row in rows
    ):
        raise RuntimeError("Expected a snapshot of [PR number, full head SHA] pairs")
    if len({number for number, _ in rows}) != len(rows):
        raise RuntimeError("Snapshot repeats a PR")
    return sorted(rows)


def main_head():
    git("fetch", "--quiet", "origin", f"refs/heads/{BASE}")
    return git("rev-parse", "FETCH_HEAD")


def release_history(base):
    newest, released, reverted = None, {}, set()
    log = git("log", "--first-parent", f"--grep=^{BATCH_TITLE}$",
              f"--grep=^{RECOVERY_TITLE}$", "--format=%H%x00%B%x00", base)
    fields = log.split("\0")
    for index in range(0, len(fields) - 1, 2):
        commit, message = fields[index].strip(), fields[index + 1]
        title = message.splitlines()[0]
        if title == RECOVERY_TITLE:
            batch = git("rev-parse", f"{commit}^")
            if (f"Fortified-Abandons: {batch}" not in message.splitlines()
                    or git("show", "-s", "--format=%s", batch) != BATCH_TITLE
                    or git("rev-parse", f"{commit}^{{tree}}") != git("rev-parse", f"{batch}^1^{{tree}}")):
                raise RuntimeError(f"Invalid recovery commit {commit}")
            newest = newest or commit
            reverted.add(batch)
        elif title == BATCH_TITLE and commit not in reverted:
            newest = newest or commit
            for number, sha in re.findall(r"^Fortified-PR: ([1-9][0-9]*) ([0-9a-f]{40})$", message, re.M):
                released.setdefault(int(number), sha)
    return newest, released


def is_ancestor(older, newer):
    result = command("git", "merge-base", "--is-ancestor", older, newer, allow_failure=True)
    if result.returncode > 1:
        raise RuntimeError(f"Could not compare {older} with {newer}")
    return result.returncode == 0


def assert_eligible(number, captured):
    pr = api(f"pulls/{number}")
    if not is_queued(pr):
        raise RuntimeError(f"PR #{number} was withdrawn from the captured queue")
    git("fetch", "--quiet", "--no-tags", "origin", f"refs/pull/{number}/head")
    live = git("rev-parse", "FETCH_HEAD")
    if git("cat-file", "-t", live) != "commit":
        raise RuntimeError(f"PR #{number} head is not a commit")
    # Missing objects are also a conflict. Never substitute the current tip.
    exists = command("git", "cat-file", "-e", f"{captured}^{{commit}}", allow_failure=True)
    if exists.returncode or not is_ancestor(captured, live):
        raise RuntimeError(f"PR #{number} rewrote captured history ({captured} -> {live})")
    if commit_status(captured, LOCAL_CHECK).get("state") != "success":
        raise RuntimeError(f"PR #{number} lost its local-check attestation for {captured}")


def combine(base, snapshot):
    _, released = release_history(base)
    candidate = base
    for number, sha in snapshot:
        assert_eligible(number, sha)
        previous = released.get(number)
        options = []
        if previous is not None:
            if not is_ancestor(previous, sha):
                raise RuntimeError(f"PR #{number} rewrote a previously shipped commit; queue a fresh PR")
            options.append(f"--merge-base={previous}")
        result = command("git", "merge-tree", "--write-tree", *options, candidate, sha,
                         allow_failure=True)
        if result.returncode:
            print(result.stdout, file=sys.stderr)
            raise RuntimeError(f"PR #{number} conflicts with the combined release")
        # Keep ancestry while combining the batch, then publish one commit with main as its parent.
        tree = result.stdout.strip()
        candidate = git("commit-tree", tree, "-p", candidate, "-p", sha,
                        stdin=f"Combine PR #{number}\n")
    tree = git("rev-parse", f"{candidate}^{{tree}}")
    if git("diff", "--name-only", base, tree, "--", *RELEASE_PATHS):
        raise RuntimeError("Release infrastructure changes require a separate maintainer-reviewed rollout")
    return tree


def check_migrations(base, tree):
    changes = git("diff", "--no-renames", "--name-status", base, tree, "--", *MIGRATION_PATHS)
    if not changes:
        return
    attestation = json.loads(os.environ.get("PRODUCTION_MIGRATIONS_VERIFIED") or "{}")
    if attestation.get("project") != "psgdgzzmvdftxjaxyqtu":
        attestation = {}
    for change in changes.splitlines():
        kind, path = change.split("\t", 1)
        if kind != "A" or path == "database/schema.sql" or not path.endswith(".sql"):
            raise RuntimeError(f"{path} changes the existing schema or migration history; review separately")
        blob = git("rev-parse", f"{tree}:{path}")
        if attestation.get("files", {}).get(path) != blob:
            raise RuntimeError(f"Verify {path} ({blob}) on production Supabase before releasing")


def verify_live(sha, *, seconds):
    deadline = time.monotonic() + seconds
    origin = urlsplit(ORIGIN)
    while True:
        deployments = api(f"deployments?sha={sha}&environment=Production")
        for deployment in deployments:
            if deployment["creator"]["login"] != "vercel[bot]":
                continue
            statuses = api(f"deployments/{deployment['id']}/statuses")
            vercel = next((status for status in statuses
                           if status["creator"]["login"] == "vercel[bot]"), {})
            if vercel.get("state") != "success":
                continue
            try:
                probe = Request(f"{ORIGIN}/release-sha.txt?sha={sha}",
                                headers={"Cache-Control": "no-cache"})
                with urlopen(probe, timeout=10) as reply:
                    deployed_sha = reply.read(128).decode().strip()
                    probe_origin = urlsplit(reply.url)
                with urlopen(f"{ORIGIN}/", timeout=10) as reply:
                    smoke_origin = urlsplit(reply.url)
                    if (deployed_sha == sha and reply.status == 200
                            and (probe_origin.scheme, probe_origin.netloc) == (origin.scheme, origin.netloc)
                            and (smoke_origin.scheme, smoke_origin.netloc) == (origin.scheme, origin.netloc)):
                        return
            except (OSError, UnicodeError):
                pass
        if time.monotonic() >= deadline:
            raise RuntimeError(f"Production did not verify {sha}. Inspect the Vercel main deployment.")
        time.sleep(10)


def report_release_checks(sha):
    run_id = os.environ["GITHUB_RUN_ID"]
    api("check-runs", method="POST", payload={
        "name": "verify", "head_sha": sha, "status": "completed", "conclusion": "success",
        "details_url": f"https://github.com/{REPO}/actions/runs/{run_id}",
        "output": {"title": "Fortified checks passed", "summary": f"Checked the exact tree at {sha}."},
    })


def mark_verified(sha):
    api(f"statuses/{sha}", method="POST", payload={
        "state": "success", "context": VERIFIED,
        "description": "Vercel production SHA and smoke check verified",
        "target_url": ORIGIN,
    })
    summary(f"Verified production at {ORIGIN} for `{sha}`.")


def plan(raw_snapshot, scheduled):
    base = main_head()
    last_batch, released = release_history(base)
    if last_batch and commit_status(last_batch, VERIFIED).get("state") != "success":
        if base != last_batch:
            raise RuntimeError(f"Unverified batch {last_batch} is no longer main; resolve recovery first")
        verify_live(last_batch, seconds=0)
        mark_verified(last_batch)
    rows = capture() if scheduled else parse_snapshot(raw_snapshot)
    ready = []
    for number, sha in rows:
        previous = released.get(number)
        if sha == previous:
            continue
        # A preceding release may have shipped a descendant while this dispatch waited.
        if previous:
            assert_eligible(number, sha)
            if is_ancestor(sha, previous):
                continue
        ready.append([number, sha])
    output("snapshot", json.dumps(ready, separators=(",", ":")))
    output("base", base)
    output("has_work", str(bool(ready)).lower())
    if ready:
        verify_live(base, seconds=0)
        summary("Captured " + ", ".join(f"#{number} `{sha}`" for number, sha in ready))
    else:
        summary("Release queue empty. Skipped application installation, checks, and deployment.")


def publish(base, snapshot, tested_tree):
    if main_head() != base:
        raise RuntimeError("main advanced during checks; retry the original snapshot")
    tree = combine(base, snapshot)
    if tree != tested_tree:
        raise RuntimeError("Combined tree differs from the checked candidate")
    check_migrations(base, tree)
    verify_live(base, seconds=0)
    message = f"{BATCH_TITLE}\n\n" + "".join(
        f"Fortified-PR: {number} {sha}\n" for number, sha in snapshot
    )
    commit = git("commit-tree", tree, "-p", base, stdin=message)
    # A non-force push rejects a concurrent main update. Never reset main during recovery.
    for number, sha in snapshot:
        assert_eligible(number, sha)
    git("push", "origin", f"{commit}:refs/heads/{BASE}")
    summary(f"Pushed tested batch `{commit}` to main. Waiting for Vercel.")
    report_release_checks(commit)
    verify_live(commit, seconds=360)
    mark_verified(commit)


def attest(number, checked_sha):
    pr = api(f"pulls/{number}")
    if pr["head"]["sha"] != checked_sha or git("rev-parse", "HEAD") != checked_sha:
        raise RuntimeError(f"PR #{number} must still point to checked local HEAD {checked_sha}")
    if git("status", "--porcelain"):
        raise RuntimeError("Use a clean checkout to attest local checks")
    api(f"statuses/{checked_sha}", method="POST", payload={
        "state": "success", "context": LOCAL_CHECK,
        "description": "Local audit, tests, typecheck, build and PDF runtime check completed",
    })
    labels = api("labels?per_page=100", paginate=True)
    if not any(label["name"] == QUEUE for label in labels):
        api("labels", method="POST", payload={
            "name": QUEUE, "color": "1d76db", "description": "Queued for a Fortified production batch",
        })
    api(f"issues/{number}/labels", method="POST", payload={"labels": [QUEUE]})


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    subcommands = parser.add_subparsers(dest="action", required=True)
    subcommands.add_parser("snapshot")
    subcommands.add_parser("dispatch")
    attest_parser = subcommands.add_parser("attest")
    attest_parser.add_argument("pr", type=int)
    attest_parser.add_argument("checked_sha")
    subcommands.add_parser("plan")
    subcommands.add_parser("prepare")
    subcommands.add_parser("publish")
    maintenance = subcommands.add_parser("verify-maintenance")
    maintenance.add_argument("sha")
    action = parser.parse_args()
    if action.action in ("snapshot", "dispatch"):
        rows = json.dumps(capture(), separators=(",", ":"))
        print(rows, flush=True)
        if action.action == "dispatch":
            result = command("gh", "workflow", "run", "production-release.yml",
                             "--repo", REPO, "--ref", BASE, "--json",
                             stdin=json.dumps({"snapshot": rows}))
            print(result.stdout.strip())
    elif action.action == "attest":
        attest(action.pr, action.checked_sha)
    elif action.action == "verify-maintenance":
        if action.sha != main_head() or not SHA.fullmatch(action.sha):
            raise RuntimeError("The checked maintenance SHA is no longer current main")
        if git("show", "-s", "--format=%s", action.sha) == RECOVERY_TITLE:
            release_history(action.sha)
        else:
            check_migrations(git("rev-parse", f"{action.sha}^1"), action.sha)
        report_release_checks(action.sha)
        verify_live(action.sha, seconds=360)
        mark_verified(action.sha)
    elif action.action == "plan":
        plan(os.environ.get("RELEASE_SNAPSHOT", ""), os.environ["GITHUB_EVENT_NAME"] == "schedule")
    else:
        base = os.environ["RELEASE_BASE"]
        snapshot = parse_snapshot(os.environ["RELEASE_SNAPSHOT"])
        if action.action == "prepare":
            tree = combine(base, snapshot)
            check_migrations(base, tree)
            candidate = git("commit-tree", tree, "-p", base, stdin="Check combined release\n")
            git("worktree", "add", "--quiet", "--detach", os.environ["CANDIDATE_DIR"], candidate)
            output("tree", tree)
        else:
            publish(base, snapshot, os.environ["TESTED_TREE"])


if __name__ == "__main__":
    try:
        main()
    except (RuntimeError, ValueError, OSError) as error:
        summary(f"Release blocked. {error}")
        sys.exit(1)
