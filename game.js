/* =====================================================================
 * SLZ Underground — corrida noturna em São Luís (MA), versão para PC.
 *
 * Este arquivo junta tudo: renderizador, menus, teclado, física,
 * colisões, câmera e o laço principal.
 *   js/util.js    funções compartilhadas
 *   js/mapa.js    ruas e cenário
 *   js/carros.js  carro do jogador, rastros e trânsito
 *   js/hud.js     velocímetro, nitro e minimapa
 *   js/audio.js   sons sintetizados do carro e música offline
 *   js/radio.js   rádio do carro (offline e streaming)
 *   js/gps.js     rota, setas na pista e mapa completo
 *   js/clima.js   chuva, asfalto molhado e ambiente sonoro
 *   js/efeitos.js sombras de contato e fachos do trânsito
 *   js/interior.js cabine (câmera em primeira pessoa)
 *   js/tuning.js  Garage SLZ: peças instaladas e efeitos
 * ===================================================================== */
window.SLZ_iniciar = function () {
  'use strict';
  const SLZ = window.SLZ;
  const el = (id) => document.getElementById(id);

  // Se algo essencial falhar, avisa em vez de mostrar uma tela preta
  function mostrarErro(mensagem) {
    el('aviso-erro').textContent = mensagem;
    el('aviso-erro').hidden = false;
    el('botao-correr').hidden = true;
  }
  if (!window.THREE) {
    mostrarErro('Não foi possível carregar o Three.js. Confira sua internet e recarregue a página.');
    return;
  }

  /* ---------------------------------------------------------------
   * 1. CONFIGURAÇÕES (mexa aqui para ajustar a jogabilidade)
   * ------------------------------------------------------------- */
  const CONFIG = {
    velMaxima: 220 / 3.6,      // m/s
    velNitro: 310 / 3.6,
    velRe: 30 / 3.6,
    aceleracao: 22,            // m/s²
    aceleracaoNitro: 45,
    freio: 55,
    freioDeMao: 16,
    atrito: 7,
    aderencia: 12,             // quanto o carro segue para onde aponta
    aderenciaDrift: 2.4,       // com o freio de mão ele escorrega
    nitroGasto: 0.28,
    nitroRecarga: 0.08,
    fovNormal: 65,
    fovNitro: 88,
    raioCarro: 1.1,
    turbo: { velocidade: 1.08, aceleracaoNitro: 1.12, gasto: 0.85 },
  };

  /* ---------------------------------------------------------------
   * 2. RENDERIZADOR, CENA, CÂMERA E LUZES
   * ------------------------------------------------------------- */
  let renderizador;
  try {
    renderizador = new THREE.WebGLRenderer({
      canvas: el('jogo'), antialias: window.devicePixelRatio < 1.5, powerPreference: 'high-performance',
    });
  } catch (erro) {
    mostrarErro('Seu navegador não conseguiu iniciar o WebGL.');
    return;
  }
  let proporcaoPixel = Math.min(window.devicePixelRatio, 1.25);
  renderizador.setPixelRatio(proporcaoPixel);
  renderizador.setSize(window.innerWidth, window.innerHeight);
  renderizador.shadowMap.enabled = false; // sem sombras dinâmicas

  const cena = new THREE.Scene();
  cena.background = new THREE.Color(0x03020c);
  cena.fog = new THREE.Fog(0x1a1038, 45, 290);

  const camera = new THREE.PerspectiveCamera(
    CONFIG.fovNormal, window.innerWidth / window.innerHeight, 0.5, 1800
  );

  // Apenas duas luzes na cena inteira
  const hemisferio = new THREE.HemisphereLight(0x6a6cff, 0x140a20, 0.85);
  cena.add(hemisferio);
  const luar = new THREE.DirectionalLight(0x9fb4ff, 0.55);
  luar.position.set(30, 40, -20);
  cena.add(luar);
  cena.add(camera); // a câmera leva as gotas do para-brisa

  const reflexo = SLZ.carros.criarReflexo(renderizador);
  const mundo = SLZ.mapa.criar(cena, reflexo);
  const jogador = SLZ.carros.criarJogador(cena, reflexo);
  const rastros = SLZ.carros.criarRastros(cena);
  const transito = SLZ.carros.criarTransito(cena, reflexo);
  const hud = SLZ.hud.criar();
  const carro = jogador.grupo;
  const gps = SLZ.gps.criar(cena);
  const clima = SLZ.clima.criar(cena, camera, renderizador, mundo, { hemisferio, luar });
  const efeitos = SLZ.efeitos.criar(cena, transito, jogador);
  const interior = SLZ.interior.criar(jogador, camera);
  const OFICINA = SLZ.mapa.oficina;

  /* ---------------------------------------------------------------
   * 3. ESTADO DO JOGO
   * ------------------------------------------------------------- */
  const estado = {
    modo: 'menu',        // 'menu' | 'correndo' | 'pausado' | 'mapa' | 'oficina' | 'saiu'
    x: 0, z: 0,
    giro: 0,             // para onde o carro aponta
    rumo: 0,             // para onde o carro realmente se move (drift)
    velocidade: 0,
    direcao: 0,          // volante suavizado: -1 esquerda, 1 direita
    nitro: 1,
    nitroAtivo: false,
    drift: false,
    distancia: 0,
    tremor: 0,           // balanço da câmera após batidas
    batidas: 0,
    protecao: 0,         // intervalo mínimo entre duas batidas
    giroCamera: 0,
    tempo: 0,
    camera: 'terceira',  // 'terceira' | 'interna' (tecla C)
    pertoOficina: false,
    tutorial: false,     // Pista de Teste: sem trânsito, com dicas na tela
    slow: 0,             // câmera lenta restante (s, tempo real)
    cdSlow: 0,           // espera até a próxima câmera lenta
  };

  // Ponto de largada: Av. Litorânea, na altura de São Marcos, sentido leste
  function posicionarNaLargada() {
    const { x, z, giro } = SLZ.mapa.largada();
    Object.assign(estado, {
      x, z, giro, rumo: giro, giroCamera: giro,
      velocidade: 0, direcao: 0, nitro: 1, nitroAtivo: false, drift: false,
      distancia: 0, tremor: 0, protecao: 0,
    });
    carro.position.set(estado.x, 0, estado.z);
    carro.rotation.y = giro;
    jogador.carroceria.rotation.set(0, 0, 0);
    jogador.chamas.forEach((c) => { c.visible = false; });
    jogador.rodas.forEach((r) => { r.eixo.rotation.y = 0; });
    rastros.reiniciar(carro);
    rastros.atualizar(0, carro, 0, false);
  }

  /* ---------------------------------------------------------------
   * 4. MENUS E TELA CHEIA
   * ------------------------------------------------------------- */
  const teclas = new Set();

  function mudarModo(modo) {
    estado.modo = modo;
    teclas.clear();
    el('menu').hidden = modo !== 'menu';
    el('pausa').hidden = modo !== 'pausado';
    el('despedida').hidden = modo !== 'saiu';
    el('hud').hidden = modo !== 'correndo' && modo !== 'pausado';
    el('tela-mapa').hidden = modo !== 'mapa';
    el('tela-oficina').hidden = modo !== 'oficina';
    el('tutorial').hidden = !(estado.tutorial && (modo === 'correndo' || modo === 'pausado'));
    if (modo !== 'correndo') estado.slow = 0;
    if (modo !== 'correndo') {
      el('aviso-oficina').hidden = true;
      estado.pertoOficina = false;
    }
    atualizarBotaoClima();
    el('tela-som').hidden = true;
    // Fora da corrida os sons do carro ficam em silêncio (a rádio continua)
    if (modo !== 'correndo') SLZ.audio.carro(0, false, false, false, false);
    if (document.activeElement) document.activeElement.blur();
  }

  /* ---------- Pista de Teste (tutorial) ---------- */
  const PASSOS = [
    { teclas: ['KeyW', 'ArrowUp'], texto: '<kbd>W</kbd> / <kbd>↑</kbd> acelerar' },
    { teclas: ['KeyA', 'KeyD', 'ArrowLeft', 'ArrowRight'], texto: '<kbd>A</kbd> <kbd>D</kbd> / <kbd>←</kbd> <kbd>→</kbd> esterçar' },
    { teclas: ['KeyS', 'ArrowDown'], texto: '<kbd>S</kbd> / <kbd>↓</kbd> frear e dar ré' },
    { teclas: ['Space'], texto: '<kbd>Espaço</kbd> freio de mão (drift)' },
    { teclas: ['ShiftLeft', 'ShiftRight'], texto: '<kbd>Shift</kbd> nitro' },
    { teclas: ['KeyC'], texto: '<kbd>C</kbd> câmera 1ª / 3ª pessoa' },
    { teclas: ['KeyR'], texto: '<kbd>R</kbd> trocar a rádio (<kbd>+</kbd> <kbd>−</kbd> volume)' },
    { teclas: ['KeyM'], texto: '<kbd>M</kbd> abrir o mapa / GPS' },
  ];
  const feitos = new Set();
  function montarTutorial() {
    feitos.clear();
    el('tutorial-lista').innerHTML = PASSOS.map((p) => `<li>${p.texto}</li>`).join('');
  }
  function progressoTutorial(codigo) {
    PASSOS.forEach((p, i) => {
      if (feitos.has(i) || !p.teclas.includes(codigo)) return;
      feitos.add(i);
      el('tutorial-lista').children[i].classList.add('feito');
    });
  }

  function correr(tutorial = false) {
    estado.tutorial = tutorial === true;
    posicionarNaLargada();
    transito.reiniciar(estado.x, estado.z);
    transito.visivel(!estado.tutorial);
    if (estado.tutorial) montarTutorial();
    efeitos.visivel(true);
    mudarModo('correndo');
    hud.atualizar(0, estado, transito.carros, true, gps);
  }

  /* ---------- Clima (também no menu de pausa) ---------- */
  const ROTULO_CLIMA = { auto: 'Clima: automático', limpo: 'Clima: noite limpa', chuva: 'Clima: chuva' };
  function atualizarBotaoClima() {
    el('botao-clima').textContent = ROTULO_CLIMA[clima.estado.modo];
  }
  el('botao-clima').addEventListener('click', (e) => {
    const ordem = ['auto', 'limpo', 'chuva'];
    clima.definir(ordem[(ordem.indexOf(clima.estado.modo) + 1) % ordem.length]);
    atualizarBotaoClima();
    e.currentTarget.blur();
  });

  /* ---------- Câmera: terceira ou primeira pessoa (tecla C) ---------- */
  function definirCamera(tipo) {
    estado.camera = tipo;
    const interna = tipo === 'interna';
    interior.visivel(interna);
    document.body.classList.toggle('camera-interna', interna);
    camera.near = interna ? 0.12 : 0.5;
    camera.updateProjectionMatrix();
  }

  /* ---------- Garage SLZ ---------- */
  const distanciaOficina = () => Math.hypot(estado.x - OFICINA.x, estado.z - OFICINA.z);
  const numPortal = () => Math.hypot(estado.x - OFICINA.portal.x, estado.z - OFICINA.portal.z);
  const montarOficina = SLZ.tuning.montarUI(el('oficina-conteudo'));
  function entrarNaOficina() {
    // O carro estaciona na vaga, virado para a saída
    Object.assign(estado, { x: OFICINA.x, z: OFICINA.z, giro: OFICINA.giroSaida, rumo: OFICINA.giroSaida,
      giroCamera: OFICINA.giroSaida, velocidade: 0, direcao: 0, nitroAtivo: false, drift: false });
    animarCarro(0);
    rastros.reiniciar(carro);
    SLZ.audio.carro(0, false, false, false, false);
    definirCamera('terceira');
    mudarModo('oficina');
    montarOficina();
  }
  function sairDaOficina() {
    // Volta para a frente do portal, pronto para acelerar
    estado.x = OFICINA.x + (OFICINA.portal.x - OFICINA.x) * 1.9;
    estado.z = OFICINA.z + (OFICINA.portal.z - OFICINA.z) * 1.9;
    estado.protecao = 1;
    mudarModo('correndo');
    hud.atualizar(0, estado, transito.carros, true, gps);
  }
  el('botao-sair-oficina').addEventListener('click', sairDaOficina);

  /* ---------- Mapa completo e GPS ---------- */
  const telaMapa = SLZ.gps.criarTela(gps, () => estado, escolherDestino);

  function escolherDestino(ponto) {
    // Clique perto de um ponto de interesse usa o nome dele
    if (!ponto.nome) {
      const perto = SLZ.mapa.pontosDeInteresse.find((p) => Math.hypot(p.x - ponto.x, p.z - ponto.z) < 45);
      if (perto) ponto = perto;
    }
    gps.definir(ponto, estado.x, estado.z);
    gps.atualizar(0, estado.x, estado.z, estado.tempo);
    mostrarDestino();
    telaMapa.desenhar();
  }
  function mostrarDestino() {
    el('mapa-destino').textContent = gps.destino ? 'Destino: ' + gps.destino.nome : 'Clique no mapa ou escolha um lugar';
  }
  function abrirMapa() {
    mudarModo('mapa');
    mostrarDestino();
    telaMapa.desenhar();
  }
  // Ao fechar, volta para a corrida com a rota traçada
  function fecharMapa() {
    mudarModo('correndo');
    gps.atualizar(0, estado.x, estado.z, estado.tempo);
    hud.atualizar(0, estado, transito.carros, true, gps);
  }
  SLZ.mapa.pontosDeInteresse.forEach((poi) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'poi';
    b.textContent = poi.nome;
    b.addEventListener('click', () => { escolherDestino(poi); b.blur(); });
    el('lista-poi').appendChild(b);
  });
  el('botao-mapa').addEventListener('click', abrirMapa);
  el('botao-fechar-mapa').addEventListener('click', fecharMapa);
  el('botao-limpar-gps').addEventListener('click', () => {
    gps.limpar();
    mostrarDestino();
    telaMapa.desenhar();
  });

  let tempoChegada = 0;
  function chegou() {
    tempoChegada = 3.5;
    el('chegada').hidden = false;
    SLZ.audio.sino();
  }

  /* ---------- Som e rádio ---------- */
  const ajustes = SLZ.audio.ajustes;
  function aplicarSom() {
    SLZ.audio.aplicar();
    SLZ.radio.atualizarVolume();
    el('volume-geral').value = Math.round(ajustes.volume * 100);
    el('botao-mudo').textContent = ajustes.mudo ? 'Som: mudo' : 'Som: ligado';
    el('botao-mudo').setAttribute('aria-pressed', String(ajustes.mudo));
  }
  function alternarMudo() {
    ajustes.mudo = !ajustes.mudo;
    lembrar('slz-mudo', ajustes.mudo ? '1' : '0');
    aplicarSom();
  }
  function ligarSom() {
    SLZ.audio.iniciar();
    SLZ.radio.ligar();
  }
  window.addEventListener('pointerdown', ligarSom);
  window.addEventListener('keydown', ligarSom);
  el('botao-mudo').addEventListener('click', alternarMudo);
  el('volume-geral').addEventListener('input', (e) => {
    ajustes.volume = e.target.value / 100;
    lembrar('slz-volume', ajustes.volume);
    aplicarSom();
  });
  el('radio-trocar').addEventListener('click', (e) => { SLZ.radio.proxima(); e.currentTarget.blur(); });
  el('radio-menos').addEventListener('click', (e) => { SLZ.radio.volume(-0.1); e.currentTarget.blur(); });
  el('radio-mais').addEventListener('click', (e) => { SLZ.radio.volume(0.1); e.currentTarget.blur(); });
  const abrirSom = () => { el('tela-som').hidden = false; };
  el('botao-som-menu').addEventListener('click', abrirSom);
  el('botao-som-pausa').addEventListener('click', abrirSom);
  el('botao-fechar-som').addEventListener('click', () => { el('tela-som').hidden = true; });

  function irAoMenu() {
    posicionarNaLargada();
    transito.visivel(false); // no menu o carro posa sozinho
    efeitos.visivel(false);
    definirCamera('terceira');
    gps.limpar();
    tempoChegada = 0;
    el('chegada').hidden = true;
    document.body.classList.remove('nitro-ativo');
    estado.tutorial = false;
    mudarModo('menu');
  }

  // O navegador só deixa fechar janelas abertas por script; se não deixar,
  // mostramos a tela de despedida.
  function sair() {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    mudarModo('saiu');
    window.close();
  }

  el('botao-correr').addEventListener('click', () => correr(false));
  el('botao-tutorial').addEventListener('click', () => correr(true));
  el('tutorial-sair').addEventListener('click', irAoMenu);
  el('botao-sair').addEventListener('click', sair);
  el('botao-voltar').addEventListener('click', irAoMenu);
  el('botao-continuar').addEventListener('click', () => mudarModo('correndo'));
  el('botao-menu').addEventListener('click', irAoMenu);

  // F11 alterna a tela cheia
  let saindoPeloF11 = false;
  function alternarTelaCheia(evento) {
    if (document.fullscreenElement) {
      evento.preventDefault();
      saindoPeloF11 = true;
      document.exitFullscreen().catch(() => {});
      return;
    }
    // No .exe (Electron) quem trata o F11 é a janela; aqui é só para o navegador
    // Se a tela cheia é a do próprio navegador, deixa o F11 dele agir
    if (window.innerHeight >= window.screen.height) return;
    if (document.documentElement.requestFullscreen) {
      evento.preventDefault();
      document.documentElement.requestFullscreen().catch(() => {});
    }
  }
  // Em tela cheia o Esc é consumido pelo navegador: pausamos mesmo assim
  document.addEventListener('fullscreenchange', () => {
    if (document.fullscreenElement) return;
    if (!saindoPeloF11 && estado.modo === 'correndo') mudarModo('pausado');
    saindoPeloF11 = false;
  });

  /* ---------------------------------------------------------------
   * 5. PERSONALIZAÇÃO (cor do carro e do neon)
   * ------------------------------------------------------------- */
  const tuning = SLZ.tuning;
  let efeitosTuning = tuning.efeitos();

  // localStorage pode estar bloqueado (ex.: aba anônima): o jogo segue sem salvar
  const lembrar = (chave, valor) => { try { localStorage.setItem(chave, valor); } catch (e) { /* ok */ } };
  const lembrado = (chave) => { try { return localStorage.getItem(chave); } catch (e) { return null; } };

  const volumeSalvo = parseFloat(lembrado('slz-volume'));
  if (volumeSalvo >= 0 && volumeSalvo <= 1) ajustes.volume = volumeSalvo;
  ajustes.mudo = lembrado('slz-mudo') === '1';
  aplicarSom();
  SLZ.radio.mostrar();
  // Campos para o jogador informar (ou trocar) o endereço das rádios
  SLZ.radio.estacoesOnline.forEach((estacao) => {
    const rotulo = document.createElement('label');
    rotulo.textContent = estacao.nome;
    const campo = document.createElement('input');
    campo.type = 'url';
    campo.placeholder = 'link de streaming (https://…) — vazio usa o padrão';
    campo.value = lembrado('slz-radio-' + estacao.id) || '';
    campo.addEventListener('change', () => SLZ.radio.definirEndereco(estacao, campo.value));
    rotulo.appendChild(campo);
    el('campos-radio').appendChild(rotulo);
  });

  // Peças visíveis do carro, de acordo com o que está instalado
  let turbo = false;
  function aplicarTuning() {
    const t = tuning.estado;
    jogador.pintar(t.pintura);
    jogador.neon(t.neon);
    jogador.acabamento(t.acabamento === 'fosco');
    jogador.aerofolio(t.aero);
    jogador.escada(t.escada);
    turbo = t.escada;
    el('selo-turbo').hidden = !turbo;
    efeitosTuning = tuning.efeitos();
    jogador.molhar(clima.estado.chuva);
    sincronizarMenu();
  }
  tuning.aoMudar(aplicarTuning);

  // Menu principal: atalhos de pintura, neon e escada (o resto fica na Garage SLZ)
  function sincronizarMenu() {
    for (const [tipo, lista] of [['pintura', tuning.PINTURAS], ['neon', tuning.NEONS]]) {
      [...el('cores-' + tipo).children].forEach((b, i) => b.setAttribute('aria-pressed', String(lista[i][1] === tuning.estado[tipo])));
    }
    el('botao-escada').setAttribute('aria-pressed', String(tuning.estado.escada));
  }
  for (const [tipo, lista] of [['pintura', tuning.PINTURAS], ['neon', tuning.NEONS]]) {
    lista.forEach(([nome, cor]) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'amostra';
      b.style.setProperty('--cor', cor);
      b.title = nome;
      b.setAttribute('aria-label', nome);
      b.addEventListener('click', () => tuning.definir(tipo, cor));
      el('cores-' + tipo).appendChild(b);
    });
  }
  el('botao-escada').addEventListener('click', () => tuning.definir('escada', !tuning.estado.escada));
  aplicarTuning();
  clima.definir(['auto', 'limpo', 'chuva'].includes(lembrado('slz-clima')) ? lembrado('slz-clima') : 'auto');

  /* ---------------------------------------------------------------
   * 6. TECLADO
   * ------------------------------------------------------------- */
  window.addEventListener('keydown', (e) => {
    if (e.code === 'F11') {
      if (!e.repeat) alternarTelaCheia(e);
      return;
    }
    if (e.target.tagName === 'INPUT' && e.target.type === 'url') return; // digitando
    if (estado.tutorial && estado.modo === 'correndo') progressoTutorial(e.code);

    // Rádio e som funcionam em qualquer tela
    if (e.code === 'KeyR' && !e.ctrlKey) {
      if (!e.repeat) SLZ.radio.proxima();
      return;
    }
    if (e.key === '+' || e.key === '=' || e.code === 'NumpadAdd') return SLZ.radio.volume(0.1);
    if (e.key === '-' || e.code === 'NumpadSubtract') return SLZ.radio.volume(-0.1);
    if (e.code === 'KeyN') {
      if (!e.repeat) alternarMudo();
      return;
    }
    if (e.code === 'KeyC' && !e.repeat && estado.modo === 'correndo') {
      definirCamera(estado.camera === 'interna' ? 'terceira' : 'interna');
      return;
    }
    if (e.code === 'KeyT' && !e.repeat && (estado.modo === 'correndo' || estado.modo === 'pausado')) {
      clima.definir(clima.estado.chuva > 0.5 || clima.estado.alvo ? 'limpo' : 'chuva');
      return;
    }
    if (e.code === 'KeyE' && !e.repeat && estado.modo === 'correndo' && distanciaOficina() < OFICINA.raio) {
      entrarNaOficina();
      return;
    }
    if (e.code === 'Escape' && estado.modo === 'oficina') return sairDaOficina();
    if (e.code === 'KeyM') {
      if (e.repeat) return;
      if (estado.modo === 'mapa') fecharMapa();
      else if (estado.modo === 'correndo' || estado.modo === 'pausado') abrirMapa();
      return;
    }
    if (e.code === 'Escape' && estado.modo === 'mapa') return fecharMapa();
    if (e.code === 'Escape' || e.code === 'KeyP') {
      if (e.repeat) return;
      if (estado.modo === 'correndo') mudarModo('pausado');
      else if (estado.modo === 'pausado') mudarModo('correndo');
      return;
    }
    if (estado.modo !== 'correndo') {
      if (e.code === 'Enter' && estado.modo === 'menu' && document.activeElement === document.body) correr();
      return;
    }
    if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault();
    teclas.add(e.code);
  });
  window.addEventListener('keyup', (e) => teclas.delete(e.code));
  // Sem isso, trocar de janela deixaria teclas "presas"
  window.addEventListener('blur', () => { if (estado.modo === 'correndo') mudarModo('pausado'); });

  const apertada = (a, b) => teclas.has(a) || teclas.has(b);

  /* ---------------------------------------------------------------
   * 7. FÍSICA ARCADE
   * ------------------------------------------------------------- */
  const menorAngulo = (a) => Math.atan2(Math.sin(a), Math.cos(a));

  function atualizarFisica(dt) {
    const acelerando = apertada('KeyW', 'ArrowUp');
    const freando = apertada('KeyS', 'ArrowDown');
    const volante = (apertada('KeyD', 'ArrowRight') ? 1 : 0) - (apertada('KeyA', 'ArrowLeft') ? 1 : 0);
    const shift = apertada('ShiftLeft', 'ShiftRight');
    const mao = teclas.has('Space');

    const fx = efeitosTuning;
    const chuva = clima.estado.chuva;
    const ganhoVel = (turbo ? CONFIG.turbo.velocidade : 1) * fx.vmax;
    const velMaxima = CONFIG.velMaxima * ganhoVel;
    const velNitro = CONFIG.velNitro * ganhoVel;
    const aceleracaoNitro = CONFIG.aceleracaoNitro * (turbo ? CONFIG.turbo.aceleracaoNitro : 1) * fx.nitro;
    const aceleracao = CONFIG.aceleracao * fx.acel;
    const nitroGasto = CONFIG.nitroGasto * (turbo ? CONFIG.turbo.gasto : 1);

    // Nitro: andando para frente e com carga (mínimo para religar)
    const podeLigar = estado.nitroAtivo ? estado.nitro > 0 : estado.nitro > 0.08;
    estado.nitroAtivo = shift && !freando && !mao && estado.velocidade > 3 && podeLigar;
    const variacao = estado.nitroAtivo ? -nitroGasto : (shift ? 0 : CONFIG.nitroRecarga);
    estado.nitro = THREE.MathUtils.clamp(estado.nitro + variacao * dt, 0, 1);

    // Aceleração, freios e ré
    let v = estado.velocidade;
    if (mao) {
      v = Math.sign(v) * Math.max(Math.abs(v) - CONFIG.freioDeMao * dt, 0);
    } else if (estado.nitroAtivo) {
      v = Math.min(v + aceleracaoNitro * dt, velNitro);
    } else if (freando) {
      if (v > 0) v = Math.max(v - CONFIG.freio * dt, 0);
      else v = Math.max(v - aceleracao * 0.5 * dt, -CONFIG.velRe);
    } else if (v > velMaxima) {
      v = Math.max(v - 18 * dt, velMaxima);
    } else if (acelerando) {
      const folga = 1 - Math.max(v, 0) / velMaxima;
      v = Math.min(v + aceleracao * (0.25 + 0.75 * folga) * dt, velMaxima);
    } else {
      v = Math.sign(v) * Math.max(Math.abs(v) - CONFIG.atrito * dt, 0);
    }

    // Direção: parado não vira; muito rápido vira menos
    estado.direcao = THREE.MathUtils.damp(estado.direcao, volante, 10, dt);
    const rapidez = Math.abs(v);
    estado.drift = mao && rapidez > fx.limiarDrift;
    const curva = THREE.MathUtils.lerp(2.1, 1.05, THREE.MathUtils.clamp((rapidez - 20) / 45, 0, 1)) * fx.curva;
    estado.giro -= estado.direcao * curva * (estado.drift ? fx.curvaDrift : 1) *
      Math.min(rapidez / 9, 1) * Math.sign(v) * dt;

    // O rumo persegue o giro; com pouca aderência o carro sai de lado
    // Na chuva o asfalto molhado tem menos aderência
    const aderencia = (estado.drift ? CONFIG.aderenciaDrift * fx.aderenciaDrift : CONFIG.aderencia * fx.aderencia) *
      (1 - 0.16 * chuva);
    estado.rumo += menorAngulo(estado.giro - estado.rumo) * (1 - Math.exp(-aderencia * dt));

    // Pneu de lado raspa o asfalto: quanto maior o ângulo entre o carro e o rumo, mais velocidade se perde
    // (menos com o freio de mão, para o drift continuar divertido; menos ainda com o nitro)
    const lado = Math.abs(Math.sin(menorAngulo(estado.giro - estado.rumo)));
    if (lado > 0.02 && rapidez > 2) {
      const raspa = (estado.drift ? 1.1 : 2.6) * (1 - 0.15 * chuva) * (estado.nitroAtivo ? 0.5 : 1);
      v *= Math.exp(-raspa * lado * dt);
    }

    estado.x -= Math.sin(estado.rumo) * v * dt;
    estado.z -= Math.cos(estado.rumo) * v * dt;
    estado.distancia += rapidez * dt;
    estado.velocidade = v;

    estado.protecao = Math.max(0, estado.protecao - dt);
    estado.cdBorda = Math.max(0, (estado.cdBorda || 0) - dt);
    estado.cdColisao = Math.max(0, (estado.cdColisao || 0) - dt);
    colidirComBordas(dt);
    colidirComTransito(dt);
  }

  // Meio-fio: devolve o carro para a rua, perde velocidade e alinha
  function colidirComBordas(dt) {
    const r = SLZ.mapa.consultar(estado.x, estado.z);
    if (r.margem <= -CONFIG.raioCarro) return;
    let nx = estado.x - r.x;
    let nz = estado.z - r.z;
    const d = Math.hypot(nx, nz) || 1;
    nx /= d;
    nz /= d;
    const limite = r.raio - CONFIG.raioCarro;
    estado.x = r.x + nx * limite;
    estado.z = r.z + nz * limite;

    const sentido = Math.sign(estado.velocidade) || 1;
    const fx = -Math.sin(estado.rumo) * sentido;
    const fz = -Math.cos(estado.rumo) * sentido;
    const impacto = fx * nx + fz * nz; // 1 = de frente, 0 = raspando
    if (impacto <= 0) return;

    // Lado da borda em relação ao carro (para o giro de reação)
    const esquerda = nx * -Math.cos(estado.rumo) + nz * Math.sin(estado.rumo);
    if (impacto > 0.5 && Math.abs(estado.velocidade) > 15) bater(impacto * 0.6);
    if (impacto > 0.2 && estado.cdBorda <= 0 && Math.abs(estado.velocidade) > 4) {
      // Batida: perde velocidade na proporção do impacto, recua um pouco e gira para longe da borda
      estado.cdBorda = 0.3;
      estado.velocidade *= 1 - Math.min(0.15 + 0.6 * impacto * impacto, 0.7);
      estado.x -= fx * 0.25 * impacto;
      estado.z -= fz * 0.25 * impacto;
      const chute = -Math.sign(esquerda || 1) * sentido * Math.min(0.06 + 0.22 * impacto, 0.25);
      estado.giro += chute;
      estado.rumo += chute * 0.6;
    }
    // Encostado na borda: raspar custa velocidade (nada de deslizar como no gelo)
    estado.velocidade *= Math.exp(-(1.2 + 5 * impacto) * dt);
    // Direção paralela à borda
    const tx = fx - nx * impacto;
    const tz = fz - nz * impacto;
    if (Math.hypot(tx, tz) > 0.15) {
      const paralelo = Math.atan2(-tx * sentido, -tz * sentido);
      const k = 1 - Math.exp(-7 * dt);
      estado.giro += menorAngulo(paralelo - estado.giro) * k;
      estado.rumo += menorAngulo(paralelo - estado.rumo) * k;
    }
  }

  // Cada veículo vira uma fileira de círculos (o ônibus usa mais)
  const MEUS = { raio: 1.0, pontos: [-1.05, 1.05] };
  function colidirComTransito(dt) {
    if (estado.tutorial) return;
    for (const c of transito.carros) {
      const alcance = c.modelo.meio + 4;
      if (Math.abs(c.x - estado.x) > alcance || Math.abs(c.z - estado.z) > alcance) continue;
      for (const a of MEUS.pontos) {
        for (const b of c.modelo.pontos) {
          const dx = (c.x - Math.sin(c.giro) * b) - (estado.x - Math.sin(estado.giro) * a);
          const dz = (c.z - Math.cos(c.giro) * b) - (estado.z - Math.cos(estado.giro) * a);
          const d = Math.hypot(dx, dz);
          const sobra = MEUS.raio + c.modelo.raio - d;
          if (sobra <= 0 || d === 0) continue;
          const nx = dx / d;
          const nz = dz / d;
          // Separa os dois com um pequeno excesso, para não ficarem grudados
          const parte = 0.4 / c.modelo.massa;
          estado.x -= nx * sobra * 1.15 * (1 - parte);
          estado.z -= nz * sobra * 1.15 * (1 - parte);
          c.x += nx * sobra * 1.15 * parte;
          c.z += nz * sobra * 1.15 * parte;
          // Velocidade de aproximação define a força da batida
          const meu = -(Math.sin(estado.rumo) * nx + Math.cos(estado.rumo) * nz) * estado.velocidade;
          const dele = -(Math.sin(c.giro) * nx + Math.cos(c.giro) * nz) * c.velocidade;
          const choque = meu - dele;
          if (choque > 3 && c.batido <= 0 && estado.cdColisao <= 0) {
            bater(Math.min(choque / 30, 1));
            // Perda proporcional ao choque + giro de reação (para longe do outro carro)
            estado.velocidade *= 1 - Math.min(0.2 + choque / 50, 0.7);
            const esq = nx * -Math.cos(estado.rumo) + nz * Math.sin(estado.rumo);
            const chute = -Math.sign(esq || 1) * Math.min(0.05 + choque / 120, 0.22);
            estado.giro += chute;
            estado.rumo += chute * 0.6;
            estado.cdColisao = 0.35;
            c.batido = 0.8;
            c.empurraX = (nx * choque * 0.5) / c.modelo.massa;
            c.empurraZ = (nz * choque * 0.5) / c.modelo.massa;
          } else if (sobra > 0.05) {
            // Encostados, sem nova pancada: atrito de contato
            estado.velocidade *= Math.exp(-3 * dt);
          }
        }
      }
    }
  }

  const SLOW_DURACAO = 1.2;
  function bater(forca) {
    if (estado.protecao > 0) return;
    estado.protecao = 0.6;
    // Batida forte (>140 km/h): câmera lenta curta, com espera de 15 s entre uma e outra
    if (estado.modo === 'correndo' && estado.cdSlow <= 0 && Math.abs(estado.velocidade) * 3.6 > 140) {
      estado.slow = SLOW_DURACAO;
      estado.cdSlow = 15;
    }
    estado.tremor = Math.max(estado.tremor, forca);
    estado.batidas++;
    estado.nitroAtivo = false;
    SLZ.audio.batida(forca);
  }

  /* ---------------------------------------------------------------
   * 8. ANIMAÇÃO DO CARRO E CÂMERAS
   * ------------------------------------------------------------- */
  function animarCarro(dt) {
    const proporcao = estado.velocidade / CONFIG.velMaxima;
    carro.position.set(estado.x, 0, estado.z);
    carro.rotation.y = estado.giro;
    jogador.carroceria.rotation.z = estado.direcao * 0.05 * proporcao * efeitosTuning.rolagem;
    jogador.carroceria.position.y = efeitosTuning.altura + Math.sin(estado.tempo * 38) * 0.006 * Math.abs(proporcao);
    for (const { eixo, roda, dianteira } of jogador.rodas) {
      roda.rotation.x -= (estado.velocidade / jogador.raioRoda) * dt;
      if (dianteira) eixo.rotation.y = -estado.direcao * 0.38;
    }
    for (const chama of jogador.chamas) {
      chama.visible = estado.nitroAtivo;
      chama.scale.z = 0.8 + Math.random() * 0.6;
    }
    const freando = estado.modo === 'correndo' && (apertada('KeyS', 'ArrowDown') || teclas.has('Space')) && estado.velocidade > 0.5;
    const tamanho = freando ? 2.3 : 1.1;
    for (const h of jogador.halosLanterna) h.scale.set(tamanho, tamanho, 1);
    jogador.freio(freando ? 1 : 0);
    const acelerando = estado.modo === 'correndo' && apertada('KeyW', 'ArrowUp');
    jogador.escape(estado.nitroAtivo ? 1 : (acelerando ? 0.25 : 0), estado.nitroAtivo);
  }

  let recuo = 7.8;
  function cameraCorrida(dt) {
    // A câmera segue o rumo com atraso: no drift dá para ver o carro de lado
    estado.giroCamera += menorAngulo(estado.rumo - estado.giroCamera) * (1 - Math.exp(-5 * dt));
    recuo = THREE.MathUtils.damp(recuo, estado.nitroAtivo ? 8.8 : 7.8, 3, dt);
    const sx = Math.sin(estado.giroCamera);
    const cz = Math.cos(estado.giroCamera);
    camera.position.set(estado.x + sx * recuo, 3.1, estado.z + cz * recuo);

    estado.tremor = Math.max(0, estado.tremor - dt * 1.8);
    const balanco = estado.tremor * 0.7 + (estado.nitroAtivo ? 0.035 : 0);
    camera.position.x += (Math.random() - 0.5) * balanco;
    camera.position.y += (Math.random() - 0.5) * balanco;
    camera.lookAt(estado.x - sx * 7, 1.1, estado.z - cz * 7);

    const ganho = Math.min(Math.max(estado.velocidade, 0) / CONFIG.velMaxima, 1);
    const fov = estado.nitroAtivo ? CONFIG.fovNitro : CONFIG.fovNormal + ganho * 6;
    ajustarFov(THREE.MathUtils.damp(camera.fov, fov, 4, dt));
  }

  // Primeira pessoa: os olhos do piloto, dentro da cabine
  function cameraInterna(dt) {
    const o = interior.olhos;
    const c = Math.cos(estado.giro);
    const sn = Math.sin(estado.giro);
    estado.tremor = Math.max(0, estado.tremor - dt * 1.8);
    const balanco = estado.tremor * 0.12 + (estado.nitroAtivo ? 0.006 : 0);
    camera.position.set(
      estado.x + o.x * c + o.z * sn + (Math.random() - 0.5) * balanco,
      o.y + jogador.carroceria.position.y + (Math.random() - 0.5) * balanco,
      estado.z - o.x * sn + o.z * c
    );
    // O olhar acompanha o rumo (no drift o piloto olha para onde está indo)
    const guinada = estado.giro + menorAngulo(estado.rumo - estado.giro) * 0.4 - estado.direcao * 0.05;
    camera.lookAt(camera.position.x - Math.sin(guinada) * 20, camera.position.y - 0.28, camera.position.z - Math.cos(guinada) * 20);
    camera.rotateZ(-jogador.carroceria.rotation.z * 0.6);
    const ganho = Math.min(Math.max(estado.velocidade, 0) / CONFIG.velMaxima, 1);
    ajustarFov(THREE.MathUtils.damp(camera.fov, estado.nitroAtivo ? 98 : 78 + ganho * 8, 4, dt));
  }

  // Oficina: órbita em volta do carro, que fica na vaga
  let anguloOficina = 0.6;
  function cameraOficina(dt) {
    anguloOficina += dt * 0.25;
    camera.position.set(estado.x + Math.sin(anguloOficina) * 6.6, 1.9, estado.z + Math.cos(anguloOficina) * 6.6);
    camera.lookAt(estado.x + 1.2, 0.8, estado.z);
    ajustarFov(52);
  }

  // Menu: órbita lenta em volta do carro parado
  let angulo = 2.4;
  function cameraMenu(dt) {
    angulo += dt * 0.18;
    camera.position.set(estado.x + Math.sin(angulo) * 7.6, 2.3, estado.z + Math.cos(angulo) * 7.6);
    camera.lookAt(estado.x, 0.55, estado.z);
    ajustarFov(55);
  }

  function ajustarFov(fov) {
    if (Math.abs(camera.fov - fov) < 0.01) return;
    camera.fov = fov;
    camera.updateProjectionMatrix();
  }

  /* ---------------------------------------------------------------
   * 9. DESEMPENHO: reduz a resolução se o PC não sustentar o FPS
   * ------------------------------------------------------------- */
  let somaTempo = 0;
  let quadros = 0;
  function vigiarDesempenho(real) {
    if (real > 0.25) return; // ignora pausas e troca de aba
    somaTempo += real;
    quadros++;
    if (somaTempo < 3) return;
    const fps = quadros / somaTempo;
    somaTempo = quadros = 0;
    if (fps < 50 && proporcaoPixel > 0.75) {
      proporcaoPixel = Math.max(0.75, proporcaoPixel - 0.25);
      renderizador.setPixelRatio(proporcaoPixel);
    }
  }

  /* ---------------------------------------------------------------
   * 10. LAÇO PRINCIPAL
   * ------------------------------------------------------------- */
  const relogio = new THREE.Clock();

  function passo(dt) {
    estado.tempo += dt;
    if (estado.modo === 'correndo') {
      // Passos pequenos: a física não atravessa carros nem bordas
      const partes = Math.ceil(dt / (1 / 120));
      for (let i = 0; i < partes; i++) atualizarFisica(dt / partes);
      if (!estado.tutorial) transito.atualizar(dt, estado.x, estado.z);
      animarCarro(dt);
      rastros.atualizar(dt, carro, estado.velocidade, estado.nitroAtivo);
      if (estado.camera === 'interna') cameraInterna(dt);
      else cameraCorrida(dt);
      atualizarOficinaProxima();
      if (gps.atualizar(dt, estado.x, estado.z, estado.tempo)) chegou();
      if (tempoChegada > 0 && (tempoChegada -= dt) <= 0) el('chegada').hidden = true;
      SLZ.audio.carro(estado.velocidade, apertada('KeyW', 'ArrowUp'), estado.nitroAtivo, estado.drift, true);
      hud.atualizar(dt, estado, estado.tutorial ? [] : transito.carros, false, gps);
    } else if (estado.modo === 'menu' || estado.modo === 'saiu') {
      cameraMenu(dt);
    } else if (estado.modo === 'oficina') {
      animarCarro(dt);
      cameraOficina(dt);
    }
    // Ambiente: chuva, mar e câmera interna (a cabine abafa o som de fora)
    const praia = THREE.MathUtils.clamp((230 - SLZ.mapa.distanciaCosta(estado.x, estado.z)) / 170, 0, 1);
    clima.atualizar(dt, estado.tempo, camera.position, estado.camera === 'interna' && estado.modo === 'correndo', praia);
    jogador.molhar(clima.estado.chuva);
    transito.molhar(clima.estado.chuva);
    efeitos.atualizar(camera.position, estado.x, estado.z, estado.giro, clima.estado.chuva);
    if (estado.camera === 'interna') {
      interior.atualizar(dt, estado.direcao, Math.abs(estado.velocidade) * 3.6,
        SLZ.audio.rotacao(), estado.nitroAtivo, clima.estado.chuva);
    } else {
      interior.atualizar(dt, estado.direcao, 0, 0, false, 0);
    }
  }

  // Aviso "Pressione E": perto do portal da Garage SLZ
  function atualizarOficinaProxima() {
    const d = distanciaOficina();
    const perto = d < OFICINA.raio;
    if (perto !== estado.pertoOficina) {
      estado.pertoOficina = perto;
      el('aviso-oficina').hidden = !perto;
    }
    // Atravessar o portal devagar também abre a oficina
    if (perto && numPortal() < 4 && Math.abs(estado.velocidade) < 11 && estado.protecao <= 0) entrarNaOficina();
  }

  function quadro() {
    requestAnimationFrame(quadro);
    const real = relogio.getDelta();
    if (estado.modo === 'correndo') vigiarDesempenho(real);
    // Câmera lenta: o tempo do jogo desacelera e volta ao normal; a câmera chega perto, inclina e treme
    let k = 0;
    let escala = 1;
    if (estado.slow > 0) {
      estado.slow = Math.max(0, estado.slow - real);
      const t = 1 - estado.slow / SLOW_DURACAO;       // 0 → 1
      escala = 0.2 + 0.8 * t * t;
      k = 1 - t;
    }
    estado.cdSlow = Math.max(0, estado.cdSlow - real);
    passo(Math.min(real, 0.05) * escala);
    if (k > 0 || camera.zoom !== 1) {
      camera.zoom = 1 + 0.22 * k;
      camera.updateProjectionMatrix();
      if (k > 0) {
        camera.rotateZ(0.07 * k + (Math.random() - 0.5) * 0.012 * k);
        camera.position.x += (Math.random() - 0.5) * 0.06 * k;
        camera.position.z += (Math.random() - 0.5) * 0.06 * k;
      }
    }
    camera.position.y += SLZ.relevo.altura(camera.position.x, camera.position.z); // relevo
    mundo.atualizar(camera.position, estado.tempo, camera, real);
    renderizador.render(cena, camera);
  }

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderizador.setSize(window.innerWidth, window.innerHeight);
  });

  // Acesso para depuração no console do navegador (F12)
  SLZ.jogo = { jogador, cena, mundo, estado, transito, renderizador, teclas, passo, CONFIG, gps, telaMapa, clima, tuning, interior, definirCamera, entrarNaOficina, sairDaOficina };

  irAoMenu();
  quadro();
};
