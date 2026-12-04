# Histórico de versões

## 0.6.1 — preparação e correções

- Preservado o editor da versão 0.6 e suas 771 referências, sem reconstrução do aplicativo.
- Removido o backup pessoal incorporado do conteúdo público; importação local mantém os 389 projetos e seus campos originais.
- Mantido o banco de projetos existente. Gravações serializadas, confirmação da transação e conferência dos dados gravados.
- Cópias locais verificadas antes de importação, cópia do fallback antigo e atualização; erros bloqueiam operações dependentes da gravação.
- Recuperação após erro temporário de gravação libera importações e atualizações somente depois de uma nova gravação confirmada, sem manter promessas rejeitadas no estado do editor.
- Importação atômica com validação prévia e escolha explícita sobre IDs já existentes, sem recalcular traços importados.
- Corrigidos encerramento de ponteiro, último ponto do gesto, tratamento de captura perdida, eventos coalescidos e atualização imediata após traços.
- Proporção fixa 600:440, cálculo de coordenadas pelo canvas real, ajuste de modo ampliado, orientação e áreas seguras.
- Guias e suavização deixam de introduzir valores no projeto apenas por abri-lo; controles de guia participam do histórico.
- Cache de imagens vetoriais passa a distinguir espessuras de linha.
- Manifest, ícones separados para uso geral e maskable, Apple Touch Icon e recursos locais para uso offline.
- Atualização disponível por aviso; persistência e cópia anterior concluídas antes da ativação, com retorno ao projeto aberto.
- Workflow de validação e Pages, testes estáticos/JavaScript/Playwright, pacote público e script de publicação.
- README em português e procedimentos de recuperação e de futuras versões.

A execução dos testes e a publicação efetiva são registradas em `VALIDACAO.md`.

## 0.6 — original recebido

- PWA com editor e variações contextuais, referências de Scolástico e backup pessoal incorporado ao HTML.
- O pacote original foi preservado privadamente e não integra o repositório público.
