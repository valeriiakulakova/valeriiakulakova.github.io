"""Checks the website. Runs before each commit (.githooks/pre-commit) and on GitHub after each push.

It looks at exactly what is being committed, not at the working files.
Usage: python3 tools/check_site.py
"""
import hashlib, os, posixpath, re, shutil, subprocess, sys, tempfile
from html.parser import HTMLParser
from urllib.parse import unquote

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
VERSION = re.compile(r"\?v=[0-9a-f]+")
EXTERNAL = re.compile(r"(?:[a-z][a-z0-9+.-]*:|//)", re.I)

PRIVATE = re.compile(
    r"(^|/)(\.env(\..*)?|CLAUDE\.md|offene-punkte\.md|\.claude|unterlagen|referenzen|_werkzeuge|id_rsa|\.DS_Store)(/|$)"
    r"|\.(pem|key|p12)$|\.bak", re.I)
SECRETS = {
    "API key (sk-...)": r"\bsk-[A-Za-z0-9_-]{20,}",
    "GitHub token": r"\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,})",
    "AWS key": r"(?<![A-Za-z0-9+/])AKIA[0-9A-Z]{16}(?![A-Za-z0-9+/])",
    "Google key": r"\bAIza[0-9A-Za-z_-]{35}",
    "Figma token": r"\bfigd_[A-Za-z0-9_-]{20,}",
    "Slack token": r"\bxox[abprs]-[0-9A-Za-z-]{10,}",
    "private key": r"-----BEGIN [A-Z ]*PRIVATE KEY",
    "hard-coded password or key": r"(?i)\b(?:api[_-]?key|secret|password|passwort|access[_-]?token)\b[\"']?\s*[:=]\s*[\"'][^\"'\s]{8,}[\"']",
}


class Page(HTMLParser):
    def __init__(self, text):
        super().__init__()
        self.ids, self.links, self.h1 = set(), set(), 0
        self.feed(text)

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        self.h1 += tag == "h1"
        if a.get("id"): self.ids.add(a["id"])
        self.links.update(a[k] for k in ("href", "src", "poster") if a.get(k))
        self.links.update(part.split()[0] for part in (a.get("srcset") or "").split(",") if part.strip())


class Site:
    def __init__(self, root):
        self.root = root
        self.files = {os.path.relpath(os.path.join(d, f), root).replace(os.sep, "/")
                      for d, dirs, fs in os.walk(root) for f in fs if ".git" not in os.path.relpath(d, root).split(os.sep)}
        self.pages = {f: Page(self.read(f)) for f in sorted(self.files) if f.endswith(".html")}

    def read(self, f):
        with open(os.path.join(self.root, f), encoding="utf-8") as h: return h.read()


def resolve(f, path):
    """Path of a link inside file f, seen from the site root (en/about.html + ../media/x.jpg = media/x.jpg)."""
    path = unquote(path.split("?")[0])
    if not path: return f
    full = path.lstrip("/") if path.startswith("/") else posixpath.join(posixpath.dirname(f), path)
    if full == "" or full.endswith("/"): full += "index.html"
    return posixpath.normpath(full)


def links_and_files(site):
    for f, page in site.pages.items():
        for link in sorted(page.links):
            if EXTERNAL.match(link): continue
            path, _, anchor = link.partition("#")
            path = resolve(f, path)
            if path not in site.files: yield f"broken link: {path} in {f}"
            elif anchor and path in site.pages and anchor not in site.pages[path].ids: yield f"missing anchor: {link} in {f}"
    # Media paths inside scripts and styles
    for f in sorted(site.files):
        if not f.endswith((".html", ".css", ".js")): continue
        for path in sorted(set(re.findall(r"""["'(]((?:\.\./)*media/[^"'()?#$<>…\s]+\.[a-z0-9]+)""", site.read(f)))):
            if resolve(f, path) not in site.files: yield f"missing file: {path} in {f}"


def one_h1_per_page(site):
    for f, page in site.pages.items():
        if page.h1 != 1: yield f"{f} has {page.h1} h1 headings instead of 1"


def translations(site):
    """Builds the English pages again: finds missing, outdated and hand-edited translations."""
    with tempfile.TemporaryDirectory() as tmp:
        for f in site.pages:
            if "/" not in f:
                with open(os.path.join(tmp, f), "w", encoding="utf-8") as h: h.write(VERSION.sub("", site.read(f)))
        r = subprocess.run([sys.executable, os.path.join(site.root, "tools", "translate.py"), tmp],
                           stdout=subprocess.PIPE, stderr=subprocess.STDOUT, universal_newlines=True,
                           encoding="utf-8", env={**os.environ, "PYTHONIOENCODING": "utf-8"})
        if r.returncode:
            yield from [l for l in r.stdout.splitlines() if l.startswith("MISSING")] or ["translate.py failed: " + r.stdout.strip()[-200:]]
            return
        built = Site(tmp)
        for f in built.pages:
            if not f.startswith("en/"): continue
            if f not in site.pages: yield f"{f} is missing"
            elif built.read(f) != VERSION.sub("", site.read(f)): yield f"{f} does not match the German page"


def version_numbers(site):
    """The ?v= number must match the file, otherwise browsers keep the old CSS."""
    for f in site.pages:
        for link, version in re.findall(r'(?:src|href)="([\w./-]+\.(?:css|js))\?v=([0-9a-f]+)"', site.read(f)):
            asset = resolve(f, link)
            if asset not in site.files: continue
            with open(os.path.join(site.root, asset), "rb") as h: now = hashlib.sha1(h.read()).hexdigest()[:8]
            if now != version: yield f"outdated version number: {asset} in {f}"


def no_secrets(site):
    for f in sorted(site.files):
        if PRIVATE.search(f): yield f"private file: {f}"
        if not f.endswith((".html", ".css", ".js", ".txt", ".json", ".md", ".py", ".yml", ".svg")): continue
        text = site.read(f)
        for name, pattern in SECRETS.items():
            if re.search(pattern, text): yield f"{name} in {f}"   # never print the value


CHECKS = [("links and files", links_and_files), ("one h1 per page", one_h1_per_page), ("translations", translations),
          ("version numbers", version_numbers), ("no secrets", no_secrets)]


def run(root):
    """Returns [(name, [problems])] for all checks."""
    site = Site(root)
    return [(name, sorted(set(check(site)))) for name, check in CHECKS]


def main():
    root = tempfile.mkdtemp()
    try:
        subprocess.run(["git", "checkout-index", "-a", "--prefix=" + root + "/"], cwd=REPO, check=True)
        results = run(root)
    finally:
        shutil.rmtree(root, ignore_errors=True)
    for name, problems in results:
        print(("✗ " if problems else "✓ ") + name)
        for p in problems: print("    " + p)
    failed = any(problems for _, problems in results)
    print("Stopped. Please fix the problems above." if failed else "All checks passed.")
    return int(failed)


if __name__ == "__main__":
    if hasattr(sys.stdout, "reconfigure"): sys.stdout.reconfigure(encoding="utf-8")
    sys.exit(main())
