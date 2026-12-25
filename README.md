# TaquiLab Touch 0.7 PWA — Vetorização Assistida

Editor de taquigramas de Scolástico para dedo, mouse e caneta. Mantém o editor da versão 0.6, com os recortes originais do PDF como guia azul, desenho e borracha, desfazer/refazer, guias, navegação, variações contextuais e exportação de SVG, PNG e JSON.

A biblioteca contém 771 referências: páginas 49, 62 e 79 com 169 células cada; páginas 92 e 93 com 132 cada. Os desenhos pessoais são importados e armazenados somente no dispositivo. O pacote público não contém projetos pessoais nem o backup de 389 projetos.

- Aplicativo: https://cesarcsmn.github.io/taquilab-touch/
- Repositório: https://github.com/cesarcsmn/taquilab-touch
- Resultados de implantação: https://github.com/cesarcsmn/taquilab-touch/actions


## Vetorização assistida 0.7

Selecione uma célula vazia e toque em **Sugerir traço**. O laranja é uma prévia temporária das linhas centrais do recorte do PDF; o azul continua sendo a imagem original. Marque os trechos desejados, ajuste a espessura e toque em **Aceitar seleção**. A aceitação acrescenta traços editáveis com pontos brutos, participa de Desfazer/Refazer e pode ser exportada em SVG, PNG e JSON. A prévia não entra no backup nem nas exportações até ser aceita. Confira laços, cruzamentos, ordem e sentido dos trechos. **Suavizar último traço** aplica o ajuste escolhido somente por ação explícita, preserva os pontos originais e permite desfazer/refazer. **PNG com referência** exporta a composição com a guia azul; **PNG sem referência** e SVG conservam somente o desenho.

A assistência fica bloqueada quando há qualquer ação anterior de caneta ou borracha, um vetor antigo visível, outra janela editando ou uma operação de gravação/importação em andamento. Nunca substitui um desenho existente. A espessura e a direção sugeridas são estimativas pré-calculadas; novos desenhos não treinam o modelo. `suggest.js` contém apenas as sugestões dos recortes e rótulos públicos das tabelas, sem projetos pessoais incorporados.

O contador mostra quantas das 771 referências têm ao menos um traço de caneta. Notas ou ajustes de guia sem desenho continuam pendentes de traçado; variações e cópias recuperadas não aumentam o total das referências. Borracha não reduz esse contador enquanto houver ações de caneta no histórico do projeto. O filtro **Pendentes de traçado** e **Próxima pendência** seguem esse critério. Os filtros e a navegação anteriores por registro salvo continuam disponíveis.

## Armazenamento e recuperação na 0.7

A versão integrada mantém `taquilab-touch-0.1` / `projects`, versão 1, e o auxiliar `taquilab-touch-safety-v1` / `snapshots` e `settings`. A atualização de 0.6.2 não move, converte nem regrava os projetos existentes. O pacote 0.7 recebido usava outro banco, `taquilab-assist07`, que sozinho não acessaria os desenhos anteriores.

Quando houver dados no banco `taquilab-assist07` / `projects` ou nas chaves `taquilab.touch.*` e `taquilab.assist07.*` do localStorage, a aplicação os recupera automaticamente para o banco mantido, depois de salvar e conferir uma cópia local. As origens não são apagadas nem alteradas. IDs ausentes são copiados integralmente; conteúdo igual não é duplicado. Um ID com conteúdo diferente conserva a edição atual e ganha uma cópia independente em **Meus taquigramas**, identificada como recuperada. Somente o ID da cópia muda; o original completo também fica na cópia de segurança local.

Recibos em `settings` registram a origem e o conteúdo copiado. Reabrir o aplicativo não duplica registros, inclusive depois de editar a cópia recuperada. Se a origem receber uma nova edição diferente, ela é preservada como outra cópia. As transações aguardam confirmação e verificam os dados gravados; falhas interrompem a recuperação sem apagar as origens. **Backup completo** inclui todos os projetos do banco mantido e as cópias recuperadas, além de eventual edição pendente em memória. Nenhum desses dados é enviado ao GitHub.

O manifesto conserva `id`, `start_url`, `scope`, ícones e nome curto da instalação anterior. O service worker 0.7 inclui os arquivos da assistência no cache offline, espera **Salvar e atualizar** e remove somente caches antigos deste aplicativo e escopo. O cache legado sem escopo de 0.6 só é removido se todas as suas entradas pertencerem ao endereço deste aplicativo.

## Referências originais do PDF

