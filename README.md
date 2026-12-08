# slz-underground

Jogo de corrida noturna inspirado em NFS Underground 2 ambientado em São Luís - MA.

## Como jogar

Abra o `index.html` no navegador (precisa de internet para baixar o Three.js). Não há build.

| Tecla | Ação |
| --- | --- |
| `W` / `↑` | Acelerar |
| `S` / `↓` | Frear / ré |
| `A` `D` / `←` `→` | Virar |
| `Shift` | Nitro |
| `P` / `Esc` | Pausar |

## Publicar no GitHub Pages

No repositório: **Settings → Pages → Build and deployment → Deploy from a branch**,
escolha `main` e a pasta `/ (root)` e salve.

## Arquivos

- `index.html`: página, HUD e menu
- `style.css`: visual do painel
- `game.js`: cena, carro, física, câmera e controles (ajustes em `CONFIG`, no topo)
