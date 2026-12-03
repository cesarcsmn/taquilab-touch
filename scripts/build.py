#!/usr/bin/env python3
"""Empacota exclusivamente a lista permitida de arquivos públicos."""
from pathlib import Path
import hashlib
import json
import shutil
import zipfile
from validate import ROOT, PUBLIC, ASSETS, validate

current = validate()
dist = ROOT / 'dist'
site = dist / 'site'
if site.exists():
    shutil.rmtree(site)
site.mkdir(parents=True)
for name in sorted(ASSETS):
    shutil.copy2(PUBLIC / name, site / name)
archive = dist / f'TaquiLab-Touch-{current}-PWA-publico.zip'
with zipfile.ZipFile(archive, 'w', zipfile.ZIP_DEFLATED) as target:
    for name in sorted(ASSETS):
        target.write(site / name, name)
with zipfile.ZipFile(archive) as target:
    assert set(target.namelist()) == ASSETS
(dist / 'SHA256SUMS').write_text(hashlib.sha256(archive.read_bytes()).hexdigest() + '  ' + archive.name + '\n')
print('Pacote público:', archive)
