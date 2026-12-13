/* =====================================================================
 * INTERIOR DO CARRO (câmera em primeira pessoa, tecla C):
 * painel iluminado dos anos 2000 com velocímetro e conta-giros que
 * funcionam, volante que gira, mãos do piloto, retrovisor interno,
 * colunas, limpadores e gotas no para-brisa quando chove.
 * Só é desenhado na câmera interna (não pesa na terceira pessoa).
 * ===================================================================== */
(function () {
  'use strict';
  const SLZ = window.SLZ;
  if (!window.THREE) return;
  const { Lote, matriz } = SLZ;

  const caixa = new THREE.BoxGeometry(1, 1, 1);
  const bloco = (lote, l, a, p, x, y, z, cor) => lote.juntar(caixa, matriz(x, y, z, 0, l, a, p), cor);
  const giroX = new THREE.Quaternion();
  const eixoX = new THREE.Vector3(1, 0, 0);
  function barra(lote, x, [z1, y1], [z2, y2], largura, espessura, cor) {
    giroX.setFromAxisAngle(eixoX, -Math.atan2(y2 - y1, z2 - z1));
    lote.juntar(caixa, new THREE.Matrix4().compose(
      new THREE.Vector3(x, (y1 + y2) / 2, (z1 + z2) / 2), giroX,
      new THREE.Vector3(largura, espessura, Math.hypot(z2 - z1, y2 - y1))
    ), cor);
  }

  // Posição dos olhos do piloto, no espaço do carro
  const OLHOS = { x: -0.34, y: 1.3, z: 0.22 };

  /* ---------- Painel de instrumentos ---------- */
  const PAINEL_L = 512;
  const PAINEL_A = 224;
  function criarPainel() {
    const tela = document.createElement('canvas');
    tela.width = PAINEL_L;
    tela.height = PAINEL_A;
    const c = tela.getContext('2d');
    const textura = new THREE.CanvasTexture(tela);
    const INICIO = Math.PI * 0.75;
    const VARREDURA = Math.PI * 1.5;

    // Mostradores: fundo fixo desenhado uma vez só
    function fundo(cx, cy, r, maximo, passo, rotuloDiv, zonaVermelha) {
      const t = document.createElement('canvas');
      t.width = PAINEL_L;
      t.height = PAINEL_A;
      const g = t.getContext('2d');
      g.translate(cx, cy);
      const grad = g.createRadialGradient(0, 0, 4, 0, 0, r);
      grad.addColorStop(0, '#0c1a2c');
      grad.addColorStop(1, '#03060d');
      g.fillStyle = grad;
      g.beginPath();
      g.arc(0, 0, r + 4, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = '#3a4660';
      g.lineWidth = 4;
      g.stroke();
      g.font = 'bold 15px Orbitron, sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      for (let v = 0; v <= maximo; v += passo) {
        const a = INICIO + VARREDURA * (v / maximo);
        const grande = (v / passo) % 2 === 0;
        g.strokeStyle = zonaVermelha && v >= zonaVermelha ? '#ff4538' : '#bfe6ff';
        g.lineWidth = grande ? 3 : 1.5;
        g.beginPath();
        g.moveTo(Math.cos(a) * (r - 6), Math.sin(a) * (r - 6));
        g.lineTo(Math.cos(a) * (r - (grande ? 20 : 13)), Math.sin(a) * (r - (grande ? 20 : 13)));
        g.stroke();
        if (grande) {
          g.fillStyle = zonaVermelha && v >= zonaVermelha ? '#ff7468' : '#dff3ff';
          g.fillText(String(v / rotuloDiv), Math.cos(a) * (r - 36), Math.sin(a) * (r - 36));
        }
      }
      return t;
    }
    const faceRpm = fundo(138, 112, 96, 8000, 500, 1000, 6500);
    const faceVel = fundo(374, 112, 96, 320, 20, 1, 0);
    // (a face da velocidade só rotula de 40 em 40)
    const ponteiro = (cx, cy, a, r, cor) => {
      c.save();
      c.translate(cx, cy);
      c.rotate(a);
      c.fillStyle = cor;
      c.shadowColor = cor;
      c.shadowBlur = 8;
      c.beginPath();
      c.moveTo(-14, -2.5);
      c.lineTo(r, -1);
      c.lineTo(r, 1);
      c.lineTo(-14, 2.5);
      c.fill();
      c.restore();
      c.fillStyle = '#1c2230';
      c.beginPath();
      c.arc(cx, cy, 8, 0, Math.PI * 2);
      c.fill();
    };

    function desenhar(kmh, giro01, nitro, farol, chuva) {
      c.clearRect(0, 0, PAINEL_L, PAINEL_A);
      c.fillStyle = '#04060b';
      c.fillRect(0, 0, PAINEL_L, PAINEL_A);
      c.drawImage(faceRpm, 0, 0);
      c.drawImage(faceVel, 0, 0);
      const rpm = 850 + giro01 * 6600;
      ponteiro(138, 112, INICIO + VARREDURA * Math.min(rpm / 8000, 1), 84, '#ff8a2a');
      ponteiro(374, 112, INICIO + VARREDURA * Math.min(kmh / 320, 1), 84, '#ff8a2a');
      // Leitura digital
      c.textAlign = 'center';
      c.fillStyle = '#7dffe1';
      c.font = 'bold 38px Orbitron, sans-serif';
      c.fillText(String(Math.round(kmh)), 374, 176);
      c.font = 'bold 13px Orbitron, sans-serif';
      c.fillStyle = '#9fb4d6';
      c.fillText('km/h', 374, 196);
      c.fillText('x1000 rpm', 138, 176);
      // Centro: temperatura, combustível e luzes de aviso
      c.fillStyle = '#9fb4d6';
      c.font = 'bold 11px Orbitron, sans-serif';
      c.fillText('TEMP', 256, 62);
      c.fillText('COMB', 256, 112);
      for (const [y, v, cor] of [[72, 0.45, '#19c8ff'], [122, 0.68, '#ffcf3a']]) {
        c.fillStyle = '#1a2233';
        c.fillRect(220, y, 72, 8);
        c.fillStyle = cor;
        c.fillRect(220, y, 72 * v, 8);
      }
      const luz = (x, y, txt, ligada, cor) => {
        c.fillStyle = ligada ? cor : '#1d2433';
        c.font = 'bold 12px Orbitron, sans-serif';
        c.fillText(txt, x, y);
      };
      luz(232, 160, 'NITRO', nitro, '#19d8ff');
      luz(284, 160, 'FAROL', farol, '#4dff88');
      luz(256, 190, chuva ? 'LIMPADOR' : 'SLZ', chuva, '#ffcf3a');
      textura.needsUpdate = true;
    }
    return { textura, desenhar };
  }

  /* ---------- Gotas no para-brisa ---------- */
  function texturaGotas() {
    return SLZ.textura(512, 256, (c, w, h) => {
      for (let i = 0; i < 260; i++) {
        const x = Math.random() * w;
        const y = Math.random() * h * 0.78;
        const r = 1.2 + Math.random() * 3.2;
        const g = c.createRadialGradient(x - r * 0.3, y - r * 0.3, 0, x, y, r);
        g.addColorStop(0, 'rgba(255,255,255,0.85)');
        g.addColorStop(0.6, 'rgba(170,200,255,0.3)');
        g.addColorStop(1, 'rgba(120,150,230,0.05)');
        c.fillStyle = g;
        c.beginPath();
        c.ellipse(x, y, r, r * 1.25, 0, 0, Math.PI * 2);
        c.fill();
        if (Math.random() < 0.25) {      // trilha escorrendo
          c.fillStyle = 'rgba(170,200,255,0.12)';
          c.fillRect(x - 0.7, y, 1.4, 10 + Math.random() * 28);
        }
      }
    });
  }

  function criar(jogador, camera) {
    const grupo = new THREE.Group();
    grupo.visible = false;

    const escuro = new THREE.MeshLambertMaterial({ vertexColors: true });
    const lote = new Lote();
    const PAINEL = 0x14141c;
    // Medidas do cockpit: o carro .glb tem o para-brisa mais inclinado e a base do vidro em y≈1,04
    // (z≈-0,7); o painel fica abaixo disso e o olhar sai por cima, sem tampar o vidro.
    const glb = !!jogador.temModelo;
    // Modelos 3D da cabine (assets/models): painel, volante e mãos; cada um cai no desenho simples se faltar
    const DM = (SLZ.modelos && SLZ.modelos.dados) || {};
    const temDash = glb && !!DM.interior;
    const temVolante = glb && !!DM.volante;
    const temMaos = glb && !!DM.maos;
    // Material da cabine: um pouco de luz própria, já que dentro do carro de noite quase nada ilumina
    const clarear = (obj, emissivo, cor) => {
      obj.traverse((o) => {
        if (!o.isMesh) return;
        const antigos = Array.isArray(o.material) ? o.material : [o.material];
        const novos = antigos.map((m) => {
          const n = m.clone();
          n.side = THREE.DoubleSide;
          if (n.emissive) { n.emissive = new THREE.Color(emissivo); n.emissiveIntensity = 1; }
          if (cor !== undefined && !n.map) n.color = new THREE.Color(cor);
          n.metalness = Math.min(n.metalness || 0, 0.2);
          n.roughness = Math.max(n.roughness === undefined ? 0.8 : n.roughness, 0.6);
          n.envMap = null;
          n.userData = {};
          return n;
        });
        o.material = Array.isArray(o.material) ? novos : novos[0];
        o.frustumCulled = false;
      });
    };
    if (glb) Object.assign(OLHOS, { x: -0.34, y: 1.31, z: 0.04 });
    const P = glb
      ? { painelY: 0.99, painelH: 0.15, quadroY: 1.075, quadroZ: -0.62, capeloY: 1.25, voX: -0.34, voY: 0.95, voZ: -0.4,
          espelhoY: 1.31, espelhoZ: -0.3, limpY: 1.06, limpZ: -0.7,
          painelTopo: 1.05, painelZ: -0.62, maosEsc: 0.12, maosRotX: 0.08, maosX: 0, maosY: 0.0, maosZ: 0.03 }
      : { painelY: 1.075, painelH: 0.2, quadroY: 1.285, quadroZ: -0.7, capeloY: 1.215, voX: -0.34, voY: 1.16, voZ: -0.5,
          espelhoY: 1.385, espelhoZ: -0.46, limpY: 1.0, limpZ: -0.9 };
    SLZ.cockpit = { P };
    // Painel de instrumentos, console, portas, teto e colunas
    if (!temDash) bloco(lote, 1.44, P.painelH, 0.36, 0, P.painelY, -0.67, PAINEL);
    if (!temDash) bloco(lote, 0.52, glb ? 0.03 : 0.1, 0.16, -0.34, P.capeloY, -0.6, 0x0e0e14);             // capelo do painel
    bloco(lote, 0.26, 0.28, 0.8, 0, 0.8, -0.12, 0x191922);                   // console central
    bloco(lote, 0.04, 0.4, 1.7, -0.8, 0.82, 0.15, 0x1d1d28);                 // porta esquerda
    bloco(lote, 0.04, 0.4, 1.7, 0.8, 0.82, 0.15, 0x1d1d28);                  // porta direita
    bloco(lote, 0.05, 0.05, 1.4, -0.78, 1.04, 0.15, 0x2d2d3a);               // apoio de braço
    bloco(lote, 0.05, 0.05, 1.4, 0.78, 1.04, 0.15, 0x2d2d3a);
    if (!jogador.temModelo) {                                               // o carro .glb já tem teto e colunas
      bloco(lote, 1.4, 0.025, 1.8, 0, 1.465, 0.5, 0x23232e);                // forro do teto
      bloco(lote, 1.4, 0.04, 0.25, 0, 1.455, -0.5, 0x23232e);
    }
    for (const lado of jogador.temModelo ? [] : [-1, 1]) {
      barra(lote, lado * 0.74, [-0.93, 0.99], [-0.36, 1.46], 0.09, 0.08, 0x15151d);   // coluna A
      barra(lote, lado * 0.77, [0.36, 1.0], [0.34, 1.5], 0.06, 0.1, 0x15151d);          // coluna B
      barra(lote, lado * 0.74, [1.72, 1.02], [1.42, 1.44], 0.08, 0.17, 0x15151d);       // coluna C
    }
    grupo.add(new THREE.Mesh(lote.geometria(), escuro));

    let dash = null;
    if (temDash) {
      dash = DM.interior;
      clarear(dash, 0x07070b, 0x1c1c24);
      dash.position.set(0, P.painelTopo, P.painelZ);
      grupo.add(dash);
      // Fecha a fresta entre o topo do painel e o capô (por ali vazava a rua)
      const fresta = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.07),
        new THREE.MeshBasicMaterial({ color: 0x0b0b12, side: THREE.DoubleSide }));
      fresta.position.set(0, P.painelTopo - 0.01, P.painelZ - 0.2);
      fresta.rotation.x = -0.3;
      grupo.add(fresta);
      SLZ.cockpitFresta = fresta;
    }

    // Instrumentos
    const painel = criarPainel();
    const quadro = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 0.2),
      new THREE.MeshBasicMaterial({ map: painel.textura }));
    quadro.position.set(-0.34, P.quadroY, P.quadroZ);
    quadro.rotation.x = glb ? -0.75 : -0.3;
    if (glb) quadro.scale.setScalar(0.55);
    grupo.add(quadro);

    // Volante, com as mãos presas ao aro
    const volante = new THREE.Group();
    volante.position.set(P.voX, P.voY, P.voZ);
    volante.rotation.x = glb ? -0.6 : -0.42;
    if (glb && !temVolante) volante.scale.setScalar(0.85);
    const giroVolante = new THREE.Group();
    volante.add(giroVolante);
    let maosGrupo = null;
    if (temVolante) {
      const vol = DM.volante;
      clarear(vol, 0x08080c, 0x24242c);
      giroVolante.add(vol);
    }
    if (temMaos) {
      maosGrupo = new THREE.Group();
      maosGrupo.scale.setScalar(P.maosEsc);
      maosGrupo.rotation.set(P.maosRotX, Math.PI, 0);
      maosGrupo.position.set(P.maosX, P.maosY, P.maosZ);
      clarear(DM.maos, 0x1a110c);
      DM.maos.traverse((o) => { if (o.isMesh) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => { m.color.setHex(0xb89a85); if (m.specular) m.specular.setHex(0); m.roughness = 0.9; m.metalness = 0; }); });
      maosGrupo.add(DM.maos);
      giroVolante.add(maosGrupo);   // mesmo pivô do volante: as mãos giram junto
    }
    const aro = new Lote();
    const toro = new THREE.TorusGeometry(0.16, 0.021, 8, 28);
    aro.juntar(toro, new THREE.Matrix4(), 0x111116);
    bloco(aro, 0.3, 0.025, 0.025, 0, 0, 0, 0x1a1a22);
    bloco(aro, 0.025, 0.15, 0.025, 0, -0.075, 0, 0x1a1a22);
    const cubo = new THREE.CylinderGeometry(0.05, 0.06, 0.04, 14);
    cubo.rotateX(Math.PI / 2);
    aro.juntar(cubo, new THREE.Matrix4(), 0x20202a);
    if (!temVolante) giroVolante.add(new THREE.Mesh(aro.geometria(), escuro));
    const pele = new Lote();
    const manga = new Lote();
    const dedos = new THREE.SphereGeometry(1, 8, 6);
    for (const lado of [-1, 1]) {
      const px = lado * 0.158;
      pele.juntar(dedos, matriz(px, 0.015, 0.012, 0, 0.042, 0.05, 0.036), 0xc58b64);   // mão por cima do aro
      pele.juntar(dedos, matriz(px, -0.025, 0.0, 0, 0.034, 0.03, 0.03), 0xb67a54);     // polegar
      if (glb) barra(manga, px, [0.03, 0.0], [0.12, -0.08], 0.034, 0.034, 0x1d2a4a);    // antebraço curto
      else barra(manga, px, [0.03, 0.0], [0.17, -0.07], 0.05, 0.05, 0x1d2a4a);           // antebraço
    }
    if (!temMaos) giroVolante.add(new THREE.Mesh(pele.geometria(), escuro), new THREE.Mesh(manga.geometria(), escuro));
    jogador.carroceria.add(volante);   // o volante aparece também na terceira pessoa
    SLZ.cockpit = { P, volante, giroVolante, maosGrupo, quadro, grupo, dash };

    // Retrovisor interno com um reflexo estilizado da estrada atrás
    const espelhoTex = SLZ.textura(128, 40, (c, w, h) => {
      const g = c.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, '#2b3566');
      g.addColorStop(0.55, '#14183a');
      g.addColorStop(1, '#05060f');
      c.fillStyle = g;
      c.fillRect(0, 0, w, h);
      c.fillStyle = 'rgba(255,200,120,0.7)';
      for (const x of [14, 40, 78, 104]) c.fillRect(x, 16, 3, 3);
      c.fillStyle = 'rgba(255,60,80,0.8)';
      c.fillRect(60, 22, 4, 3);
      c.fillStyle = 'rgba(120,130,190,0.35)';
      c.fillRect(0, 26, w, 2);
    });
    const espelho = new THREE.Group();
    espelho.position.set(0, P.espelhoY, P.espelhoZ);
    const caixaEsp = new Lote();
    bloco(caixaEsp, 0.3, 0.085, 0.03, 0, 0, 0, 0x101015);
    bloco(caixaEsp, 0.02, 0.06, 0.02, 0, 0.07, -0.01, 0x101015);
    espelho.add(new THREE.Mesh(caixaEsp.geometria(), escuro));
    const vidro = new THREE.Mesh(new THREE.PlaneGeometry(0.27, 0.07), new THREE.MeshBasicMaterial({ map: espelhoTex }));
    vidro.position.z = 0.017;
    espelho.add(vidro);
    espelho.rotation.y = -0.18;
    if (glb) espelho.scale.setScalar(0.55);
    grupo.add(espelho);

    // Limpadores (descansam na base do vidro e sobem ao chover)
    const limpadores = [-0.5, 0.12].map((x) => {
      const pivo = new THREE.Group();
      pivo.position.set(x, P.limpY, P.limpZ);
      pivo.rotation.x = -0.69;                  // deitado sobre o para-brisa
      const haste = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.012, 0.022).translate(0.29, 0.012, 0),
        new THREE.MeshLambertMaterial({ color: 0x08080c }));
      pivo.add(haste);
      grupo.add(pivo);
      return haste;
    });

    // Gotas coladas na câmera (só quando chove)
    const gotas = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.9), new THREE.MeshBasicMaterial({
      map: texturaGotas(), transparent: true, opacity: 0, depthTest: false, depthWrite: false, fog: false,
    }));
    gotas.position.set(0, 0.07, -0.55);
    gotas.renderOrder = 50;
    gotas.visible = false;
    camera.add(gotas);

    jogador.carroceria.add(grupo);

    let fase = 0;
    let angulo = 0;
    let relogio = 0;
    return {
      olhos: OLHOS,
      grupo,
      visivel(sim) {
        grupo.visible = sim;
        if (jogador.modoInterno) jogador.modoInterno(sim);
        if (!sim) gotas.visible = false;
      },
      // direcao: -1 a 1 (volante). giroMotor: 0 a 1
      atualizar(dt, direcao, kmh, giroMotor, nitro, chuva, farolLigado = true) {
        giroVolante.rotation.z = -direcao * 1.7;
        relogio -= dt;
        if (relogio <= 0) {
          relogio = 1 / 24;
          painel.desenhar(kmh, giroMotor, nitro, farolLigado, chuva > 0.15);
        }
        // Limpador: um vai e vem completo por ciclo; sem chuva, volta ao repouso
        const querAndar = chuva > 0.15;
        if (querAndar || angulo > 0.02) fase += dt * (querAndar ? 2.6 : 3.5);
        const onda = 0.5 - 0.5 * Math.cos(fase);
        const meta = querAndar ? onda : 0;
        angulo += (meta - angulo) * Math.min(1, dt * 18);
        for (const l of limpadores) l.rotation.y = -1.25 * angulo;
        // Gotas se acumulam e somem quando a palheta passa
        const fica = querAndar ? 0.25 + 0.55 * (1 - onda * 0.9) : 0;
        gotas.visible = fica > 0.01 && grupo.visible;
        gotas.material.opacity = fica * Math.min(1, chuva * 1.4);
      },
    };
  }

  SLZ.interior = { criar, OLHOS };
})();
