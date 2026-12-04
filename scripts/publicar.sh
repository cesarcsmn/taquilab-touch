#!/usr/bin/env bash
set -euo pipefail
cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.."

for tool in git gh curl python3; do
  command -v "$tool" >/dev/null || { echo "Ferramenta necessária indisponível: $tool" >&2; exit 1; }
done
gh auth status >/dev/null
task_python=python3
if [[ -x .venv/bin/python ]]; then task_python=.venv/bin/python; fi
"$task_python" scripts/validate.py
"$task_python" -m unittest discover -s tests -v
"$task_python" scripts/build.py
task_version="$("$task_python" -c 'import json; print(json.load(open("public/manifest.webmanifest"))["version"])')"
task_login="$(gh api user --jq .login)"
task_repo="${1:-$task_login/taquilab-touch}"
if [[ ! "$task_repo" =~ ^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$ ]]; then
  echo 'Use OWNER/REPO como único argumento opcional.' >&2; exit 1
fi
task_owner="${task_repo%%/*}"
task_tmp="$(mktemp -d)"
trap 'rm -rf -- "$task_tmp"' EXIT

if [[ ! -d .git ]]; then git init -b main; fi
[[ "$(git branch --show-current)" == main ]] || { echo 'Publique a partir da branch main.' >&2; exit 1; }
git add -- .gitignore .github public scripts tests requirements-test.txt README.md CHANGELOG.md VALIDACAO.md
if ! git diff --cached --quiet; then git commit -m "Preparar TaquiLab Touch $task_version"; fi
task_sha="$(git rev-parse HEAD)"
if gh repo view "$task_repo" --json nameWithOwner > "$task_tmp/repo.json" 2> "$task_tmp/repo-error.txt"; then
  echo "Reutilizando $task_repo"
else
  # A successful authenticated list distinguishes an absent repo from a network failure.
  gh repo list "$task_owner" --limit 1000 --json nameWithOwner > "$task_tmp/repos.json"
  "$task_python" - "$task_tmp/repos.json" "$task_repo" <<'PY'
import json,sys
repos=json.load(open(sys.argv[1]))
if len(repos)>=1000 or any(r['nameWithOwner'].lower()==sys.argv[2].lower() for r in repos):
    raise SystemExit('Não foi possível confirmar que o repositório está ausente. Verifique o acesso no GitHub.')
PY
  [[ "$task_owner" == "$task_login" ]] || { echo 'Criação automática limitada à conta autenticada.' >&2; exit 1; }
  gh repo create "$task_repo" --public --description 'Editor PWA de taquigramas de Scolástico; desenhos e backups permanecem locais.'
fi

task_expected="https://github.com/$task_repo.git"
if task_remote="$(git remote get-url origin 2>/dev/null)"; then
  [[ "$task_remote" == "$task_expected" || "$task_remote" == "git@github.com:$task_repo.git" ]] || {
    echo 'O origin aponta para outro repositório. Nenhum remoto foi alterado.' >&2; exit 1;
  }
else
  git remote add origin "$task_expected"
fi
task_main="$(git ls-remote origin refs/heads/main)"
if [[ -n "$task_main" ]]; then
  git fetch origin main
  git merge-base --is-ancestor origin/main HEAD || {
    echo 'O remoto contém trabalho que precisa ser integrado. Push interrompido sem sobrescrever commits.' >&2; exit 1;
  }
fi
task_tag="$(git ls-remote origin "refs/tags/v$task_version" "refs/tags/v$task_version^{}" | awk 'END{print $1}')"
[[ -z "$task_tag" || "$task_tag" == "$task_sha" ]] || { echo 'Esta versão já está publicada em outro commit. Incremente a versão.' >&2; exit 1; }
git push -u origin main

if gh api "repos/$task_repo/pages" > "$task_tmp/pages.json" 2>/dev/null; then
  gh api --method PUT "repos/$task_repo/pages" -f build_type=workflow > /dev/null
else
  gh api --method POST "repos/$task_repo/pages" -f build_type=workflow > /dev/null
fi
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
[[ -n "$task_run" ]] || { echo 'Workflow enviado, mas o identificador ainda não foi localizado.' >&2; exit 1; }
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
for asset in app.js storage.js pwa.js library.js sw.js styles.css icon-192.png icon-512.png; do
  curl --fail --silent --show-error "${task_url}$asset" -o /dev/null
done
"$task_python" scripts/smoke.py "$task_url" "$task_version"
cat > "$task_tmp/release.md" <<EOF
TaquiLab Touch $task_version. Consulte CHANGELOG.md para as alterações.

Pacote público sem projetos ou backups pessoais. Importe seu JSON localmente no aplicativo.

Validação local e GitHub Actions aprovados. Página e recursos publicados verificados por HTTP.
Instalação em aparelhos físicos requer conferência no Safari/iOS e Chrome/Android.
EOF
if ! gh release view "v$task_version" --repo "$task_repo" > /dev/null 2>&1; then
  gh release create "v$task_version" "dist/TaquiLab-Touch-$task_version-PWA-publico.zip" dist/SHA256SUMS \
    --repo "$task_repo" --target "$task_sha" --title "TaquiLab Touch $task_version" --notes-file "$task_tmp/release.md"
fi
echo "Repositório: https://github.com/$task_repo"
echo "Aplicativo: $task_url"
echo "Actions: https://github.com/$task_repo/actions/runs/$task_run"
