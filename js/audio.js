/* =====================================================================
 * ÁUDIO: tudo é sintetizado com a Web Audio API (nenhum arquivo de som).
 *   - motor com marchas simuladas
 *   - turbina do nitro, pneu cantando e batidas
 *   - música das estações offline (sequenciador)
 * ===================================================================== */
(function () {
  'use strict';
  const SLZ = window.SLZ;
  if (!window.THREE) return;

  let ctx = null;
  let geral;          // volume geral
  let efeitos;        // sons do carro (silenciados na pausa e no menu)
  let musica;         // rádio offline
  let ruido;          // 2 s de ruído branco, reaproveitado por todos os sons
  const sons = {};
  const ajustes = { volume: 0.8, mudo: false, volumeMusica: 0.5 };

  // Velocidade (km/h) em que cada marcha termina
  const MARCHAS = [0, 45, 85, 135, 195, 360];
  let marcha = 1;

  function fonteRuido() {
    const f = ctx.createBufferSource();
    f.buffer = ruido;
    f.loop = true;
    f.start();
    return f;
  }
  function ganho(valor, destino) {
    const g = ctx.createGain();
    g.gain.value = valor;
    g.connect(destino);
    return g;
  }
  function filtro(tipo, freq, q, destino) {
    const f = ctx.createBiquadFilter();
    f.type = tipo;
    f.frequency.value = freq;
    f.Q.value = q;
    f.connect(destino);
    return f;
  }
  function oscilador(tipo, freq, destino) {
    const o = ctx.createOscillator();
    o.type = tipo;
    o.frequency.value = freq;
    o.connect(destino);
    o.start();
    return o;
  }

  // Navegadores só liberam som depois de um clique ou tecla
  function iniciar() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume();
      return;
    }
    const Contexto = window.AudioContext || window.webkitAudioContext;
    if (!Contexto) return;
    ctx = new Contexto();
    ruido = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const dados = ruido.getChannelData(0);
    for (let i = 0; i < dados.length; i++) dados[i] = Math.random() * 2 - 1;

    geral = ganho(ajustes.mudo ? 0 : ajustes.volume, ctx.destination);
    efeitos = ganho(0, geral);
    musica = ganho(ajustes.volumeMusica, geral);

    // Motor: dente de serra + quadrada uma oitava abaixo, com filtro
    sons.motorGanho = ganho(0.12, efeitos);
    sons.motorFiltro = filtro('lowpass', 500, 2, sons.motorGanho);
    sons.motorA = oscilador('sawtooth', 45, sons.motorFiltro);
    sons.motorB = oscilador('square', 22.5, ganho(0.6, sons.motorFiltro));
    // Tremor da marcha lenta (os "estouros" dos cilindros)
    sons.tremor = oscilador('sine', 12, (() => {
      const profundidade = ctx.createGain();
      profundidade.gain.value = 0.045;
      profundidade.connect(sons.motorGanho.gain);
      return profundidade;
    })());

    // Nitro: sopro de turbina + assobio
    sons.nitroGanho = ganho(0, efeitos);
    fonteRuido().connect(filtro('bandpass', 2600, 0.8, sons.nitroGanho));
    sons.assobio = oscilador('sine', 900, ganho(0.25, sons.nitroGanho));

    // Pneu cantando: ruído bem estreito e oscilando
    sons.pneuGanho = ganho(0, efeitos);
    sons.pneuFiltro = filtro('bandpass', 1500, 11, sons.pneuGanho);
    fonteRuido().connect(sons.pneuFiltro);
    const lfo = ctx.createGain();
    lfo.gain.value = 180;
    lfo.connect(sons.pneuFiltro.frequency);
    oscilador('sine', 9, lfo);

    // Ambiente: chuva (chiado + gotas) e ondas do mar. Ficam sempre ligados em volume zero.
    sons.ambGanho = ganho(1, geral);
    sons.ambFiltro = filtro('lowpass', 9000, 0.7, sons.ambGanho);   // abafa quando a câmera é interna
    sons.chuvaGanho = ganho(0, sons.ambFiltro);
    fonteRuido().connect(filtro('highpass', 900, 0.5, filtro('lowpass', 7500, 0.5, ganho(0.55, sons.chuvaGanho))));
    // Gotas grossas: ruído grave modulado por um tremor irregular
    sons.gotasGanho = ganho(0, sons.chuvaGanho);
    fonteRuido().connect(filtro('bandpass', 380, 0.7, sons.gotasGanho));
    const tremorGotas = ctx.createGain();
    tremorGotas.gain.value = 0.18;
    tremorGotas.connect(sons.gotasGanho.gain);
    oscilador('triangle', 7.3, tremorGotas);
    oscilador('sine', 2.9, tremorGotas);
    sons.chuvaGotasBase = 0.42;
    // Mar: ruído grave que sobe e desce como a arrebentação (duas ondas defasadas)
    sons.marGanho = ganho(0, sons.ambFiltro);
    sons.marOnda = ganho(0.5, sons.marGanho);
    fonteRuido().connect(filtro('lowpass', 650, 0.6, sons.marOnda));
    const espuma = ganho(0.1, sons.marGanho);
    sons.marEspuma = filtro('highpass', 2400, 0.4, espuma);
    fonteRuido().connect(sons.marEspuma);
    for (const [freq, prof] of [[0.11, 0.3], [0.067, 0.2]]) {
      const lfo = ctx.createGain();
      lfo.gain.value = prof;
      lfo.connect(sons.marOnda.gain);
      oscilador('sine', freq, lfo);
    }
    const lfoEspuma = ctx.createGain();
    lfoEspuma.gain.value = 0.07;
    lfoEspuma.connect(espuma.gain);
    oscilador('sine', 0.11, lfoEspuma);

    agendar();
  }

  const alvo = (param, valor, tempo = 0.05) => param.setTargetAtTime(valor, ctx.currentTime, tempo);

  // Chamado a cada quadro durante a corrida
  let giroMotor = 0;   // 0 a 1: rotação do motor (também alimenta o conta-giros do painel)
  function carro(velocidade, acelerando, nitro, drift, ativo) {
    if (ctx) alvo(efeitos.gain, ativo ? 1 : 0, 0.08);
    if (!ativo) {
      giroMotor = 0;
      return;
    }
    const kmh = Math.abs(velocidade) * 3.6;
    // Troca de marcha com folga para não ficar indo e voltando
    while (marcha < MARCHAS.length - 1 && kmh > MARCHAS[marcha]) marcha++;
    while (marcha > 1 && kmh < MARCHAS[marcha - 1] - 8) marcha--;
    const base = MARCHAS[marcha - 1];
    const rpm = Math.max(0, Math.min(1.1, (kmh - base) / (MARCHAS[marcha] - base)));
    const giro = marcha === 1 ? rpm : 0.35 + rpm * 0.65;
    giroMotor = Math.min(giro, 1);
    if (!ctx) return;
    const freq = 42 + giro * 105 + marcha * 3 + (nitro ? 18 : 0);
    alvo(sons.motorA.frequency, freq);
    alvo(sons.motorB.frequency, freq / 2);
    alvo(sons.motorFiltro.frequency, 320 + giro * 1100 + (acelerando ? 600 : 0));
    alvo(sons.motorGanho.gain, 0.09 + (acelerando ? 0.09 : 0) + giro * 0.04);
    alvo(sons.tremor.frequency, 10 + freq / 4);

    alvo(sons.nitroGanho.gain, nitro ? 0.22 : 0, nitro ? 0.1 : 0.25);
    alvo(sons.assobio.frequency, nitro ? 2300 : 900, nitro ? 0.5 : 0.2);
    alvo(sons.pneuGanho.gain, drift ? Math.min(0.6, kmh / 90) : 0, 0.06);
  }

  // chuva e praia: 0 a 1. interior = dentro do carro (som abafado).
  function ambiente(chuva, interior, praia) {
    if (!ctx) return;
    alvo(sons.chuvaGanho.gain, chuva * 0.55, 0.4);
    alvo(sons.gotasGanho.gain, chuva * sons.chuvaGotasBase, 0.4);
    alvo(sons.marGanho.gain, praia * praia * 0.22, 0.3)  // mar suave (~28% do volume anterior);
    alvo(sons.ambFiltro.frequency, interior ? 1700 : 9000, 0.12);
    alvo(sons.ambGanho.gain, interior ? 0.7 : 1, 0.12);
  }

  // Impacto metálico: estalo de ruído + parciais desafinadas
  function batida(forca) {
    if (!ctx) return;
    const t = ctx.currentTime;
    const saida = ganho(0.25 + forca * 0.6, geral);
    const estalo = ctx.createBufferSource();
    estalo.buffer = ruido;
    const env = ganho(1, saida);
    env.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
    estalo.connect(filtro('lowpass', 1800 + forca * 2500, 0.5, env));
    estalo.start(t, Math.random());
    estalo.stop(t + 0.4);
    for (const freq of [163, 347, 521, 908]) {
      const g = ganho(0.12, saida);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.25 + forca * 0.3);
      const o = oscilador('square', freq * (0.9 + Math.random() * 0.2), g);
      o.stop(t + 0.6);
    }
    setTimeout(() => saida.disconnect(), 900);
  }

  // Aviso de chegada
  function sino() {
    if (!ctx) return;
    [660, 880, 1320].forEach((freq, i) => {
      const t = ctx.currentTime + i * 0.12;
      const g = ganho(0.0001, geral);
      g.gain.setValueAtTime(0.18, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.5);
      const o = ctx.createOscillator();
      o.type = 'triangle';
      o.frequency.value = freq;
      o.connect(g);
      o.start(t);
      o.stop(t + 0.55);
    });
  }

  /* ---------------- Música das estações offline ---------------- */
  const nota = (n) => 440 * Math.pow(2, (n - 69) / 12);
  const ESTILOS = {
    synthwave: {
      bpm: 112,
      baixo: [45, 45, 41, 41, 43, 43, 40, 40],          // uma nota por compasso
      acordes: [[57, 60, 64], [57, 60, 65], [55, 59, 62], [55, 59, 64]],
      bumbo: [0, 4, 8, 12], caixa: [4, 12], chimbal: [2, 6, 10, 14],
    },
    hiphop: {
      bpm: 88,
      baixo: [38, 38, 34, 36],
      acordes: [[62, 65, 69], [58, 62, 65], [60, 64, 67], [57, 60, 64]],
      bumbo: [0, 7, 10], caixa: [4, 12], chimbal: [0, 2, 4, 6, 8, 10, 12, 14, 15],
    },
  };
  let estilo = null;
  let passo = 0;
  let proximo = 0;

  function nitidez(tipo, freq, t, duracao, volume, corte) {
    const g = ctx.createGain();
    g.gain.setValueAtTime(volume, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + duracao);
    g.connect(musica);
    const o = ctx.createOscillator();
    o.type = tipo;
    o.frequency.setValueAtTime(freq, t);
    if (corte) o.connect(filtro('lowpass', corte, 1, g));
    else o.connect(g);
    o.start(t);
    o.stop(t + duracao + 0.02);
    return o;
  }
  function chiado(t, duracao, volume, tipo, freq) {
    const g = ctx.createGain();
    g.gain.setValueAtTime(volume, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + duracao);
    g.connect(musica);
    const f = ctx.createBufferSource();
    f.buffer = ruido;
    f.connect(filtro(tipo, freq, 0.7, g));
    f.start(t, Math.random());
    f.stop(t + duracao + 0.02);
  }

  function tocarPasso(m, i, t) {
    const dur = 60 / m.bpm / 4;
    const s = i % 16;
    const compasso = Math.floor(i / 16);
    if (m.bumbo.includes(s)) {
      nitidez('sine', 130, t, 0.22, 0.9).frequency.exponentialRampToValueAtTime(42, t + 0.16);
    }
    if (m.caixa.includes(s)) chiado(t, 0.16, 0.45, 'bandpass', 1900);
    if (m.chimbal.includes(s)) chiado(t, 0.05, 0.16, 'highpass', 8000);
    const raiz = m.baixo[compasso % m.baixo.length];
    if (s % 2 === 0) nitidez('sawtooth', nota(raiz + (s % 8 === 6 ? 12 : 0)), t, dur * 1.7, 0.22, 600);
    const acorde = m.acordes[compasso % m.acordes.length];
    if (s === 0) acorde.forEach((n) => nitidez('sawtooth', nota(n), t, dur * 15, 0.045, 1400));
    // Arpejo depois dos primeiros compassos
    if (compasso % 8 >= 4 && s % 2 === 1) nitidez('square', nota(acorde[(s >> 1) % 3] + 12), t, dur, 0.05, 3000);
  }

  // Agenda com antecedência, para a música não engasgar se um quadro atrasar
  function agendar() {
    setInterval(() => {
      if (!estilo || ctx.state !== 'running') return;
      const m = ESTILOS[estilo];
      if (proximo < ctx.currentTime) proximo = ctx.currentTime + 0.05;
      while (proximo < ctx.currentTime + 0.35) {
        tocarPasso(m, passo++, proximo);
        proximo += 60 / m.bpm / 4;
      }
    }, 100);
  }

  function aplicar() {
    if (!ctx) return;
    alvo(geral.gain, ajustes.mudo ? 0 : ajustes.volume);
    alvo(musica.gain, ajustes.volumeMusica);
  }

  SLZ.audio = {
    ajustes, iniciar, carro, batida, sino, aplicar, ambiente,
    rotacao: () => giroMotor,
    tocarEstilo(nome) { estilo = nome; passo = 0; },
    // Para testes e depuração
    estado: () => ({ contexto: ctx && ctx.state, estilo, passo, marcha }),
    contexto: () => ctx,
  };
})();
