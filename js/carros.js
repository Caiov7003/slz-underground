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

  // Perfil lateral do carro extrudado na largura. x = comprimento (positivo
  // para a frente). Comandos: M, L, Q (curva) e A (caixa de roda).
  function silhueta(comandos, largura, chanfro, suavidade = 10) {
    const f = new THREE.Shape();
    for (const [tipo, a, b, c, d] of comandos) {
      if (tipo === 'M') f.moveTo(a, b);
      else if (tipo === 'L') f.lineTo(a, b);
      else if (tipo === 'Q') f.quadraticCurveTo(a, b, c, d);
      else {
        f.lineTo(a - c, b);
        f.absarc(a, b, c, Math.PI, 0, true);
      }
    }
    const geo = new THREE.ExtrudeGeometry(f, {
      depth: largura, curveSegments: suavidade, bevelEnabled: chanfro > 0,
      bevelThickness: chanfro, bevelSize: chanfro * 0.75, bevelSegments: 2,
    });
    geo.translate(0, 0, -largura / 2);
    geo.rotateY(Math.PI / 2); // o "comprimento" passa a apontar para -Z
    return geo;
  }

  // Placa de cantos arredondados vista de cima (para-choques)
  function placaArredondada(largura, fundo, altura, r) {
    const f = new THREE.Shape();
    const x = largura / 2;
    const z = fundo / 2;
    f.moveTo(-x + r, -z);
    f.lineTo(x - r, -z);
    f.quadraticCurveTo(x, -z, x, -z + r);
    f.lineTo(x, z - r);
    f.quadraticCurveTo(x, z, x - r, z);
    f.lineTo(-x + r, z);
    f.quadraticCurveTo(-x, z, -x, z - r);
    f.lineTo(-x, -z + r);
    f.quadraticCurveTo(-x, -z, -x + r, -z);
    const geo = new THREE.ExtrudeGeometry(f, { depth: altura, bevelEnabled: false, curveSegments: 5 });
    geo.rotateX(-Math.PI / 2);
    return geo;
  }

  // Barra inclinada entre dois pontos [z, y] (colunas, limpadores, antena)
  const giroX = new THREE.Quaternion();
  const eixoX = new THREE.Vector3(1, 0, 0);
  function barra(lote, x, [z1, y1], [z2, y2], largura, espessura, cor = 0xffffff) {
    giroX.setFromAxisAngle(eixoX, -Math.atan2(y2 - y1, z2 - z1));
    lote.juntar(caixa, new THREE.Matrix4().compose(
      new THREE.Vector3(x, (y1 + y2) / 2, (z1 + z2) / 2), giroX,
      new THREE.Vector3(largura, espessura, Math.hypot(z2 - z1, y2 - y1))
    ), cor);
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

  // Plano com textura, virado para a frente (-Z) ou para trás (+Z)
  function decalque(textura, largura, altura, x, y, z, paraFrente, opcoes) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(largura, altura),
      new THREE.MeshBasicMaterial({ map: textura, transparent: true, ...opcoes }));
    m.position.set(x, y, z);
    if (paraFrente) m.rotation.y = Math.PI;
    return m;
  }

  /* ---------------- Reflexo da cidade na lataria ----------------
   * Um "céu noturno com neons" desenhado em Canvas dá o brilho metálico
   * sem custo por quadro. */
  function criarReflexo(renderizador) {
    const t = SLZ.textura(256, 128, (c) => {
      const g = c.createLinearGradient(0, 0, 0, 128);
      g.addColorStop(0, '#2a2c55');
      g.addColorStop(0.45, '#8a78c0');
      g.addColorStop(0.55, '#241a44');
      g.addColorStop(1, '#08060f');
      c.fillStyle = g;
      c.fillRect(0, 0, 256, 128);
      const luzes = ['#ffd9a0', '#19c8ff', '#a23bff', '#ffffff', '#ff3bd4'];
      for (let i = 0; i < 40; i++) {
        c.fillStyle = luzes[i % luzes.length];
        c.fillRect((i * 53) % 256, 48 + ((i * 17) % 18), 3 + (i % 4) * 2, 2 + (i % 3));
      }
      c.fillStyle = '#e8ecff';
      c.fillRect(30, 18, 70, 7);
      c.fillRect(160, 26, 50, 5);
    });
    t.mapping = THREE.EquirectangularReflectionMapping;
    const gerador = new THREE.PMREMGenerator(renderizador);
    const mapaReflexo = gerador.fromEquirectangular(t).texture;
    gerador.dispose();
    t.dispose();
    return mapaReflexo;
  }

  // Frente: faróis com refletor, piscas, grade com frisos e emblema próprio
  const texturaFrente = () => SLZ.textura(512, 72, (c) => {
    const farolDe = (x) => {
      c.fillStyle = '#15161c';
      retanguloRedondo(c, x, 6, 130, 58, 14);
      c.fill();
      const g = c.createRadialGradient(x + 65, 35, 4, x + 65, 35, 70);
      g.addColorStop(0, '#ffffff');
      g.addColorStop(0.5, '#cfe2ff');
      g.addColorStop(1, '#6b7a99');
      c.fillStyle = g;
      retanguloRedondo(c, x + 6, 11, 118, 48, 11);
      c.fill();
      c.strokeStyle = 'rgba(60,70,100,0.55)';
      c.lineWidth = 2;
      for (let i = 18; i < 120; i += 12) {
        c.beginPath();
        c.moveTo(x + i, 14);
        c.lineTo(x + i, 56);
        c.stroke();
      }
      c.fillStyle = '#fffbe8';
      for (const dx of [40, 90]) {
        c.beginPath();
        c.arc(x + dx, 35, 13, 0, Math.PI * 2);
        c.fill();
      }
    };
    farolDe(34);
    farolDe(348);
    for (const x of [4, 482]) {
      c.fillStyle = '#7a4a14';
      retanguloRedondo(c, x, 12, 26, 46, 8);
      c.fill();
    }
    c.fillStyle = '#08080c';
    retanguloRedondo(c, 174, 10, 164, 50, 10);
    c.fill();
    c.fillStyle = '#4a4d5c';
    for (let y = 18; y < 56; y += 10) c.fillRect(182, y, 148, 3);
    c.fillStyle = '#d9dce4';
    c.beginPath();
    c.arc(256, 35, 21, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = '#b3121f';
    c.beginPath();
    c.arc(256, 35, 16, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = '#ffffff';
    c.font = 'bold 22px sans-serif';
    c.textAlign = 'center';
    c.fillText('G', 256, 43);
  });

  // Traseira: lanternas horizontais com lente e luz de ré
  const texturaTraseira = () => SLZ.textura(512, 72, (c) => {
    for (const [x, dentro] of [[8, 1], [360, 0]]) {
      c.fillStyle = '#1b0508';
      retanguloRedondo(c, x, 8, 144, 56, 12);
      c.fill();
      c.fillStyle = '#ff1c3c';
      retanguloRedondo(c, x + 5, 13, 134, 46, 9);
      c.fill();
      c.fillStyle = '#f4e6e6';
      c.fillRect(x + (dentro ? 106 : 8), 38, 30, 17);
      c.fillStyle = 'rgba(255,170,180,0.55)';
      for (let i = 12; i < 138; i += 9) c.fillRect(x + i, 17, 3, 17);
    }
  });

  function criarJogador(cena, reflexo) {
    const carro = new THREE.Group();       // posição e direção
    const carroceria = new THREE.Group();  // inclina nas curvas
    carro.add(carroceria);

    const pintura = new THREE.MeshStandardMaterial({
      color: 0xb4b9c4, metalness: 0.62, roughness: 0.34, envMap: reflexo,
      envMapIntensity: 1.15, emissive: 0x0c0c10,
    });
    const vidro = new THREE.MeshStandardMaterial({
      color: 0x1b2c4a, metalness: 0.7, roughness: 0.08, envMap: reflexo,
      envMapIntensity: 1.4, transparent: true, opacity: 0.45, depthWrite: false,
    });
    const preto = new THREE.MeshLambertMaterial({ color: 0x0d0d12 });
    const fosco = new THREE.MeshLambertMaterial({ color: 0x3a3c44 });
    const cromo = new THREE.MeshStandardMaterial({
      color: 0xd4d8e4, metalness: 0.9, roughness: 0.22, envMap: reflexo,
    });
    const interior = new THREE.MeshLambertMaterial({ color: 0x1a1a22, emissive: 0x07070b });
    const tubo = new THREE.MeshBasicMaterial({ color: 0xa23bff });
    pintura.userData = { rug: 0.34, env: 1.15, fosco: false };
    const materiais = { pintura, preto, fosco, cromo, interior, tubo };
    const lotes = {};
    Object.keys(materiais).forEach((nome) => { lotes[nome] = new Lote(); });
    const identidade = new THREE.Matrix4();

    // Carroceria curva, com as caixas de roda recortadas no perfil
    lotes.pintura.juntar(silhueta([
      ['M', -1.84, 0.34], ['A', -1.2, 0.36, 0.45], ['A', 1.2, 0.36, 0.45], ['L', 1.74, 0.34],
      ['Q', 1.96, 0.38, 1.94, 0.6], ['L', 1.9, 0.76], ['Q', 1.83, 0.86, 1.55, 0.88],
      ['L', 0.92, 0.99], ['L', -1.7, 1.03], ['Q', -1.9, 1.02, -1.9, 0.8], ['L', -1.86, 0.38],
    ], 1.52, 0.07), identidade);
    // Teto
    lotes.pintura.juntar(silhueta([
      ['M', 0.34, 1.43], ['Q', 0.27, 1.53, 0.08, 1.54], ['L', -1.0, 1.54],
      ['Q', -1.36, 1.53, -1.47, 1.4], ['L', -1.38, 1.4], ['Q', -1.28, 1.48, -1.0, 1.48],
      ['L', 0.08, 1.48], ['Q', 0.24, 1.47, 0.3, 1.41],
    ], 1.44, 0.02), identidade);
    // Vidros (semitransparentes)
    const cabine = new Lote();
    cabine.juntar(silhueta([
      ['M', 0.92, 0.99], ['L', 0.36, 1.44], ['Q', 0.26, 1.51, 0.08, 1.51], ['L', -1.0, 1.51],
      ['Q', -1.34, 1.5, -1.45, 1.4], ['L', -1.74, 1.03],
    ], 1.4, 0), identidade);

    for (const x of [-0.72, 0.72]) {
      barra(lotes.pintura, x, [-0.93, 0.99], [-0.36, 1.46], 0.07, 0.07);  // coluna dianteira
      barra(lotes.pintura, x, [0.36, 1.0], [0.34, 1.5], 0.05, 0.1);       // coluna central
      barra(lotes.pintura, x, [1.72, 1.02], [1.42, 1.44], 0.08, 0.17);    // coluna traseira
    }

    // Interior visível pelos vidros
    bloco(lotes.interior, 1.36, 0.02, 2.5, 0, 1.045, 0.4);
    bloco(lotes.interior, 1.34, 0.12, 0.28, 0, 1.1, -0.7);      // painel
    for (const x of [-0.34, 0.34]) {
      bloco(lotes.interior, 0.44, 0.32, 0.14, x, 1.2, 0.18);    // bancos
      bloco(lotes.interior, 0.2, 0.12, 0.09, x, 1.41, 0.2);     // encostos de cabeça
    }
    bloco(lotes.interior, 1.2, 0.24, 0.14, 0, 1.17, 1.08);      // banco traseiro
    // (o volante, que gira, é criado em interior.js)

    // Caixas de roda: fundo escuro e moldura
    const arco = new THREE.TorusGeometry(0.425, 0.028, 6, 18, Math.PI);
    arco.rotateY(Math.PI / 2);
    for (const z of [-1.2, 1.2]) {
      bloco(lotes.preto, 1.16, 0.46, 0.84, 0, 0.52, z);
      for (const x of [-0.83, 0.83]) lotes.preto.juntar(arco, matriz(x, 0.36, z));
    }

    // Laterais: vãos das 2 portas, friso, maçanetas e retrovisores
    for (const lado of [-1, 1]) {
      const x = lado * 0.832;
      bloco(lotes.preto, 0.012, 0.56, 0.018, x, 0.72, -0.66);
      bloco(lotes.preto, 0.012, 0.62, 0.018, x, 0.72, 0.5);
      bloco(lotes.preto, 0.012, 0.018, 1.16, x, 0.43, -0.08);
      bloco(lotes.fosco, 0.04, 0.08, 1.42, x, 0.64, 0);
      bloco(lotes.cromo, 0.045, 0.045, 0.17, lado * 0.845, 0.88, 0.3);
      bloco(lotes.preto, 0.18, 0.04, 0.05, lado * 0.88, 1.06, -0.72);
      bloco(lotes.preto, 0.17, 0.15, 0.1, lado * 1.0, 1.12, -0.7);
      bloco(lotes.cromo, 0.13, 0.11, 0.012, lado * 1.0, 1.12, -0.643);
      bloco(lotes.tubo, 0.05, 0.04, 1.5, lado * 0.78, 0.27, 0);          // neon
    }

    // Para-choques arredondados: faixa de cima fosca, base na cor do carro
    for (const z of [-1.88, 1.88]) {
      lotes.fosco.juntar(placaArredondada(1.74, 0.3, 0.13, 0.12), matriz(0, 0.49, z));
      lotes.pintura.juntar(placaArredondada(1.7, 0.26, 0.17, 0.1), matriz(0, 0.32, z));
    }
    bloco(lotes.preto, 0.8, 0.08, 0.03, 0, 0.41, -2.02);   // tomada de ar
    barra(lotes.preto, -0.28, [-0.9, 1.02], [-0.72, 1.17], 0.5, 0.012); // limpadores
    barra(lotes.preto, 0.34, [-0.9, 1.02], [-0.72, 1.17], 0.4, 0.012);
    barra(lotes.preto, 0.55, [-0.1, 1.54], [0.06, 1.88], 0.018, 0.018); // antena
    const cano = new THREE.CylinderGeometry(0.065, 0.065, 0.22, 12);
    cano.rotateX(Math.PI / 2);
    lotes.cromo.juntar(cano, matriz(0.5, 0.28, 1.98));

    Object.entries(lotes).forEach(([nome, l]) => carroceria.add(new THREE.Mesh(l.geometria(), materiais[nome])));
    carroceria.add(new THREE.Mesh(cabine.geometria(), vidro));

    // Faróis, lanternas, placas, adesivos e desgaste do capô
    carroceria.add(
      decalque(texturaFrente(), 1.52, 0.214, 0, 0.73, -2.005, true),
      decalque(texturaTraseira(), 1.54, 0.217, 0, 0.84, 1.972, false),
    );
    const placas = new Lote();
    const plano = new THREE.PlaneGeometry(0.52, 0.17);
    placas.juntar(plano, matriz(0, 0.43, -2.04, Math.PI));
    placas.juntar(plano, matriz(0, 0.76, 1.975));
    carroceria.add(new THREE.Mesh(placas.geometria(), new THREE.MeshBasicMaterial({ map: texturaPlaca() })));

    // Adesivos no canto inferior esquerdo do vidro traseiro (visto de trás)
    const adesivos = decalque(texturaAdesivos(), 0.5, 0.188, -0.36, 1.148, 1.662, false, { depthWrite: false });
    adesivos.rotation.x = -Math.atan2(0.29, 0.37);
    adesivos.renderOrder = 2;
    carroceria.add(adesivos);

    const capo = new THREE.Mesh(new THREE.PlaneGeometry(1.05, 0.6),
      new THREE.MeshLambertMaterial({ map: texturaDesgaste(), transparent: true, depthWrite: false }));
    capo.rotation.x = -Math.PI / 2 + Math.atan2(0.11, 0.63);
    capo.position.set(0, 0.994, -1.23);
    carroceria.add(capo);

    const corpoProc = carroceria.children.slice(); // peças geométricas (trocadas pelo .glb, se houver)
    const halosFrente = [];
    const halosLanterna = [];
    for (const x of [-0.56, 0.56]) {
      const frente = halo(0xbfe4ff, 0.75);
      halosFrente.push(frente);
      frente.position.set(x, 0.73, -2.1);
      const tras = halo(0xff1838, 0.95, 0.75);
      tras.position.set(x, 0.84, 2.08);
      halosLanterna.push(tras);
      carroceria.add(frente, tras);
    }

    // Escada de alumínio presa no rack (aparece no Modo Turbo)
    const escada = new THREE.Group();
    const rack = new Lote();
    for (const z of [0.05, 0.95]) {
      bloco(rack, 1.46, 0.05, 0.08, 0, 1.68, z);
      for (const x of [-0.66, 0.66]) bloco(rack, 0.07, 0.14, 0.08, x, 1.61, z);
    }
    const degraus = new Lote();
    for (const x of [-0.25, 0.25]) bloco(degraus, 0.06, 0.08, 3.2, x, 1.75, 0.2);
    for (let z = -1.25; z <= 1.7; z += 0.29) bloco(degraus, 0.48, 0.035, 0.07, 0, 1.75, z);
    const cordas = new Lote();
    for (const z of [0.05, 0.95]) bloco(cordas, 0.62, 0.025, 0.05, 0, 1.805, z);
    escada.add(
      new THREE.Mesh(rack.geometria(), preto),
      new THREE.Mesh(degraus.geometria(), cromo),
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
      chama.position.set(x, 0.28, 2.08);
      chama.visible = false;
      chamas.push(chama);
      carroceria.add(chama);
    }

    // Rodas: pneu arredondado de borracha + aro metálico
    const borracha = new Lote();
    const pneu = new THREE.TorusGeometry(0.265, 0.095, 10, 24);
    pneu.rotateY(Math.PI / 2);
    pneu.scale(1.25, 1, 1);
    borracha.juntar(pneu, identidade);
    const fundo = new THREE.CylinderGeometry(0.2, 0.2, 0.1, 20);
    fundo.rotateZ(Math.PI / 2);
    borracha.juntar(fundo, identidade);
    const aro = new Lote();
    const borda = new THREE.TorusGeometry(0.185, 0.022, 8, 24);
    borda.rotateY(Math.PI / 2);
    aro.juntar(borda, matriz(0.1, 0, 0));
    const raio = new THREE.BoxGeometry(0.03, 0.17, 0.042);
    raio.translate(0, 0.1, 0);
    for (let i = 0; i < 7; i++) {
      const giro = new THREE.Matrix4().makeRotationX((i / 7) * Math.PI * 2);
      aro.juntar(raio, matriz(0.1, 0, 0).multiply(giro));
    }
    const cubo = new THREE.CylinderGeometry(0.06, 0.07, 0.08, 14);
    cubo.rotateZ(-Math.PI / 2);
    aro.juntar(cubo, matriz(0.11, 0, 0));
    const geoBorracha = borracha.geometria();
    const geoAro = aro.geometria();
    const matBorracha = new THREE.MeshLambertMaterial({ color: 0x0e0e11 });

    const rodas = [];
    for (const z of [-1.2, 1.2]) {
      for (const x of [-0.75, 0.75]) {
        const eixo = new THREE.Group();
        eixo.position.set(x, 0.36, z);
        const roda = new THREE.Group();
        const metal = new THREE.Mesh(geoAro, cromo);
        if (x < 0) metal.rotation.y = Math.PI; // face do aro para fora
        roda.add(new THREE.Mesh(geoBorracha, matBorracha), metal);
        eixo.add(roda);
        carro.add(eixo);
        rodas.push({ eixo, roda, dianteira: z < 0 });
      }
    }

    // Neon, faróis e reflexo das lanternas: brilho desenhado no chão
    const matNeon = SLZ.materialLuz(0xa23bff, 1);
    carro.add(planoNoChao(4.2, 6.2, matNeon, 0.1));
    const aroPlano = SLZ.materialLuz(0xff1838, 0.35);
    carro.add(planoNoChao(3.2, 3.6, aroPlano, 0.12, 3.3));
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

    // Aerofólios (3 modelos; só o escolhido aparece)
    const aerofolios = [null, new THREE.Group(), new THREE.Group(), new THREE.Group()];
    {
      const montar = (indice, fn) => {
        const a = new Lote();
        const b = new Lote();
        fn(a, b);
        aerofolios[indice].add(new THREE.Mesh(a.geometria(), pintura), new THREE.Mesh(b.geometria(), preto));
        aerofolios[indice].visible = false;
        carroceria.add(aerofolios[indice]);
      };
      // 1: aerofólio baixo "esportivo", sobre o vidro traseiro
      montar(1, (cor, pre) => {
        bloco(cor, 1.5, 0.04, 0.3, 0, 1.2, 1.9);
        for (const x of [-0.55, 0.55]) bloco(pre, 0.05, 0.14, 0.08, x, 1.12, 1.84);
      });
      // 2: asa GT alta, com laterais
      montar(2, (cor, pre) => {
        bloco(cor, 1.62, 0.05, 0.44, 0, 1.52, 1.92);
        for (const x of [-0.82, 0.82]) bloco(cor, 0.04, 0.2, 0.5, x, 1.5, 1.92);
        for (const x of [-0.5, 0.5]) bloco(pre, 0.06, 0.5, 0.08, x, 1.27, 1.86);
      });
      // 3: spoiler de teto (aba curta sobre o vidro traseiro)
      montar(3, (cor, pre) => {
        const aba = silhueta([['M', 0, 0], ['L', -0.28, 0.0], ['Q', -0.3, 0.1, -0.22, 0.12], ['L', 0, 0.06]], 1.38, 0.01, 3);
        cor.juntar(aba, matriz(0, 1.43, 1.38));
        for (const x of [-0.62, 0.62]) bloco(pre, 0.05, 0.1, 0.18, x, 1.42, 1.44);
      });
    }

    // Brilho do escapamento no nitro (um sprite por saída) e luz de freio
    const brilhoEscape = [-0.5, 0.5].map((x) => {
      const h = halo(0xffb060, 1.2, 0);
      h.position.set(x, 0.28, 2.2);
      carroceria.add(h);
      return h;
    });

    // ---- Troca pelo modelo 3D (assets/models/carro-principal.glb) ----
    // O .glb já vem otimizado (tools/otimizar-modelos.mjs): escala em metros, frente
    // para -Z, centro em z=0, pneus no chão (y=0) e rodas em nós com pivô no eixo.
    let raioRoda = 0.36;
    let escadaModelo = null;
    let corpoGlbRef = null;
    let ladoCasca = () => {};
    const modelo = SLZ.modelos && SLZ.modelos.dados && SLZ.modelos.dados.carro;
    if (modelo) {
      const matFarol = new THREE.MeshBasicMaterial({ color: 0xfff1cf });
      const matLanterna = new THREE.MeshBasicMaterial({ color: 0xc8101c });
      const matLaranja = new THREE.MeshLambertMaterial({ color: 0xd98a1f });
      const matPneu = new THREE.MeshLambertMaterial({ color: 0x0e0e11 });
      const matAro = new THREE.MeshStandardMaterial({ color: 0xcfd4de, metalness: 0.85, roughness: 0.28, envMap: reflexo });
      const porNome = {
        pintura, preto, plastico: fosco, laranja: matLaranja, escada: matLaranja,
        vidro, farol: matFarol, lanterna: matLanterna,
      };
      const caixaDe = (obj) => new THREE.Box3().setFromObject(obj);
      const carregarNo = (no) => {
        no.traverse((o) => {
          if (!o.isMesh) return;
          const nome = o.name.replace(/_(pneu|aro)$/, '');
          if (/_pneu$/.test(o.name)) o.material = matPneu;
          else if (/_aro$/.test(o.name)) o.material = matAro;
          else o.material = porNome[nome] || preto;
          o.frustumCulled = false;
        });
      };
      carregarNo(modelo);
      // O modelo é de casca fina com faces para os dois lados (teto, traseira e colunas só aparecem
      // com material de dois lados). Na 1ª pessoa volta ao lado de fora, para não tapar a visão.
      const matsCasca = [pintura, preto, fosco, matLaranja, vidro, matFarol, matLanterna];
      ladoCasca = (dois) => matsCasca.forEach((m) => {
        m.side = dois ? THREE.DoubleSide : THREE.FrontSide;
        m.needsUpdate = true;
      });
      ladoCasca(true);
      const rodasModelo = [];
      modelo.children.slice().forEach((no) => { if (/^roda_/.test(no.name)) rodasModelo.push(no); });
      rodasModelo.forEach((no) => modelo.remove(no));
      corpoProc.forEach((o) => carroceria.remove(o));
      const corpoGlb = new THREE.Group();
      corpoGlb.name = 'carro-glb';
      modelo.children.slice().forEach((no) => {
        if (no.name === 'escada') escadaModelo = no;
        corpoGlb.add(no);
      });
      carroceria.add(corpoGlb);
      corpoGlbRef = corpoGlb;
      if (escadaModelo) escadaModelo.visible = false;
      escada.visible = false;
      escada.parent && escada.parent.remove(escada);

      // Rodas: o pivô do nó é o centro da roda
      rodas.forEach((r) => {
        const alvo = rodasModelo.reduce((m, no) => {
          const d = Math.hypot(no.position.x - r.eixo.position.x, no.position.z - r.eixo.position.z);
          return !m || d < m.d ? { no, d } : m;
        }, null);
        if (!alvo) return;
        r.roda.clear();
        r.eixo.position.copy(alvo.no.position);
        alvo.no.position.set(0, 0, 0);
        r.dianteira = alvo.no.name.charAt(5) === 'd';
        alvo.no.children.slice().forEach((c) => r.roda.add(c));
        const gr = caixaDe(r.roda);
        raioRoda = (gr.max.y - gr.min.y) / 2;
      });

      // Medidas do corpo (sem as rodas) para alinhar luzes e efeitos
      const medidas = caixaDe(corpoGlb);
      const larg = medidas.max.x - medidas.min.x;
      const frenteZ = medidas.min.z;
      const trasZ = medidas.max.z;
      const teto = medidas.max.y;
      const luz = (nome) => {
        const o = corpoGlb.getObjectByName(nome);
        return o ? caixaDe(o) : null;
      };
      const bFarol = luz('farol');
      const bLanterna = luz('lanterna');
      halosFrente.forEach((h, i) => {
        const lado = i === 0 ? -1 : 1;
        const bx = bFarol ? (bFarol.max.x - bFarol.min.x) : larg;
        h.position.set(lado * (bFarol ? Math.max(larg * 0.28, bx * 0.5 - 0.15) : larg * 0.3),
          bFarol ? (bFarol.min.y + bFarol.max.y) / 2 : 0.7, frenteZ - 0.08);
      });
      halosLanterna.forEach((h, i) => {
        const lado = i === 0 ? -1 : 1;
        h.position.set(lado * larg * 0.3, bLanterna ? (bLanterna.min.y + bLanterna.max.y) / 2 : 0.8, trasZ + 0.08);
      });
      // Neon: tubos sob as soleiras
      const neonLote = new Lote();
      for (const lado of [-1, 1]) bloco(neonLote, 0.05, 0.04, (trasZ - frenteZ) * 0.55, lado * (larg / 2 - 0.12), 0.2, 0);
      carroceria.add(new THREE.Mesh(neonLote.geometria(), tubo));
      // Escapamento, chamas e aerofólios acompanham a traseira e o teto do modelo
      chamas.forEach((c, i) => c.position.set((i === 0 ? -1 : 1) * larg * 0.28, 0.28, trasZ));
      brilhoEscape.forEach((h, i) => h.position.set((i === 0 ? -1 : 1) * larg * 0.28, 0.28, trasZ + 0.1));
      aerofolios.forEach((g) => { if (g) g.position.set(0, teto - 1.54, trasZ - 1.98); });
    }

    cena.add(carro);
    return {
      grupo: carro, carroceria, rodas, chamas, halosLanterna, raioRoda,
      pinturaMat: pintura, aerofolios,
      // freio: 0 a 1. Lanternas e reflexo vermelho no chão ficam mais fortes
      freio(v) {
        for (const h of halosLanterna) h.material.opacity = 0.55 + 0.45 * v;
        aroPlano.opacity = 0.35 + 0.45 * v;
      },
      escape(v, nitro) {
        for (const h of brilhoEscape) {
          h.material.opacity = Math.min(1, v * 0.55 + (nitro ? 0.5 : 0));
          h.material.color.set(nitro ? 0x66ccff : 0xffa050);
          const t = (nitro ? 2.6 : 1.1) * (0.85 + Math.random() * 0.3) * (0.4 + v);
          h.scale.set(t, t, 1);
        }
      },
      molhar(v) {
        pintura.roughness = THREE.MathUtils.lerp(pintura.userData.rug, 0.2, v * (pintura.userData.fosco ? 0.3 : 1));
        pintura.envMapIntensity = THREE.MathUtils.lerp(pintura.userData.env, 1.7, v * (pintura.userData.fosco ? 0.3 : 1));
      },
      // Acabamento: metálico (reflexo forte) ou fosco
      acabamento(fosco) {
        pintura.userData.fosco = fosco;
        pintura.metalness = fosco ? 0.1 : 0.62;
        pintura.userData.rug = fosco ? 0.88 : 0.34;
        pintura.userData.env = fosco ? 0.35 : 1.15;
        pintura.roughness = pintura.userData.rug;
        pintura.envMapIntensity = pintura.userData.env;
      },
      aerofolio(n) { aerofolios.forEach((g, i) => { if (g) g.visible = i === n; }); },
      pintar(cor) { pintura.color.set(cor); },
      neon(cor) { matNeon.color.set(cor); tubo.color.set(cor); },
      // Primeira pessoa: esconde a carcaça do .glb (teto, colunas, painel) para não tampar a visão
      temModelo: !!modelo,
      modoInterno(sim) { if (corpoGlbRef) { rodas.forEach((r) => { r.eixo.visible = !sim; }); ladoCasca(!sim); } },
      escada(sim) { escada.visible = sim; if (escadaModelo) escadaModelo.visible = sim; },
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
   * 3. TRÂNSITO: hatch, sedã, caminhonete e ônibus urbano
   * Pool fixo de veículos. Cada modelo usa 3 InstancedMesh (pintura,
   * detalhes e luzes), não importa quantas cópias existam.
   * ------------------------------------------------------------- */
  const VIDRO = 0x141c30;
  const BORRACHA = 0x0c0c0f;
  const ACO = 0x9aa0b0;
  const PLASTICO = 0x23242c;

  const cilindro = new THREE.CylinderGeometry(1, 1, 1, 14);
  cilindro.rotateZ(Math.PI / 2);

  function rodasDe(detalhe, x, eixos, raio) {
    for (const z of eixos) {
      for (const lado of [-1, 1]) {
        detalhe.juntar(cilindro, matriz(lado * x, raio, z, 0, 0.28, raio, raio), BORRACHA);
        detalhe.juntar(cilindro, matriz(lado * (x + 0.13), raio, z, 0, 0.05, raio * 0.58, raio * 0.58), ACO);
      }
    }
  }
  const peca = (lote, cor, l, a, p, x, y, z) => lote.juntar(caixa, matriz(x, y, z, 0, l, a, p), cor);

  function luzesDe(luz, meio, y, x) {
    for (const lado of [-1, 1]) {
      peca(luz, 0xf4f8ff, 0.36, 0.14, 0.05, lado * x, y, -meio);
      peca(luz, 0xffa21f, 0.1, 0.11, 0.05, lado * (x + 0.25), y, -meio + 0.02);
      peca(luz, 0xff1c3c, 0.38, 0.15, 0.05, lado * x, y + 0.06, meio);
    }
  }

  // Carros de passeio: corpo curvo + cabine de vidro + teto pintado
  function passeio(corpo, cabine, teto, meio, eixos) {
    const pintura = new Lote();
    const detalhe = new Lote();
    const luz = new Lote();
    const identidade = new THREE.Matrix4();
    pintura.juntar(silhueta(corpo, 1.62, 0.07, 6), identidade);
    detalhe.juntar(silhueta(cabine, 1.5, 0, 5), identidade, VIDRO);
    pintura.juntar(silhueta(teto, 1.53, 0.02, 5), identidade);
    for (const z of eixos) peca(detalhe, BORRACHA, 1.2, 0.42, 0.78, 0, 0.5, z);
    for (const z of [-meio + 0.05, meio - 0.05]) peca(detalhe, PLASTICO, 1.74, 0.24, 0.2, 0, 0.45, z);
    peca(detalhe, 0x08080c, 0.55, 0.13, 0.04, 0, 0.72, -meio - 0.03);
    peca(detalhe, 0xd8d8dc, 0.5, 0.15, 0.03, 0, 0.5, meio + 0.07);   // placa
    for (const lado of [-1, 1]) {
      peca(detalhe, PLASTICO, 0.2, 0.13, 0.1, lado * 0.98, 1.1, eixos[0] + 0.55);
      peca(detalhe, PLASTICO, 0.012, 0.5, 0.018, lado * 0.885, 0.7, 0.1);
    }
    rodasDe(detalhe, 0.76, eixos, 0.36);
    luzesDe(luz, meio + 0.03, 0.72, 0.55);
    return { pintura, detalhe, luz };
  }

  const perfilBase = (meio, eixo, cintura) => [
    ['M', -meio, 0.38], ['A', -eixo, 0.36, 0.45], ['A', eixo, 0.36, 0.45], ['L', meio - 0.1, 0.36],
    ['Q', meio + 0.04, 0.4, meio, 0.7], ['Q', meio - 0.08, 0.88, meio - 0.45, 0.9],
    ['L', eixo - 0.45, cintura], ['L', -meio + 0.12, cintura + 0.03],
    ['Q', -meio - 0.02, cintura, -meio, 0.78],
  ];

  function ferramentas() {
    const hatch = passeio(
      perfilBase(1.9, 1.2, 1.0),
      [['M', 0.85, 0.98], ['Q', 0.5, 1.42, 0.2, 1.46], ['L', -1.1, 1.46], ['Q', -1.55, 1.42, -1.78, 1.02]],
      [['M', 0.35, 1.42], ['Q', 0.2, 1.52, -0.1, 1.52], ['L', -1.1, 1.52], ['L', -1.45, 1.43], ['L', -0.4, 1.45]],
      1.9, [-1.2, 1.2]
    );
    for (const x of [-0.75, 0.75]) barra(hatch.pintura, x, [0.25, 1.0], [0.25, 1.48], 0.05, 0.12);

    const sedan = passeio(
      perfilBase(2.25, 1.42, 1.0),
      [['M', 0.9, 0.98], ['Q', 0.45, 1.4, 0.1, 1.42], ['L', -0.7, 1.42], ['Q', -1.05, 1.38, -1.4, 1.02]],
      [['M', 0.35, 1.38], ['Q', 0.1, 1.48, -0.2, 1.48], ['L', -0.7, 1.48], ['L', -0.98, 1.38], ['L', -0.3, 1.42]],
      2.25, [-1.42, 1.42]
    );
    for (const x of [-0.75, 0.75]) barra(sedan.pintura, x, [0.2, 1.0], [0.2, 1.45], 0.05, 0.12);

    // Caminhonete: cabine à frente e caçamba aberta atrás
    const pickup = passeio(
      perfilBase(2.4, 1.55, 1.02),
      [['M', 1.05, 1.0], ['Q', 0.75, 1.62, 0.45, 1.66], ['L', -0.5, 1.66], ['L', -0.62, 1.02]],
      [['M', 0.68, 1.6], ['Q', 0.5, 1.74, 0.3, 1.74], ['L', -0.5, 1.74], ['L', -0.56, 1.62], ['L', 0.3, 1.66]],
      2.4, [-1.55, 1.55]
    );
    for (const lado of [-1, 1]) peca(pickup.pintura, 0, 0.14, 0.36, 1.66, lado * 0.8, 1.18, 1.52);
    peca(pickup.pintura, 0, 1.74, 0.36, 0.12, 0, 1.18, 2.32);
    peca(pickup.detalhe, 0x101014, 1.48, 0.05, 1.6, 0, 1.07, 1.52);
    peca(pickup.detalhe, ACO, 1.6, 0.08, 0.08, 0, 1.62, 0.72); // santantônio
    for (const lado of [-1, 1]) peca(pickup.detalhe, ACO, 0.08, 0.6, 0.08, lado * 0.76, 1.35, 0.72);

    // Ônibus urbano
    const onibus = { pintura: new Lote(), detalhe: new Lote(), luz: new Lote() };
    onibus.pintura.juntar(silhueta(
      [['M', -4.9, 0.55], ['A', -3.1, 0.5, 0.62], ['A', 3.2, 0.5, 0.62], ['L', 4.85, 0.55],
        ['Q', 5.0, 0.6, 5.0, 1.0], ['L', 4.92, 2.75], ['Q', 4.85, 3.05, 4.4, 3.05],
        ['L', -4.6, 3.05], ['Q', -4.95, 3.05, -4.98, 2.7], ['L', -4.98, 0.8]],
      2.36, 0.08, 6), new THREE.Matrix4());
    for (const lado of [-1, 1]) {
      for (let z = -3.4; z <= 3.9; z += 1.04) peca(onibus.luz, 0x6a6248, 0.03, 0.78, 0.9, lado * 1.27, 2.15, z);
      peca(onibus.detalhe, 0xe8e8ee, 0.02, 0.2, 8.6, lado * 1.265, 1.35, 0);
    }
    peca(onibus.detalhe, VIDRO, 2.2, 1.35, 0.04, 0, 1.95, -5.06);   // para-brisa
    peca(onibus.luz, 0xffb02e, 1.5, 0.24, 0.04, 0, 2.8, -5.07);     // letreiro
    peca(onibus.detalhe, VIDRO, 1.9, 0.8, 0.04, 0, 2.2, 5.06);
    peca(onibus.detalhe, VIDRO, 0.03, 1.9, 0.85, 1.275, 1.6, -4.25); // porta
    for (const z of [-3.1, 3.2]) peca(onibus.detalhe, BORRACHA, 1.7, 0.6, 1.1, 0, 0.7, z);
    for (const z of [-5.02, 5.02]) peca(onibus.detalhe, PLASTICO, 2.52, 0.3, 0.16, 0, 0.62, z);
    rodasDe(onibus.detalhe, 1.13, [-3.1, 3.2], 0.5);
    luzesDe(onibus.luz, 5.1, 0.92, 0.82);


    // Moto de rua: quadro, tanque, guidão, farol, lanterna, rodas finas e piloto de capacete
    const moto = { pintura: new Lote(), detalhe: new Lote(), luz: new Lote() };
    {
      const { pintura: P, detalhe: D, luz: L } = moto;
      const esfera = new THREE.SphereGeometry(1, 10, 8);
      for (const z of [-0.68, 0.68]) {
        D.juntar(cilindro, matriz(0, 0.32, z, 0, 0.1, 0.32, 0.32), BORRACHA);        // pneu fino
        D.juntar(cilindro, matriz(0.0, 0.32, z, 0, 0.12, 0.2, 0.2), ACO);            // aro
      }
      barra(D, 0, [-0.68, 0.32], [-0.52, 0.98], 0.07, 0.06, ACO);                          // garfo
      barra(D, 0.12, [0.68, 0.32], [0.3, 0.55], 0.04, 0.05, 0x15151a);                          // balança
      peca(D, 0x15151a, 0.12, 0.1, 0.9, 0, 0.55, 0.05);                                // quadro
      peca(D, 0x2a2b33, 0.32, 0.3, 0.42, 0, 0.42, 0.02);                               // motor
      D.juntar(cilindro, matriz(0.18, 0.46, 0.0, 0, 0.1, 0.08, 0.08), ACO);
      peca(P, 0, 0.3, 0.2, 0.46, 0, 0.88, -0.2);                                       // tanque
      peca(P, 0, 0.26, 0.12, 0.34, 0, 0.82, 0.62);                                     // rabeta
      peca(D, 0x101014, 0.26, 0.09, 0.52, 0, 0.8, 0.28);                               // banco
      peca(D, 0x15151a, 0.74, 0.04, 0.05, 0, 1.02, -0.5);                              // guidão
      for (const lado of [-1, 1]) {
        peca(D, 0x15151a, 0.05, 0.12, 0.05, lado * 0.38, 1.06, -0.5);                  // manoplas e espelhos
        peca(D, 0x15151a, 0.14, 0.09, 0.02, lado * 0.42, 1.16, -0.5);
        peca(D, ACO, 0.07, 0.07, 0.62, lado * 0.2, 0.3, 0.55);                         // escapamento
        barra(D, lado * 0.2, [0.28, 0.42], [0.3, 0.5], 0.05, 0.05, ACO);
      }
      peca(L, 0xf4f8ff, 0.2, 0.2, 0.1, 0, 0.92, -0.64);                                // farol
      peca(L, 0xff1c3c, 0.18, 0.08, 0.05, 0, 0.84, 0.97);                              // lanterna
      // Piloto: tronco inclinado, braços no guidão, pernas, capacete com viseira
      barra(D, 0, [0.3, 0.88], [-0.12, 1.34], 0.36, 0.26, 0xd9782b);
      D.juntar(caixa, matriz(0, 1.28, 0.14, 0, 0.38, 0.5, 0.28), 0xd9782b);
      for (const lado of [-1, 1]) {
        barra(D, lado * 0.24, [-0.12, 1.26], [-0.5, 1.04], 0.09, 0.09, 0xd9782b);
        barra(D, lado * 0.2, [0.3, 0.86], [-0.1, 0.46], 0.14, 0.14, 0x1d2a4a);
      }
      D.juntar(esfera, matriz(0, 1.66, -0.1, 0, 0.19, 0.2, 0.22), 0xe9e9f0);
      D.juntar(caixa, matriz(0, 1.66, -0.28, 0, 0.26, 0.09, 0.08), 0x10131c);
    }

    // meio = metade do comprimento; pontos/raio = círculos de colisão
    return [
      { nome: 'hatch', ...hatch, qtd: 10, meio: 1.95, raio: 1.0, pontos: [-1.0, 1.0], massa: 1, y: 0.72, x: 0.55 },
      { nome: 'sedan', ...sedan, qtd: 8, meio: 2.3, raio: 1.0, pontos: [-1.35, 0, 1.35], massa: 1.1, y: 0.72, x: 0.55 },
      { nome: 'caminhonete', ...pickup, qtd: 5, meio: 2.45, raio: 1.05, pontos: [-1.45, 0, 1.45], massa: 1.5, y: 0.72, x: 0.55 },
      { nome: 'moto', ...moto, qtd: 6, meio: 1.0, raio: 0.45, pontos: [-0.5, 0.5], massa: 0.35, y: 0.88, x: 0 },
      { nome: 'onibus', ...onibus, qtd: 3, meio: 5.1, raio: 1.3, pontos: [-3.8, -1.9, 0, 1.9, 3.8], massa: 3, y: 0.92, x: 0.82 },
    ];
  }

  function criarTransito(cena, reflexo) {
    const modelos = ferramentas();
    const TOTAL = modelos.reduce((soma, m) => soma + m.qtd, 0);

    const matPintura = new THREE.MeshStandardMaterial({
      metalness: 0.6, roughness: 0.36, envMap: reflexo, envMapIntensity: 1.1,
    });
    const matDetalhe = new THREE.MeshLambertMaterial({ vertexColors: true });
    const matLuz = new THREE.MeshBasicMaterial({ vertexColors: true });
    const cores = [0x8a1f2b, 0xc9c9d6, 0x1d5c8f, 0x2f2f3a, 0xb8861f, 0x1f6b4a, 0xe8e8ee, 0x5a2f7a];
    const coresOnibus = [0x1456b8, 0x12804a, 0xb8321f];
    const corTemp = new THREE.Color();
    const malhas = [];

    function instancias(lote, material, qtd, semCor) {
      const geo = lote.geometria();
      if (semCor) geo.deleteAttribute('color'); // a cor vem de cada instância
      const m = new THREE.InstancedMesh(geo, material, qtd);
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      m.frustumCulled = false;
      cena.add(m);
      malhas.push(m);
      return m;
    }

    const carros = [];
    modelos.forEach((modelo) => {
      const pintura = instancias(modelo.pintura, matPintura, modelo.qtd, true);
      const partes = [pintura, instancias(modelo.detalhe, matDetalhe, modelo.qtd),
        instancias(modelo.luz, matLuz, modelo.qtd)];
      const paleta = modelo.nome === 'onibus' ? coresOnibus : cores;
      for (let i = 0; i < modelo.qtd; i++) {
        pintura.setColorAt(i, corTemp.set(paleta[(carros.length + i) % paleta.length]));
      }
      for (let i = 0; i < modelo.qtd; i++) {
        carros.push({
          modelo, partes, vaga: i, rua: 0, s: 0, sentido: 1, velocidade: 0, cruzeiro: 0,
          x: 0, z: 0, giro: 0, batido: 0, empurraX: 0, empurraZ: 0, freando: false,
        });
      }
    });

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
    const halosFrente = pontos(0xcfe8ff, 1.7);
    const halosTras = pontos(0xff2040, 1.4);
    const halosFreio = pontos(0xff1030, 3.1);   // acendem só quando o veículo está freando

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
        if (carros.every((o) => o === c || Math.hypot(o.x - v.x, o.z - v.z) > c.modelo.meio + o.modelo.meio + 10)) break;
      }
      const p = alvo(c);
      c.x = p.x;
      c.z = p.z;
      c.giro = p.giro;
      c.cruzeiro = c.modelo.nome === 'onibus' ? 7 + Math.random() * 3 : 9 + Math.random() * 8;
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

    // Há alguém logo à frente? (outro veículo ou o jogador)
    function bloqueado(c, jx, jz) {
      const fx = -Math.sin(c.giro);
      const fz = -Math.cos(c.giro);
      const naFrente = (x, z, folga) => {
        const dx = x - c.x;
        const dz = z - c.z;
        const adiante = dx * fx + dz * fz;
        return adiante > 0 && adiante < c.modelo.meio + folga && Math.abs(dx * fz - dz * fx) < 2.4;
      };
      if (naFrente(jx, jz, 9)) return true;
      for (const o of carros) {
        // Só respeita quem vai no mesmo sentido (evita travar nos cruzamentos)
        if (o !== c && Math.cos(o.giro - c.giro) > 0.5 && naFrente(o.x, o.z, o.modelo.meio + 7)) return true;
      }
      return false;
    }

    const objeto = new THREE.Object3D();
    function desenhar() {
      const hf = halosFrente.geometry.attributes.position;
      const ht = halosTras.geometry.attributes.position;
      const hb = halosFreio.geometry.attributes.position;
      carros.forEach((c, i) => {
        objeto.position.set(c.x, 0, c.z);
        objeto.rotation.y = c.giro;
        objeto.updateMatrix();
        for (const m of c.partes) m.setMatrixAt(c.vaga, objeto.matrix);
        const co = Math.cos(c.giro);
        const se = Math.sin(c.giro);
        const { meio, x, y } = c.modelo;
        const z = meio + 0.1;
        for (let k = 0; k < 2; k++) {
          const lx = k ? x : -x;
          hf.setXYZ(i * 2 + k, c.x + lx * co - z * se, y, c.z - lx * se - z * co);
          ht.setXYZ(i * 2 + k, c.x + lx * co + z * se, y + 0.06, c.z - lx * se + z * co);
          hb.setXYZ(i * 2 + k, c.x + lx * co + z * se, c.freando ? y + 0.06 : -50, c.z - lx * se + z * co);
        }
      });
      for (const m of malhas) m.instanceMatrix.needsUpdate = true;
      hf.needsUpdate = true;
      ht.needsUpdate = true;
      hb.needsUpdate = true;
    }

    const todos = [...malhas, halosFrente, halosTras, halosFreio];
    return {
      carros,
      molhar(v) {
        matPintura.roughness = THREE.MathUtils.lerp(0.36, 0.2, v);
        matPintura.envMapIntensity = THREE.MathUtils.lerp(1.1, 1.7, v);
      },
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
          c.freando = desejada < c.velocidade - 0.6;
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

  SLZ.carros = { criarReflexo, criarJogador, criarRastros, criarTransito };
})();
