#!/usr/bin/env bash
# Publica somente o repositório existente, após todos os testes obrigatórios.
set -euo pipefail
cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.."
for tool in git gh curl python3; do
  command -v "$tool" >/dev/null || { echo "Ferramenta necessária indisponível: $tool" >&2; exit 1; }
done
task_repo="${1:-cesarcsmn/taquilab-touch}"
[[ "$task_repo" == cesarcsmn/taquilab-touch ]] || { echo 'Publicação limitada ao repositório existente.' >&2; exit 1; }
[[ "$(git branch --show-current)" == main ]] || { echo 'Publique a partir da branch main.' >&2; exit 1; }
[[ "$(git remote get-url origin)" == "https://github.com/$task_repo.git" ]] || { echo 'Origin inesperado. Nenhum remoto foi alterado.' >&2; exit 1; }
gh auth status >/dev/null
gh repo view "$task_repo" --json nameWithOwner >/dev/null
task_tmp="$(mktemp -d)"
trap 'rm -rf -- "$task_tmp"' EXIT
gh api "repos/$task_repo/pages" > "$task_tmp/pages.json"
python3 - "$task_tmp/pages.json" <<'PY'
import json,sys
pages=json.load(open(sys.argv[1]))
assert pages.get('build_type')=='workflow', 'A configuração atual de Pages difere do workflow existente. Confira antes de publicar.'
assert pages['html_url'].rstrip('/')=='https://cesarcsmn.github.io/taquilab-touch', 'Endereço público inesperado.'
PY

task_python=python3
if [[ -x .venv/bin/python ]]; then task_python=.venv/bin/python; fi
"$task_python" scripts/validate.py
"$task_python" -m unittest discover -s tests -v
"$task_python" scripts/build.py
task_version="$("$task_python" -c 'import json; print(json.load(open("public/manifest.webmanifest"))["version"])')"
git fetch --no-tags origin main
git merge-base --is-ancestor origin/main HEAD || { echo 'O remoto contém commits que precisam ser integrados. Nenhum histórico foi sobrescrito.' >&2; exit 1; }
git rev-parse --verify refs/tags/backup-pre-v0.7 >/dev/null
git add -- .gitignore .github public scripts tests requirements-test.txt README.md CHANGELOG.md VALIDACAO.md
if ! git diff --cached --quiet; then git commit -m "TaquiLab Touch v0.7 - Vetorização assistida"; fi
task_sha="$(git rev-parse HEAD)"
git push --atomic origin main refs/tags/backup-pre-v0.7

task_run=''
for attempt in {1..10}; do
  task_run="$(gh api --method GET "repos/$task_repo/actions/runs" -f head_sha="$task_sha" -f event=push --jq '.workflow_runs | map(select(.path == ".github/workflows/deploy.yml"))[0].id // empty')"
  [[ -n "$task_run" ]] && break
  sleep 3
done
if [[ -z "$task_run" ]]; then
  gh workflow run deploy.yml --repo "$task_repo" --ref main
  for attempt in {1..20}; do
    task_run="$(gh run list --repo "$task_repo" --workflow deploy.yml --branch main --event workflow_dispatch --json databaseId,headSha --jq "map(select(.headSha == \"$task_sha\"))[0].databaseId // empty")"
    [[ -n "$task_run" ]] && break
    sleep 3
  done
fi
[[ -n "$task_run" ]] || { echo 'Implantação enviada, mas o identificador ainda não foi localizado.' >&2; exit 1; }
gh run watch "$task_run" --repo "$task_repo" --exit-status
task_url="$(gh api "repos/$task_repo/pages" --jq .html_url)"
task_url="${task_url%/}/"
curl --fail --silent --show-error --retry 8 --retry-delay 5 "$task_url" -o "$task_tmp/index.html"
curl --fail --silent --show-error "${task_url}manifest.webmanifest" -o "$task_tmp/manifest.json"
"$task_python" - "$task_tmp/index.html" "$task_tmp/manifest.json" "$task_version" <<'PY'
import json,sys
assert f'TaquiLab Touch {sys.argv[3]}' in open(sys.argv[1]).read(), 'A página publicada não está na versão esperada.'
assert json.load(open(sys.argv[2]))['version']==sys.argv[3]
PY
for asset in app.js assist.js suggest.js storage.js pwa.js library.js sw.js styles.css icon-192.png icon-512.png; do
  curl --fail --silent --show-error "${task_url}$asset" -o /dev/null
done
"$task_python" scripts/smoke.py "$task_url" "$task_version"
echo "Aplicativo: $task_url"
echo "Commit: $task_sha"
echo "Actions: https://github.com/$task_repo/actions/runs/$task_run"
