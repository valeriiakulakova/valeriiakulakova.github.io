# Portfolio of Valeriia Kulakova

Live: https://valeriiakulakova.github.io

Static site in HTML, CSS and JavaScript. No framework, no build step, nothing loaded from other servers. Built with Claude Code.

## Structure

```
index.html, about.html, …   German pages (main version)
en/                         English pages, same file names, built by tools/translate.py
css/style.css               all styles, design tokens at the top
js/                         pixel.js (pixel font), sound.js (Web Audio), nav.js (page change
                            without reload), case.js (case pages), cursor.js
media/                      images, videos, sounds, fonts, icon
tools/                      site checks, their tests and the translation
404.html                    "page not found", also forwards old English links (about-en.html → en/about.html)
```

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

The pages in `en/` are built from the German ones by `tools/translate.py`. Please don't edit them by hand.
