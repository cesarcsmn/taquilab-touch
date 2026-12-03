from pathlib import Path
import hashlib
import json
import os
import re
import sys
import unittest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
from validate import ASSETS, PUBLIC, library, validate


class StaticTests(unittest.TestCase):
    def test_public_package(self):
        validate()

    def test_library_and_pending_target(self):
        cells = library()
        index = next(i for i, cell in enumerate(cells) if cell[0] == 'p79_r05_c04_FE-VE__EI')
        self.assertEqual(cells[index + 1][4], 'XE/JE')
        self.assertEqual(len({c[0] for c in cells}), 771)

    def test_cache_has_every_runtime_asset(self):
        worker = (PUBLIC / 'sw.js').read_text()
        cached = set(re.findall(r"'\./([^']+)'", re.search(r'const ASSETS = (\[.*?\]);', worker, re.S).group(1)))
        self.assertEqual(cached, ASSETS - {'sw.js', '.nojekyll'})
        install = worker.split("self.addEventListener('install'", 1)[1].split("self.addEventListener('activate'", 1)[0]
        self.assertNotIn('self.skipWaiting()', install)

    def test_original_database_name_retained(self):
        source = (PUBLIC / 'storage.js').read_text()
        self.assertIn("'taquilab-touch-0.1'", source)
        self.assertNotIn('deleteDatabase', source)
        self.assertNotIn('localStorage.clear', source)
        self.assertNotIn('seedData', (PUBLIC / 'app.js').read_text())

    def test_private_originals_if_supplied(self):
        backup = os.environ.get('TAQUILAB_TEST_BACKUP')
        original = os.environ.get('TAQUILAB_ORIGINAL_HTML')
        if not backup or not original:
            self.skipTest('Comparação privada requer os dois caminhos externos ao repositório.')
        source = Path(original).read_text()
        original_cells = json.loads(re.search(r'const SC_CELLS=(.*?);\s*</script>', source, re.S).group(1))
        self.assertEqual(library(), original_cells)
        embedded = json.loads(re.search(r'<script type="application/json" id="seedData">(.*?)</script>', source, re.S).group(1))
        recovered = json.loads(Path(backup).read_text())
        self.assertEqual(embedded, recovered)
        self.assertEqual(len(recovered['projects']), 389)
        self.assertEqual(len({p['id'] for p in recovered['projects']}), 389)
        inventory = Path(backup).parent / 'inventario-inicial.json'
        if inventory.exists():
            recorded = json.loads(inventory.read_text())['recoveredBackup']
            self.assertEqual(hashlib.sha256(Path(backup).read_bytes()).hexdigest(), recorded['sha256'])
            for p in recovered['projects']:
                digest = hashlib.sha256(json.dumps(p, sort_keys=True, separators=(',', ':'), ensure_ascii=False).encode()).hexdigest()
                self.assertEqual(digest, recorded['projectHashes'][p['id']])
