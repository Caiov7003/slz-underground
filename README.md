# slz-underground

Jogo de corrida noturna inspirado em NFS Underground 2 ambientado em São Luís - MA.

## Baixar para Windows

1. Abra a aba [Releases](../../releases/latest) e baixe:
   - `...-portatil.exe`: é só abrir, sem instalar; ou
   - `...-instalador.exe`: instala no computador.
2. O executável não tem assinatura digital, então o Windows SmartScreen pode avisar.
   Clique em **Mais informações → Executar assim mesmo**.

Cada push na `main` gera um novo build (aba **Actions** e **Releases**).

## Controles

| Tecla | Ação |
| --- | --- |
| `W` / `↑` | Acelerar |
| `S` / `↓` | Frear / ré |
| `A` `D` / `←` `→` | Virar |
| `Espaço` | Freio de mão / drift |
| `Shift` | Nitro |
| `P` / `Esc` | Pausar |
| `F11` | Tela cheia |

## O que tem

- Carro **Guará 1.0** (desenho próprio), com cores de pintura e neon
- **Escada no Teto (Modo Turbo)**: um pouco mais de velocidade e nitro
- Mapa inspirado na geografia de São Luís: Av. Litorânea, Av. dos Holandeses,
  Av. Colares Moreira, Ponte José Sarney, Ponte Bandeira Tribuzi e Centro Histórico.
  As coordenadas são aproximadas e simplificadas, em escala reduzida.
- Trânsito com colisão e minimapa

## Rodar sem o .exe

Abra o `index.html` no navegador. Tudo é local e funciona offline.

## Desenvolvimento

```
npm ci
npm start      # abre no Electron
npm run dist   # gera os .exe (no Windows)
```

## Arquivos

- `index.html`, `style.css`: página, menus e HUD
- `game.js`: menus, teclado, física, colisões, câmera (ajustes em `CONFIG`)
- `js/mapa.js`: geografia, ruas e cenário
- `js/carros.js`: carro do jogador, rastros e trânsito
- `js/hud.js`: velocímetro, nitro e minimapa
- `vendor/`: Three.js e fonte Orbitron (com licenças)
- `electron-main.js`, `package.json`: app para Windows
- `.github/workflows/build-windows.yml`: build automático
