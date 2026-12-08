# slz-underground

Jogo de corrida noturna inspirado em NFS Underground 2 ambientado em São Luís - MA.

## Como jogar

Feito para **PC (Windows)**. Abra o `index.html` no navegador (precisa de internet para baixar o Three.js). Não há build.

| Tecla | Ação |
| --- | --- |
| `W` / `↑` | Acelerar |
| `S` / `↓` | Frear / ré |
| `A` `D` / `←` `→` | Virar |
| `Espaço` | Freio de mão / drift |
| `Shift` | Nitro |
| `P` / `Esc` | Pausar |
| `F11` | Tela cheia |

O mapa usa nomes de ruas e bairros de São Luís, com traçado fictício.

## Publicar no GitHub Pages

No repositório: **Settings → Pages → Build and deployment → Deploy from a branch**,
escolha `main` e a pasta `/ (root)` e salve.

## Arquivos

- `index.html`: página, menus e HUD
- `style.css`: visual
- `game.js`: menus, teclado, física, colisões, câmera (ajustes em `CONFIG`, no topo)
- `js/util.js`: funções compartilhadas
- `js/mapa.js`: ruas e cenário
- `js/carros.js`: carro do jogador, rastros e trânsito
- `js/hud.js`: velocímetro, nitro e minimapa

## Desempenho

- Cenário agrupado em blocos; só os próximos são desenhados
- Trânsito com pool fixo e `InstancedMesh`
- Duas luzes na cena, sem sombras dinâmicas; neon, faróis e postes são brilho desenhado
- Resolução limitada a 1,5x e reduzida automaticamente se o FPS cair
