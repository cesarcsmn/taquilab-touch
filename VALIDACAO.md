# Validação da versão 0.6.2

## Referências recuperadas do APK 0.4

O pacote `TaquiLab-Touch-0.4-assets-originais.zip`, fornecido pelo usuário, foi preservado e extraído privadamente para referência de implementação. Nenhum arquivo inteiro da aplicação atual foi substituído pelo APK antigo.

- Os 771 recortes WebP em `SC_CELLS[][8]` e todos os demais campos da biblioteca são idênticos aos de `assets/data.js` do APK. Os arquivos da biblioteca têm o mesmo SHA-256: `48b3f7d7f3718170aea34b47aefd028e3114d55eb4b808769feacfc54a381c82`.
- Recuperadas as operações de `initialGuide()`, `ghostImageForCell()`, `makeInkGuide()`, `drawGuide()` e `transformGuide()`.
- `guide.trim` voltou a controlar as bordas da imagem. Não seleciona uma referência vetorizada.
- O processamento mantém as dimensões naturais, transforma o papel em transparência e a tinta em azul, sem converter os recortes em vetores.
- Mantido o sistema de coordenadas de 600 × 440, com canvas interno 1200 × 880, centro 300/220 e os cálculos originais de escala, rotação, espelhamento e opacidade.

## Dezesseis testes locais aprovados

| Grupo | Resultado |
| --- | --- |
| Estrutura, cache, privacidade e comparação do backup | 5 testes aprovados |
| Funções do editor em JavaScriptCore, com persistência simulada | 5 testes aprovados |
| Fluxos completos desktop/Chromium, Android/Chromium e iPhone/WebKit | 3 testes aprovados |
| Referências 0.4 em Chromium e WebKit e atualização real desde 0.6.1 | 3 testes aprovados |

A comparação visual usa uma cópia das funções originais do APK como oráculo independente, em `tests/original_touch_04.js`. Em cada motor foram comparados:

1. Os 771 enquadramentos iniciais e as dimensões naturais de cada célula.
2. Todos os pixels de 1.542 bitmaps: cada recorte com e sem remoção de bordas.
3. Dez composições completas, incluindo rotação, espelhamento, transparência, opacidade e zoom.
4. Os nove comandos de transformação da referência e o movimento em coordenadas 600 × 440 com zoom, incluindo desfazer. Um teste adicional confirma que cancelar o toque ou perder a captura do ponteiro conserva a última posição válida da foto.

Os fluxos completos cobrem primeira abertura, 389 registros temporários, FE/VE → EI, próxima célula, desenho, borracha com conferência dos pixels, desfazer/refazer, falha de gravação e recuperação, importação inválida, exportação/reimportação, reabertura do perfil, offline e atualização.

## Preservação dos dados na atualização

Um teste iniciou a aplicação publicada na tag `v0.6.1`, em servidor e perfil temporários, importou uma cópia privada dos 389 projetos e criou um registro adicional com campos desconhecidos e sem guia, reproduzindo dados salvos pela versão 0.6.1.

Em seguida carregou o código atual no mesmo endereço, instalou o Service Worker novo e aplicou a atualização com uma edição pendente. Foram conferidos:

- Igualdade integral dos 390 registros esperados após atualizar, incluindo a edição pendente.
- Preservação de pontos, traços, datas, guias, transformações, identificadores e campos adicionais.
- Nenhuma criação automática de campos nos registros antigos.
- Cópia de segurança anterior à atualização persistida e projeto aberto restaurado.
- Referência do PDF disponível após a recarga.

O IndexedDB de projetos continua sendo `taquilab-touch-0.1`, versão 1, store `projects`. Não houve alteração no módulo de armazenamento nem migração de esquema. Os perfis reais do usuário e os arquivos originais não foram modificados. Hashes privados foram preservados antes da correção.

## Publicação

- Repositório: https://github.com/cesarcsmn/taquilab-touch
- Aplicativo, mantendo o endereço existente: https://cesarcsmn.github.io/taquilab-touch/
- Resultados de implantação: https://github.com/cesarcsmn/taquilab-touch/actions

O workflow usa a imagem oficial Playwright Python 1.65.3. Executa os testes com dados sintéticos, verifica o artefato público, publica em Pages e abre a URL para conferir versão, guia do PDF e reabertura offline. O histórico completo do Git permite testar a atualização desde a tag 0.6.1. Dados privados não são enviados ao CI.

A entrega deve confirmar a execução de Actions e o carregamento da URL. Os testes que exigem o backup privado ou uma biblioteca JavaScriptCore de sistema são executados localmente; sua ausência no CI não dispensa os cenários obrigatórios em Chromium e WebKit.

## Limitações

- Emulação não substitui instalação em aparelhos físicos nem a pressão de canetas reais.
- O navegador controla a concessão de armazenamento persistente e a quota. Mantenha um JSON externo.
- Não é possível garantir a gravação de um gesto ainda em andamento se o sistema encerrar abruptamente o processo.
- Projetos que tinham o vetor antigo explicitamente visível mantêm esse ajuste. Ele pode ser ocultado pelo controle de consulta opcional; a atualização não altera `baseHidden` automaticamente.
