"""Shape raw GitHub API output into the small JSON files the site reads.

    python3 -I scripts/shape-data.py heads RAW          one "owner name branch" line per fork
    python3 -I scripts/shape-data.py issue-repos RAW    forks that accept issues
    python3 -I scripts/shape-data.py shape RAW OUT ISSUES   write OUT/issues.json, forks.json, meta.json,
                                                           and one Markdown page per issue under ISSUES

Each issue's page holds its whole conversation as Markdown: the opening post and every comment,
credited to its author with a link back to GitHub. The site renders it with raw HTML off and
template processing off (eleventy.config.js), because the text is written by strangers.
"""
import datetime
import shutil
import urllib.parse
import json
import os
import re
import sys

UPSTREAM = "denoland/celld"

# Upstream commenters who maintain a fork, and the fork their notes speak for.
FORK_MAINTAINERS = {
    "ryuzdev": "ryuzcorp/cello",
    "meln1k": "meln1k/cellDST",
}

SEMVER = re.compile(r"\b(\d+\.\d+\.\d+)\b")
SAYS_FIXED = re.compile(r"\bfix(?:ed|es)?\b", re.IGNORECASE)


def read_pages(path):
    """Every item of every page `gh api --paginate` wrote to path."""
    if not os.path.exists(path):
        return []
    text = open(path, encoding="utf-8").read()
    decoder = json.JSONDecoder()
    items, position = [], 0
    while position < len(text):
        while position < len(text) and text[position].isspace():
            position += 1
        if position >= len(text):
            break
        page, position = decoder.raw_decode(text, position)
        items.extend(page if isinstance(page, list) else [page])
    return items


CODE_FENCE = re.compile(r"^ {0,3}(```|~~~)")
SETEXT = re.compile(r"^ {0,3}(=+|-+)\s*$")
COMMENT_MARK = ":" * 12   # opens and closes a post block (eleventy.config.js renders it as a comment box)
HEADING = re.compile(r"^( {0,3})(#{1,6})(\s|$)")
HTML_COMMENT = re.compile(r"<!--.*?-->", re.S)
LOOSE_TAGS = re.compile(r"</?(?:details|summary|br|p|div|sub|sup|b|i|em|strong|kbd|span|picture|source)\b[^>]*>", re.I)


def tidy_markdown(body):
    """An author's Markdown, made fit to sit under a post header: GitHub's template comments and stray
    layout tags removed, and headings two levels down so they stay under the post's own header."""
    body = HTML_COMMENT.sub("", body or "").replace("\r\n", "\n").strip()
    lines, fenced = [], False
    for line in body.split("\n"):
        if CODE_FENCE.match(line):
            fenced = not fenced
        elif not fenced:
            if SETEXT.match(line) and lines and lines[-1].strip():
                lines.append("")
            if line.lstrip().startswith(":::"):
                line = "\\" + line.lstrip()
            line = LOOSE_TAGS.sub("", line)
            heading = HEADING.match(line)
            if heading:
                level = min(6, len(heading.group(2)) + 2)
                line = heading.group(1) + "#" * level + line[heading.end(2):]
        lines.append(line)
    return "\n".join(lines).strip()


def plain_excerpt(markdown, limit=280):
    """The opening of a post as plain text, for search snippets and structured data."""
    text = re.sub(r"```.*?```|~~~.*?~~~", " ", markdown or "", flags=re.S)
    text = re.sub(r"!\[[^\]]*\]\([^)]*\)", " ", text)
    text = re.sub(r"\[([^\]]*)\]\([^)]*\)", r"\1", text)
    text = re.sub(r"[`*_>#|~]+", " ", text)
    text = re.sub(r"\s+", " ", text).strip()
    if len(text) <= limit:
        return text
    return text[:limit].rsplit(" ", 1)[0].rstrip(",;:.") + "…"


def escape_inline(text):
    return re.sub(r"([\\`*_\[\]<>#|])", r"\\\1", text or "")


def day(iso_text):
    return iso_text[:10] if iso_text else ""


def slug(repo):
    owner, name = repo.split("/", 1)
    return f"{owner}--{name}".lower()


def issue_page(repo, number):
    return f"/issues-tracker/{slug(repo)}/{number}/"


def post_block(login, when, kind, url, issue_author, body):
    """One post as a fenced block: its details on the opening line (URL-encoded), its Markdown inside."""
    details = {"login": login or "ghost", "date": when or "", "kind": kind, "url": url or ""}
    if login and login == issue_author:
        details["author"] = "1"
    if FORK_MAINTAINERS.get(login):
        details["fork"] = FORK_MAINTAINERS[login]
    return [f"{COMMENT_MARK} comment {urllib.parse.urlencode(details)}", "", body, "", COMMENT_MARK]