A versão 0.6.2 recupera a renderização do APK TaquiLab Touch 0.4. Usa os 771 WebP originais de `SC_CELLS[][8]`, sem vetorizá-los. A biblioteca é idêntica, byte a byte, ao `assets/data.js` recuperado.

- O papel é convertido em transparência, mantendo a tinta do recorte em azul.
- **Remover bordas do recorte** corresponde ao `guide.trim` original: retira a faixa periférica na máscara, sem cortar nem redimensionar a célula. Não seleciona um vetor.
- A guia mantém as dimensões originais da célula e a área lógica de desenho de 600 × 440. Posição, escala, rotação, espelhamento e opacidade seguem as funções originais.
- Novas referências usam o enquadramento de `initialGuide()` da versão 0.4. Os projetos já salvos mantêm integralmente os valores existentes; não há conversão de coordenadas nem recentralização automática.
- **Mover referência**, os giros de 90°/5°, os ajustes de tamanho e o espelhamento atuam na foto. **Centralizar guia** restaura somente posição e escala, como na versão 0.4.
- A referência fica separada dos traços editáveis. A borracha não apaga a guia, e ela não é incluída no SVG do desenho. O JSON preserva todos os parâmetros da guia.

O vetor antigo continua disponível no painel de consulta opcional para compatibilidade com projetos existentes. Ele permanece oculto em novos projetos e não substitui a imagem do PDF. A atualização não altera `baseHidden` ou outros campos de projetos já armazenados.

## Estrutura

| Caminho | Conteúdo |
| --- | --- |
| `public/index.html` e `styles.css` | Interface existente e ajustes de tela |
| `public/assist.js` e `suggest.js` | Prévia, seleção de trechos, aceitação e sugestões das referências |
| `public/app.js` | Editor, traços, guias, navegação e importação/exportação |
| `public/library.js` | As 771 referências originais, sem desenhos pessoais |
| `public/storage.js` | Persistência, verificação e cópias de segurança locais |
| `public/pwa.js` e `sw.js` | Instalação, cache offline e atualização segura |
| `public/manifest.webmanifest` e ícones | Metadados de instalação |
| `scripts/validate.py` e `build.py` | Validação e pacote público com lista de arquivos permitidos |
| `scripts/publicar.sh` | Publicação pelo Git e GitHub CLI |
| `tests/` | Validação estática, funções JavaScript e testes com Playwright |
| `.github/workflows/deploy.yml` | Validação, implantação e conferência da URL publicada |

## Executar localmente

Requer Python 3. A aplicação não usa CDN, compilação ou bibliotecas externas em produção.

```bash
cd /caminho/taquilab-touch
python3 -m http.server 8767 --bind 127.0.0.1 --directory public
```

Abra `http://localhost:8767/`. Use sempre o mesmo endereço para reencontrar os dados: `localhost`, `127.0.0.1`, portas e domínios diferentes representam origens diferentes. O IndexedDB é isolado por origem. Não use um arquivo `file://` para validar instalação ou modo offline.

Para servir no celular, use a URL HTTPS publicada. O servidor acima aceita apenas conexões do próprio computador.

## Instalar no iPhone

1. Abra a URL HTTPS do aplicativo no Safari.
2. Aguarde a indicação “Recursos disponíveis offline”.
3. Toque em Compartilhar → Adicionar à Tela de Início e confirme.
4. Abra o aplicativo pelo ícone e importe seu backup nessa instalação.
5. Confira a quantidade de projetos e teste a reabertura em modo avião.

O armazenamento do Safari e o de uma instalação na Tela de Início podem variar conforme a versão do iOS. Confira os dados na instalação que será usada e mantenha o JSON externo antes de mudar de modo, origem ou aparelho.

## Instalar no Android e computador

No Android, abra a URL no Chrome, espere o cache e use o menu → Instalar aplicativo ou Adicionar à tela inicial. No computador, use a opção de instalação do Chrome/Edge quando disponível. Importe o backup localmente e confira os dados antes de continuar o redesenho.

## Importar e exportar

1. Guarde uma cópia do JSON fora do repositório e fora do navegador.
2. No aplicativo, escolha **Importar JSON** e selecione o arquivo local.
3. Confira a quantidade apresentada. A importação é validada antes de qualquer alteração e cria uma cópia de segurança no aparelho.
4. Se houver IDs existentes, a segunda confirmação oferece duas opções: **OK** substitui os registros pelo arquivo; **Cancelar** mantém as edições atuais e importa apenas os ausentes.
5. Confira o total na biblioteca, abra o desenho desejado e use **Próxima** ou **Próxima sem registro**.

