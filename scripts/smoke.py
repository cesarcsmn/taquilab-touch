#!/usr/bin/env python3
"""Abre a URL publicada em um perfil limpo e verifica execução e modo offline."""
import os
import sys
from playwright.sync_api import sync_playwright

if len(sys.argv) != 3:
    raise SystemExit('Uso: python3 scripts/smoke.py URL VERSAO')
url, expected = sys.argv[1:]
with sync_playwright() as playwright:
    options = {'headless': True}
    if os.environ.get('CHROMIUM_EXECUTABLE'):
        options['executable_path'] = os.environ['CHROMIUM_EXECUTABLE']
    browser = playwright.chromium.launch(**options)
    context = browser.new_context()
    page = context.new_page()
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    response = page.goto(url, wait_until='load', timeout=60000)
    assert response and response.ok, 'A URL publicada não respondeu com sucesso.'
    page.wait_for_function('appLoaded && project && pwaRegistration && navigator.serviceWorker.controller', timeout=60000)
    assert page.evaluate('APP_VERSION') == expected
    assert page.evaluate('SC_CELLS.length') == 771
    assert page.evaluate('project.baseHidden && project.guide.visible && project.guide.trim'), 'A primeira referência não está no modo PDF original.'
    page.wait_for_function('makeInkGuide(referenceCell(),currentGuide().trim)!==null', timeout=30000)
    assert page.evaluate('(async()=> (await storageAll()).length)()') == 0, 'Há projetos incorporados ao pacote público.'
    page.wait_for_function("document.getElementById('installHelp').textContent.includes('Recursos disponíveis offline')", timeout=60000)
    context.set_offline(True)
    page.reload(wait_until='load')
    page.wait_for_function('appLoaded && project', timeout=30000)
    assert page.evaluate('APP_VERSION') == expected
    assert not errors, errors
    browser.close()
print('OK: aplicativo publicado executou e reabriu offline na versão', expected)