def write_issue_markdown(directory, raw_issue, record, comments):
    posts = post_block(record["author"], record["created"], "opened", record["url"], record["author"],
                       tidy_markdown(raw_issue.get("body")) or "_No description provided._")
    participants = [record["author"]]
    post_list = []
    for comment in comments:
        login = (comment.get("user") or {}).get("login")
        post_list.append({"login": login or "ghost", "date": comment["created_at"], "url": comment["html_url"]})
        posts += [""] + post_block(login, comment["created_at"], "commented", comment["html_url"], record["author"],
                                   tidy_markdown(comment.get("body")) or "_No text._")
        if login and login not in participants:
            participants.append(login)
    front = {
        "layout": "layouts/issue.njk",
        "permalink": record["page"],
        "route": "issues-tracker",
        "title": record["title"],
        "description": (f'{record["repo"]} #{record["number"]}: {record["title"]}. ' + plain_excerpt(raw_issue.get("body"), 160))[:200],
        "excerpt": plain_excerpt(raw_issue.get("body")),
        "ogType": "article",
        "repo": record["repo"],
        "number": record["number"],
        "state": record["state"],
        "stateReason": record["stateReason"],
        "author": record["author"],
        "created": record["created"],
        "closed": record["closed"],
        "labels": record["labels"],
        "url": record["url"],
        "notes": record["notes"],
        "commentCount": len(comments),
        "participants": [login for login in participants if login],
        "posts": post_list,
        "sections": [{"id": "about", "label": "Issue"}, {"id": "conversation", "label": "Conversation"}],
    }
    folder = os.path.join(directory, slug(record["repo"]))
    os.makedirs(folder, exist_ok=True)
    with open(os.path.join(folder, f'{record["number"]}.md'), "w", encoding="utf-8") as handle:
        handle.write("---json\n" + json.dumps(front, indent=1, ensure_ascii=False) + "\n---\n" + "\n".join(posts) + "\n")


def comments_by_issue(raw_comments):
    grouped = {}
    for comment in raw_comments:
        parts = comment["issue_url"].rstrip("/").split("/")
        grouped.setdefault((f"{parts[-4]}/{parts[-3]}".lower(), int(parts[-1])), []).append(comment)
    for comments in grouped.values():
        comments.sort(key=lambda comment: comment["created_at"])
    return grouped


def issue_record(raw_issue, repo):
    return {
        "repo": repo,
        "number": raw_issue["number"],
        "title": raw_issue["title"],
        "state": raw_issue["state"],
        "stateReason": raw_issue.get("state_reason"),
        "created": raw_issue["created_at"],
        "closed": raw_issue.get("closed_at"),
        "comments": raw_issue.get("comments", 0),
        "author": (raw_issue.get("user") or {}).get("login"),
        "labels": [label["name"] for label in raw_issue.get("labels", [])],
        "url": raw_issue["html_url"],
        "page": issue_page(repo, raw_issue["number"]),
        "notes": [],
    }


def fork_notes(raw_comments):
    """Notes fork maintainers left on upstream issues, keyed by issue number."""
    notes = {}
    for comment in raw_comments:
        login = (comment.get("user") or {}).get("login")
        fork = FORK_MAINTAINERS.get(login)
        if not fork:
            continue
        number = int(comment["issue_url"].rsplit("/", 1)[1])
        body = comment.get("body") or ""
        version = SEMVER.search(body)
        notes.setdefault(number, []).append({
            "fork": fork,
            "url": comment["html_url"],
            "version": version.group(1) if version else None,
            "saysFixed": bool(SAYS_FIXED.search(body)),
            "date": comment["created_at"],
        })
    return notes


