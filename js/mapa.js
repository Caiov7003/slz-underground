/* =====================================================================
 * MAPA: malha de ruas, cenário e limites de onde o carro pode andar.
 *
 * Mapa inspirado em São Luís (nomes reais, traçado fictício).
 * Eixos: X = leste, -Z = norte (onde fica o mar).
 *
 * Desempenho: a cidade é dividida em blocos de 160 m. Cada bloco vira
 * poucas geometrias prontas, criadas uma única vez no carregamento.
 * ===================================================================== */
(function () {
  'use strict';
  const SLZ = window.SLZ;
  if (!window.THREE) return;
  const { aleatorio, textura, Lote, matriz } = SLZ;

  const BLOCO = 160;          // tamanho de cada pedaço do mapa (m)
  const ALCANCE = 290;        // além disso a neblina esconde tudo
  const CELULA = 40;          // grade usada para achar ruas próximas

  /* ---------------------------------------------------------------
   * 1. TRAÇADO DAS RUAS (listas de pontos [x, z])
   * ------------------------------------------------------------- */
  const zLitoranea = (x) => -270 + 35 * Math.sin(x / 150);

  function amostrar(de, ate, passo, fn) {
    const total = Math.round((ate - de) / passo);
    return Array.from({ length: total + 1 }, (_, i) => fn(de + (i * (ate - de)) / total));
  }

  function arco(cx, cz, raio, de, ate) {
    return amostrar(0, 1, 0.125, (t) => {
      const a = de + (ate - de) * t;
      return [cx + Math.cos(a) * raio, cz + Math.sin(a) * raio];
    });
  }

  function bezier(p0, p1, p2) {
    return amostrar(0, 1, 1 / 16, (t) => [0, 1].map(
      (k) => (1 - t) * (1 - t) * p0[k] + 2 * (1 - t) * t * p1[k] + t * t * p2[k]
    ));
  }

  const ruas = [];
  function rua(nome, meia, pontos) {
    ruas.push({ nome, meia, pontos, cruzamentos: [] });
  }

  rua('Av. Litorânea', 10, amostrar(-480, 480, 20, (x) => [x, zLitoranea(x)]));

  // Contorno com curvas nos dois cantos do sul
  rua('Av. dos Africanos', 8, [
    [-480, zLitoranea(-480)],
    ...arco(-390, 190, 90, Math.PI, Math.PI / 2),
    ...arco(390, 190, 90, Math.PI / 2, 0),
    [480, zLitoranea(480)],
  ]);

  rua('Av. dos Holandeses', 8, amostrar(-480, 480, 20, (x) => [x, -90 + 25 * Math.sin(x / 110)]));
  rua('Av. Colares Moreira', 8, [[-480, 100], [480, 100]]);
  rua('Av. Jerônimo de Albuquerque', 8, bezier([-160, 100], [20, 130], [160, 280]));

  [['Rua do Sol', -320], ['Rua Grande', -160], ['Rua do Giz', 0],
    ['Rua Portugal', 160], ['Rua da Estrela', 320]].forEach(([nome, x]) => {
    rua(nome, 7, [[x, zLitoranea(x)], [x, 280]]);
  });

  /* ---------------------------------------------------------------
   * 2. SEGMENTOS, GRADE DE BUSCA E CRUZAMENTOS
   * ------------------------------------------------------------- */
  const segmentos = [];
  ruas.forEach((r, indice) => {
    r.acumulado = [0];
    r.segmentos = [];
    for (let i = 0; i < r.pontos.length - 1; i++) {
      const [ax, az] = r.pontos[i];
      const [bx, bz] = r.pontos[i + 1];
      const comprimento = Math.hypot(bx - ax, bz - az);
      if (comprimento < 0.01) continue;
      const seg = {
        rua: indice, ax, az, bx, bz, comprimento, meia: r.meia,
        dx: (bx - ax) / comprimento, dz: (bz - az) / comprimento,
        inicio: r.acumulado[r.acumulado.length - 1],
      };
      r.segmentos.push(seg);
      r.acumulado.push(seg.inicio + comprimento);
      segmentos.push(seg);
    }
    r.comprimento = r.acumulado[r.acumulado.length - 1];
  });

  // Cruzamentos: onde um segmento de uma rua encontra o de outra
  const cruzamentos = [];
  for (let i = 0; i < segmentos.length; i++) {
    for (let j = i + 1; j < segmentos.length; j++) {
      const a = segmentos[i];
      const b = segmentos[j];
      if (a.rua === b.rua) continue;
      const det = a.dx * b.dz - a.dz * b.dx;
      if (Math.abs(det) < 0.05) continue; // quase paralelos
      const t = ((b.ax - a.ax) * b.dz - (b.az - a.az) * b.dx) / det;
      const u = ((b.ax - a.ax) * a.dz - (b.az - a.az) * a.dx) / det;
      if (t < -0.5 || t > a.comprimento + 0.5 || u < -0.5 || u > b.comprimento + 0.5) continue;

      const x = a.ax + a.dx * t;
      const z = a.az + a.dz * t;
      const repetido = cruzamentos.some((c) => Math.hypot(c.x - x, c.z - z) < 8 &&
        c.ruas.includes(a.rua) && c.ruas.includes(b.rua));
      if (repetido) continue;
      cruzamentos.push({ x, z, ruas: [a.rua, b.rua], raio: Math.max(a.meia, b.meia) + 4 });
      const sa = a.inicio + t;
      const sb = b.inicio + u;
      ruas[a.rua].cruzamentos.push({ s: sa, outra: b.rua, sOutra: sb });
      ruas[b.rua].cruzamentos.push({ s: sb, outra: a.rua, sOutra: sa });
    }
  }
  ruas.forEach((r) => r.cruzamentos.sort((a, b) => a.s - b.s));

  // Grade espacial: cada célula guarda o que está perto dela
  const grade = new Map();
  const chave = (cx, cz) => cx * 1000 + cz;
  function registrar(item, tipo, x1, z1, x2, z2, folga) {
    for (let cx = Math.floor((Math.min(x1, x2) - folga) / CELULA); cx <= Math.floor((Math.max(x1, x2) + folga) / CELULA); cx++) {
      for (let cz = Math.floor((Math.min(z1, z2) - folga) / CELULA); cz <= Math.floor((Math.max(z1, z2) + folga) / CELULA); cz++) {
        let celula = grade.get(chave(cx, cz));
        if (!celula) grade.set(chave(cx, cz), (celula = { segmentos: [], cruzamentos: [] }));
        celula[tipo].push(item);
      }
    }
  }
  segmentos.forEach((s) => registrar(s, 'segmentos', s.ax, s.az, s.bx, s.bz, 24));
  cruzamentos.forEach((c) => registrar(c, 'cruzamentos', c.x, c.z, c.x, c.z, 24));

  // Distância de um ponto até a beira da rua mais próxima (negativa = dentro).
  // O resultado é reaproveitado para não gerar lixo de memória a cada quadro.
  const achado = { margem: 0, x: 0, z: 0, raio: 0, rua: -1 };
  function consultar(x, z) {
    achado.margem = Infinity;
    achado.rua = -1;
    const celula = grade.get(chave(Math.floor(x / CELULA), Math.floor(z / CELULA)));
    if (!celula) return achado;
    let menorCentro = Infinity;
    for (const s of celula.segmentos) {
      const t = Math.max(0, Math.min(s.comprimento, (x - s.ax) * s.dx + (z - s.az) * s.dz));
      const px = s.ax + s.dx * t;
      const pz = s.az + s.dz * t;
      const d = Math.hypot(x - px, z - pz);
      if (d - s.meia < achado.margem) {
        achado.margem = d - s.meia;
        achado.x = px;
        achado.z = pz;
        achado.raio = s.meia;
      }
      if (d < s.meia && d < menorCentro) {
        menorCentro = d;
        achado.rua = s.rua;
      }
    }
    // Nos cruzamentos há uma área extra para facilitar as curvas
    for (const c of celula.cruzamentos) {
      const d = Math.hypot(x - c.x, z - c.z);
      if (d - c.raio < achado.margem) {
        achado.margem = d - c.raio;
        achado.x = c.x;
        achado.z = c.z;
        achado.raio = c.raio;
      }
    }
    return achado;
  }

  // Posição e direção a "s" metros do começo de uma rua
  function pontoNaRua(indice, s, saida) {
    const lista = ruas[indice].segmentos;
    let seg = lista[lista.length - 1];
    for (let i = 0; i < lista.length; i++) {
      if (s <= lista[i].inicio + lista[i].comprimento) { seg = lista[i]; break; }
    }
    const t = Math.max(0, Math.min(seg.comprimento, s - seg.inicio));
    saida.x = seg.ax + seg.dx * t;
    saida.z = seg.az + seg.dz * t;
    saida.dx = seg.dx;
    saida.dz = seg.dz;
    return saida;
  }

  // Nome do bairro para o HUD
  function bairro(x, z) {
    if (z < -170) return x < -160 ? "Ponta d'Areia" : x < 170 ? 'São Marcos' : 'Calhau';
    if (z < 40) return 'Renascença';
    return x < 0 ? 'Centro Histórico' : 'Cohama';
  }

  /* ---------------------------------------------------------------
   * 3. CONSTRUÇÃO DO CENÁRIO
   * ------------------------------------------------------------- */
  function criar(cena) {
    // ---------- Texturas e materiais compartilhados ----------
    function asfalto(faixasPorSentido) {
      const t = textura(256, 256, (c, w, h) => {
        c.fillStyle = '#23232e';
        c.fillRect(0, 0, w, h);
        for (let i = 0; i < 1800; i++) {
          const tom = Math.floor(aleatorio(22, 60));
          c.fillStyle = `rgb(${tom},${tom},${tom + 8})`;
          c.fillRect(aleatorio(0, w), aleatorio(0, h), 2, 2);
        }
        c.fillStyle = '#e8b62c'; // faixa dupla central
        c.fillRect(w / 2 - 5, 0, 3, h);
        c.fillRect(w / 2 + 2, 0, 3, h);
        c.fillStyle = '#c9cbe0';
        c.fillRect(5, 0, 4, h);
        c.fillRect(w - 9, 0, 4, h);
        if (faixasPorSentido > 1) {
          [w * 0.27, w * 0.73].forEach((x) => c.fillRect(x - 2, 0, 3, h * 0.45));
        }
      }, true);
      t.anisotropy = 4;
      return t;
    }

    const janelas = textura(128, 256, (c, w, h) => {
      c.fillStyle = '#0e0b1e';
      c.fillRect(0, 0, w, h);
      const cores = ['#ffd58a', '#7fd4ff', '#c79bff'];
      for (let y = 6; y < h - 6; y += 16) {
        for (let x = 6; x < w - 8; x += 16) {
          const acesa = aleatorio(0, 1) < 0.26;
          c.fillStyle = acesa ? cores[Math.floor(aleatorio(0, 3))] : '#1b1732';
          c.fillRect(x, y, 9, 8);
        }
      }
    }, true);

    const azulejo = textura(128, 128, (c) => {
      c.fillStyle = '#26407a';
      c.fillRect(0, 0, 128, 128);
      c.strokeStyle = '#7e9ad6';
      for (let x = 0; x < 128; x += 8) {
        for (let y = 0; y < 128; y += 8) c.strokeRect(x + 2, y + 2, 4, 4);
      }
      for (let x = 12; x < 128; x += 30) {
        for (const y of [22, 76]) {
          c.fillStyle = '#d9d4c4';
          c.fillRect(x - 2, y - 2, 18, 36);
          c.fillStyle = aleatorio(0, 1) < 0.5 ? '#ffcf7a' : '#171430';
          c.fillRect(x, y, 14, 32);
        }
      }
    }, true);

    const M = {
      pistaLarga: new THREE.MeshLambertMaterial({ map: asfalto(2), vertexColors: true }),
      pista: new THREE.MeshLambertMaterial({ map: asfalto(1), vertexColors: true }),
      solido: new THREE.MeshLambertMaterial({ vertexColors: true }),
      aceso: new THREE.MeshBasicMaterial({ vertexColors: true }),
      janelas: new THREE.MeshBasicMaterial({ map: janelas, vertexColors: true }),
      azulejo: new THREE.MeshBasicMaterial({ map: azulejo, color: 0xb8b8d0 }),
      poca: SLZ.materialLuz(0xffb35c, 0.28),
      halo: new THREE.PointsMaterial({
        map: SLZ.texturaBrilho, color: 0xffb35c, size: 3.6, transparent: true,
        blending: THREE.AdditiveBlending, depthWrite: false,
      }),
    };

    // ---------- Blocos ----------
    const blocos = new Map();
    function bloco(x, z) {
      const cx = Math.floor(x / BLOCO);
      const cz = Math.floor(z / BLOCO);
      const id = chave(cx, cz);
      let b = blocos.get(id);
      if (!b) {
        b = { x: (cx + 0.5) * BLOCO, z: (cz + 0.5) * BLOCO, lotes: {}, halos: [] };
        blocos.set(id, b);
      }
      return b;
    }
    function lote(x, z, material) {
      const b = bloco(x, z);
      return b.lotes[material] || (b.lotes[material] = new Lote());
    }

    // ---------- Geometrias base (reutilizadas em todas as cópias) ----------
    const caixa = new THREE.BoxGeometry(1, 1, 1);
    const haste = new THREE.CylinderGeometry(0.09, 0.16, 8, 5);
    haste.translate(0, 4, 0);
    const braco = new THREE.BoxGeometry(2.2, 0.12, 0.12);
    braco.translate(1.05, 8, 0);

    const tronco = [];
    for (let i = 0; i < 4; i++) {
      const seg = new THREE.CylinderGeometry(0.15 - i * 0.012, 0.2 - i * 0.012, 1.7, 5);
      seg.rotateZ(-i * 0.06);
      seg.translate(i * i * 0.1, 0.8 + i * 1.6, 0);
      tronco.push(seg);
    }
    const folhas = [];
    for (let i = 0; i < 7; i++) {
      const folha = new THREE.ConeGeometry(0.45, 3.2, 3);
      folha.scale(1, 1, 0.12);
      folha.rotateZ(-Math.PI / 2);
      folha.translate(1.6, 0, 0);
      folha.rotateZ(i % 2 ? 0.12 : -0.38);
      folha.rotateY((i / 7) * Math.PI * 2);
      folha.translate(0.95, 6.4, 0);
      folhas.push(folha);
    }

    // ---------- Ruas e calçadas ----------
    ruas.forEach((r, indice) => {
      const p = r.pontos;
      // Lateral de cada ponto (média dos segmentos vizinhos) para curvas sem falhas
      const lados = p.map((_, i) => {
        const a = p[Math.max(i - 1, 0)];
        const b = p[Math.min(i + 1, p.length - 1)];
        const d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        return [-(b[1] - a[1]) / d, (b[0] - a[0]) / d];
      });
      const desloca = (i, d) => [p[i][0] + lados[i][0] * d, p[i][1] + lados[i][1] * d];
      let percorrido = 0;
      for (let i = 0; i < p.length - 1; i++) {
        const total = Math.hypot(p[i + 1][0] - p[i][0], p[i + 1][1] - p[i][1]);
        if (total < 0.01) continue;
        // Trechos longos são fatiados para caberem nos blocos
        const fatias = Math.ceil(total / 30);
        for (let f = 0; f < fatias; f++) {
          const t0 = f / fatias;
          const t1 = (f + 1) / fatias;
          const mistura = (d, t) => {
            const a = desloca(i, d);
            const b = desloca(i + 1, d);
            return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
          };
          const mx = mistura(0, (t0 + t1) / 2)[0];
          const mz = mistura(0, (t0 + t1) / 2)[1];
          const v0 = (percorrido + total * t0) / (r.meia * 2);
          const v1 = (percorrido + total * t1) / (r.meia * 2);
          const w = r.meia;
          lote(mx, mz, r.meia > 8 ? 'pistaLarga' : 'pista').quad(
            mistura(-w, t0), mistura(w, t0), mistura(w, t1), mistura(-w, t1),
            0.02 + indice * 0.0015, [[0, v0], [1, v0], [1, v1], [0, v1]]
          );
          const c = w + 3.5; // calçada fica por baixo da pista
          lote(mx, mz, 'solido').quad(
            mistura(-c, t0), mistura(c, t0), mistura(c, t1), mistura(-c, t1),
            -0.02 + indice * 0.001, undefined, 0x4a4458
          );
        }
        percorrido += total;
      }
    });

    // Piso liso por cima dos cruzamentos
    cruzamentos.forEach((c) => {
      const w = Math.min(ruas[c.ruas[0]].meia, ruas[c.ruas[1]].meia) + 0.6;
      lote(c.x, c.z, 'solido').quad(
        [c.x - w, c.z - w], [c.x + w, c.z - w], [c.x + w, c.z + w], [c.x - w, c.z + w],
        0.045, undefined, 0x24242f
      );
    });

    // ---------- Postes (alternando os lados) ----------
    const ponto = {};
    ruas.forEach((r, indice) => {
      let lado = 1;
      for (let s = 16; s < r.comprimento; s += 30, lado = -lado) {
        pontoNaRua(indice, s, ponto);
        const nx = -ponto.dz * lado;
        const nz = ponto.dx * lado;
        const x = ponto.x + nx * (r.meia + 0.9);
        const z = ponto.z + nz * (r.meia + 0.9);
        if (consultar(x, z).margem < 0.4) continue; // cairia dentro de um cruzamento
        const giro = Math.atan2(nz, -nx); // braço apontando para a pista
        const m = matriz(x, 0, z, giro);
        lote(x, z, 'solido').juntar(haste, m, 0x3a3a52);
        lote(x, z, 'solido').juntar(braco, m, 0x3a3a52);
        const lx = x - nx * 2.1;
        const lz = z - nz * 2.1;
        lote(x, z, 'aceso').juntar(caixa, matriz(lx, 7.92, lz, giro, 0.7, 0.16, 0.34), 0xfff0c8);
        bloco(x, z).halos.push(lx, 7.85, lz);
        // Poça de luz falsa no chão: custa quase nada comparada a uma luz real
        const px = x - nx * 4;
        const pz = z - nz * 4;
        lote(x, z, 'poca').quad(
          [px - 7, pz - 7], [px + 7, pz - 7], [px + 7, pz + 7], [px - 7, pz + 7], 0.08
        );
      }
    });

    // ---------- Coqueiros ----------
    function coqueiro(x, z) {
      if (consultar(x, z).margem < 1.4) return;
      const m = matriz(x, 0, z, aleatorio(0, Math.PI * 2), 1, aleatorio(0.85, 1.3), 1);
      const destino = lote(x, z, 'solido');
      tronco.forEach((g) => destino.juntar(g, m, 0x4a3328));
      folhas.forEach((g) => destino.juntar(g, m, 0x17705c));
    }
    for (let x = -470; x <= 470; x += 17) {
      const z = zLitoranea(x);
      coqueiro(x + aleatorio(-3, 3), z - aleatorio(13, 20)); // praia
      if (Math.round(x / 17) % 3 === 0) coqueiro(x, z + 12.5);
    }
    for (let i = 0; i < 90; i++) coqueiro(aleatorio(-470, 470), aleatorio(-200, 270));

    // ---------- Quarteirões ----------
    function predio(x, z, largura, altura, fundo) {
      const tinta = aleatorio(0.75, 1.25);
      const cor = new THREE.Color(tinta, tinta, tinta);
      // Faces da caixa: +x, -x, +y, -y, +z, -z (6 vértices cada)
      lote(x, z, 'janelas').juntar(caixa, matriz(x, altura / 2, z, 0, largura, altura, fundo), cor,
        (i, u, v) => {
          const face = Math.floor(i / 6);
          if (face === 2 || face === 3) return [0.01, 0.01]; // telhado escuro
          const l = face < 2 ? fundo : largura;
          return [(u * l) / 16, (v * altura) / 32];
        });
    }
    function casarao(x, z, largura, fundo) {
      lote(x, z, 'azulejo').juntar(caixa, matriz(x, 3.5, z, 0, largura, 7, fundo));
      lote(x, z, 'solido').juntar(caixa, matriz(x, 7.3, z, 0, largura + 0.8, 0.7, fundo + 0.8), 0x7a3524);
    }
    for (let gx = -540; gx <= 540; gx += 22) {
      for (let gz = -280; gz <= 340; gz += 22) {
        const x = gx + aleatorio(-2, 2);
        const z = gz + aleatorio(-2, 2);
        if (z < zLitoranea(x) + 22) continue;          // praia e mar
        const largura = aleatorio(9, 15);
        const fundo = aleatorio(9, 15);
        // Recuo de 6 m para a câmera não atravessar paredes
        if (consultar(x, z).margem < Math.hypot(largura, fundo) / 2 + 5) continue;
        if (aleatorio(0, 1) < 0.1) continue;           // terreno vazio
        if (bairro(x, z) === 'Centro Histórico') casarao(x, z, largura, fundo);
        else predio(x, z, largura, aleatorio(8, z < -150 ? 34 : 22), fundo);
      }
    }

    // ---------- Placas dos bairros na Litorânea ----------
    [["PONTA D'AREIA", -260], ['SÃO MARCOS', -60], ['CALHAU', 220]].forEach(([nome, x]) => {
      const arte = textura(512, 128, (c, w, h) => {
        c.fillStyle = '#071a3d';
        c.fillRect(0, 0, w, h);
        c.strokeStyle = '#19c8ff';
        c.lineWidth = 8;
        c.strokeRect(8, 8, w - 16, h - 16);
        c.fillStyle = '#ffffff';
        c.font = 'bold 52px sans-serif';
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.fillText(nome + '  ↑', w / 2, h / 2);
      });
      const z = zLitoranea(x);
      const giro = Math.atan2(-1, -(zLitoranea(x + 1) - z));
      const portico = new THREE.Group();
      for (const px of [-10.8, 10.8]) {
        lote(x, z, 'solido').juntar(caixa,
          matriz(x + Math.cos(giro) * px, 3.8, z - Math.sin(giro) * px, giro, 0.25, 7.6, 0.25), 0x55557a);
      }
      lote(x, z, 'solido').juntar(caixa, matriz(x, 7.5, z, giro, 21.8, 0.25, 0.25), 0x55557a);
      const placa = new THREE.Mesh(new THREE.PlaneGeometry(7, 1.75),
        new THREE.MeshBasicMaterial({ map: arte, side: THREE.DoubleSide }));
      placa.position.set(4.5, 6.5, 0.2);
      portico.add(placa);
      portico.position.set(x, 0, z);
      portico.rotation.y = giro;
      cena.add(portico);
    });

    // ---------- Transforma os lotes em malhas prontas ----------
    const listaBlocos = [];
    blocos.forEach((b) => {
      const grupo = new THREE.Group();
      Object.entries(b.lotes).forEach(([nome, l]) => grupo.add(new THREE.Mesh(l.geometria(), M[nome])));
      if (b.halos.length) {
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(b.halos, 3));
        grupo.add(new THREE.Points(geo, M.halo));
      }
      grupo.matrixAutoUpdate = false;
      grupo.children.forEach((m) => { m.matrixAutoUpdate = false; });
      cena.add(grupo);
      listaBlocos.push({ x: b.x, z: b.z, grupo });
      b.lotes = null; // libera a memória usada na montagem
    });

    // ---------- Terreno e mar ----------
    const terra = new Lote();
    for (let x = -900; x < 900; x += 30) {
      terra.quad(
        [x, zLitoranea(x) - 24], [x + 30, zLitoranea(x + 30) - 24], [x + 30, 700], [x, 700],
        -0.1, undefined, 0x0d0b18
      );
      terra.quad(
        [x, zLitoranea(x) - 24], [x + 30, zLitoranea(x + 30) - 24],
        [x + 30, zLitoranea(x + 30) - 10], [x, zLitoranea(x) - 10],
        -0.06, undefined, 0x6b5646
      );
    }
    cena.add(new THREE.Mesh(terra.geometria(), M.solido));

    const ondas = textura(256, 256, (c, w, h) => {
      c.fillStyle = '#0a1238';
      c.fillRect(0, 0, w, h);
      for (let i = 0; i < 220; i++) {
        c.fillStyle = `rgba(${Math.floor(aleatorio(90, 170))},140,255,${aleatorio(0.1, 0.5)})`;
        c.fillRect(aleatorio(0, w), aleatorio(0, h), aleatorio(6, 26), 2);
      }
    }, true);
    ondas.repeat.set(60, 30);
    const mar = new THREE.Mesh(new THREE.PlaneGeometry(1800, 900),
      new THREE.MeshBasicMaterial({ map: ondas }));
    mar.rotation.x = -Math.PI / 2;
    mar.position.set(0, -0.5, -650);
    cena.add(mar);

    const ceu = criarCeu(cena);

    // Só desenha o que está perto: o resto sumiria na neblina de qualquer jeito
    return {
      atualizar(cameraPos, tempo) {
        for (const b of listaBlocos) {
          b.grupo.visible = Math.hypot(b.x - cameraPos.x, b.z - cameraPos.z) < ALCANCE + BLOCO * 0.71;
        }
        ceu.position.set(cameraPos.x, 0, cameraPos.z);
        ondas.offset.y = (tempo * 0.01) % 1;
      },
    };
  }

  // Céu, estrelas e lua acompanham a câmera; o horizonte fica fixo ao norte.
  function criarCeu(cena) {
    const ceu = new THREE.Group();
    const geo = new THREE.SphereGeometry(900, 20, 14);
    const topo = new THREE.Color(0x03020c);
    const horizonte = new THREE.Color(0x1a1038);
    const cores = [];
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const t = THREE.MathUtils.clamp(pos.getY(i) / 360, 0, 1);
      const cor = horizonte.clone().lerp(topo, Math.sqrt(t));
      cores.push(cor.r, cor.g, cor.b);
    }
    geo.setAttribute('color', new THREE.Float32BufferAttribute(cores, 3));
    const domo = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
      vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false,
    }));
    domo.renderOrder = -2;

    const estrelas = [];
    for (let i = 0; i < 500; i++) {
      const a = aleatorio(0, Math.PI * 2);
      const r = aleatorio(300, 700);
      estrelas.push(Math.cos(a) * r, aleatorio(110, 480), Math.sin(a) * r);
    }
    const geoEstrelas = new THREE.BufferGeometry();
    geoEstrelas.setAttribute('position', new THREE.Float32BufferAttribute(estrelas, 3));
    const pontos = new THREE.Points(geoEstrelas, new THREE.PointsMaterial({
      color: 0xcfd8ff, size: 1.4, sizeAttenuation: false, fog: false,
    }));

    const lua = new THREE.Mesh(new THREE.CircleGeometry(16, 24),
      new THREE.MeshBasicMaterial({ color: 0xe8edff, fog: false }));
    lua.position.set(190, 130, -520);
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({
      map: SLZ.texturaBrilho, color: 0x7f8cff, transparent: true, opacity: 0.6,
      blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
    }));
    halo.scale.set(130, 130, 1);
    halo.position.copy(lua.position);
    ceu.add(domo, pontos, lua, halo);
    cena.add(ceu);

    // Ponte iluminada e prédios do outro lado da água
    const silhueta = new Lote();
    const luzes = new Lote();
    const caixa = new THREE.BoxGeometry(1, 1, 1);
    for (let x = -520; x < -60; x += aleatorio(14, 24)) {
      const altura = aleatorio(18, 60);
      silhueta.juntar(caixa, matriz(x, altura / 2 - 2, -620, 0, aleatorio(9, 16), altura, 4), 0x0b0720);
      for (let i = 0; i < 6; i++) {
        luzes.juntar(caixa, matriz(x + aleatorio(-3, 3), aleatorio(3, altura - 5), -617, 0, 1.2, 1.2, 0.2), 0xffd98a);
      }
    }
    silhueta.juntar(caixa, matriz(210, 8, -630, 0, 420, 2, 4), 0x0b0720);
    for (let x = 10; x <= 420; x += 26) {
      silhueta.juntar(caixa, matriz(x, 3, -630, 0, 3, 10, 3), 0x0b0720);
      luzes.juntar(caixa, matriz(x, 11, -628, 0, 1.6, 1.6, 0.2), 0xffb35c);
    }
    const material = new THREE.MeshBasicMaterial({ vertexColors: true, fog: false });
    cena.add(new THREE.Mesh(silhueta.geometria(), material), new THREE.Mesh(luzes.geometria(), material));
    return ceu;
  }

  SLZ.mapa = { ruas, cruzamentos, consultar, pontoNaRua, bairro, zLitoranea, criar };
})();
