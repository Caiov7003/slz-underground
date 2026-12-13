# SLZ Underground — regras do projeto

Jogo de corrida 3D noturno em São Luís–MA (Three.js, Electron, GitHub Pages). Somente PC/Windows, teclado, 100% offline no `.exe`.

## Regra permanente: versão e release a cada mudança

Acordado com o usuário: toda vez que mexer em algo (mesmo um ajuste pequeno) na `main`, lançar uma release nova, sem precisar pedir. Só deixa de lançar se o usuário disser explicitamente, naquele pedido, para não lançar. Passos:

1. Incrementar a versão em `package.json` (e `package-lock.json`, se existir): patch para correções, minor para novidades, major para mudanças grandes.
2. Reescrever `RELEASE_NOTES.md` com um resumo curto, em português, do que mudou nesta versão (o workflow usa esse arquivo como texto da release). Fazer commit e push na `main`. O GitHub Actions (`.github/workflows/build-windows.yml`) gera o instalador e o portátil e **publica a release automaticamente** (`build-<número da execução>`, com a versão no título). Não criar tags `build-N` na mão: o número vem da execução do workflow e uma tag manual colidiria com ele.
3. Esperar o workflow terminar e conferir os arquivos da release (`gh api repos/Caiov7003/slz-underground/releases`).
4. Relatar o resultado em português, dizendo com honestidade o que não foi possível testar (FPS real, Windows real, sons, streams de rádio).

## Convenções

- Responder e comentar o código em português.
- Terminar commits com `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>` e a linha `Claude-Session` da sessão.
- Modelos `.glb`: os originais pesados ficam em `assets/fontes/` (fora do pacote); o jogo usa as versões otimizadas de `assets/models/` (gerar com `tools/otimizar-modelos.mjs`). Tudo precisa funcionar sem internet (sem CDN).
- Meta de desempenho: ~60 FPS e ~100 draw calls; sem alocações dentro do laço de renderização; sem luzes dinâmicas nos postes.
- Rádio: só streams que as emissoras permitem; não usar SomaFM.
