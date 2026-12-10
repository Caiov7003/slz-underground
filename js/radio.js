/* =====================================================================
 * RÁDIO do carro: estações offline (geradas na hora) e online (streaming).
 * Se não houver internet ou o stream falhar, volta para a rádio offline.
 *
 * ESTAÇÕES ONLINE: emissoras públicas brasileiras (EBC, Cultura, Inconfidência)
 * e streams abertos de rock, pop, sertanejo e eletrônica. Nenhum áudio é
 * guardado no jogo; ele só toca o que a própria emissora transmite.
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
  // Emissoras brasileiras públicas e streams abertos de outros estados. O endereço
  // direto (Icecast/Shoutcast) é buscado na hora no diretório público Radio Browser
  // (community-driven), sempre dando preferência a HTTPS e a streams que responderam
  // ao último teste. O jogador pode fixar o link oficial no menu "Som e rádio".
  const ONLINE = [
    { id: 'nacional', nome: 'Rádio Nacional FM', info: 'EBC · Brasília', busca: { nome: 'Rádio Nacional FM', pista: ['nacional'] } },
    { id: 'mec', nome: 'MEC FM', info: 'EBC · Rio de Janeiro', busca: { nome: 'Rádio MEC FM', pista: ['mec'] } },
    { id: 'cultura', nome: 'Cultura FM', info: 'São Paulo · SP', busca: { nome: 'Cultura FM', pista: ['cultura', '103'] } },
    { id: 'inconfidencia', nome: 'Inconfidência FM', info: 'Belo Horizonte · MG', busca: { nome: 'Inconfidência', pista: ['inconfid'] } },
    { id: 'rock', nome: 'Rock Brasil', info: 'Rock · stream aberto', busca: { tag: 'rock' } },
    { id: 'pop', nome: 'Pop Brasil', info: 'Pop · stream aberto', busca: { tag: 'pop' } },
    { id: 'sertanejo', nome: 'Sertanejo Brasil', info: 'Sertanejo · stream aberto', busca: { tag: 'sertanejo' } },
    { id: 'eletronica', nome: 'Eletrônica Brasil', info: 'Eletrônica · stream aberto', busca: { tag: 'electronic' } },
  ];
  const DIRETORIOS = [
    'https://de1.api.radio-browser.info', 'https://at1.api.radio-browser.info', 'https://nl1.api.radio-browser.info',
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

  const enderecoDe = (e) => ler('slz-radio-' + e.id) || '';
  const lista = () => (navigator.onLine === false ? [...OFFLINE, DESLIGADA] : [...OFFLINE, ...ONLINE, DESLIGADA]);

  // Descobre o stream de uma estação (link do jogador > cache > diretório público)
  const achados = {};
  async function consultar(caminho) {
    for (const host of DIRETORIOS) {
      const controle = new AbortController();
      const limite = setTimeout(() => controle.abort(), 5000);
      try {
        const r = await fetch(host + caminho, { signal: controle.signal });
        if (r.ok) return await r.json();
      } catch (e) { /* tenta o próximo servidor */ } finally { clearTimeout(limite); }
    }
    return null;
  }
  async function descobrir(estacao) {
    const manual = enderecoDe(estacao);
    if (manual) return manual;
    if (achados[estacao.id]) return achados[estacao.id];
    const b = estacao.busca;
    const filtros = 'countrycode=BR&hidebroken=true&is_https=true&order=votes&reverse=true&limit=25';
    const dados = await consultar('/json/stations/search?' + (b.nome ? 'name=' + encodeURIComponent(b.nome) : 'tag=' + b.tag) + '&' + filtros);
    let escolhida = null;
    if (dados) {
      const bons = dados.filter((d) => d.lastcheckok === 1 && d.url_resolved && /^https:/.test(d.url_resolved) &&
        !/\.(m3u8|pls|m3u)(\?|$)/i.test(d.url_resolved) && ['MP3', 'AAC', 'AAC+'].includes(d.codec));
      escolhida = b.pista
        ? bons.find((d) => b.pista.every((p) => (d.name + ' ' + d.url_resolved).toLowerCase().includes(p)))
        : bons[0];
    }
    if (escolhida) {
      achados[estacao.id] = escolhida.url_resolved;
      gravar('slz-radio-achado-' + estacao.id, escolhida.url_resolved);
      return achados[estacao.id];
    }
    // Sem o diretório: usa o último endereço que funcionou
    return ler('slz-radio-achado-' + estacao.id) || null;
  }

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
    mostrar('Sintonizando…');
    esperar();
    descobrir(estacao).then((url) => {
      if (!aindaVale()) return;
      if (!url) return falhou('Emissora fora do ar');
      player.src = url;
      volumePlayer();
      player.play().catch(() => { if (aindaVale()) falhou('Falha no stream'); });
    });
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
    descobrir,
    estado: () => ({ nome: atual.nome, info: el('radio-info').textContent, total: lista().length }),
  };

  const salvo = parseFloat(ler('slz-volume-radio'));
  if (salvo >= 0 && salvo <= 1) SLZ.audio.ajustes.volumeMusica = salvo;
})();
