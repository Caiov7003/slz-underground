/* =====================================================================
 * MAPA: malha de ruas, cenário e limites de onde o carro pode andar.
 *
 * Geografia de São Luís simplificada: os pontos abaixo são latitude e
 * longitude APROXIMADAS, reduzidas para a escala do jogo (1 m = ~3,3 m).
 * Eixos: X = leste, -Z = norte (Baía de São Marcos e oceano).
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
   * 1. GEOGRAFIA (pares [latitude, longitude])
   * ------------------------------------------------------------- */
  const ESCALA = 0.3;
  const ORIGEM = { lat: -2.505, lon: -44.275 };
  const projetar = ([lat, lon]) => [
    (lon - ORIGEM.lon) * 111200 * ESCALA,
    -(lat - ORIGEM.lat) * 110600 * ESCALA,
  ];

  // Contornos de terra firme. Entre os dois passa o Rio Anil.
  const terras = [
    // Margem norte: Ponta d'Areia, São Marcos, Calhau, Olho d'Água
    [
      [-2.4880, -44.3190], [-2.4850, -44.3125], [-2.4870, -44.3040], [-2.4885, -44.2960],
      [-2.4868, -44.2880], [-2.4856, -44.2790], [-2.4852, -44.2700], [-2.4838, -44.2610],
      [-2.4826, -44.2520], [-2.4800, -44.2440], [-2.4765, -44.2360], [-2.4728, -44.2280],
      [-2.4700, -44.2200], [-2.4690, -44.2140], [-2.5330, -44.2140], [-2.5300, -44.2640],
      [-2.5165, -44.2750], [-2.5135, -44.2850], [-2.5122, -44.2950], [-2.5100, -44.3030], [-2.5060, -44.3100],
      [-2.4975, -44.3165],
    ],
    // Margem sul: Centro Histórico e Beira-Mar
    [
      [-2.5235, -44.3105], [-2.5200, -44.3040], [-2.5215, -44.2960], [-2.5260, -44.2900],
      [-2.5258, -44.2855], [-2.5295, -44.2800], [-2.5360, -44.2760], [-2.5390, -44.2720], [-2.5420, -44.2600], [-2.5520, -44.2600],
      [-2.5520, -44.3060], [-2.5420, -44.3120], [-2.5300, -44.3130],
    ],
  ].map((t) => t.map(projetar));

  const ruas = [];
  function rua(nome, meia, geo, extra = {}) {
    ruas.push({ nome, meia, pontos: geo.map(projetar), cruzamentos: [], ...extra });
  }

  // Pontos de encontro entre as vias (compartilhados para as ruas se tocarem)
  const P = {
    pontaAreia: [-2.4897, -44.3085], lagoa: [-2.4945, -44.3015], saoFrancisco: [-2.5090, -44.2995],
    beiraMar: [-2.5232, -44.3003], holSaoMarcos: [-2.4925, -44.2800], holCalhau: [-2.4895, -44.2570],
    holOlho: [-2.4780, -44.2320], litInicio: [-2.4880, -44.2865], litMarcos: [-2.4874, -44.2740],
    litCalhau: [-2.4852, -44.2550], litOlho: [-2.4752, -44.2290], litFim: [-2.4726, -44.2215],
    renascenca: [-2.5000, -44.2960], cohafuma: [-2.5015, -44.2640], jaracati: [-2.5110, -44.2810],
    camboa: [-2.5272, -44.2870], pedro2: [-2.5283, -44.3065], deodoro: [-2.5300, -44.2960],
  };

  rua('Av. Litorânea', 10, [
    P.litInicio, [-2.4876, -44.2800], P.litMarcos, [-2.4869, -44.2680], [-2.4860, -44.2620],
    P.litCalhau, [-2.4838, -44.2470], [-2.4808, -44.2395], P.litOlho, P.litFim,
  ], { destaque: true });

  rua('Av. dos Holandeses', 9, [
    P.pontaAreia, P.lagoa, [-2.4935, -44.2915], P.holSaoMarcos, [-2.4922, -44.2685],
    P.holCalhau, [-2.4860, -44.2450], P.holOlho, [-2.4740, -44.2230], P.litFim,
  ]);

  rua('Av. Colares Moreira', 9, [
    P.saoFrancisco, P.renascenca, [-2.5008, -44.2850], [-2.5010, -44.2750], P.cohafuma,
    P.holCalhau,
  ]);

  rua('Av. Castelo Branco', 8, [P.pontaAreia, [-2.4980, -44.3070], [-2.5040, -44.3010], P.saoFrancisco]);
  rua('Ponte José Sarney', 8, [P.saoFrancisco, P.beiraMar], { ponte: true });
  rua('Av. Beira-Mar', 8, [
    P.pedro2, [-2.5252, -44.3068], [-2.5235, -44.3040], P.beiraMar, [-2.5245, -44.2955], P.camboa,
  ]);
  rua('Ponte Bandeira Tribuzi', 8, [P.camboa, P.jaracati], { ponte: true });
  rua('Av. Carlos Cunha', 8, [P.jaracati, [-2.5050, -44.2815], [-2.5008, -44.2850], P.holSaoMarcos]);

  // Ligações entre a Holandeses e a praia
  rua('Rua da Ponta d\'Areia', 7, [P.lagoa, [-2.4900, -44.2940], P.litInicio]);
  rua('Av. São Marcos', 7, [P.holSaoMarcos, [-2.4900, -44.2770], P.litMarcos]);
  rua('Av. do Calhau', 7, [P.holCalhau, P.litCalhau]);
  rua('Av. Mário Andreazza', 7, [P.holOlho, P.litOlho]);
  // Garage SLZ: rua sem saída que parte da Colares Moreira (a oficina fica no fim)
  rua('Rua da Oficina', 7, [[-2.5010, -44.2750], [-2.4992, -44.2750], [-2.4972, -44.2750]], { oficina: true });
  rua('Av. dos Africanos', 8, [P.cohafuma, [-2.5130, -44.2680], [-2.5140, -44.2760], P.jaracati]);

  // Centro Histórico
  rua('Rua Portugal', 7, [P.pedro2, [-2.5300, -44.3045], [-2.5302, -44.3010], P.deodoro]);
  rua('Rua Grande', 7, [P.deodoro, [-2.5340, -44.2905], [-2.5330, -44.2865], P.camboa]);
  rua('Rua do Sol', 7, [P.beiraMar, [-2.5268, -44.2985], P.deodoro]);
  rua('Rua de Nazaré', 7, [P.pedro2, [-2.5345, -44.3050], [-2.5350, -44.2990], P.deodoro]);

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
  // Ruas que apenas se emendam (ex.: avenida → ponte) também se conectam
  ruas.forEach((a, i) => {
    for (const s of [0, a.comprimento]) {
      const [x, z] = a.pontos[s ? a.pontos.length - 1 : 0];
      ruas.forEach((b, j) => {
        if (i === j) return;
        const k = b.pontos.findIndex(([bx, bz]) => Math.hypot(bx - x, bz - z) < 0.5);
        if (k < 0 || a.cruzamentos.some((c) => c.outra === j && Math.abs(c.s - s) < 8)) return;
        const sb = b.acumulado[k];
        a.cruzamentos.push({ s, outra: j, sOutra: sb });
        b.cruzamentos.push({ s: sb, outra: i, sOutra: s });
        cruzamentos.push({ x, z, ruas: [i, j], raio: Math.max(a.meia, b.meia) + 2 });
      });
    }
  });
  ruas.forEach((r) => r.cruzamentos.sort((a, b) => a.s - b.s));

  // Limites do mapa (usados no minimapa)
  const limites = { x0: Infinity, z0: Infinity, x1: -Infinity, z1: -Infinity };
  terras.flat().forEach(([x, z]) => {
    limites.x0 = Math.min(limites.x0, x);
    limites.x1 = Math.max(limites.x1, x);
    limites.z0 = Math.min(limites.z0, z);
    limites.z1 = Math.max(limites.z1, z);
  });

  // Um ponto está em terra firme?
  function emTerra(x, z) {
    return terras.some((p) => {
      let dentro = false;
      for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
        if ((p[i][1] > z) !== (p[j][1] > z) &&
            x < ((p[j][0] - p[i][0]) * (z - p[i][1])) / (p[j][1] - p[i][1]) + p[i][0]) dentro = !dentro;
      }
      return dentro;
    });
  }

  // Distância até a beira da rua mais próxima, sem limite (só para montar o cenário)
  function folgaDasRuas(x, z) {
    let menor = Infinity;
    for (const s of segmentos) {
      const t = Math.max(0, Math.min(s.comprimento, (x - s.ax) * s.dx + (z - s.az) * s.dz));
      menor = Math.min(menor, Math.hypot(x - s.ax - s.dx * t, z - s.az - s.dz * t) - s.meia);
    }
    return menor;
  }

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

  // Bairro mais próximo, para o HUD e para o estilo dos prédios
  const bairros = [
    ["Ponta d'Areia", -2.4915, -44.3070], ['São Francisco', -2.5070, -44.3010],
    ['Renascença', -2.5010, -44.2900], ['São Marcos', -2.4900, -44.2740],
    ['Calhau', -2.4880, -44.2520], ["Olho d'Água", -2.4770, -44.2280],
    ['Jaracati', -2.5080, -44.2790], ['Cohafuma', -2.5060, -44.2620],
    ['Centro Histórico', -2.5300, -44.3050], ['Centro', -2.5310, -44.2930],
  ].map(([nome, lat, lon]) => [nome, ...projetar([lat, lon])]);
  function bairro(x, z) {
    let nome = '';
    let menor = Infinity;
    for (const [n, bx, bz] of bairros) {
      const d = (bx - x) * (bx - x) + (bz - z) * (bz - z);
      if (d < menor) { menor = d; nome = n; }
    }
    return nome;
  }

  // Largada: na Litorânea, altura de São Marcos, faixa da direita
  function largada() {
    const r = ruas[0];
    const p = pontoNaRua(0, r.acumulado[2] + 20, {});
    return {
      x: p.x - p.dz * r.meia * 0.5,
      z: p.z + p.dx * r.meia * 0.5,
      giro: Math.atan2(-p.dx, -p.dz),
    };
  }

  // Garage SLZ: portal luminoso, vaga e prédio no fim da rua da oficina
  const oficina = (() => {
    const indice = ruas.findIndex((r) => r.oficina);
    const r = ruas[indice];
    const n = r.pontos.length;
    const [fx, fz] = r.pontos[n - 1];
    const [ax, az] = r.pontos[n - 2];
    const d = Math.hypot(fx - ax, fz - az);
    const dx = (fx - ax) / d;
    const dz = (fz - az) / d;
    const em = (s) => ({ x: fx - dx * s, z: fz - dz * s });
    return {
      indice, dx, dz, meia: r.meia, fimX: fx, fimZ: fz,
      portal: em(24), x: em(9).x, z: em(9).z,         // x, z = centro da vaga
      giroSaida: Math.atan2(dx, dz),                  // carro virado para fora da oficina
      raio: 40,
    };
  })();

  // Distância até a costa de mar aberto (do Olho d'Água à Ponta d'Areia).
  // Serve para subir o som das ondas quando o carro passa perto da praia.
  const costa = terras[0].slice(0, 14);
  function distanciaCosta(x, z) {
    let menor = Infinity;
    for (let i = 0; i < costa.length - 1; i++) {
      const [ax, az] = costa[i];
      const [bx, bz] = costa[i + 1];
      const l2 = (bx - ax) ** 2 + (bz - az) ** 2;
      const t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / l2));
      menor = Math.min(menor, Math.hypot(x - ax - (bx - ax) * t, z - az - (bz - az) * t));
    }
    return menor;
  }

  /* ---------------------------------------------------------------
   * 3. CONSTRUÇÃO DO CENÁRIO
   * ------------------------------------------------------------- */
  // Há mar logo ao norte? (não construir entre a Litorânea e a praia)
  const folgaDaPraia = (x, z) => z < projetar([-2.4780, 0])[1] + 400 && !emTerra(x, z - 55);

  function criar(cena, reflexo) {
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
      // Standard: o asfalto ganha brilho de molhado quando chove (ver molhar)
      pistaLarga: new THREE.MeshStandardMaterial({
        map: asfalto(2), vertexColors: true, roughness: 0.95, metalness: 0, envMap: reflexo, envMapIntensity: 0,
      }),
      pista: new THREE.MeshStandardMaterial({
        map: asfalto(1), vertexColors: true, roughness: 0.95, metalness: 0, envMap: reflexo, envMapIntensity: 0,
      }),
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

    // ---------- Relevo: máscara (0 = plano perto da água e das pontes) ----------
    {
      const C = 40;
      const x0 = limites.x0 - C * 4;
      const z0 = limites.z0 - C * 4;
      const w = Math.ceil((limites.x1 - limites.x0) / C) + 8;
      const h = Math.ceil((limites.z1 - limites.z0) / C) + 8;
      const dist = new Float32Array(w * h);
      const caixas = terras.map((p) => {
        let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
        p.forEach(([x, z]) => { a = Math.min(a, x); b = Math.min(b, z); c = Math.max(c, x); d = Math.max(d, z); });
        return [a, b, c, d];
      });
      for (let j = 0; j < h; j++) {
        for (let i = 0; i < w; i++) {
          const x = x0 + (i + 0.5) * C;
          const z = z0 + (j + 0.5) * C;
          let terra = false;
          for (let k = 0; k < terras.length && !terra; k++) {
            const bb = caixas[k];
            if (x < bb[0] || x > bb[2] || z < bb[1] || z > bb[3]) continue;
            const p = terras[k];
            let dentro = false;
            for (let a = 0, b = p.length - 1; a < p.length; b = a++) {
              if ((p[a][1] > z) !== (p[b][1] > z) &&
                  x < ((p[b][0] - p[a][0]) * (z - p[a][1])) / (p[b][1] - p[a][1]) + p[a][0]) dentro = !dentro;
            }
            terra = dentro;
          }
          dist[j * w + i] = terra ? 1e3 : 0;
        }
      }
      // Pontes e beira das pontes também ficam planas
      ruas.filter((r) => r.ponte).forEach((r) => {
        for (const sg of r.segmentos) {
          for (let t = 0; t <= sg.comprimento; t += C * 0.5) {
            const i = Math.floor((sg.ax + sg.dx * t - x0) / C);
            const j = Math.floor((sg.az + sg.dz * t - z0) / C);
            if (i >= 0 && j >= 0 && i < w && j < h) dist[j * w + i] = 0;
          }
        }
      });
      // Distância (em células) até a água: duas passadas
      const R2 = Math.SQRT2;
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
        let v = dist[j * w + i];
        if (i > 0) v = Math.min(v, dist[j * w + i - 1] + 1);
        if (j > 0) {
          v = Math.min(v, dist[(j - 1) * w + i] + 1);
          if (i > 0) v = Math.min(v, dist[(j - 1) * w + i - 1] + R2);
          if (i < w - 1) v = Math.min(v, dist[(j - 1) * w + i + 1] + R2);
        }
        dist[j * w + i] = v;
      }
      for (let j = h - 1; j >= 0; j--) for (let i = w - 1; i >= 0; i--) {
        let v = dist[j * w + i];
        if (i < w - 1) v = Math.min(v, dist[j * w + i + 1] + 1);
        if (j < h - 1) {
          v = Math.min(v, dist[(j + 1) * w + i] + 1);
          if (i < w - 1) v = Math.min(v, dist[(j + 1) * w + i + 1] + R2);
          if (i > 0) v = Math.min(v, dist[(j + 1) * w + i - 1] + R2);
        }
        dist[j * w + i] = v;
      }
      const dados = new Uint8Array(w * h);
      for (let k = 0; k < dados.length; k++) {
        const t = THREE.MathUtils.clamp((dist[k] - 2.5) / 6, 0, 1);
        dados[k] = Math.round(t * t * (3 - 2 * t) * 255);
      }
      SLZ.relevo.definir(dados, w, h, x0, z0, C);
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

    // ---------- Modelos 3D (.glb) instanciados ----------
    const D = (SLZ.modelos && SLZ.modelos.dados) || {};
    const povoadores = [];
    const ajustar = (m, extra) => {
      const c = m.clone();
      c.metalness = Math.min(c.metalness || 0, 0.15);
      c.roughness = Math.max(c.roughness || 0.8, 0.8);
      c.envMap = null;
      c.userData = {};
      if (extra) Object.assign(c, extra);
      return c;
    };
    const partesDe = (obj, geoFn) => {
      const l = [];
      obj.traverse((o) => {
        if (o.isMesh) l.push({ geometria: geoFn ? geoFn(o.geometry) : o.geometry, material: ajustar(o.material) });
      });
      return l;
    };
    const novoPov = (partes, capacidade, raio) => {
      const p = SLZ.povoar.criar(cena, partes, capacidade, raio);
      povoadores.push(p);
      return p;
    };
    let poste = null;
    if (D.poste) {
      let eixoX = 0;
      let eixoZ = 0;
      let pontas = null;
      D.poste.traverse((o) => {
        if (o.isMesh) {
          const p = o.geometry.attributes.position;
          let n = 0;
          for (let i = 0; i < p.count; i++) if (p.getY(i) < 0.6) { eixoX += p.getX(i); eixoZ += p.getZ(i); n++; }
          eixoX /= n || 1; eixoZ /= n || 1;
        }
        if (o.userData && o.userData.pontas) pontas = o.userData.pontas;
      });
      pontas = (pontas || [[-2.1, 8, 0], [2.1, 8, 0]]).map(([x, y, z]) => [x - eixoX, y, z - eixoZ]);
      poste = {
        pontas,
        pov: novoPov(partesDe(D.poste, (g) => g.clone().translate(-eixoX, 0, -eixoZ)), 220, 230),
      };
    }
    let palma = null;
    if (D.palmeira) palma = { pov: novoPov(partesDe(D.palmeira).map((p) => { p.material.side = THREE.DoubleSide; return p; }), 160, 190) };
    const protos = [];
    if (D.predios) {
      D.predios.children.forEach((no) => {
        const info = no.userData || {};
        if (!info.altura) return;
        protos.push({
          nome: no.name.replace(/^p_/, ''), largura: info.largura, altura: info.altura, fundo: info.fundo,
          pov: novoPov(partesDe(no, (g) => g), 260, 330),
        });
      });
    }
    const protoPor = (nome) => protos.find((p) => p.nome === nome);
    let estrada = null;
    if (D.estrada) {
      const partes = partesDe(D.estrada);
      partes.forEach((p) => {
        p.material.envMap = reflexo;
        p.material.envMapIntensity = 0;
        p.material.color.setScalar(0.8);
      });
      estrada = { pov: novoPov(partes, 420, 270), materiais: partes.map((p) => p.material) };
    }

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
        if (poste) {
          poste.pov.adicionar(x, z, giro);
          const co = Math.cos(giro);
          const si = Math.sin(giro);
          for (const [tx, ty, tz] of poste.pontas) {
            bloco(x, z).halos.push(x + tx * co + tz * si, ty - 0.1, z - tx * si + tz * co);
          }
          const px = x - nx * 4;
          const pz = z - nz * 4;
          lote(x, z, 'poca').quad([px - 7, pz - 7], [px + 7, pz - 7], [px + 7, pz + 7], [px - 7, pz + 7], 0.08);
          continue;
        }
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

    // ---------- Pontes: muretas e pilares sobre a água ----------
    ruas.filter((r) => r.ponte).forEach((r) => {
      const indice = ruas.indexOf(r);
      for (let d = 10; d < r.comprimento - 5; d += 8) {
        pontoNaRua(indice, d, ponto);
        const giro = Math.atan2(ponto.dx, ponto.dz);
        for (const lado of [-1, 1]) {
          const x = ponto.x - ponto.dz * (r.meia + 0.5) * lado;
          const z = ponto.z + ponto.dx * (r.meia + 0.5) * lado;
          if (consultar(x, z).margem < 0.2) continue; // abertura nas cabeceiras
          lote(x, z, 'solido').juntar(caixa, matriz(x, 0.55, z, giro, 0.35, 1.1, 8), 0x8b86a8);
          lote(x, z, 'aceso').juntar(caixa, matriz(x, 1.14, z, giro, 0.12, 0.08, 8), 0x19c8ff);
        }
        if (Math.round(d / 8) % 4 === 0 && !emTerra(ponto.x, ponto.z)) {
          lote(ponto.x, ponto.z, 'solido').juntar(caixa,
            matriz(ponto.x, -1, ponto.z, giro, r.meia * 1.6, 1.8, 2.5), 0x55507a);
        }
      }
    });

    // ---------- Coqueiros (orla e canteiros) ----------
    function coqueiro(x, z) {
      if (!emTerra(x, z) || consultar(x, z).margem < 1.4) return;
      if (palma) {
        const e = aleatorio(0.8, 1.25);
        palma.pov.adicionar(x, z, aleatorio(0, Math.PI * 2), e, e * aleatorio(0.9, 1.15), e);
        return;
      }
      const m = matriz(x, 0, z, aleatorio(0, Math.PI * 2), 1, aleatorio(0.85, 1.3), 1);
      const destino = lote(x, z, 'solido');
      tronco.forEach((g) => destino.juntar(g, m, 0x4a3328));
      folhas.forEach((g) => destino.juntar(g, m, 0x17705c));
    }
    ruas.forEach((r, indice) => {
      if (r.ponte) return;
      const passo = r.destaque ? 14 : 55;
      for (let d = 8; d < r.comprimento; d += passo) {
        pontoNaRua(indice, d, ponto);
        for (const lado of r.destaque ? [-1, 1] : [1]) {
          const longe = r.meia + aleatorio(2, 5);
          coqueiro(ponto.x - ponto.dz * longe * lado, ponto.z + ponto.dx * longe * lado);
        }
      }
    });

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
    // Giro que vira a fachada (+z do modelo) para a rua mais próxima
    function orientar(x, z) {
      let menor = Infinity;
      let gx = 0;
      let gz = 1;
      for (const sg of segmentos) {
        const t = Math.max(0, Math.min(sg.comprimento, (x - sg.ax) * sg.dx + (z - sg.az) * sg.dz));
        const px = sg.ax + sg.dx * t;
        const pz = sg.az + sg.dz * t;
        const d = Math.hypot(x - px, z - pz);
        if (d < menor) { menor = d; gx = px - x; gz = pz - z; }
      }
      return Math.atan2(gx, gz);
    }
    const alturas = { "Ponta d'Areia": 40, 'Renascença': 36, 'São Marcos': 24, 'São Francisco': 24 };
    for (let gx = limites.x0; gx <= limites.x1; gx += 21) {
      for (let gz = limites.z0; gz <= limites.z1; gz += 21) {
        const x = gx + aleatorio(-2, 2);
        const z = gz + aleatorio(-2, 2);
        const largura = aleatorio(9, 14);
        const fundo = aleatorio(9, 14);
        const raio = Math.hypot(largura, fundo) / 2;
        // Só em terra firme (com folga da água)
        if (![[1, 1], [-1, 1], [1, -1], [-1, -1]].every(([a, b]) => emTerra(x + a * 10, z + b * 10))) continue;
        const folga = folgaDasRuas(x, z);
        // Recuo de 6 m para a câmera não atravessar paredes; longe das ruas não precisa
        if (folga < raio + 5 || folga > 75) continue;
        if (aleatorio(0, 1) < 0.12) continue;
        // Entre a Litorânea e o mar fica a areia da praia
        if (folgaDaPraia(x, z)) continue;
        const nome = bairro(x, z);
        if (protos.length) {
          const baixos = ['Laundrette', 'PawnShop1', 'Liquor'];
          const altos = ['Paramount1', 'Filler_Housing', 'Filler_GunShop', 'Clinic2', 'group84'];
          const historico = nome === 'Centro Histórico';
          const lista = (historico ? baixos : altos.concat(baixos.slice(0, 2))).map((n) => protos.find((p) => p.nome.endsWith(n))).filter(Boolean);
          const pr = lista[Math.floor(aleatorio(0, lista.length)) % lista.length];
          const alvo = historico ? aleatorio(7, 11) : aleatorio(12, alturas[nome] || 24);
          // Escala uniforme no chão (janelas não ficam espremidas) e altura no máximo 1,7x maior
          const e = THREE.MathUtils.clamp(Math.min(largura * 1.15 / pr.largura, fundo * 1.15 / pr.fundo), 0.3, 0.85);
          const sy = THREE.MathUtils.clamp(alvo / pr.altura, e * 0.85, e * 1.7);
          pr.pov.adicionar(x, z, orientar(x, z), e, sy, e);
        } else if (nome === 'Centro Histórico') casarao(x, z, largura, fundo);
        else predio(x, z, largura, aleatorio(7, alturas[nome] || 18), fundo);
      }
    }

    // ---------- Vias com o modelo estrada.glb (por cima do asfalto procedural) ----------
    if (estrada) {
      ruas.forEach((r, indice) => {
        const larg = r.meia * 2;
        const comp = larg * 1.5;
        for (let d = comp / 2; d < r.comprimento - comp * 0.3; d += comp) {
          // Cruzamentos ficam com o piso liso procedural
          // A via principal passa reto; só a secundária abre espaço no cruzamento
          if (r.cruzamentos.some((c) => {
            const o = ruas[c.outra];
            return (o.meia > r.meia || (o.meia === r.meia && c.outra < indice)) && Math.abs(c.s - d) < o.meia + comp * 0.5;
          })) continue;
          pontoNaRua(indice, d, ponto);
          estrada.pov.adicionar(ponto.x, ponto.z, Math.atan2(ponto.dx, ponto.dz), larg, 1, larg, 0.05 + r.meia * 0.006 + indice * 0.0004);
        }
      });
    }

    // ---------- Orla: fileira baixa de restaurantes e quiosques na Litorânea ----------
    if (protos.length) {
      const lit = ruas.findIndex((r) => r.nome === 'Av. Litorânea');
      const baixos = ['Laundrette', 'PawnShop1', 'Liquor'].map((n) => protos.find((p) => p.nome.endsWith(n))).filter(Boolean);
      for (let d = 30; lit >= 0 && d < ruas[lit].comprimento - 30; d += 38) {
        pontoNaRua(lit, d, ponto);
        for (const lado of [-1, 1]) {
          const off = ruas[lit].meia + 11;
          const x = ponto.x - ponto.dz * off * lado;
          const z = ponto.z + ponto.dx * off * lado;
          if (!emTerra(x, z) || consultar(x, z).margem < 4 || !folgaDaPraia(x, z)) continue;
          const pr = baixos[Math.floor(aleatorio(0, baixos.length)) % baixos.length];
          const e = aleatorio(0.45, 0.55);
          pr.pov.adicionar(x, z, Math.atan2(ponto.x - x, ponto.z - z), e, e * aleatorio(0.9, 1.3), e);
        }
      }
    }

    // ---------- Placas ----------
    [["PONTA D'AREIA", 1, 50], ['SÃO MARCOS', 0, 90], ['CALHAU', 0, 640], ["OLHO D'ÁGUA", 0, 1380],
      ['CENTRO', 4, 30]].forEach(([nome, indice, d]) => {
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
      pontoNaRua(indice, Math.min(d, ruas[indice].comprimento - 20), ponto);
      const { x, z } = ponto;
      const meia = ruas[indice].meia + 0.8;
      const giro = Math.atan2(-ponto.dx, -ponto.dz);
      for (const px of [-meia, meia]) {
        lote(x, z, 'solido').juntar(caixa,
          matriz(x + Math.cos(giro) * px, 3.8, z - Math.sin(giro) * px, giro, 0.25, 7.6, 0.25), 0x55557a);
      }
      lote(x, z, 'solido').juntar(caixa, matriz(x, 7.5, z, giro, meia * 2, 0.25, 0.25), 0x55557a);
      const portico = new THREE.Group();
      const placa = new THREE.Mesh(new THREE.PlaneGeometry(7, 1.75),
        new THREE.MeshBasicMaterial({ map: arte }));
      placa.position.set(meia * 0.45, 6.5, 0.2);
      portico.add(placa);
      portico.position.set(x, 0, z);
      portico.rotation.y = giro;
      cena.add(portico);
    });

    // ---------- Garage SLZ: prédio, portal luminoso, vaga e letreiro ----------
    const extrasOficina = new THREE.Group();
    {
      const o = oficina;
      const giroO = Math.atan2(-o.dx, -o.dz);          // fachada voltada para a rua
      const lx = -o.dz;                                 // lateral da rua
      const lz = o.dx;
      const ponto = (s, lado = 0, y = 0) => [o.fimX - o.dx * s + lx * lado, y, o.fimZ - o.dz * s + lz * lado];
      const centro = ponto(-9);
      const L = (x, z) => lote(x, z, 'solido');
      const A = (x, z) => lote(x, z, 'aceso');
      const [cx, , cz] = centro;
      L(cx, cz).juntar(caixa, matriz(cx, 4.2, cz, giroO, 26, 8.4, 14), 0x2b2446);
      L(cx, cz).juntar(caixa, matriz(cx, 8.6, cz, giroO, 27, 0.5, 15), 0x1a1530);
      // Portões de enrolar e frisos de neon na fachada
      const [fx0, , fz0] = ponto(-1.95);
      [-8, 0, 8].forEach((lado) => {
        const [px, , pz] = ponto(-1.95, lado);
        L(px, pz).juntar(caixa, matriz(px, 2.3, pz, giroO, 6, 4.6, 0.25), 0x0f0b20);
        A(px, pz).juntar(caixa, matriz(px, 4.75, pz, giroO, 6.2, 0.18, 0.3), lado ? 0x19c8ff : 0xa23bff);
      });
      A(fx0, fz0).juntar(caixa, matriz(fx0, 0.2, fz0, giroO, 26, 0.16, 0.3), 0xa23bff);
      A(fx0, fz0).juntar(caixa, matriz(fx0, 8.35, fz0, giroO, 27, 0.18, 0.3), 0x19c8ff);
      // Portal sobre a rua
      const [qx, , qz] = ponto(24);
      const meia = o.meia;
      [-1, 1].forEach((lado) => {
        const [px, , pz] = ponto(24, lado * (meia + 0.9));
        L(px, pz).juntar(caixa, matriz(px, 3.6, pz, giroO, 0.6, 7.2, 0.6), 0x241c40);
        A(px, pz).juntar(caixa, matriz(px, 3.6, pz, giroO, 0.16, 7.2, 0.8), 0x19c8ff);
      });
      A(qx, qz).juntar(caixa, matriz(qx, 7.4, qz, giroO, meia * 2 + 2.6, 0.55, 0.7), 0xa23bff);
      A(qx, qz).juntar(caixa, matriz(qx, 6.95, qz, giroO, meia * 2 + 1.8, 0.1, 0.8), 0x19c8ff);

      // Letreiro "GARAGE SLZ" na fachada (de longe se vê o neon no fim da rua)
      const arte = textura(512, 128, (c, w, h) => {
        c.fillStyle = '#0b0720';
        c.fillRect(0, 0, w, h);
        c.strokeStyle = '#a23bff';
        c.lineWidth = 6;
        c.strokeRect(6, 6, w - 12, h - 12);
        SLZ.iconeOficina(c, 70, h / 2, 40);
        c.shadowColor = '#19c8ff';
        c.shadowBlur = 18;
        c.fillStyle = '#e8f6ff';
        c.font = '700 58px Orbitron, sans-serif';
        c.textAlign = 'left';
        c.textBaseline = 'middle';
        c.fillText('GARAGE SLZ', 130, h / 2 + 3);
      });
      const [sx, , sz] = ponto(-2.2, 0);
      const letreiro = new THREE.Mesh(new THREE.PlaneGeometry(14, 3.5),
        new THREE.MeshBasicMaterial({ map: arte }));
      letreiro.position.set(sx, 6.55, sz);
      letreiro.rotation.y = giroO;
      // Véu do portal: cortina de luz atravessada pelo carro
      const veuTextura = textura(64, 128, (c, w, h) => {
        const g = c.createLinearGradient(0, 0, 0, h);
        g.addColorStop(0, 'rgba(255,255,255,0.9)');
        g.addColorStop(0.5, 'rgba(255,255,255,0.18)');
        g.addColorStop(1, 'rgba(255,255,255,0.05)');
        c.fillStyle = g;
        c.fillRect(0, 0, w, h);
        c.fillStyle = 'rgba(255,255,255,0.25)';
        for (let x = 4; x < w; x += 8) c.fillRect(x, 0, 1, h);
      });
      const veu = new THREE.Mesh(new THREE.PlaneGeometry(meia * 2, 7),
        new THREE.MeshBasicMaterial({
          map: veuTextura, color: 0x9a5bff, transparent: true, opacity: 0.35, side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending, depthWrite: false,
        }));
      veu.position.set(qx, 3.5, qz);
      veu.rotation.y = giroO;
      // Marca luminosa no chão da vaga
      const vaga = new THREE.Mesh(new THREE.PlaneGeometry(13, 13), SLZ.materialLuz(0x19c8ff, 0.55));
      vaga.rotation.x = -Math.PI / 2;
      vaga.position.set(o.x, 0.13, o.z);
      extrasOficina.add(letreiro, veu, vaga);
      extrasOficina.userData = { veu, vaga };
      cena.add(extrasOficina);
    }

    // ---------- Terreno: triângulos pequenos para acompanhar o relevo ----------
    terras.forEach((poligono) => {
      const pontos = poligono.map(([x, z]) => new THREE.Vector2(x, z));
      const pilha = THREE.ShapeUtils.triangulateShape(pontos, []).map(([a, b, c]) => [poligono[a], poligono[b], poligono[c]]);
      while (pilha.length) {
        const t = pilha.pop();
        let maior = 0;
        let ia = 0;
        for (let i = 0; i < 3; i++) {
          const a = t[i];
          const b = t[(i + 1) % 3];
          const l = Math.hypot(a[0] - b[0], a[1] - b[1]);
          if (l > maior) { maior = l; ia = i; }
        }
        if (maior > 56) {
          const a = t[ia];
          const b = t[(ia + 1) % 3];
          const c = t[(ia + 2) % 3];
          const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
          pilha.push([a, m, c], [m, b, c]);
        } else {
          lote((t[0][0] + t[1][0] + t[2][0]) / 3, (t[0][1] + t[1][1] + t[2][1]) / 3, 'solido')
            .tri(t[0], t[1], t[2], -0.1, 0x0d0b18);
        }
      }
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

    // ---------- Terra firme e mar ----------
    const terreno = new Lote();
    const areia = new Lote();
    terras.forEach((poligono) => {
      // Faixa de areia/cais acompanhando a costa, voltada para dentro da terra
      poligono.forEach((a, i) => {
        const b = poligono[(i + 1) % poligono.length];
        const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
        let nx = -(b[1] - a[1]) / d;
        let nz = (b[0] - a[0]) / d;
        if (!emTerra((a[0] + b[0]) / 2 + nx * 2, (a[1] + b[1]) / 2 + nz * 2)) { nx = -nx; nz = -nz; }
        areia.quad(a, b, [b[0] + nx * 12, b[1] + nz * 12], [a[0] + nx * 12, a[1] + nz * 12],
          -0.07, undefined, 0x6b5646);
      });
    });
    cena.add(new THREE.Mesh(terreno.geometria(), M.solido), new THREE.Mesh(areia.geometria(), M.solido));

    const ondas = textura(256, 256, (c, w, h) => {
      c.fillStyle = '#0a1238';
      c.fillRect(0, 0, w, h);
      for (let i = 0; i < 220; i++) {
        c.fillStyle = `rgba(${Math.floor(aleatorio(90, 170))},140,255,${aleatorio(0.1, 0.5)})`;
        c.fillRect(aleatorio(0, w), aleatorio(0, h), aleatorio(6, 26), 2);
      }
    }, true);
    ondas.repeat.set(120, 90);
    const mar = new THREE.Mesh(new THREE.PlaneGeometry(6000, 4500),
      new THREE.MeshBasicMaterial({ map: ondas }));
    mar.rotation.x = -Math.PI / 2;
    mar.position.set(0, -1.2, 0);
    cena.add(mar);

    const ceu = criarCeu(cena);
    ceu.traverse((o) => { if (o.material) o.material.userData.semRelevo = true; });

    const domo = ceu.children[0];
    const lua = ceu.children[2];
    const luaHalo = ceu.children[3];
    const estrelas = ceu.children[1];
    lua.material.transparent = true;

    // Só desenha o que está perto: o resto sumiria na neblina de qualquer jeito
    return {
      ceu: { domo, lua, luaHalo, estrelas },
      materiais: M,
      povoadores, estrada,
      // 0 = seco, 1 = molhado: o asfalto ganha reflexo e as poças de luz crescem
      molhar(v) {
        for (const m of [M.pista, M.pistaLarga]) {
          m.roughness = THREE.MathUtils.lerp(0.95, 0.14, v);
          m.metalness = THREE.MathUtils.lerp(0, 0.2, v);
          m.envMapIntensity = THREE.MathUtils.lerp(0, 0.85, v);
          m.color.setScalar(THREE.MathUtils.lerp(1, 0.58, v));
        }
        if (estrada) {
          for (const m of estrada.materiais) {
            m.roughness = THREE.MathUtils.lerp(0.95, 0.14, v);
            m.metalness = THREE.MathUtils.lerp(0, 0.2, v);
            m.envMapIntensity = THREE.MathUtils.lerp(0, 0.85, v);
            m.color.setScalar(THREE.MathUtils.lerp(0.85, 0.6, v));
          }
        }
        M.poca.opacity = 0.28 * (1 + 1.3 * v);
        M.halo.size = 3.6 * (1 + 0.45 * v);
      },
      atualizar(cameraPos, tempo, camera, dt = 0.016) {
        if (camera) for (const p of povoadores) p.atualizar(camera, dt);
        extrasOficina.visible = Math.hypot(oficina.x - cameraPos.x, oficina.z - cameraPos.z) < 420;
        extrasOficina.userData.veu.material.opacity = 0.3 + 0.12 * Math.sin(tempo * 3);
        extrasOficina.userData.vaga.material.opacity = 0.4 + 0.2 * Math.sin(tempo * 2.4);
        for (const b of listaBlocos) {
          b.grupo.visible = Math.hypot(b.x - cameraPos.x, b.z - cameraPos.z) < ALCANCE + BLOCO * 0.71;
        }
        ceu.position.set(cameraPos.x, 0, cameraPos.z);
        ondas.offset.y = (tempo * 0.01) % 1;
      },
    };
  }

  // Céu, estrelas e lua acompanham a câmera.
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

    return ceu;
  }

  // Onde escrever o nome de cada via no mapa completo (0 = início, 1 = fim)
  const rotulos = {
    'Av. Litorânea': 0.45, 'Av. dos Holandeses': 0.36, 'Av. Colares Moreira': 0.55,
    'Ponte José Sarney': 0.5, 'Ponte Bandeira Tribuzi': 0.5, 'Av. Castelo Branco': 0.4,
    'Av. Carlos Cunha': 0.3, 'Av. dos Africanos': 0.5, 'Av. Beira-Mar': 0.7,
  };
  ruas.forEach((r) => { r.rotulo = rotulos[r.nome]; });

  // Destinos rápidos do GPS: [nome, ponto, texto no mapa]
  const pontosDeInteresse = [
    ['Centro Histórico (Praça Pedro II)', P.pedro2, 'Centro Histórico'],
    ['Beira-Mar', P.beiraMar, 'Beira-Mar'],
    ['Praça Deodoro', P.deodoro, 'Pç. Deodoro'],
    ["Ponta d'Areia", P.pontaAreia, "Ponta d'Areia"],
    ['Lagoa da Jansen', P.lagoa, 'Lagoa da Jansen'],
    ['Renascença', P.renascenca, 'Renascença'],
    ['Praia de São Marcos', P.litMarcos, 'São Marcos'],
    ['Praia do Calhau', P.litCalhau, 'Calhau'],
    ["Praia do Olho d'Água", P.litFim, "Olho d'Água"],
  ].map(([nome, geo, noMapa]) => {
    const [x, z] = projetar(geo);
    return { nome, noMapa, x, z };
  });

  pontosDeInteresse.push({
    nome: 'Garage SLZ · Oficina de Tuning', noMapa: 'Garage SLZ', x: oficina.x, z: oficina.z, oficina: true,
  });

  SLZ.mapa = {
    oficina, distanciaCosta,
    pontosDeInteresse,
    ruas, cruzamentos, terras, limites, consultar, pontoNaRua, bairro, largada, emTerra, criar,
  };
})();
