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
   * 1. CARRO DO JOGADOR (peças agrupadas por material)
   * ------------------------------------------------------------- */
  function criarJogador(cena) {
    const carro = new THREE.Group();       // posição e direção
    const carroceria = new THREE.Group();  // inclina nas curvas
    carro.add(carroceria);

    // As faces extrudadas e as caixas usam o mesmo material, sem cor por vértice
    const pintura = new THREE.MeshPhongMaterial({ color: 0x2a35c8, specular: 0xaaccff, shininess: 90 });
    const vidro = new THREE.MeshPhongMaterial({ color: 0x070a18, specular: 0x88aaff, shininess: 120 });
    const preto = new THREE.MeshPhongMaterial({ color: 0x0b0b10, shininess: 20 });
    const cromo = new THREE.MeshPhongMaterial({ color: 0xaab0c8, specular: 0xffffff, shininess: 100 });
    const farol = new THREE.MeshBasicMaterial({ color: 0xeaf6ff });
    const lanterna = new THREE.MeshBasicMaterial({ color: 0xff1838 });
    const tubo = new THREE.MeshBasicMaterial({ color: 0xa23bff });

    const lotes = { pintura: new Lote(), preto: new Lote(), farol: new Lote(), lanterna: new Lote(), tubo: new Lote() };
    const identidade = new THREE.Matrix4();

    lotes.pintura.juntar(perfil([
      [-2.15, 0.34], [2.1, 0.34], [2.25, 0.55], [1.9, 0.74], [0.8, 0.92], [-1.55, 0.98], [-2.15, 0.9],
    ], 1.8), identidade);
    const cabine = new Lote();
    cabine.juntar(perfil([[-1.45, 0.96], [0.85, 0.92], [0.1, 1.38], [-0.75, 1.4]], 1.46), identidade);

    bloco(lotes.pintura, 1.5, 0.07, 0.9, 0, 1.46, 0.33);   // teto
    bloco(lotes.pintura, 1.95, 0.07, 0.42, 0, 1.3, 2.0);   // aerofólio
    for (const x of [-0.65, 0.65]) bloco(lotes.preto, 0.09, 0.3, 0.16, x, 1.13, 1.95);
    for (const x of [-0.98, 0.98]) bloco(lotes.preto, 0.12, 0.2, 2.3, x, 0.36, 0);
    bloco(lotes.preto, 1.9, 0.2, 0.25, 0, 0.34, -2.18);
    bloco(lotes.preto, 1.9, 0.26, 0.2, 0, 0.4, 2.18);
    for (const x of [-1.02, 1.02]) bloco(lotes.tubo, 0.06, 0.05, 2.2, x, 0.25, 0);

    const halosLanterna = [];
    for (const x of [-0.62, 0.62]) {
      bloco(lotes.farol, 0.42, 0.11, 0.12, x, 0.66, -2.17);
      bloco(lotes.lanterna, 0.52, 0.13, 0.08, x, 0.8, 2.23);
      const frente = halo(0xbfe4ff, 0.9);
      frente.position.set(x, 0.66, -2.3);
      const tras = halo(0xff1838, 1.1, 0.8);
      tras.position.set(x, 0.8, 2.32);
      halosLanterna.push(tras);
      carroceria.add(frente, tras);
    }
    const materiais = { pintura, preto, farol, lanterna, tubo };
    Object.entries(lotes).forEach(([nome, l]) => carroceria.add(new THREE.Mesh(l.geometria(), materiais[nome])));
    carroceria.add(new THREE.Mesh(cabine.geometria(), vidro));

    // Escapamentos e chamas do nitro
    const chamas = [];
    const geoChama = new THREE.ConeGeometry(0.11, 1.1, 8, 1, true);
    geoChama.rotateX(Math.PI / 2);
    geoChama.translate(0, 0, 0.55);
    const matChama = new THREE.MeshBasicMaterial({
      color: 0x55ccff, transparent: true, opacity: 0.85,
      blending: THREE.AdditiveBlending, depthWrite: false,
    });
    const geoCano = new THREE.CylinderGeometry(0.1, 0.1, 0.25, 10);
    geoCano.rotateX(Math.PI / 2);
    for (const x of [-0.5, 0.5]) {
      const cano = new THREE.Mesh(geoCano, cromo);
      cano.position.set(x, 0.42, 2.3);
      const chama = new THREE.Mesh(geoChama, matChama);
      chama.position.set(x, 0.42, 2.4);
      chama.visible = false;
      chamas.push(chama);
      carroceria.add(cano, chama);
    }

    // Rodas: o grupo externo esterça, o interno gira
    const rodas = [];
    const geoPneu = new THREE.CylinderGeometry(0.42, 0.42, 0.34, 18);
    geoPneu.rotateZ(Math.PI / 2);
    const geoAro = new THREE.CylinderGeometry(0.29, 0.29, 0.36, 14);
    geoAro.rotateZ(Math.PI / 2);
    for (const z of [-1.38, 1.38]) {
      for (const x of [-0.93, 0.93]) {
        const eixo = new THREE.Group();
        eixo.position.set(x, 0.42, z);
        const roda = new THREE.Group();
        const raios = new THREE.Mesh(caixa, preto);
        raios.scale.set(0.38, 0.07, 0.52);
        roda.add(new THREE.Mesh(geoPneu, preto), new THREE.Mesh(geoAro, cromo), raios);
        eixo.add(roda);
        carro.add(eixo);
        rodas.push({ eixo, roda, dianteira: z < 0 });
      }
    }

    // Neon e faróis são só brilho desenhado no chão (sem luzes reais)
    const matNeon = SLZ.materialLuz(0xa23bff, 1);
    carro.add(planoNoChao(4.6, 7, matNeon, 0.1));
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
      grupo: carro, carroceria, rodas, chamas, halosLanterna,
      pintar(cor) { pintura.color.set(cor); },
      neon(cor) { matNeon.color.set(cor); tubo.color.set(cor); },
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
      ponto.ex = x - 0.62 * c + 2.3 * s;
      ponto.ez = z + 0.62 * s + 2.3 * c;
      ponto.dx = x + 0.62 * c + 2.3 * s;
      ponto.dz = z - 0.62 * s + 2.3 * c;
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
            pos.setXYZ(i * 2, x, 0.72, z);
            pos.setXYZ(i * 2 + 1, x, 0.88, z);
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

    // Coloca o carro numa rua, longe o bastante do jogador para não "brotar" na frente
    function reposicionar(c, jx, jz, minimo) {
      for (let tentativa = 0; tentativa < 30; tentativa++) {
        c.rua = Math.floor(Math.random() * mapa.ruas.length);
        c.s = Math.random() * mapa.ruas[c.rua].comprimento;
        c.sentido = Math.random() < 0.5 ? -1 : 1;
        const p = alvo(c);
        const d = Math.hypot(p.x - jx, p.z - jz);
        const livre = carros.every((o) => o === c || Math.hypot(o.x - p.x, o.z - p.z) > 14);
        if (d > minimo && d < 320 && livre) break;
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
