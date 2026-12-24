"""Compare pinned upstream trees. Local runs only print; Actions can update one issue."""
import argparse
import base64
import csv
import io
import json
import os
import re
import subprocess
from collections import Counter
from pathlib import Path
from urllib.parse import quote

ROOT = Path(__file__).resolve().parents[1]
DSH = "deepseek-ai/deepseek-harness"
UI = "nextlevelbuilder/ui-ux-pro-max-skill"
TABLES = {f"src/ui-ux-pro-max/data/{name}.csv" for name in (
    "charts", "colors", "styles", "typography", "ux-guidelines", "app-interface"
)}
MARKER = "<!-- agent-engineering-skills:upstream-watch -->"


def watched(repo, path):
    if repo == UI:
        return path in TABLES
    return path.startswith((".agents/skills/", "docs/core-guidelines/", "docs/defensive-patterns/")) or path in {
        "packages/preset/agent-preset/skills/dsh-doc/references/tool-design.md",
        "scripts/agent-note-tree.ts", "scripts/archived-agent-notes.ts",
        "scripts/baseline-inventory.ts", "scripts/change-scope.ts",
    } or path.startswith(("scripts/verify-agent-note", "scripts/verify-archived-agent-notes",
                          "scripts/verify-empty-catch", "scripts/verify-no-nested-ternary",
                          "scripts/verify-no-unknown-casts"))


def api(endpoint, *args, body=None):
    command = ["gh", "api", endpoint, *args]
    if body is not None:
        command.extend(["--input", "-"])
    result = subprocess.run(command, check=True, stdout=subprocess.PIPE,
                            input=json.dumps(body).encode() if body is not None else None)
    return json.loads(result.stdout)


def baseline(repo):
    # The two tree permalinks in UPSTREAM.md are the single source of truth.
    doc = (ROOT / "UPSTREAM.md").read_text(encoding="utf-8")
    rev, = re.findall(re.escape(f"https://github.com/{repo}/tree/") + r"([0-9a-f]{40})/", doc)
    return rev


def inventory(repo, rev):
    data = api(f"repos/{repo}/git/trees/{rev}?recursive=1")
    if data["truncated"]:
        raise ValueError(f"{repo}@{rev}: incomplete Git tree")
    return {item["path"]: item["sha"] for item in data["tree"]
            if item["type"] == "blob" and watched(repo, item["path"])}


def rows(repo, rev, path):
    blob = api(f"repos/{repo}/contents/{path}?ref={rev}")
    if blob["encoding"] != "base64":
        raise ValueError(f"{path}: missing CSV content")
    stream = io.StringIO(base64.b64decode(blob["content"]).decode("utf-8-sig"), newline="")
    reader = csv.DictReader(stream, strict=True)
    fields = reader.fieldnames
    if not fields or len(set(fields)) != len(fields):
        raise ValueError(f"{path}: invalid CSV header")
    records = Counter()
    for row in reader:
        if None in row or None in row.values():
            raise ValueError(f"{path}:{reader.line_num}: invalid column count")
        row.pop("No", None)
        records[tuple(sorted(row.items()))] += 1
    return set(fields), records


def compare(repo, branch):
    base = baseline(repo)
    head = api(f"repos/{repo}/commits/{branch}")["sha"]
    print(f"{repo}: {base} -> {head}", flush=True)
    if base == head:
        return []
    old = inventory(repo, base)
    new = inventory(repo, head)
    if not old or (repo == UI and set(old) != TABLES):
        raise ValueError(f"{repo}: check baseline paths")
    changes = []
    for path in sorted(old.keys() | new.keys()):
        if old.get(path) == new.get(path):
            continue
        state = "新增" if path not in old else "移除" if path not in new else "修改"
        if repo == UI and state == "修改":
            a, before = rows(repo, base, path)
            b, after = rows(repo, head, path)
            if a == b and before == after:
                continue
            state = "表头变化" if a != b else f"旧版独有 {(before-after).total()} 行，新版独有 {(after-before).total()} 行"
        # Never interpolate an upstream filename as active Markdown or an @mention.
        safe = quote(path, safe="/.-_")
        changes.append(f"- {state} [`{safe}`](https://github.com/{repo}/blob/{head if path in new else base}/{safe})")
    if not changes:
        return []
    return [f"### [{repo}](https://github.com/{repo}/compare/{base}...{head})", *changes]


def update_issue(report):
    repo = os.environ["GITHUB_REPOSITORY"]
    endpoint = f"repos/{repo}/issues"
    pages = api(endpoint + "?state=open&creator=github-actions%5Bbot%5D&per_page=100", "--paginate", "--slurp")
    issue = next((i for page in pages for i in page if "pull_request" not in i
                  and i["user"]["login"] == "github-actions[bot]" and (i["body"] or "").startswith(MARKER)), None)
    if not report and not issue:
        return
    body = MARKER + "\n" + (report or "基线与监控路径已无待核对差异，可关闭本条。")
    if issue:
        if issue["body"].strip() != body.strip():
            api(f"{endpoint}/{issue['number']}", "--method", "PATCH", body={"body": body})
    else:
        api(endpoint, "--method", "POST", body={"title": "上游变化跟踪：工程与设计 Skill", "body": body})


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--publish", action="store_true", help="Update the Actions tracking issue")
    args = parser.parse_args()
    changes = compare(DSH, "master") + compare(UI, "main")
    report = ""
    if changes:
        report = "以下差异待人工核对，不代表需要同步。CSV 忽略排序和 No 列，修改一行会同时计入两侧。\n\n" + "\n".join(changes)
    summary = report or "两个上游均无相关变化。"
    print(summary)
    if "GITHUB_STEP_SUMMARY" in os.environ:
        with open(os.environ["GITHUB_STEP_SUMMARY"], "a", encoding="utf-8") as f:
            print(summary, file=f)
    if args.publish:
        if os.environ.get("GITHUB_ACTIONS") != "true":
            parser.error("--publish is reserved for GitHub Actions")
        update_issue(report)
