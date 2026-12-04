# Validação da versão 0.6.1

## Dados preservados

- O ZIP original foi preservado privadamente. O JSON separado solicitado não foi encontrado; o backup incorporado ao ZIP foi recuperado sem alterações.
- Backup recuperado: 389 projetos e 389 IDs distintos. Biblioteca: 771 referências, distribuídas em 169/169/169/132/132 nas páginas 49/62/79/92/93.
- SHA-256 do ZIP, do JSON e de cada projeto registrados antes das alterações e conferidos novamente. A biblioteca pública é integralmente igual à original.
- Nenhum desenho pessoal, backup ou credencial integra o repositório, o pacote público ou o artefato de Pages.

## Testes locais aprovados

Doze testes foram aprovados: cinco estáticos, quatro de funções JavaScript e três cenários completos de navegador. Os testes com dados pessoais usam somente cópias e perfis temporários, fora do repositório. O perfil real do usuário não foi alterado.

| Ambiente | Resultado |
| --- | --- |
| Desktop / Chromium | Aprovado |
| Android emulado / Chromium | Aprovado |
| iPhone emulado / WebKit | Aprovado |
| Funções do editor / JavaScriptCore | 4 testes aprovados |
| Estrutura, privacidade e comparação dos originais | 5 testes aprovados |

Os três cenários de navegador verificaram:

1. Primeira abertura sem projetos pessoais incorporados.
2. Importação local do backup e comparação integral dos 389 projetos com a origem.
3. Abertura de FE/VE → EI e navegação para FE/VE → XE/JE, sem criar um registro apenas ao abrir a referência.
4. Proporção do canvas, orientação vertical/horizontal, coordenadas com zoom e modo ampliado.
5. Traço com pontos brutos, borracha com conferência dos pixels apagados, máscara SVG, desfazer e refazer.
6. Bloqueio de navegação e atualização durante uma falha simulada de gravação; recuperação posterior sem manter o erro antigo.
7. Rejeição de importação inválida sem alterações parciais.
8. Exportação e reimportação sem perda de campos.
9. Encerramento e reabertura do perfil, com os dados no IndexedDB.
10. Reabertura offline pelo Service Worker.
11. Instalação de uma versão de teste no servidor temporário, aviso de atualização, gravação verificada, recarga e restauração do projeto aberto, mantendo todos os registros.

Sintaxe JavaScript validada em Node.js; scripts Python compilados e script shell verificado. Ferramentas locais: Node.js 22.23.5, Python 3.12 e Playwright 1.65.3, com Chromium e WebKit instalados pelo Playwright.

## Publicação e verificação

O workflow `.github/workflows/deploy.yml` usa a imagem oficial Playwright Python 1.65.3 com navegadores e dependências já instalados, valida código, executa a suíte com dados sintéticos, prepara somente os arquivos públicos e implanta no GitHub Pages. Depois da implantação, abre a URL em Chromium, confirma a versão e testa a reabertura offline em um perfil limpo.

- Repositório: https://github.com/cesarcsmn/taquilab-touch
- Aplicativo: https://cesarcsmn.github.io/taquilab-touch/
- Execuções e resultado efetivo da implantação: https://github.com/cesarcsmn/taquilab-touch/actions

A entrega final deve confirmar o resultado de Actions e a abertura real da URL; os links acima identificam o destino e não substituem essa conferência.

## Limitações

- Emulação não substitui instalação e uso em um iPhone ou Android físico. Esses testes, assim como a pressão de canetas ativas reais, dependem dos aparelhos.
- O navegador pode negar persistência ou impor quota. As cópias de segurança locais compartilham a quota do navegador; mantenha um JSON externo.
- Um encerramento abrupto durante um gesto ainda não concluído não permite garantir sua gravação. Gestos concluídos são enviados imediatamente à persistência.
- A cópia do fallback localStorage é conservadora, sem apagar os dados antigos; o ambiente real de uma instalação antiga deve ser preservado ao diagnosticar qualquer falha específica.

O bloqueio de rede observado na etapa inicial foi resolvido na retomada. As limitações anteriores de ausência de Playwright e de servidor local não se aplicam aos resultados de navegador registrados acima.
