/* =====================================================================
 * CARROS: o carro do jogador, os rastros das lanternas e o trânsito.
 * A frente de todos os carros aponta para -Z.
 * ===================================================================== */
(function () {
  'use strict';
  const SLZ = window.SLZ;
  if (!window.THREE) return;
  const { Lote, matriz, mapa } = SLZ;

  const caixa = new THREE.BoxGeometry(1, 1, 1);
  const bloco = (lote, l, a, p, x, y, z) => lote.juntar(caixa, matriz(x, y, z, 0, l, a, p));

  // Extruda um perfil lateral [comprimento, altura] na largura do carro.
  function perfil(pontos, largura) {
    const forma = new THREE.Shape();
    pontos.forEach(([x, y], i) => (i ? forma.lineTo(x, y) : forma.moveTo(x, y)));
    const geo = new THREE.ExtrudeGeometry(forma, {
      depth: largura, bevelEnabled: true,
      bevelThickness: 0.08, bevelSize: 0.06, bevelSegments: 2,
    });
    geo.translate(0, 0, -largura / 2);
    geo.rotateY(Math.PI / 2); // o "comprimento" passa a apontar para -Z
    return geo;
  }

  function halo(cor, tamanho, opacidade = 1) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({
      map: SLZ.texturaBrilho, color: cor, transparent: true, opacity: opacidade,
      blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    s.scale.set(tamanho, tamanho, 1);
    return s;
  }

  function planoNoChao(largura, comprimento, material, y, z = 0) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(largura, comprimento), material);
    m.rotation.x = -Math.PI / 2;
    m.position.set(0, y, z);
    return m;
  }

  /* ---------------------------------------------------------------
   * 1. CARRO DO JOGADOR: "Guará 1.0", hatch popular de desenho próprio
   * Peças agrupadas por material; detalhes são texturas feitas em Canvas.
   * ------------------------------------------------------------- */
  const PLACA = 'NHP-7391';

  function retanguloRedondo(c, x, y, l, a, r) {
    c.beginPath();
    c.moveTo(x + r, y);
    c.arcTo(x + l, y, x + l, y + a, r);
    c.arcTo(x + l, y + a, x, y + a, r);
    c.arcTo(x, y + a, x, y, r);
    c.arcTo(x, y, x + l, y, r);
    c.closePath();
  }

  const texturaPlaca = () => SLZ.textura(256, 84, (c, w, h) => {
    c.fillStyle = '#b9bcc2';
    c.fillRect(0, 0, w, h);
    c.strokeStyle = '#33353c';
    c.lineWidth = 5;
    c.strokeRect(4, 4, w - 8, h - 8);
    c.fillStyle = '#15161a';
    c.textAlign = 'center';
    c.font = 'bold 17px sans-serif';
    c.fillText('MA - SÃO LUÍS', w / 2, 25);
    c.font = 'bold 44px monospace';
    c.fillText(PLACA, w / 2, 69);
  });

  // Mancha fosca no centro do capô (pintura queimada de sol)
  const texturaDesgaste = () => SLZ.textura(128, 128, (c) => {
    for (const [x, y, r, a] of [[64, 66, 38, 0.5], [52, 52, 22, 0.4], [78, 80, 20, 0.35]]) {
      const g = c.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, `rgba(196,190,178,${a})`);
      g.addColorStop(1, 'rgba(196,190,178,0)');
      c.fillStyle = g;
      c.fillRect(0, 0, 128, 128);
    }
    for (let i = 0; i < 260; i++) {
      const ang = (i * 2.4) % (Math.PI * 2);
      const r = (i % 37);
      c.fillStyle = 'rgba(90,84,74,0.35)';
      c.fillRect(64 + Math.cos(ang) * r, 66 + Math.sin(ang) * r * 0.9, 2, 2);
    }
  });

  const texturaAdesivos = () => SLZ.textura(256, 96, (c) => {
    c.fillStyle = '#f2f2f2';
    retanguloRedondo(c, 6, 8, 120, 38, 8);
    c.fill();
    c.fillStyle = '#1a2a6c';
    c.font = 'bold 24px sans-serif';
    c.fillText('SÃO LUÍS', 12, 35);
    c.fillStyle = '#d6233b';
    c.beginPath();
    c.arc(170, 40, 30, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = '#ffffff';
    c.font = 'bold 20px sans-serif';
    c.fillText('1612', 148, 47);
    c.fillStyle = '#ffd23f';
    c.fillRect(6, 56, 120, 30);
    c.fillStyle = '#111111';
    c.font = 'bold 18px sans-serif';
    c.fillText('ILHA DO AMOR', 8, 77);
  });

  const texturaCalota = () => SLZ.textura(128, 128, (c) => {
    c.fillStyle = '#c4c8d4';
    c.beginPath();
    c.arc(64, 64, 62, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = '#23252d';
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2;
      c.beginPath();
      c.arc(64 + Math.cos(a) * 40, 64 + Math.sin(a) * 40, 11, 0, Math.PI * 2);
      c.fill();
    }
    c.beginPath();
    c.arc(64, 64, 13, 0, Math.PI * 2);
    c.fill();
  });

  // Plano com textura, virado para a frente (-Z) ou para trás (+Z)
  function decalque(textura, largura, altura, x, y, z, paraFrente, opcoes) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(largura, altura),
      new THREE.MeshBasicMaterial({ map: textura, transparent: true, ...opcoes }));
    m.position.set(x, y, z);
    if (paraFrente) m.rotation.y = Math.PI;
    return m;
  }

  function criarJogador(cena) {
    const carro = new THREE.Group();       // posição e direção
    const carroceria = new THREE.Group();  // inclina nas curvas
    carro.add(carroceria);

    const pintura = new THREE.MeshPhongMaterial({ color: 0xb4b9c4, emissive: 0x16161a, specular: 0x99aacc, shininess: 70 });
    const vidro = new THREE.MeshPhongMaterial({ color: 0x0a1020, specular: 0x88aaff, shininess: 120 });
    const preto = new THREE.MeshPhongMaterial({ color: 0x0c0c10, shininess: 12 });
    const fosco = new THREE.MeshLambertMaterial({ color: 0x3a3c44 });
    const aluminio = new THREE.MeshPhongMaterial({ color: 0xc9ced8, specular: 0xffffff, shininess: 60 });
    const farol = new THREE.MeshBasicMaterial({ color: 0xf4f9ff });
    const lanterna = new THREE.MeshBasicMaterial({ color: 0xff1838 });
    const ambar = new THREE.MeshBasicMaterial({ color: 0xa8681c });
    const tubo = new THREE.MeshBasicMaterial({ color: 0xa23bff });
    const materiais = { pintura, preto, fosco, farol, lanterna, ambar, tubo };
    const lotes = {};
    Object.keys(materiais).forEach((nome) => { lotes[nome] = new Lote(); });
    const identidade = new THREE.Matrix4();

    // Perfil lateral arredondado (valores positivos = frente)
    lotes.pintura.juntar(perfil([
      [-1.82, 0.36], [1.76, 0.36], [1.92, 0.52], [1.86, 0.74], [1.55, 0.86],
      [0.92, 0.98], [-1.72, 1.04], [-1.88, 0.86],
    ], 1.62), identidade);
    const cabine = new Lote();
    cabine.juntar(perfil([
      [-1.7, 1.02], [0.92, 0.97], [0.34, 1.44], [-0.1, 1.52], [-0.95, 1.5], [-1.4, 1.38],
    ], 1.46), identidade);

    // Teto e colunas
    bloco(lotes.pintura, 1.54, 0.07, 1.2, 0, 1.55, 0.5);
    for (const x of [-0.75, 0.75]) {
      bloco(lotes.pintura, 0.06, 0.52, 0.16, x, 1.28, 0.42);  // coluna central
      bloco(lotes.preto, 0.025, 0.6, 0.025, x * 1.115, 0.68, -0.58);  // vãos das 2 portas
      bloco(lotes.preto, 0.025, 0.6, 0.025, x * 1.115, 0.68, 0.55);
      bloco(lotes.preto, 0.05, 0.05, 0.2, x * 1.13, 0.86, 0.35);      // maçaneta
      bloco(lotes.preto, 0.2, 0.14, 0.12, x * 1.27, 1.08, -0.68);     // retrovisor
    }
    // Para-choques: faixa de cima fosca, parte de baixo na cor do carro
    for (const z of [-1.9, 1.88]) {
      bloco(lotes.fosco, 1.76, 0.16, 0.22, 0, 0.55, z);
      bloco(lotes.pintura, 1.72, 0.18, 0.2, 0, 0.38, z);
    }
    // Frente: grade, faróis e piscas
    bloco(lotes.preto, 0.62, 0.14, 0.04, 0, 0.72, -1.95);
    // Traseira: barra de lanternas
    for (const x of [-0.58, 0.58]) {
      bloco(lotes.farol, 0.3, 0.14, 0.06, x * 0.92, 0.73, -1.94);
      bloco(lotes.ambar, 0.12, 0.12, 0.06, x * 1.3, 0.73, -1.93);
      bloco(lotes.lanterna, 0.42, 0.11, 0.06, x, 0.84, 1.96);
      bloco(lotes.preto, 0.42, 0.04, 0.05, x, 0.755, 1.955);
    }
    for (const x of [-0.9, 0.9]) bloco(lotes.tubo, 0.05, 0.04, 1.9, x, 0.26, 0);
    bloco(lotes.preto, 0.1, 0.1, 0.18, 0.5, 0.28, 1.96); // escapamento

    Object.entries(lotes).forEach(([nome, l]) => carroceria.add(new THREE.Mesh(l.geometria(), materiais[nome])));
    carroceria.add(new THREE.Mesh(cabine.geometria(), vidro));

    // Emblema próprio, placas, adesivos e desgaste do capô
    const emblema = SLZ.textura(64, 64, (c) => {
      c.fillStyle = '#d9dce4';
      c.beginPath();
      c.arc(32, 32, 30, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = '#b3121f';
      c.beginPath();
      c.arc(32, 32, 23, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = '#ffffff';
      c.font = 'bold 30px sans-serif';
      c.textAlign = 'center';
      c.fillText('G', 32, 43);
    });
    const placa = texturaPlaca();
    carroceria.add(
      decalque(emblema, 0.14, 0.14, 0, 0.72, -1.975, true),
      decalque(placa, 0.56, 0.18, 0, 0.42, -2.012, true),
      decalque(placa, 0.56, 0.18, 0, 0.66, 1.962, false),
    );

    // Adesivos no canto inferior esquerdo do vidro traseiro (visto de trás)
    const adesivos = decalque(texturaAdesivos(), 0.52, 0.195, 0, 0, 0, false);
    // O vidro traseiro vai de (z=1.70, y=1.02) até (z=1.40, y=1.38)
    const inclinacao = Math.atan2(0.3, 0.36);
    adesivos.rotation.x = -inclinacao;
    adesivos.position.set(-0.38, 1.02 + 0.36 * 0.36, 1.70 - 0.3 * 0.36 + 0.1);
    carroceria.add(adesivos);

    const capo = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 0.62),
      new THREE.MeshLambertMaterial({ map: texturaDesgaste(), transparent: true, depthWrite: false }));
    capo.rotation.x = -Math.PI / 2 + Math.atan2(0.12, 0.63);
    capo.position.set(0, 0.995, -1.23);
    carroceria.add(capo);

    const halosLanterna = [];
    for (const x of [-0.56, 0.56]) {
      const frente = halo(0xbfe4ff, 0.8);
      frente.position.set(x * 0.92, 0.73, -2.05);
      const tras = halo(0xff1838, 1, 0.8);
      tras.position.set(x, 0.84, 2.05);
      halosLanterna.push(tras);
      carroceria.add(frente, tras);
    }

    // Escada de alumínio presa no rack (aparece no Modo Turbo)
    const escada = new THREE.Group();
    const rack = new Lote();
    for (const z of [0.05, 0.95]) {
      bloco(rack, 1.5, 0.05, 0.08, 0, 1.69, z);
      for (const x of [-0.68, 0.68]) bloco(rack, 0.07, 0.12, 0.08, x, 1.63, z);
    }
    const degraus = new Lote();
    for (const x of [-0.25, 0.25]) bloco(degraus, 0.06, 0.08, 3.3, x, 1.76, 0.2);
    for (let z = -1.3; z <= 1.7; z += 0.3) bloco(degraus, 0.48, 0.035, 0.07, 0, 1.76, z);
    const cordas = new Lote();
    for (const z of [0.05, 0.95]) bloco(cordas, 0.62, 0.025, 0.05, 0, 1.815, z);
    escada.add(
      new THREE.Mesh(rack.geometria(), preto),
      new THREE.Mesh(degraus.geometria(), aluminio),
      new THREE.Mesh(cordas.geometria(), new THREE.MeshLambertMaterial({ color: 0xd98a1f })),
    );
    escada.visible = false;
    carroceria.add(escada);

    // Chamas do nitro
    const chamas = [];
    const geoChama = new THREE.ConeGeometry(0.11, 1.1, 8, 1, true);
    geoChama.rotateX(Math.PI / 2);
    geoChama.translate(0, 0, 0.55);
    const matChama = new THREE.MeshBasicMaterial({
      color: 0x55ccff, transparent: true, opacity: 0.85,
      blending: THREE.AdditiveBlending, depthWrite: false,
    });
    for (const x of [-0.5, 0.5]) {
      const chama = new THREE.Mesh(geoChama, matChama);
      chama.position.set(x, 0.28, 2.0);
      chama.visible = false;
      chamas.push(chama);
      carroceria.add(chama);
    }

    // Rodas com calota: o grupo externo esterça, o interno gira
    const rodas = [];
    const geoPneu = new THREE.CylinderGeometry(0.36, 0.36, 0.26, 18);
    geoPneu.rotateZ(Math.PI / 2);
    const geoCalota = new THREE.CircleGeometry(0.24, 20);
    const matCalota = new THREE.MeshLambertMaterial({ map: texturaCalota(), emissive: 0x222228 });
    for (const z of [-1.2, 1.2]) {
      for (const x of [-0.83, 0.83]) {
        const eixo = new THREE.Group();
        eixo.position.set(x, 0.36, z);
        const roda = new THREE.Group();
        const calota = new THREE.Mesh(geoCalota, matCalota);
        calota.rotation.y = x > 0 ? Math.PI / 2 : -Math.PI / 2;
        calota.position.x = Math.sign(x) * 0.135;
        roda.add(new THREE.Mesh(geoPneu, preto), calota);
        eixo.add(roda);
        carro.add(eixo);
        rodas.push({ eixo, roda, dianteira: z < 0 });
      }
    }

    // Neon e faróis são só brilho desenhado no chão (sem luzes reais)
    const matNeon = SLZ.materialLuz(0xa23bff, 1);
    carro.add(planoNoChao(4.2, 6.2, matNeon, 0.1));
    const facho = SLZ.textura(64, 128, (c) => {
      c.scale(1, 3); // um brilho alongado para cada farol, sem tocar as bordas
      for (const x of [22, 42]) {
        const g = c.createRadialGradient(x, 22, 0, x, 22, 20);
        g.addColorStop(0, 'rgba(255,255,255,0.7)');
        g.addColorStop(1, 'rgba(255,255,255,0)');
        c.fillStyle = g;
        c.fillRect(x - 20, 2, 40, 40);
      }
    });
    carro.add(planoNoChao(9, 20, SLZ.materialLuz(0xbfd8ff, 0.38, facho), 0.11, -11));

    cena.add(carro);
    return {
      grupo: carro, carroceria, rodas, chamas, halosLanterna, raioRoda: 0.36,
      pintar(cor) { pintura.color.set(cor); },
      neon(cor) { matNeon.color.set(cor); tubo.color.set(cor); },
      escada(sim) { escada.visible = sim; },
    };
  }

  /* ---------------------------------------------------------------
   * 2. RASTROS DAS LANTERNAS (vermelho normal, azul no nitro)
   * ------------------------------------------------------------- */
  function criarRastros(cena) {
    const N = 20;
    const VERMELHO = new THREE.Color(0xff1838);
    const AZUL = new THREE.Color(0x22d8ff);
    const cor = VERMELHO.clone();
    // Histórico fixo (sem alocar memória durante a corrida)
    const hist = Array.from({ length: N }, () => ({ ex: 0, ez: 0, dx: 0, dz: 0 }));

    const fitas = [0, 1].map(() => {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 6), 3));
      geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(N * 6), 3));
      const indices = [];
      for (let i = 0; i < N - 1; i++) {
        const a = i * 2;
        indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
      geo.setIndex(indices);
      const malha = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
        vertexColors: true, transparent: true, side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending, depthWrite: false,
      }));
      malha.frustumCulled = false;
      cena.add(malha);
      return geo;
    });

    function posicaoAtual(ponto, carro) {
      const c = Math.cos(carro.rotation.y);
      const s = Math.sin(carro.rotation.y);
      const { x, z } = carro.position;
      ponto.ex = x - 0.56 * c + 2.0 * s;
      ponto.ez = z + 0.56 * s + 2.0 * c;
      ponto.dx = x + 0.56 * c + 2.0 * s;
      ponto.dz = z - 0.56 * s + 2.0 * c;
    }

    let relogio = 0;
    return {
      reiniciar(carro) { hist.forEach((p) => posicaoAtual(p, carro)); },
      atualizar(dt, carro, velocidade, nitro) {
        relogio += dt;
        if (relogio >= 1 / 60) {              // mesmo comprimento em qualquer FPS
          relogio %= 1 / 60;
          hist.unshift(hist.pop());           // reaproveita o ponto mais antigo
        }
        posicaoAtual(hist[0], carro);
        cor.lerp(nitro ? AZUL : VERMELHO, 1 - Math.exp(-10 * dt));
        const forca = THREE.MathUtils.clamp(Math.abs(velocidade) / 30, 0, 1);
        const alcance = nitro ? N : 9;

        fitas.forEach((geo, lado) => {
          const pos = geo.attributes.position;
          const tons = geo.attributes.color;
          for (let i = 0; i < N; i++) {
            const p = hist[Math.min(i, alcance - 1)];
            const x = lado ? p.dx : p.ex;
            const z = lado ? p.dz : p.ez;
            const b = Math.max(0, 1 - i / (alcance - 1)) * forca;
            pos.setXYZ(i * 2, x, 0.78, z);
            pos.setXYZ(i * 2 + 1, x, 0.9, z);
            tons.setXYZ(i * 2, cor.r * b, cor.g * b, cor.b * b);
            tons.setXYZ(i * 2 + 1, cor.r * b, cor.g * b, cor.b * b);
          }
          pos.needsUpdate = true;
          tons.needsUpdate = true;
        });
      },
    };
  }

  /* ---------------------------------------------------------------
   * 3. TRÂNSITO
   * Um "pool" fixo de carros, desenhados com InstancedMesh: todos juntos
   * custam só 6 chamadas de desenho. Quem fica longe é reposicionado.
   * ------------------------------------------------------------- */
  const TOTAL = 26;

  function criarTransito(cena) {
    const lataria = new Lote();
    bloco(lataria, 1.9, 0.6, 4.2, 0, 0.65, 0);
    bloco(lataria, 1.6, 0.08, 1.7, 0, 1.46, 0.2);
    const escuro = new Lote();
    bloco(escuro, 1.62, 0.47, 2.1, 0, 1.18, 0.2);
    for (const x of [-0.92, 0.92]) {
      for (const z of [-1.35, 1.35]) bloco(escuro, 0.3, 0.7, 0.72, x, 0.36, z);
    }
    const frente = new Lote();
    const tras = new Lote();
    for (const x of [-0.6, 0.6]) {
      bloco(frente, 0.38, 0.16, 0.06, x, 0.72, -2.12);
      bloco(tras, 0.42, 0.14, 0.06, x, 0.76, 2.12);
    }

    function instancias(lote, material) {
      const geo = lote.geometria();
      geo.deleteAttribute('color'); // a cor vem do material ou da instância
      const m = new THREE.InstancedMesh(geo, material, TOTAL);
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      m.frustumCulled = false;
      cena.add(m);
      return m;
    }
    const malhas = [
      instancias(lataria, new THREE.MeshLambertMaterial()),
      instancias(escuro, new THREE.MeshLambertMaterial({ color: 0x0b0d18 })),
      instancias(frente, new THREE.MeshBasicMaterial({ color: 0xf2f8ff })),
      instancias(tras, new THREE.MeshBasicMaterial({ color: 0xff1838 })),
    ];
    const cores = [0x8a1f2b, 0xc9c9d6, 0x1d5c8f, 0x2f2f3a, 0xb8861f, 0x1f6b4a];
    const corTemp = new THREE.Color();
    for (let i = 0; i < TOTAL; i++) malhas[0].setColorAt(i, corTemp.set(cores[i % cores.length]));

    // Halos dos faróis e lanternas: dois conjuntos de pontos
    function pontos(cor, tamanho) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(TOTAL * 6), 3));
      const p = new THREE.Points(geo, new THREE.PointsMaterial({
        map: SLZ.texturaBrilho, color: cor, size: tamanho, transparent: true,
        blending: THREE.AdditiveBlending, depthWrite: false,
      }));
      p.frustumCulled = false;
      cena.add(p);
      return p;
    }
    const halosFrente = pontos(0xcfe8ff, 1.8);
    const halosTras = pontos(0xff2040, 1.5);

    const carros = Array.from({ length: TOTAL }, () => ({
      rua: 0, s: 0, sentido: 1, velocidade: 0, cruzeiro: 0,
      x: 0, z: 0, giro: 0, batido: 0, empurraX: 0, empurraZ: 0,
    }));

    const ponto = {};
    // Posição desejada: na faixa da direita da rua
    function alvo(c) {
      mapa.pontoNaRua(c.rua, c.s, ponto);
      const fx = ponto.dx * c.sentido;
      const fz = ponto.dz * c.sentido;
      const faixa = mapa.ruas[c.rua].meia * 0.5;
      ponto.x += -fz * faixa;
      ponto.z += fx * faixa;
      ponto.giro = Math.atan2(-fx, -fz);
      return ponto;
    }

    // Pontos de nascimento ao longo de todas as ruas (calculados uma vez)
    const vagas = [];
    mapa.ruas.forEach((r, rua) => {
      for (let d = 6; d < r.comprimento; d += 14) {
        mapa.pontoNaRua(rua, d, ponto);
        vagas.push({ rua, s: d, x: ponto.x, z: ponto.z });
      }
    });

    // Coloca o carro numa rua perto do jogador, mas sem "brotar" na frente dele
    const candidatas = new Array(vagas.length);
    function reposicionar(c, jx, jz, minimo) {
      let total = 0;
      for (const v of vagas) {
        const d = Math.hypot(v.x - jx, v.z - jz);
        if (d > minimo && d < 320) candidatas[total++] = v;
      }
      for (let tentativa = 0; tentativa < 12; tentativa++) {
        const v = total ? candidatas[Math.floor(Math.random() * total)] : vagas[0];
        c.rua = v.rua;
        c.s = v.s;
        c.sentido = Math.random() < 0.5 ? -1 : 1;
        if (carros.every((o) => o === c || Math.hypot(o.x - v.x, o.z - v.z) > 14)) break;
      }
      const p = alvo(c);
      c.x = p.x;
      c.z = p.z;
      c.giro = p.giro;
      c.cruzeiro = 9 + Math.random() * 8;
      c.velocidade = c.cruzeiro;
      c.batido = 0;
      c.empurraX = c.empurraZ = 0;
    }

    // Avança na rua e decide, nos cruzamentos, se vira
    function avancar(c, passo) {
      const rua = mapa.ruas[c.rua];
      const antes = c.s;
      c.s += passo * c.sentido;
      const noFim = c.s >= rua.comprimento || c.s <= 0;
      for (const x of rua.cruzamentos) {
        const passou = c.sentido > 0 ? antes < x.s && c.s >= x.s : antes > x.s && c.s <= x.s;
        const fimAqui = noFim && Math.abs(x.s - c.s) < 3;
        if ((!passou && !fimAqui) || (!fimAqui && Math.random() > 0.3)) continue;
        const nova = mapa.ruas[x.outra];
        let sentido = Math.random() < 0.5 ? -1 : 1;
        if (x.sOutra < 3) sentido = 1;
        if (x.sOutra > nova.comprimento - 3) sentido = -1;
        c.rua = x.outra;
        c.s = x.sOutra;
        c.sentido = sentido;
        return;
      }
      if (noFim) {
        c.s = THREE.MathUtils.clamp(c.s, 0, rua.comprimento);
        c.sentido *= -1;
      }
    }

    // Há alguém logo à frente? (outro carro ou o jogador)
    function bloqueado(c, jx, jz) {
      const fx = -Math.sin(c.giro);
      const fz = -Math.cos(c.giro);
      const naFrente = (x, z) => {
        const dx = x - c.x;
        const dz = z - c.z;
        const adiante = dx * fx + dz * fz;
        return adiante > 0 && adiante < 11 && Math.abs(dx * fz - dz * fx) < 2.2;
      };
      if (naFrente(jx, jz)) return true;
      for (const o of carros) {
        // Só respeita quem vai no mesmo sentido (evita travar nos cruzamentos)
        if (o !== c && Math.cos(o.giro - c.giro) > 0.5 && naFrente(o.x, o.z)) return true;
      }
      return false;
    }

    const objeto = new THREE.Object3D();
    function desenhar() {
      const hf = halosFrente.geometry.attributes.position;
      const ht = halosTras.geometry.attributes.position;
      carros.forEach((c, i) => {
        objeto.position.set(c.x, 0, c.z);
        objeto.rotation.y = c.giro;
        objeto.updateMatrix();
        for (const m of malhas) m.setMatrixAt(i, objeto.matrix);
        const co = Math.cos(c.giro);
        const se = Math.sin(c.giro);
        for (let k = 0; k < 2; k++) {
          const lx = k ? 0.6 : -0.6;
          hf.setXYZ(i * 2 + k, c.x + lx * co - 2.2 * se, 0.72, c.z - lx * se - 2.2 * co);
          ht.setXYZ(i * 2 + k, c.x + lx * co + 2.2 * se, 0.76, c.z - lx * se + 2.2 * co);
        }
      });
      for (const m of malhas) m.instanceMatrix.needsUpdate = true;
      hf.needsUpdate = true;
      ht.needsUpdate = true;
    }

    const todos = [...malhas, halosFrente, halosTras];
    return {
      carros,
      visivel(sim) { todos.forEach((m) => { m.visible = sim; }); },
      reiniciar(jx, jz) {
        carros.forEach((c) => { c.x = c.z = 1e6; });
        carros.forEach((c) => reposicionar(c, jx, jz, 35));
        desenhar();
      },
      atualizar(dt, jx, jz) {
        for (const c of carros) {
          if (Math.hypot(c.x - jx, c.z - jz) > 340) reposicionar(c, jx, jz, 180);
          if (c.batido > 0) {
            // Depois da batida o carro desliza um pouco e fica parado
            c.batido -= dt;
            c.velocidade = 0;
            c.x += c.empurraX * dt;
            c.z += c.empurraZ * dt;
            const freia = Math.exp(-3 * dt);
            c.empurraX *= freia;
            c.empurraZ *= freia;
            continue;
          }
          const desejada = bloqueado(c, jx, jz) ? 0 : c.cruzeiro;
          c.velocidade = THREE.MathUtils.damp(c.velocidade, desejada, desejada ? 1.5 : 6, dt);
          avancar(c, c.velocidade * dt);
          const p = alvo(c);
          // Suaviza a troca de rua para a curva não "pular"
          const k = 1 - Math.exp(-6 * dt);
          c.x += (p.x - c.x) * k;
          c.z += (p.z - c.z) * k;
          const diferenca = Math.atan2(Math.sin(p.giro - c.giro), Math.cos(p.giro - c.giro));
          c.giro += diferenca * k;
        }
        desenhar();
      },
    };
  }

  SLZ.carros = { criarJogador, criarRastros, criarTransito };
})();
