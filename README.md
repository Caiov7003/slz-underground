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
| `C` | Câmera: terceira pessoa / dentro do carro |
| `E` | Entrar na Garage SLZ (perto do portal) |
| `T` | Alternar chuva / noite limpa |
| `M` | Mapa de São Luís com GPS (clique para definir o destino) |
| `R` | Trocar estação de rádio |
| `+` / `-` | Volume da rádio |
| `N` | Mudo |
| `F11` | Tela cheia |

## O que tem

- Carro **Guará 1.0** (desenho próprio), com cores de pintura e neon
- **Escada no Teto (Modo Turbo)**: um pouco mais de velocidade e nitro
- Mapa inspirado na geografia de São Luís: Av. Litorânea, Av. dos Holandeses,
  Av. Colares Moreira, Ponte José Sarney, Ponte Bandeira Tribuzi e Centro Histórico.
  As coordenadas são aproximadas e simplificadas, em escala reduzida.
- **GPS**: mapa completo (`M`), rota mais curta pelas vias, linha neon no minimapa,
  setas na pista e pilar de luz no destino
- **Som** sintetizado (Web Audio): motor com marchas, nitro, drift e batidas, tudo offline
- **Rádio**: duas estações offline (synthwave e hip-hop, geradas na hora) e estações brasileiras
  online, com volta automática para a offline se faltar internet ou o stream falhar
- **Clima**: a noite alterna sozinha entre céu limpo e chuva (ou force no menu de pausa / tecla `T`).
  Na chuva o asfalto fica molhado e reflexivo, a aderência cai e o som de chuva é sintetizado
  (mais abafado na câmera interna). Perto da orla, o som das ondas sobe conforme a distância da costa.
- **Motos** no trânsito, junto com hatch, sedã, caminhonete e ônibus (todos com colisão)
- **Acabamento dos carros**: materiais PBR, fachos de farol no asfalto, lanternas de freio que
  acendem mais forte, brilho do escapamento no nitro e sombras de contato
- **Câmera interna (`C`)**: painel com velocímetro e conta-giros, volante que gira com as mãos do piloto,
  retrovisor, colunas, limpador e gotas no para-brisa
- **Garage SLZ**: oficina na Rua da Oficina (sai da Av. Colares Moreira), com portal luminoso e ícone no
  minimapa, no mapa e na lista do GPS. Motor nível 1-3, pneus Rua/Esportivo/Drift, aerofólios,
  escada no teto, lataria metálica ou fosca e neon. Fica salvo no `localStorage`.
- Trânsito com colisão e minimapa

### Rádios online
Dial: Rádio Nacional FM e MEC FM (EBC), Cultura FM (SP), Inconfidência FM (MG) e streams abertos
de rock, pop, sertanejo e eletrônica. O jogo não embute links fixos: na hora de sintonizar,
procura o endereço direto (MP3/AAC, preferindo HTTPS) no diretório público Radio Browser.
Se uma emissora trocar de endereço ou você preferir o link oficial, cole-o em **Som e rádio**.
Use só links que a emissora permite tocar em outros apps.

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
- `js/audio.js`, `js/radio.js`: sons (motor, chuva, mar) e rádio
- `js/clima.js`, `js/efeitos.js`: chuva e asfalto molhado; sombras e fachos
- `js/interior.js`: cabine da câmera em primeira pessoa
- `js/tuning.js`: Garage SLZ (peças e efeitos)
- `js/gps.js`: rota e mapa completo
- `vendor/`: Three.js e fonte Orbitron (com licenças)
- `electron-main.js`, `package.json`: app para Windows
- `.github/workflows/build-windows.yml`: build automático


## Modelos 3D (.glb)

Os modelos ficam em `assets/models/` (carro, estrada, prédios, palmeira e poste) e são carregados offline pelo
`vendor/GLTFLoader.js`. São versões otimizadas (~4 MB no total); os originais pesados estão em `assets/fontes/`
(fora do pacote do `.exe`). Para regenerar: `node tools/otimizar-modelos.mjs` (precisa de `@gltf-transform/*`, `sharp`
e `meshoptimizer`). Postes, palmeiras, prédios e trechos de via são desenhados com `InstancedMesh` (`js/povoar.js`)
e o relevo (`js/relevo.js`) é aplicado no shader de vértices. Se um `.glb` falhar, o jogo usa a versão geométrica.
