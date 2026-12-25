# Validação da versão 0.7 — Vetorização Assistida

Atualização integrada ao repositório existente `cesarcsmn/taquilab-touch`, branch `main`, preservando o endereço https://cesarcsmn.github.io/taquilab-touch/. A consulta ao GitHub confirmou Pages com `build_type=workflow`, origem `main` / `/`, HTTPS e visibilidade pública existentes. Antes da atualização, a URL servia 0.6.2 e o remoto apontava para `aae29b1`.

## Preparação e privacidade

- Checkout inicial sem alterações locais. Nenhum stash, reset ou limpeza foi necessário.
- Backup Git completo e cópia dos arquivos anteriores salvos privadamente fora do repositório.
- Tag de retorno: `backup-pre-v0.7`, no commit `aae29b1`, versão 0.6.2.
- O pacote recebido foi extraído e analisado antes da integração. Seus 771 recortes são idênticos aos anteriores.
- Mantida a base 0.6.2 para conservar recursos ausentes no editor do ZIP: variações contextuais, gravação verificada, cópias de segurança e atualização segura.
- O pacote público é produzido exclusivamente pela lista permitida de arquivos. Não contém backups, projetos pessoais ou seed. Os dados privados usados nos testes permanecem fora do repositório e do artefato de Pages.
- O script de publicação exige o repositório e a configuração existentes. Não cria repositórios, altera visibilidade ou reconfigura Pages.

## Testes e verificações

A suíte contém 25 testes: 6 estáticos, 8 JavaScript, 3 fluxos gerais de navegador, 4 de referências/atualização e 4 de assistência/migração. Os testes privados opcionais usam arquivos externos; o CI usa dados sintéticos.

| Grupo | Verificações |
| --- | --- |
| Estáticos | Sintaxe de todos os JavaScripts, arquivos, manifesto, ícones, caminhos, cache, privacidade e sugestões das 771 referências |
| Biblioteca | 771 entradas, IDs, vetores legados e imagens idênticos byte a byte à versão anterior; tabelas com 169/169/169/132/132 referências |
| Identidade PWA | `id`, `start_url`, `scope`, `short_name` e ícones iguais aos anteriores |
| Funções do editor | Pressão, pontos brutos, suavização, zoom, coordenadas, interrupções de toque, gravação, bloqueio de navegação em caso de falha e recuperação |
| Assistência | Prévia sem persistência, seleção de trechos, espessura, aceitação, bloqueio em desenhos existentes, desfazer/refazer, contador, filtro e próxima pendência |
| Suavizar último traço | Ação explícita, preservação dos pontos brutos, pressão e campos adicionais, desfazer e refazer |
| Chromium desktop e Android | Importação de backup sintético identificado como 0.6.2, 389 projetos, desenho, borracha, guias, exportação/reimportação JSON, reabertura do perfil, offline e atualização |
| Safari/WebKit em perfil iPhone | Os mesmos fluxos gerais e os cenários de assistência/migração, com controles de toque e layout móvel |
| Referências originais | Comparação pixel a pixel de 1.542 bitmaps por motor (771 recortes com e sem remoção de bordas), composições e transformações contra o renderizador original do APK 0.4, em Chromium e WebKit |
| Atualização anterior | Atualização real desde 0.6.1 e desde a tag anterior 0.6.2, mantendo 390 registros, propriedades desconhecidas, orientação e edição pendente |
| Migração real | IndexedDB e localStorage, colisões de IDs, conteúdo e origens preservados, recibos idempotentes e nova abertura após editar projetos recuperados |
| Falha de migração | Exceção durante escrita aborta a transação; snapshot e origem permanecem intactos; nova tentativa recupera os dados |
| Exportações | Downloads de JSON completo, SVG, PNG sem referência e PNG com referência; comparação integral dos projetos no JSON |
| Cache | Offline, atualização segura, remoção dos caches antigos do próprio aplicativo e preservação de caches de outros aplicativos e escopos |
| Console e recursos | Cenários da assistência sem erros de console, exceções de página ou recursos HTTP ausentes |