O backup fornecido para esta preparação possui 389 projetos. A importação conserva IDs, metadados, anotações, pontos brutos e suavizados, pressão, espessura, transformações, guias e datas originais. Não há suavização automática de traços importados. Abrir uma célula sem editá-la não cria um registro salvo.

Use **Backup completo** para exportar todos os projetos. **JSON deste gesto** exporta o projeto aberto. SVG e PNG servem para visualizar/compartilhar; o JSON mantém os recursos necessários para continuar editando. A interface pode usar a folha de compartilhamento do aparelho; confira se o arquivo foi efetivamente salvo.

## Persistência e recuperação

O banco de projetos continua sendo `taquilab-touch-0.1`, versão 1, store `projects`. Não há migração destrutiva. O banco auxiliar `taquilab-touch-safety-v1` mantém configurações e cópias anteriores a importações e atualizações. Nenhum dado de Notas ou Finanças é lido ou alterado.

Cada gravação aguarda a conclusão da transação e confere o conteúdo lido de volta. Se houver erro, a edição permanece na memória; a navegação e a atualização são interrompidas até a gravação funcionar. Use **Backup completo** para resgatar também a edição pendente. Não feche o aplicativo durante esse erro.

Para recuperar:

1. Se o aplicativo abre, exporte o estado atual antes de qualquer restauração.
2. Use **Recuperar cópia de segurança** para baixar a cópia local mais recente anterior a uma operação crítica.
3. Importe o JSON recuperado. Substitua IDs existentes somente quando desejar restaurar os valores daquele arquivo.
4. Se a cópia local não estiver disponível, importe um backup externo preservado.
5. Se o navegador não consegue abrir o IndexedDB, mantenha o perfil e o armazenamento intactos para diagnóstico. Não limpe os dados do site, não desinstale para tentar corrigir e não remova bancos manualmente.

As cópias locais compartilham os limites de armazenamento do navegador. Elas não substituem um JSON externo. O botão **Proteger armazenamento** solicita persistência quando a API é suportada; o navegador decide se concede. Não há sincronização automática entre dispositivos.

Dados do antigo fallback localStorage são copiados somente quando ausentes no IndexedDB, depois de uma cópia de segurança verificada. A origem antiga permanece intacta. Arquivos inválidos ou falhas de armazenamento interrompem a cópia.

## Atualizar o aplicativo instalado

O aplicativo verifica atualizações ao voltar para a tela, recuperar a conexão e periodicamente. Quando uma nova versão termina de entrar no cache, apresenta **Salvar e atualizar**.

1. Termine o gesto e toque em **Salvar e atualizar**.
2. O editor conclui e verifica a gravação, cria uma cópia de segurança e registra o projeto aberto.
3. Feche outras janelas do TaquiLab se o aviso solicitar; depois tente novamente.
4. O Service Worker ativa a versão nova e a interface recarrega no projeto anterior.

O Service Worker não abre nem remove IndexedDB. Limpa somente caches antigos que pertencem ao mesmo aplicativo e escopo. O pacote não possui um backup inicial capaz de sobrescrever edições futuras. O código é servido pelo cache da versão ativa para evitar misturar arquivos de versões diferentes.

## Testes

Validação sem dependências externas:

```bash
python3 scripts/validate.py
python3 -m unittest discover -s tests -p test_static.py -v
python3 -m unittest discover -s tests -p test_javascript.py -v
```

A sintaxe JavaScript usa Node.js, se disponível, ou JavaScriptCore/WebKit. Os testes de funções com JavaScriptCore usam persistência simulada e não substituem testes reais de IndexedDB, Service Worker ou Safari.

Para testar os fluxos completos:

```bash
python3 -m venv .venv
.venv/bin/pip install -r requirements-test.txt
.venv/bin/python -m playwright install --with-deps chromium webkit
.venv/bin/python -m unittest discover -s tests -v
```

Os testes criam servidor e perfis temporários. Por padrão usam 389 projetos sintéticos; nunca utilizam o perfil real do navegador. Para conferir seu backup privado, defina `TAQUILAB_TEST_BACKUP` com o caminho externo do JSON. `TAQUILAB_ORIGINAL_HTML` permite comparar o backup e a biblioteca com o HTML original. Os dados privados não são copiados para o projeto nem enviados ao CI.

A regressão das referências compara 1.542 bitmaps (771 células, com/sem remoção de bordas), composições e transformações com o código original do APK, em Chromium e WebKit. Testes adicionais atualizam as versões 0.6.1 e 0.6.2 para a atual, preservando registros, campos desconhecidos, ajustes e uma edição pendente. Os cenários da assistência verificam também migração, colisões e repetição após editar os registros recuperados.

