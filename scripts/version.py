#!/usr/bin/env python3
"""Atualiza as declarações da versão sem acessar dados pessoais."""
from pathlib import Path
import json
import re
import sys
from validate import ROOT, PUBLIC, version

if len(sys.argv) != 2 or not re.fullmatch(r'\d+\.\d+(?:\.\d+)?(?:-[a-zA-Z0-9.]+)?', sys.argv[1]):
    raise SystemExit('Uso: python3 scripts/version.py NOVA_VERSAO')
old, new = version(), sys.argv[1]
if old == new:
    raise SystemExit('A nova versão deve ser diferente da atual.')
for name in ['index.html', 'version.js', 'sw.js', 'manifest.webmanifest']:
    path = PUBLIC / name
    path.write_text(path.read_text().replace(old, new))
readme = ROOT / 'README.md'
readme.write_text(readme.read_text().replace(f'# TaquiLab Touch {old} PWA', f'# TaquiLab Touch {new} PWA', 1))
print(f'Versão: {old} → {new}. Atualize CHANGELOG.md e a documentação antes de publicar.')