def shape(raw, out, issue_pages):
    upstream_comments = read_pages(os.path.join(raw, "upstream-comments.json"))
    notes = fork_notes(upstream_comments)
    conversations = comments_by_issue(upstream_comments)
    comment_dir = os.path.join(raw, "fork-comments")
    for file_name in sorted(os.listdir(comment_dir)) if os.path.isdir(comment_dir) else []:
        conversations.update(comments_by_issue(read_pages(os.path.join(comment_dir, file_name))))

    # The pages are written fresh each time: an issue GitHub no longer has loses its page.
    shutil.rmtree(issue_pages, ignore_errors=True)
    issues = []

    def add(raw_issue, repo, record_notes):
        record = issue_record(raw_issue, repo)
        record["notes"] = record_notes
        comments = conversations.get((repo.lower(), record["number"]), [])
        record["comments"] = len(comments)
        write_issue_markdown(issue_pages, raw_issue, record, comments)
        issues.append(record)

    for raw_issue in read_pages(os.path.join(raw, "upstream-issues.json")):
        if "pull_request" not in raw_issue:
            add(raw_issue, UPSTREAM, notes.get(raw_issue["number"], []))

    fork_issue_dir = os.path.join(raw, "fork-issues")
    for file_name in sorted(os.listdir(fork_issue_dir)) if os.path.isdir(fork_issue_dir) else []:
        repo = file_name[: -len(".json")].replace("__", "/", 1)
        for raw_issue in read_pages(os.path.join(fork_issue_dir, file_name)):
            if "pull_request" not in raw_issue:
                add(raw_issue, repo, [])

    forks = []
    for raw_fork in read_pages(os.path.join(raw, "forks.json")):
        compare_path = os.path.join(raw, "compare", f'{raw_fork["owner"]["login"]}__{raw_fork["name"]}.json')
        compare = json.load(open(compare_path)) if os.path.exists(compare_path) else {"error": True}
        forks.append({
            "fullName": raw_fork["full_name"],
            "owner": raw_fork["owner"]["login"],
            "description": raw_fork.get("description") or "",
            "homepage": raw_fork.get("homepage") or "",
            "stars": raw_fork.get("stargazers_count", 0),
            "created": raw_fork["created_at"],
            "pushed": raw_fork.get("pushed_at"),
            "takesIssues": bool(raw_fork.get("has_issues")),
            "url": raw_fork["html_url"],
            "ownCommits": None if compare.get("error") else compare.get("ahead_by"),
            "latest": None if compare.get("error") or not compare.get("ahead_by") else compare.get("last"),
            "kind": "github-fork",
        })

    mitosis_path = os.path.join(raw, "mitosis.json")
    if os.path.exists(mitosis_path):
        mitosis = json.load(open(mitosis_path))
        forks.append({
            "fullName": mitosis["full_name"],
            "owner": mitosis["owner"]["login"],
            "description": mitosis.get("description") or "",
            "homepage": "/mitosis/",
            "stars": mitosis.get("stargazers_count", 0),
            "created": mitosis["created_at"],
            "pushed": mitosis.get("pushed_at"),
            "takesIssues": bool(mitosis.get("has_issues")),
            "url": mitosis["html_url"],
            "ownCommits": mitosis.get("ownCommits"),
            "latest": mitosis.get("latest"),
            "kind": "continuation",
        })

    forks.sort(key=lambda fork: (fork["kind"] != "continuation", -(fork["ownCommits"] or 0), -fork["stars"], fork["pushed"] or ""))
    issues.sort(key=lambda issue: (issue["repo"] != UPSTREAM, issue["repo"], -issue["number"]))

    upstream = [issue for issue in issues if issue["repo"] == UPSTREAM]
    meta = {
        "generated": datetime.datetime.now(datetime.timezone.utc).replace(microsecond=0).isoformat(),
        "upstreamIssues": len(upstream),
        "upstreamOpen": sum(issue["state"] == "open" for issue in upstream),
        "upstreamWithForkNotes": sum(bool(issue["notes"]) for issue in upstream),
        "forkIssues": len(issues) - len(upstream),
        "forks": sum(fork["kind"] == "github-fork" for fork in forks),
        "forksWithOwnCommits": sum((fork["ownCommits"] or 0) > 0 for fork in forks if fork["kind"] == "github-fork"),
        "repos": sorted({issue["repo"] for issue in issues}),
    }
    os.makedirs(out, exist_ok=True)
    for name, value in (("issues", issues), ("forks", forks), ("meta", meta)):
        with open(os.path.join(out, f"{name}.json"), "w", encoding="utf-8") as handle:
            json.dump(value, handle, separators=(",", ":"), ensure_ascii=False)
    print(json.dumps(meta, indent=1))


def main():
    command, raw = sys.argv[1], sys.argv[2]
    forks = read_pages(os.path.join(raw, "forks.json"))
    if command == "heads":
        for fork in forks:
            print(fork["owner"]["login"], fork["name"], fork["default_branch"], fork.get("pushed_at") or "-")
    elif command == "issue-repos":
        for fork in forks:
            if fork.get("has_issues"):
                print(fork["full_name"])
    elif command == "shape":
        shape(raw, sys.argv[3], sys.argv[4])
    else:
        sys.exit(f"unknown command {command}")


if __name__ == "__main__":
    main()
