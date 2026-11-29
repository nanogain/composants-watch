import json
import re
import shutil
import subprocess
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DOCS = ROOT / "docs"
NODE = shutil.which("node") or str(Path.home() / ".local/bin/node")


class FormationPageTest(unittest.TestCase):
    def setUp(self):
        self.html = (DOCS / "index.html").read_text(encoding="utf-8")
        self.js = (DOCS / "formation.js").read_text(encoding="utf-8")

    def test_tab_and_script(self):
        self.assertIn('data-tab="formation"', self.html)
        for ident in ('id="tab-formation"', 'id="fm-nav"', 'id="fm-view"'):
            self.assertIn(ident, self.html)
        self.assertLess(self.html.index('src="formation.js"'), self.html.index('src="config.js"'))

    def test_no_html_injection_and_relative_fetch(self):
        self.assertNotIn("innerHTML", self.js)
        self.assertNotIn("insertAdjacentHTML", self.js)
        self.assertRegex(self.js, r"get\(\s*['\"]data/formation\.json")
        self.assertNotRegex(self.js, r"https?://(?!/)[\w.]+")  # aucune URL externe codée en dur

    def test_data_is_valid_json(self):
        d = json.loads((DOCS / "data" / "formation.json").read_text(encoding="utf-8"))
        self.assertGreaterEqual(len(d["items"]), 150)
        self.assertEqual(len({i["id"] for i in d["items"]}), len(d["items"]))
        self.assertRegex(d["updated"], r"^\d{4}-\d{2}-\d{2}$")

    def test_publish_does_not_touch_formation_data(self):
        src = (ROOT / "composants_watch" / "publish.py").read_text(encoding="utf-8")
        self.assertNotIn("formation", src)


@unittest.skipUnless(Path(NODE).exists(), "node absent : tests JS non exécutés")
class FormationJsTest(unittest.TestCase):
    def test_logic_in_node(self):
        r = subprocess.run([NODE, "tests/formation.test.js"], cwd=ROOT, capture_output=True, text=True, timeout=60)
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertIn("formation: all", r.stdout)

    def test_ui(self):
        r = subprocess.run([NODE, "tests/dom_stub.js", "formation"], cwd=ROOT, capture_output=True, text=True, timeout=120)
        self.assertEqual(r.returncode, 0, r.stderr)
        out = json.loads(r.stdout.strip().splitlines()[-1])
        self.assertEqual(out["pills"], 8)  # Les bases + 7 catégories
        self.assertTrue(out["homePcie"])
        self.assertEqual(out["cpuRows"], 51)
        self.assertEqual(out["cpuFirst"], "r7-9850x3d")
        self.assertTrue(out["cpuPrice"])
        self.assertEqual(out["intelRows"], 18)
        self.assertEqual(out["ramFirst"], "ddr4-3600-cl16")
        self.assertEqual(out["badDetails"], [])
        self.assertGreaterEqual(out["details"], 150)
        self.assertEqual(out["detail"], {"compat": True, "rivals": True, "rank": True, "noListing": True})
        self.assertTrue(out["livePrice"])
        self.assertEqual(out["listings"], {"text": "7800x3d", "cat": "CPU", "hash": "#all"})
        self.assertTrue(re.fullmatch(r"#formation/compare/[\w-]+,[\w-]+,[\w-]+", out["comparePill"]))
        self.assertEqual(out["compareCols"], 4)
        self.assertTrue(out["missing"])


if __name__ == "__main__":
    unittest.main()
