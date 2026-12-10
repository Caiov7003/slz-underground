/* =====================================================================
 * TUNING (Garage SLZ): o que o jogador instalou no carro.
 * Tudo fica salvo no localStorage ('slz-tuning') e vira multiplicadores
 * usados pela física (efeitos) e peças visíveis no carro.
 * ===================================================================== */
(function () {
  'use strict';
  const SLZ = window.SLZ;
  if (!window.THREE) return;

  const CHAVE = 'slz-tuning';
  const ler = (c) => { try { return localStorage.getItem(c); } catch (e) { return null; } };
  const gravar = (c, v) => { try { localStorage.setItem(c, v); } catch (e) { /* ok */ } };

  const PINTURAS = [['Prata Original', '#b4b9c4'], ['Azul', '#2a35c8'], ['Vermelho', '#b3121f'], ['Preto', '#14141c'],
    ['Amarelo', '#d9a406'], ['Verde', '#0f8a4a'], ['Laranja', '#e0560f'], ['Branco Pérola', '#e8eaf0']];
  const NEONS = [['Roxo', '#a23bff'], ['Azul', '#19c8ff'], ['Rosa', '#ff2fb9'],
    ['Verde', '#2bff7a'], ['Vermelho', '#ff2438'], ['Laranja', '#ff8a1f']];

  const PADRAO = { motor: 0, pneu: 'rua', aero: 0, escada: false, acabamento: 'metalico', pintura: PINTURAS[0][1], neon: NEONS[0][1] };
  const estado = { ...PADRAO };

  // Carrega o que foi salvo (e aproveita as escolhas da versão anterior)
  (function carregar() {
    let salvo = null;
    try { salvo = JSON.parse(ler(CHAVE)); } catch (e) { /* ok */ }
    if (salvo && typeof salvo === 'object') {
      for (const k of Object.keys(PADRAO)) if (typeof salvo[k] === typeof PADRAO[k]) estado[k] = salvo[k];
    } else {
      const p = ler('slz-pintura');
      const n = ler('slz-neon');
      if (PINTURAS.some(([, c]) => c === p)) estado.pintura = p;
      if (NEONS.some(([, c]) => c === n)) estado.neon = n;
      estado.escada = ler('slz-escada') === '1';
    }
    if (!(estado.motor >= 0 && estado.motor <= 3)) estado.motor = 0;
    if (!['rua', 'sport', 'drift'].includes(estado.pneu)) estado.pneu = 'rua';
    if (!(estado.aero >= 0 && estado.aero <= 3)) estado.aero = 0;
  })();

  const MOTOR = [
    { nome: 'Original', acel: 1, vmax: 1, nitro: 1, info: 'Motor 1.0 de fábrica' },
    { nome: 'Nível 1', acel: 1.08, vmax: 1.04, nitro: 1.1, info: 'Filtro esportivo e ECU: +8% aceleração' },
    { nome: 'Nível 2', acel: 1.16, vmax: 1.08, nitro: 1.2, info: 'Comando e escape: +16% aceleração, mais nitro' },
    { nome: 'Nível 3', acel: 1.25, vmax: 1.12, nitro: 1.35, info: 'Turbo: +25% aceleração, +12% final, nitro forte' },
  ];
  const PNEUS = {
    rua: { nome: 'Rua', info: 'Equilibrado, seguro no dia a dia', aderencia: 1, drift: 1, curva: 1, curvaDrift: 1.5, limiar: 8, rolagem: 1, altura: 0 },
    sport: { nome: 'Esportivo', info: 'Mais aderência nas curvas, suspensão firme e baixa', aderencia: 1.22, drift: 0.8, curva: 1.14, curvaDrift: 1.4, limiar: 10, rolagem: 0.45, altura: -0.035 },
    drift: { nome: 'Drift', info: 'Escorrega fácil e deixa o drift controlável', aderencia: 0.85, drift: 0.62, curva: 1.02, curvaDrift: 2.0, limiar: 6, rolagem: 1.5, altura: -0.015 },
  };
  const AEROFOLIOS = ['Sem aerofólio', 'Esportivo', 'GT alto', 'Spoiler de teto'];

  const ouvintes = [];
  function definir(chave, valor) {
    estado[chave] = valor;
    gravar(CHAVE, JSON.stringify(estado));
    ouvintes.forEach((f) => f(chave, estado));
  }

  // Multiplicadores que a física usa
  function efeitos() {
    const m = MOTOR[estado.motor];
    const p = PNEUS[estado.pneu];
    // O aerofólio dá um pouco de estabilidade em alta
    const aeroGrip = estado.aero ? 1 + 0.03 * estado.aero : 1;
    return {
      acel: m.acel, vmax: m.vmax, nitro: m.nitro,
      aderencia: p.aderencia * aeroGrip, aderenciaDrift: p.drift, curva: p.curva,
      curvaDrift: p.curvaDrift, limiarDrift: p.limiar, rolagem: p.rolagem, altura: p.altura,
    };
  }

  /* ---------- Interface da oficina ---------- */
  function montarUI(raiz) {
    raiz.textContent = '';
    const grupos = [];
    function secao(titulo, dica) {
      const s = document.createElement('section');
      const h = document.createElement('h3');
      h.textContent = titulo;
      s.appendChild(h);
      if (dica) {
        const p = document.createElement('p');
        p.className = 'dica';
        p.textContent = dica;
        s.appendChild(p);
      }
      raiz.appendChild(s);
      return s;
    }
    // Botões de escolha única
    function opcoes(pai, chave, lista) {
      const linha = document.createElement('div');
      linha.className = 'opcoes';
      const botoes = lista.map(({ valor, texto, info }) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'opcao';
        b.innerHTML = `<strong></strong><span></span>`;
        b.firstChild.textContent = texto;
        b.lastChild.textContent = info || '';
        b.addEventListener('click', () => { definir(chave, valor); atualizar(); b.blur(); });
        linha.appendChild(b);
        return [b, valor];
      });
      pai.appendChild(linha);
      grupos.push(() => botoes.forEach(([b, v]) => b.setAttribute('aria-pressed', String(estado[chave] === v))));
    }
    function amostras(pai, chave, lista) {
      const linha = document.createElement('div');
      linha.className = 'amostras';
      const botoes = lista.map(([nome, cor]) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'amostra';
        b.style.setProperty('--cor', cor);
        b.title = nome;
        b.setAttribute('aria-label', nome);
        b.addEventListener('click', () => { definir(chave, cor); atualizar(); b.blur(); });
        linha.appendChild(b);
        return [b, cor];
      });
      pai.appendChild(linha);
      grupos.push(() => botoes.forEach(([b, v]) => b.setAttribute('aria-pressed', String(estado[chave] === v))));
    }
    const atualizar = () => grupos.forEach((f) => f());

    opcoes(secao('Motor / Performance', 'Aceleração, velocidade máxima e potência do nitro'), 'motor',
      MOTOR.map((m, i) => ({ valor: i, texto: m.nome, info: m.info })));
    opcoes(secao('Pneus e suspensão', 'Rua, Esportivo (curvas) ou Drift (controle ao derrapar)'), 'pneu',
      Object.entries(PNEUS).map(([valor, p]) => ({ valor, texto: p.nome, info: p.info })));
    opcoes(secao('Aerofólio'), 'aero', AEROFOLIOS.map((t, i) => ({ valor: i, texto: t })));
    opcoes(secao('Rack no teto'), 'escada', [
      { valor: false, texto: 'Sem escada' },
      { valor: true, texto: 'Escada no teto', info: 'Modo Turbo: +8% final, nitro mais forte' },
    ]);
    opcoes(secao('Acabamento da lataria'), 'acabamento', [
      { valor: 'metalico', texto: 'Metálica', info: 'Reflete postes e chuva' },
      { valor: 'fosco', texto: 'Fosca', info: 'Pintura sem brilho' },
    ]);
    amostras(secao('Cor da lataria'), 'pintura', PINTURAS);
    amostras(secao('Neon sob o chassi'), 'neon', NEONS);
    atualizar();
    return atualizar;
  }

  SLZ.tuning = {
    estado, definir, efeitos, montarUI, PINTURAS, NEONS,
    aoMudar(f) { ouvintes.push(f); },
  };
})();