Os cenários cobrem desktop/Chromium, iPhone/WebKit e Android/Chromium; importação, conferência integral, abertura de FE/VE → EI, próxima célula, coordenadas e orientação, traço, borracha, histórico, falha de gravação, reabertura do perfil, exportação/reimportação, offline e atualização em uma cópia temporária do site.

## Publicar no GitHub Pages

Requer Git, GitHub CLI autenticado e os testes completos aprovados. Autentique com `gh auth login` somente se necessário; não coloque tokens em arquivos do projeto.

```bash
./scripts/publicar.sh
```

Sem argumento, usa `CONTA_AUTENTICADA/taquilab-touch`. Para reutilizar outro repositório adequado, passe `OWNER/REPO` como único argumento. Se houver histórico remoto não integrado, o script para sem forçar push ou substituir commits.

O script valida os arquivos, executa os testes, cria o ZIP público, prepara o commit, confirma o repositório e a configuração existentes, envia `main` e a tag de segurança, acompanha Actions e abre a URL publicada em navegador. Não cria repositórios, altera visibilidade, modifica a configuração de Pages ou cria releases. A lista permitida de arquivos de produção impede incluir backups no artefato.

O workflow também executa ao enviar commits para `main` e aceita execução manual. Os testes e a conferência final usam a imagem oficial Playwright Python 1.65.3 com navegadores e bibliotecas já instalados, sem depender da instalação de pacotes Ubuntu a cada publicação. Tem permissões de escrita em Pages e emissão de identidade apenas no job de implantação; o código é lido com `contents: read`. Depois de implantar, abre a URL e testa a reabertura offline em um perfil limpo.

## Futuras versões

1. Exporte um backup do aplicativo em uso e guarde-o privadamente.
2. Edite o código preservando o nome e a estrutura do banco existente.
3. Execute `python3 scripts/version.py 0.6.3` com o novo número.
4. Registre a mudança no CHANGELOG e atualize o README e a validação. Use um número novo sempre que alterar os arquivos distribuídos.
5. Execute os testes completos e `./scripts/publicar.sh`.
6. Confira Actions, a URL e a versão. Na instalação existente, use o aviso **Salvar e atualizar**.

Não altere domínio ou caminho de uma instalação existente sem exportar e importar o backup no novo endereço. Não publique o ZIP original da versão 0.6: ele contém desenhos pessoais incorporados.

## Limitações conhecidas

- A situação efetivamente validada nesta entrega está em `VALIDACAO.md`. Preparar testes ou workflow não significa que eles já foram executados no navegador ou no GitHub.
- Emulação de iPhone/WebKit não substitui instalação e teste em um iPhone físico. O mesmo vale para Android e canetas ativas reais.
- O navegador pode negar persistência, impor quota ou remover dados em determinadas situações. Mantenha backups externos, especialmente antes de trocar aparelho ou limpar armazenamento.
- Não é possível garantir a gravação de um gesto ainda em andamento se o sistema encerrar abruptamente o processo. Gestos concluídos são enviados imediatamente para persistência, e o editor tenta concluir a gravação ao ir para segundo plano.
- Em navegadores com Web Locks, uma segunda janela abre sem edição para evitar gravações concorrentes. Em versões antigas sem essa API, use uma única janela por vez.
- Alterações futuras de esquema devem manter cópia verificada e migração explícita. Esta versão mantém o formato `taquilab.touch.project.v1`.

## Retornar à versão anterior à 0.7

Exporte o **Backup completo** antes de qualquer retorno. A tag `backup-pre-v0.7` aponta para o commit `aae29b1`, versão 0.6.2 anterior a esta atualização. Para reverter mantendo o histórico, restaure a versão completa da tag em um novo commit na branch `main` e acompanhe o workflow existente. Restaure em conjunto aplicativo, scripts, lista de arquivos públicos e testes; restaurar somente `public/` deixaria a validação da 0.7 incompatível com os arquivos antigos. Consulte os comandos em `VALIDACAO.md`. A versão anterior entende o mesmo banco e os mesmos projetos, inclusive os traços aceitos, porque o schema JSON permanece v1. Não remova bancos, não limpe dados do site e não reinstale o aplicativo para atualizar ou retornar.

O script `scripts/publicar.sh` valida os testes, usa somente `cesarcsmn/taquilab-touch`, confirma a configuração existente do Pages, envia a tag de segurança e a branch, acompanha a implantação e abre a URL publicada. Ele não cria repositórios nem altera a visibilidade ou a configuração do Pages.