A comparação de bitmaps passa as duas imagens por superfícies de leitura idênticas e mantém igualdade exata dos pixels renderizados. Isso evita comparar o buffer já usado na tela com um buffer recém-criado, cujos valores de transparência podem ser arredondados de forma diferente pelo WebKit; a conversão de alpha é documentada em [MDN: putImageData](https://developer.mozilla.org/en-US/docs/Web/API/CanvasRenderingContext2D/putImageData#data_loss_due_to_browser_optimization). Não há tolerância para diferenças no resultado visual. A integridade dos 771 arquivos de referência continua conferida byte a byte.

As funções JavaScript também são exercitadas em JavaScriptCore com persistência simulada. Os testes de navegador usam IndexedDB, service worker, canvas e downloads reais em perfis temporários; não alteram o perfil pessoal do navegador.

O backup privado histórico de 389 projetos foi usado adicionalmente para conferir importação, preservação integral, exportação/reimportação e atualização real desde 0.6.2. Seu campo `version` original é 0.4; isso não impede o uso na 0.6.2 nem na 0.7, porque o schema permanece v1. A biblioteca, os registros e os hashes dos arquivos privados são conferidos sem enviar esses dados ao CI.

## Preservação dos dados

- Mantido `taquilab-touch-0.1`, versão 1, store `projects`. Projetos existentes não são normalizados, suavizados ou regravados ao abrir.
- Mantido `taquilab-touch-safety-v1`, versão 1, stores `snapshots` e `settings`.
- O banco isolado `taquilab-assist07` do ZIP, sozinho, não acessaria os desenhos anteriores. A integração mantém o banco principal e recupera os projetos desse banco, além dos prefixos `taquilab.touch.*` e `taquilab.assist07.*` do localStorage.
- Nenhum banco ou chave antiga é apagado ou sobrescrito. A origem é lida sem atualização de versão; a criação de uma origem ausente é abortada.
- Antes de copiar desenhos há snapshot verificado. Cada escrita aguarda a transação e confere o registro lido de volta. Exceções síncronas também abortam a transação explicitamente.
- IDs ausentes são copiados integralmente. IDs iguais com conteúdo diferente mantêm o projeto atual e uma cópia recuperada com ID novo em Meus taquigramas. O snapshot local guarda também os originais completos.
- Recibos em `settings` impedem repetição de uma origem inalterada, inclusive depois que o usuário edita a cópia recuperada.
- Backup completo inclui os projetos recuperados e eventual edição pendente, preservando schema v1, traços, pontos brutos e suavizados, pressão, coordenadas, orientação, notas e campos desconhecidos.
- Sugestões nunca substituem projetos existentes. O laranja é temporário até aceitar e não faz parte das exportações enquanto for prévia.

## Publicação e verificação

O workflow existente valida o artefato, executa a suíte com dados sintéticos, publica em Pages e abre a URL para conferir 0.7, referência original do PDF, ausência de projetos incorporados e reabertura offline. A publicação usa a mensagem de commit `TaquiLab Touch v0.7 - Vetorização assistida` e envia a tag de segurança junto com a branch, sem reescrever histórico remoto.

- Aplicativo: https://cesarcsmn.github.io/taquilab-touch/
- Repositório: https://github.com/cesarcsmn/taquilab-touch
- Execuções e resultado da implantação: https://github.com/cesarcsmn/taquilab-touch/actions

O relatório de entrega informa o commit implantado, a execução concluída e a verificação direta da URL publicada. O impedimento de rede e sockets da primeira tentativa foi resolvido antes da execução dos testes de navegador e da publicação.

## Atualizar no iPhone

Mantenha o mesmo ícone e endereço. Abra conectado, espere o aviso e toque em **Salvar e atualizar**. Feche outras janelas do TaquiLab se solicitado. Confirme 0.7 e a quantidade de desenhos; exporte um backup completo e confira a reabertura offline. Não desinstale nem limpe os dados do site.

## Retornar à versão anterior

Exporte o backup completo. Restaure o estado completo da tag `backup-pre-v0.7` em um novo commit, mantendo o histórico e a lista de arquivos públicos coerentes:

```sh
git restore --source=backup-pre-v0.7 --staged --worktree -- public scripts tests requirements-test.txt README.md CHANGELOG.md VALIDACAO.md
git commit -m "Retornar TaquiLab Touch à versão 0.6.2"
git push origin main
```

Acompanhe o workflow existente. A restauração inclui aplicativo, scripts e testes, não apenas `public/`. O service worker anterior tem outra versão de cache e pode ser recebido pelo mesmo processo de atualização. O banco e o schema dos desenhos permanecem compatíveis, inclusive para traços aceitos na 0.7. Nenhum banco deve ser apagado.

## Arquivos modificados

- Aplicativo: `public/app.js`, `public/assist.js` (novo), `public/suggest.js` (novo), `public/index.html`, `public/manifest.webmanifest`, `public/storage.js`, `public/styles.css`, `public/sw.js`, `public/version.js`.
- Ferramentas: `scripts/publicar.sh`, `scripts/validate.py`, `scripts/version.py`.
- Testes: `tests/test_assist.py` (novo), `tests/test_browser.py`, `tests/test_javascript.py`, `tests/test_reference.py`, `tests/test_static.py`.
- Documentação: `README.md`, `CHANGELOG.md`, `VALIDACAO.md`.

`public/library.js`, os ícones, `public/pwa.js` e o workflow de implantação permanecem idênticos à versão anterior.

A compatibilidade móvel foi conferida por automação em perfis iPhone/WebKit e Android/Chromium. Isso não substitui a instalação em aparelhos físicos nem o teste de pressão de canetas reais.
