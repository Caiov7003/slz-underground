/* =====================================================================
 * RÁDIO do carro: estações offline (geradas na hora) e online (streaming).
 * Se não houver internet ou o stream falhar, volta para a rádio offline.
 *
 * ESTAÇÕES ONLINE: use apenas endereços que a própria emissora permite
 * tocar em outros aplicativos. Deixe url vazia para o jogador preencher
 * no menu "Som e rádio" (fica salvo no computador dele).
 * ===================================================================== */
(function () {
  'use strict';
  const SLZ = window.SLZ;
  if (!window.THREE) return;
  const el = (id) => document.getElementById(id);

  const OFFLINE = [
    { nome: 'Rádio SLZ Underground', info: 'Synthwave · offline', estilo: 'synthwave' },
    { nome: 'SLZ Beats', info: 'Hip-hop · offline', estilo: 'hiphop' },
  ];
  const ONLINE = [
    { id: 'mirante', nome: 'Mirante FM', info: '96,1 · São Luís', url: '' },
    { id: 'difusora', nome: 'Difusora FM', info: 'São Luís', url: '' },
    { id: 'universidade', nome: 'Universidade FM', info: '106,9 · UFMA', url: '' },
    { id: 'nightride', nome: 'Nightride FM', info: 'Eletrônica · online', url: 'https://stream.nightride.fm/nightride.mp3' },
    { id: 'kexp', nome: 'KEXP 90.3', info: 'Rock e alternativa · online', url: 'https://edg1-iad-kexp.streamguys1.com/kexp64.aac' },
  ];
  const DESLIGADA = { nome: 'Rádio desligada', info: '—' };

  const ler = (c) => { try { return localStorage.getItem(c); } catch (e) { return null; } };
  const gravar = (c, v) => { try { localStorage.setItem(c, v); } catch (e) { /* ok */ } };

  const player = new Audio();
  player.preload = 'none';
  let atual = OFFLINE[0];
  let vigia = null;       // limite de tempo para o stream responder
  let tentativa = 0;      // ignora eventos de uma estação já trocada
  let ligada = false;

  const enderecoDe = (e) => ler('slz-radio-' + e.id) || e.url;
  const lista = () => [...OFFLINE, ...ONLINE.filter(enderecoDe), DESLIGADA];

  function mostrar(estado) {
    el('radio-nome').textContent = atual.nome;
    el('radio-info').textContent = estado || atual.info;
    const barras = Math.round(SLZ.audio.ajustes.volumeMusica * 10);
    el('radio-volume').textContent = '▮'.repeat(barras) + '▯'.repeat(10 - barras);
    el('radio').classList.toggle('tocando', ligada && atual !== DESLIGADA);
  }

  function parar() {
    clearTimeout(vigia);
    tentativa++;
    player.onerror = player.onplaying = player.onended = player.onwaiting = null;
    player.pause();
    player.removeAttribute('src');
    player.load();
    SLZ.audio.tocarEstilo(null);
  }

  function falhou(motivo) {
    const nome = atual.nome;
    sintonizar(OFFLINE[0]);
    mostrar(`${motivo} (${nome}). Tocando offline`);
  }

  function sintonizar(estacao) {
    parar();
    atual = estacao;
    gravar('slz-estacao', estacao.nome);
    if (!ligada || estacao === DESLIGADA) return mostrar();
    if (estacao.estilo) {
      SLZ.audio.tocarEstilo(estacao.estilo);
      return mostrar();
    }
    if (navigator.onLine === false) return falhou('Sem internet');

    const minha = tentativa;
    const aindaVale = () => minha === tentativa;
    const esperar = () => {
      clearTimeout(vigia);
      vigia = setTimeout(() => { if (aindaVale()) falhou('Sem sinal'); }, 9000);
    };
    player.onerror = () => { if (aindaVale()) falhou('Falha no stream'); };
    player.onended = player.onerror;
    player.onwaiting = esperar;                 // travou no meio: mesmo limite
    player.onplaying = () => {
      if (!aindaVale()) return;
      clearTimeout(vigia);
      mostrar();
    };
    player.src = enderecoDe(estacao);
    volumePlayer();
    mostrar('Sintonizando…');
    esperar();
    player.play().catch(() => { if (aindaVale()) falhou('Falha no stream'); });
  }

  function volumePlayer() {
    const a = SLZ.audio.ajustes;
    player.volume = a.mudo ? 0 : a.volume * a.volumeMusica;
  }

  window.addEventListener('offline', () => { if (ligada && atual.id) falhou('Sem internet'); });

  SLZ.radio = {
    // Chamado no primeiro clique/tecla (regra de autoplay dos navegadores)
    ligar() {
      if (ligada) return;
      ligada = true;
      const salva = lista().find((e) => e.nome === ler('slz-estacao'));
      sintonizar(salva || OFFLINE[0]);
    },
    proxima() {
      const todas = lista();
      sintonizar(todas[(todas.indexOf(atual) + 1) % todas.length]);
    },
    volume(delta) {
      const a = SLZ.audio.ajustes;
      a.volumeMusica = Math.round(Math.max(0, Math.min(1, a.volumeMusica + delta)) * 10) / 10;
      gravar('slz-volume-radio', a.volumeMusica);
      SLZ.audio.aplicar();
      volumePlayer();
      mostrar();
    },
    atualizarVolume: volumePlayer,
    mostrar,
    estacoesOnline: ONLINE,
    enderecoDe,
    definirEndereco(estacao, url) {
      gravar('slz-radio-' + estacao.id, url.trim());
    },
    estado: () => ({ nome: atual.nome, info: el('radio-info').textContent, total: lista().length }),
  };

  const salvo = parseFloat(ler('slz-volume-radio'));
  if (salvo >= 0 && salvo <= 1) SLZ.audio.ajustes.volumeMusica = salvo;
})();
