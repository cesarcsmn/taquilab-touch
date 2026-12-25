#!/usr/bin/env python3
"""Valida o pacote público sem dependências Python externas."""
from pathlib import Path
from html.parser import HTMLParser
import collections
import ctypes
import ctypes.util
import json
import re
import shutil
import struct
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
PUBLIC = ROOT / 'public'
ASSETS = {
    'index.html', 'styles.css', 'version.js', 'library.js', 'storage.js',
    'pwa.js', 'app.js', 'suggest.js', 'assist.js', 'sw.js', 'manifest.webmanifest', 'icon-192.png',
    'icon-512.png', 'maskable-192.png', 'maskable-512.png', 'apple-touch-icon.png',
    '.nojekyll'
}


def library():
    return json.loads((PUBLIC / 'library.js').read_text().removeprefix('const SC_CELLS=').strip().removesuffix(';'))


def version():
    return re.search(r"APP_VERSION = '([^']+)'", (PUBLIC / 'version.js').read_text()).group(1)


def syntax_check():
    files = sorted(PUBLIC.glob('*.js'))
    node = shutil.which('node')
    if node:
        for file in files:
            subprocess.run([node, '--check', str(file)], check=True)
        return 'Node.js'
    name = ctypes.util.find_library('javascriptcoregtk-4.1') or ctypes.util.find_library('javascriptcoregtk-6.0')
    if not name:
        raise RuntimeError('Instale Node.js para validar a sintaxe JavaScript.')
    js = ctypes.CDLL(name)
    ptr = ctypes.c_void_p
    js.JSGlobalContextCreate.argtypes = [ptr]
    js.JSGlobalContextCreate.restype = ptr
    js.JSGlobalContextRelease.argtypes = [ptr]
    js.JSStringCreateWithUTF8CString.argtypes = [ctypes.c_char_p]
    js.JSStringCreateWithUTF8CString.restype = ptr
    js.JSStringRelease.argtypes = [ptr]
    js.JSCheckScriptSyntax.argtypes = [ptr, ptr, ptr, ctypes.c_int, ctypes.POINTER(ptr)]
    js.JSCheckScriptSyntax.restype = ctypes.c_bool
    js.JSValueToStringCopy.argtypes = [ptr, ptr, ctypes.POINTER(ptr)]
    js.JSValueToStringCopy.restype = ptr
    js.JSStringGetMaximumUTF8CStringSize.argtypes = [ptr]
    js.JSStringGetMaximumUTF8CStringSize.restype = ctypes.c_size_t
    js.JSStringGetUTF8CString.argtypes = [ptr, ctypes.c_char_p, ctypes.c_size_t]
    js.JSStringGetUTF8CString.restype = ctypes.c_size_t
    js.JSObjectGetProperty.argtypes = [ptr, ptr, ptr, ctypes.POINTER(ptr)]
    js.JSObjectGetProperty.restype = ptr
    js.JSValueToNumber.argtypes = [ptr, ptr, ctypes.POINTER(ptr)]
    js.JSValueToNumber.restype = ctypes.c_double
    context = js.JSGlobalContextCreate(None)
    try:
        for file in files:
            script = js.JSStringCreateWithUTF8CString(file.read_bytes())
            exception = ptr()
            try:
                if not js.JSCheckScriptSyntax(context, script, None, 1, ctypes.byref(exception)):
                    message = js.JSValueToStringCopy(context, exception, None)
                    size = js.JSStringGetMaximumUTF8CStringSize(message)
                    output = ctypes.create_string_buffer(size)
                    js.JSStringGetUTF8CString(message, output, size)
                    js.JSStringRelease(message)
                    line_key = js.JSStringCreateWithUTF8CString(b'line')
                    line = js.JSValueToNumber(context, js.JSObjectGetProperty(context, exception, line_key, None), None)
                    js.JSStringRelease(line_key)
                    raise AssertionError(f'Sintaxe inválida: {file.name}:{line}: ' + output.value.decode())
            finally:
                js.JSStringRelease(script)
    finally:
        js.JSGlobalContextRelease(context)
    return 'JavaScriptCore (WebKit)'


class Resources(HTMLParser):
    def __init__(self):
        super().__init__()
        self.paths = []
        self.ids = set()

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if 'id' in attrs:
            assert attrs['id'] not in self.ids, 'ID HTML repetido'
            self.ids.add(attrs['id'])
        for key in ['src', 'href']:
            if attrs.get(key):
                self.paths.append(attrs[key])


def validate():
    assert {p.name for p in PUBLIC.iterdir()} == ASSETS, 'Arquivos públicos inesperados ou ausentes'
    current = version()
    manifest = json.loads((PUBLIC / 'manifest.webmanifest').read_text())
    assert manifest['version'] == current
    assert current in manifest['name']
    assert manifest['start_url'] == './index.html' and manifest['scope'] == './'
    assert manifest['display'] == 'standalone'
    html = (PUBLIC / 'index.html').read_text()
    assert current in html and 'seedData' not in html
    assert f"SW_VERSION = '{current}'" in (PUBLIC / 'sw.js').read_text()
    assert 'indexedDB.deleteDatabase' not in (PUBLIC / 'sw.js').read_text()
    parser = Resources()
    parser.feed(html)
    for path in parser.paths:
        assert path.startswith('./'), 'Recurso externo ou absoluto: ' + path
        assert (PUBLIC / path).is_file(), 'Recurso ausente: ' + path
    cells = library()
    assert len(cells) == len({c[0] for c in cells}) == 771
    assert collections.Counter(c[2] for c in cells) == {'49': 169, '62': 169, '79': 169, '92': 132, '93': 132}
    for icon in manifest['icons']:
        data = (PUBLIC / icon['src']).read_bytes()
        assert data[:8] == b'\x89PNG\r\n\x1a\n'
        width, height = struct.unpack('>II', data[16:24])
        assert icon['sizes'] == f'{width}x{height}'
    assert any(icon.get('purpose') == 'maskable' for icon in manifest['icons'])
    worker_assets = re.search(r'const ASSETS = (\[.*?\]);', (PUBLIC / 'sw.js').read_text(), re.S).group(1)
    for name in re.findall(r"'\./([^']+)'", worker_assets):
        assert name in ASSETS and (PUBLIC / name).is_file()
    # Code may mention schema names; personal JSON objects and token values may not appear.
    for path in ROOT.rglob('*'):
        if not path.is_file() or any(part in {'.git', '.venv', 'node_modules', 'dist', 'test-results', '__pycache__'} for part in path.relative_to(ROOT).parts):
            continue
        assert not re.search(r'(backup.*\.json$|\.pem$|\.key$|^\.env)', path.name, re.I), 'Arquivo privado no projeto'
        if path.suffix in {'.json', '.webmanifest'}:
            data = json.loads(path.read_text())
            assert not (isinstance(data, dict) and data.get('schema') == 'taquilab.touch.bundle.v1' and data.get('projects')), 'Backup pessoal no repositório'
        if path.suffix in {'.js', '.html', '.json', '.md', '.py', '.sh', '.yml'}:
            content = path.read_text()
            assert not re.search(r'\b(?:ghp_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{40,})', content), 'Possível credencial'
            if path.parent == PUBLIC:
                assert not re.search(r'"updatedAt"\s*:\s*"20\d\d-', content), 'Projeto pessoal incorporado'
    engine = syntax_check()
    print(f'OK: versão {current}; 771 células; manifest, ícones, caminhos, privacidade e sintaxe ({engine}).')
    return current


if __name__ == '__main__':
    try:
        validate()
    except Exception as error:
        print('FALHA:', error, file=sys.stderr)
        sys.exit(1)
