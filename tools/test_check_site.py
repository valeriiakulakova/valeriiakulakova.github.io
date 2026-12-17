"""Tests the checks: each test breaks a copy of the site on purpose and expects the right check to fail.

Usage: python3 -m unittest discover tools
"""
import os, shutil, sys, tempfile, unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import check_site


class CheckSite(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        self.root = os.path.join(self.tmp, "site")
        shutil.copytree(check_site.REPO, self.root, ignore=shutil.ignore_patterns(".git", "__pycache__", ".DS_Store"))

    def tearDown(self):
        shutil.rmtree(self.tmp)

    def failed(self):
        return [name for name, problems in check_site.run(self.root) if problems]

    def replace(self, f, old, new):
        path = os.path.join(self.root, f)
        with open(path, encoding="utf-8") as h: text = h.read()
        self.assertIn(old, text)
        with open(path, "w", encoding="utf-8") as h: h.write(text.replace(old, new))

    def add(self, f, text):
        with open(os.path.join(self.root, f), "a", encoding="utf-8") as h: h.write(text)

    def test_current_site_passes(self):
        self.assertEqual(self.failed(), [])

    def test_harmless_change_passes(self):
        self.add("robots.txt", "# comment\n")
        self.assertEqual(self.failed(), [])

    def test_broken_link(self):
        self.replace("impressum.html", 'href="projekte.html"', 'href="projekt.html"')
        self.assertIn("links and files", self.failed())

    def test_missing_image(self):
        os.remove(os.path.join(self.root, "media/projekte/cover-sync.jpg"))
        self.assertIn("links and files", self.failed())

    def test_missing_anchor(self):
        self.replace("case-resway.html", 'id="testing"', 'id="tests"')
        self.assertIn("links and files", self.failed())

    def test_second_h1(self):
        self.replace("contact.html", "</main>", "<h1>Two</h1></main>")
        self.assertIn("one h1 per page", self.failed())

    def test_german_text_changed_without_translation(self):
        self.replace("case-portfolio.html", "Wenige Bausteine", "Einige Bausteine")
        self.assertIn("translations", self.failed())

    def test_english_page_edited_by_hand(self):
        self.replace("en/case-portfolio.html", "What I learned", "My learnings")
        self.assertIn("translations", self.failed())

    def test_css_changed_without_new_version_number(self):
        self.add("css/style.css", "/* change */\n")
        self.assertIn("version numbers", self.failed())

    def test_broken_link_in_english_page(self):
        self.replace("en/about.html", 'href="../impressum.html"', 'href="impressum.html"')
        self.assertIn("links and files", self.failed())

    def test_missing_font_in_css_folder(self):
        os.remove(os.path.join(self.root, "media/fonts/Urbanist-VariableFont_wght.ttf"))
        self.assertIn("links and files", self.failed())

    def test_env_file(self):
        self.add(".env", "KEY=1\n")
        self.assertIn("no secrets", self.failed())

    def test_token_in_script(self):
        self.add("js/cursor.js", "// ghp_" + "a" * 36 + "\n")
        self.assertIn("no secrets", self.failed())

    def test_password_in_script(self):
        self.add("js/cursor.js", "const pass" + "word = 'example-only';\n")
        self.assertIn("no secrets", self.failed())


if __name__ == "__main__":
    unittest.main()
