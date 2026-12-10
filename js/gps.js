/* =====================================================================
 * GPS: rota mais curta pelas vias (Dijkstra), guias luminosas na pista,
 * pilar de luz no destino e a tela de mapa completo (tecla M).
 * ===================================================================== */
(function () {
  'use strict';
  const SLZ = window.SLZ;
  if (!window.THREE) return;
  const { mapa } = SLZ;

  /* ---------------------------------------------------------------
   * 1. GRAFO DAS RUAS (montado uma vez)
   * Cada encontro de ruas vira um nó em cada uma delas, ligados entre si.
   * ------------------------------------------------------------- */
  const nos = [];                    // { rua, s, vizinhos: [[no, custo]] }
  const porRua = mapa.ruas.map(() => []);

  function no(rua, s) {
    let n = porRua[rua].find((i) => Math.abs(nos[i].s - s) < 0.6);
    if (n === undefined) {
      n = nos.push({ rua, s, vizinhos: [] }) - 1;
      porRua[rua].push(n);
    }
    return n;
  }
  const ligar = (a, b, custo) => {
    nos[a].vizinhos.push([b, custo]);
    nos[b].vizinhos.push([a, custo]);
  };

  mapa.ruas.forEach((r, i) => {
    no(i, 0);
    no(i, r.comprimento);
    r.cruzamentos.forEach((c) => ligar(no(i, c.s), no(c.outra, c.sOutra), 0.1));
  });
  porRua.forEach((lista) => {
    lista.sort((a, b) => nos[a].s - nos[b].s);
    for (let k = 1; k < lista.length; k++) ligar(lista[k - 1], lista[k], nos[lista[k]].s - nos[lista[k - 1]].s);
  });

  // Ponto de rua mais próximo de qualquer lugar do mapa
  function projetarNaRua(x, z) {
    let melhor = null;
    mapa.ruas.forEach((r, rua) => {
      for (const seg of r.segmentos) {
        const t = Math.max(0, Math.min(seg.comprimento, (x - seg.ax) * seg.dx + (z - seg.az) * seg.dz));
        const px = seg.ax + seg.dx * t;
        const pz = seg.az + seg.dz * t;
        const d = Math.hypot(x - px, z - pz);
        if (!melhor || d < melhor.d) melhor = { d, rua, s: seg.inicio + t, x: px, z: pz };
      }
    });
    return melhor;
  }

  // Rota mais curta: devolve pontos igualmente espaçados [{x, z, d}]
  function calcular(x, z, destino) {
    const a = projetarNaRua(x, z);
    const b = projetarNaRua(destino.x, destino.z);
    const total = nos.length;
    const dist = new Array(total).fill(Infinity);
    const veio = new Array(total).fill(-1);
    const visto = new Array(total).fill(false);
    // Sai do ponto atual pelos nós da própria rua
    porRua[a.rua].forEach((i) => { dist[i] = Math.abs(nos[i].s - a.s); });
    for (;;) {
      let u = -1;
      for (let i = 0; i < total; i++) if (!visto[i] && dist[i] < Infinity && (u < 0 || dist[i] < dist[u])) u = i;
      if (u < 0) break;
      visto[u] = true;
      for (const [v, custo] of nos[u].vizinhos) {
        if (dist[u] + custo < dist[v]) {
          dist[v] = dist[u] + custo;
          veio[v] = u;
        }
      }
    }
    let fim = -1;
    let menor = a.rua === b.rua ? Math.abs(a.s - b.s) : Infinity;
    porRua[b.rua].forEach((i) => {
      const c = dist[i] + Math.abs(nos[i].s - b.s);
      if (c < menor - 0.01) { menor = c; fim = i; }
    });
    if (menor === Infinity) return null;

    const caminho = [];
    for (let i = fim; i >= 0; i = veio[i]) caminho.unshift(nos[i]);
    const paradas = [a, ...caminho, b];

    // Percorre cada trecho (na mesma rua) gerando os pontos
    const pontos = [];
    const p = {};
    let acumulado = 0;
    const incluir = (px, pz) => {
      const ultimo = pontos[pontos.length - 1];
      if (ultimo) {
        const d = Math.hypot(px - ultimo.x, pz - ultimo.z);
        if (d < 0.8) return;
        acumulado += d;
      }
      pontos.push({ x: px, z: pz, d: acumulado });
    };
    for (let k = 0; k < paradas.length - 1; k++) {
      const de = paradas[k];
      const ate = paradas[k + 1];
      if (de.rua !== ate.rua) continue; // troca de rua no mesmo cruzamento
      const passos = Math.max(1, Math.ceil(Math.abs(ate.s - de.s) / 4));
      for (let i = 0; i <= passos; i++) {
        mapa.pontoNaRua(de.rua, de.s + ((ate.s - de.s) * i) / passos, p);
        incluir(p.x, p.z);
      }
    }
    if (pontos.length < 2) pontos.push({ x: b.x, z: b.z, d: acumulado + 0.1 });
    return pontos;
  }

  /* ---------------------------------------------------------------
   * 2. NAVEGAÇÃO DURANTE A CORRIDA
   * ------------------------------------------------------------- */
  const SETAS = 22;

  function criar(cena) {
    // Seta em forma de "V" deitada, apontando para -Z
    const forma = new THREE.Shape();
    forma.moveTo(0, 1.3);
    forma.lineTo(1.5, -0.4);
    forma.lineTo(1.5, -1.2);
    forma.lineTo(0, 0.4);
    forma.lineTo(-1.5, -1.2);
    forma.lineTo(-1.5, -0.4);
    const geo = new THREE.ShapeGeometry(forma);
    geo.rotateX(-Math.PI / 2);
    const setas = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({
      transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending,
      depthWrite: false, side: THREE.DoubleSide,
    }), SETAS);
    setas.frustumCulled = false;
    setas.count = 0;
    const AZUL = new THREE.Color(0x19e0ff);
    const ROSA = new THREE.Color(0xff2fb9); // avisa que há curva
    setas.setColorAt(0, AZUL);
    cena.add(setas);

    // Pilar de luz no destino (visível de longe, sem neblina)
    const pilar = new THREE.Group();
    const luz = (opacidade) => new THREE.MeshBasicMaterial({
      color: 0xff2fb9, transparent: true, opacity: opacidade, side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
    });
    const coluna = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.2, 90, 20, 1, true), luz(0.3));
    coluna.position.y = 45;
    const nucleo = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.7, 90, 10, 1, true), luz(0.5));
    nucleo.position.y = 45;
    const anel = new THREE.Mesh(new THREE.RingGeometry(5, 6.2, 32), luz(0.8));
    anel.rotation.x = -Math.PI / 2;
    anel.position.y = 0.2;
    pilar.add(coluna, nucleo, anel);
    pilar.visible = false;
    cena.add(pilar);

    let destino = null;    // { x, z, nome }
    let rota = null;       // pontos
    let indice = 0;        // até onde o jogador já avançou
    let aviso = '';
    let recalcular = 0;
    const objeto = new THREE.Object3D();
    const amostra = { x: 0, z: 0, dx: 0, dz: 1 };

    // Ponto a "d" metros do início da rota
    function naRota(d, a) {
      let i = Math.max(1, a);
      while (i < rota.length - 1 && rota[i].d < d) i++;
      const p = rota[i - 1];
      const q = rota[i];
      const t = Math.max(0, Math.min(1, (d - p.d) / (q.d - p.d || 1)));
      amostra.x = p.x + (q.x - p.x) * t;
      amostra.z = p.z + (q.z - p.z) * t;
      amostra.dx = q.x - p.x;
      amostra.dz = q.z - p.z;
      return i;
    }
    const anguloEm = (d) => {
      naRota(d, indice);
      return Math.atan2(-amostra.dx, -amostra.dz);
    };
    const diferenca = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));

    // Primeira curva forte à frente, a partir de "d"
    function proximaCurva(d, fim) {
      for (let s = d + 6; s < Math.min(fim - 4, d + 320); s += 4) {
        const virada = diferenca(anguloEm(s + 9), anguloEm(s - 9));
        if (Math.abs(virada) > 0.6) return { em: s - d, esquerda: virada > 0 };
      }
      return null;
    }

    function limpar() {
      destino = null;
      rota = null;
      setas.count = 0;
      pilar.visible = false;
      aviso = '';
    }

    function tracar(x, z) {
      rota = calcular(x, z, destino);
      indice = 0;
    }

    return {
      definir(ponto, x, z) {
        const r = projetarNaRua(ponto.x, ponto.z);
        destino = { x: r.x, z: r.z, nome: ponto.nome || mapa.ruas[r.rua].nome };
        pilar.position.set(r.x, 0, r.z);
        pilar.visible = true;
        tracar(x, z);
      },
      limpar,
      get destino() { return destino; },
      get rota() { return rota; },
      get indice() { return indice; },
      get aviso() { return aviso; },

      // Devolve true no instante em que o jogador chega
      atualizar(dt, x, z, tempo) {
        if (!destino || !rota) return false;
        if (Math.hypot(destino.x - x, destino.z - z) < 13) {
          limpar();
          return true;
        }
        // Avança o índice até o ponto mais próximo à frente
        let melhor = Infinity;
        let achado = indice;
        for (let i = indice; i < Math.min(rota.length, indice + 20); i++) {
          const d = Math.hypot(rota[i].x - x, rota[i].z - z);
          if (d < melhor) { melhor = d; achado = i; }
        }
        indice = achado;
        recalcular -= dt;
        if (melhor > 20 && recalcular <= 0) { // saiu da rota
          recalcular = 1;
          tracar(x, z);
          if (!rota) return false;
        }

        const fim = rota[rota.length - 1].d;
        const inicio = rota[indice].d;
        const curva = proximaCurva(inicio, fim);
        let n = 0;
        let i = indice;
        for (let d = inicio + 9; d < fim - 4 && n < SETAS; d += 9, n++) {
          i = naRota(d, i);
          objeto.position.set(amostra.x, 0.16, amostra.z);
          objeto.rotation.y = Math.atan2(-amostra.dx, -amostra.dz);
          // Onda que corre na direção do destino
          const pulso = 0.8 + 0.25 * Math.max(0, Math.sin(n * 0.9 - tempo * 7));
          objeto.scale.set(pulso, 1, pulso);
          objeto.updateMatrix();
          setas.setMatrixAt(n, objeto.matrix);
          const perto = curva && Math.abs(d - inicio - curva.em) < 24;
          setas.setColorAt(n, perto ? ROSA : AZUL);
        }
        setas.count = n;
        setas.instanceMatrix.needsUpdate = true;
        setas.instanceColor.needsUpdate = true;
        anel.scale.setScalar(1 + 0.15 * Math.sin(tempo * 4));

        const falta = Math.round((fim - inicio) / 10) * 10;
        const manobra = curva
          ? `${curva.esquerda ? '⬅ Vire à esquerda' : 'Vire à direita ➡'} em ${Math.max(10, Math.round(curva.em / 10) * 10)} m`
          : '⬆ Siga em frente';
        aviso = `${manobra} · ${destino.nome} a ${falta} m`;
        return false;
      },
    };
  }

  /* ---------------------------------------------------------------
   * 3. TELA DE MAPA COMPLETO
   * ------------------------------------------------------------- */
  function criarTela(gps, jogador, aoEscolher) {
    const tela = document.getElementById('mapa-canvas');
    const c = tela.getContext('2d');
    const { limites } = mapa;
    const L = { x0: limites.x0 - 40, z0: limites.z0 - 60, x1: Math.min(limites.x1, 1830), z1: Math.min(limites.z1, 1450) };
    let escala = 1;

    function desenhar() {
      const caixa = tela.parentElement.getBoundingClientRect();
      escala = Math.min(caixa.width / (L.x1 - L.x0), caixa.height / (L.z1 - L.z0));
      const largura = (L.x1 - L.x0) * escala;
      const altura = (L.z1 - L.z0) * escala;
      const dpr = Math.min(window.devicePixelRatio, 1.5);
      tela.width = largura * dpr;
      tela.height = altura * dpr;
      tela.style.width = largura + 'px';
      tela.style.height = altura + 'px';
      const X = (x) => (x - L.x0) * escala;
      const Z = (z) => (z - L.z0) * escala;
      const linha = (pontos) => {
        c.beginPath();
        pontos.forEach((p, i) => {
          const x = X(p.x !== undefined ? p.x : p[0]);
          const z = Z(p.z !== undefined ? p.z : p[1]);
          if (i) c.lineTo(x, z); else c.moveTo(x, z);
        });
      };
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      c.fillStyle = '#071540';
      c.fillRect(0, 0, largura, altura);
      c.lineJoin = c.lineCap = 'round';
      mapa.terras.forEach((t) => {
        linha(t);
        c.closePath();
        c.fillStyle = '#1f1840';
        c.fill();
        c.strokeStyle = '#c9a46b';
        c.lineWidth = 2;
        c.stroke();
      });
      mapa.ruas.forEach((r) => {
        linha(r.pontos);
        c.strokeStyle = r.ponte ? '#ffb35c' : r.destaque ? '#19c8ff' : '#8f7ad0';
        c.lineWidth = Math.max(2, r.meia * escala * (r.ponte ? 1.9 : 1.3));
        c.stroke();
      });

      if (gps.rota) {
        linha(gps.rota.slice(gps.indice));
        c.strokeStyle = 'rgba(255,47,185,0.35)';
        c.lineWidth = 12;
        c.stroke();
        c.strokeStyle = '#ff6ad0';
        c.lineWidth = 4;
        c.stroke();
      }

      // Texto com contorno para ler sobre as ruas
      const texto = (t, x, z, cor, tamanho, giro = 0) => {
        c.save();
        c.translate(x, z);
        c.rotate(giro);
        c.font = `700 ${tamanho}px Orbitron, sans-serif`;
        c.textAlign = 'center';
        c.lineWidth = 3;
        c.strokeStyle = 'rgba(3,2,12,0.9)';
        c.strokeText(t, 0, 0);
        c.fillStyle = cor;
        c.fillText(t, 0, 0);
        c.restore();
      };
      const fonte = Math.max(8, Math.min(11, escala * 22));
      // Nomes das avenidas principais e pontes, acompanhando o traçado
      const p = {};
      mapa.ruas.forEach((r, i) => {
        if (r.rotulo === undefined) return;
        mapa.pontoNaRua(i, r.comprimento * r.rotulo, p);
        let giro = Math.atan2(p.dz, p.dx);
        if (giro > Math.PI / 2) giro -= Math.PI;
        if (giro < -Math.PI / 2) giro += Math.PI;
        texto(r.nome, X(p.x), Z(p.z) - 5, r.ponte ? '#ffd09a' : '#e9f4ff', fonte, giro);
      });
      mapa.pontosDeInteresse.forEach((poi) => {
        if (poi.oficina) {
          // Garage SLZ: ícone próprio (chave inglesa em círculo neon)
          SLZ.iconeOficina(c, X(poi.x), Z(poi.z), 9);
          texto(poi.noMapa, X(poi.x), Z(poi.z) + 21, '#e0b8ff', fonte);
          return;
        }
        c.fillStyle = '#2bff7a';
        c.beginPath();
        c.arc(X(poi.x), Z(poi.z), 4.5, 0, Math.PI * 2);
        c.fill();
        if (poi.noMapa) texto(poi.noMapa, X(poi.x), Z(poi.z) + 15, '#9dffc4', fonte);
      });
      if (gps.destino) {
        const d = gps.destino;
        c.fillStyle = '#ff2fb9';
        c.beginPath();
        c.arc(X(d.x), Z(d.z), 8, 0, Math.PI * 2);
        c.fill();
        c.strokeStyle = '#fff';
        c.lineWidth = 2;
        c.stroke();
      }
      const j = jogador();
      c.save();
      c.translate(X(j.x), Z(j.z));
      c.rotate(-j.giro);
      c.fillStyle = '#fff';
      c.strokeStyle = '#19c8ff';
      c.lineWidth = 2;
      c.beginPath();
      c.moveTo(0, -11);
      c.lineTo(8, 9);
      c.lineTo(0, 4);
      c.lineTo(-8, 9);
      c.closePath();
      c.fill();
      c.stroke();
      c.restore();
    }

    tela.addEventListener('click', (e) => {
      const caixa = tela.getBoundingClientRect();
      aoEscolher({
        x: L.x0 + (e.clientX - caixa.left) / escala,
        z: L.z0 + (e.clientY - caixa.top) / escala,
      });
    });
    window.addEventListener('resize', () => { if (!document.getElementById('tela-mapa').hidden) desenhar(); });

    return {
      desenhar,
      // Posição na tela de um ponto do jogo (usada nos testes)
      naTela(x, z) {
        const caixa = tela.getBoundingClientRect();
        return [caixa.left + (x - L.x0) * escala, caixa.top + (z - L.z0) * escala];
      },
    };
  }

  SLZ.gps = { criar, criarTela, calcular, projetarNaRua };
})();
