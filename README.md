# Portfolio of Valeriia Kulakova

Live: https://valeriiakulakova.github.io

Static site in HTML, CSS and JavaScript. No framework, no build step, nothing loaded from other servers. Built with Claude Code.

## Testing

`tools/check_site.py` runs before each commit and on GitHub after each push. It checks

- links, images and anchors
- one `h1` per page
- English pages match the German ones
- version numbers of CSS and scripts
- no secrets or private files

`tools/test_check_site.py` tests the checks themselves by breaking a copy of the site on purpose.

Layout, keyboard use, sound and video are tested by hand in the browser.

```sh
python3 tools/check_site.py
python3 -m unittest discover tools
git config core.hooksPath .githooks   # run the checks before each commit
```

## English pages

The `*-en.html` pages are built from the German ones by `tools/translate.py`. Please don't edit them by hand.
