/* =====================================================================
 * SLZ Underground — corrida noturna em São Luís (MA), versão para PC.
 *
 * Este arquivo junta tudo: renderizador, menus, teclado, física,
 * colisões, câmera e o laço principal.
 *   js/util.js    funções compartilhadas
 *   js/mapa.js    ruas e cenário
 *   js/carros.js  carro do jogador, rastros e trânsito
 *   js/hud.js     velocímetro, nitro e minimapa
 * ===================================================================== */
(function () {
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
      canvas: el('jogo'), antialias: true, powerPreference: 'high-performance',
    });
  } catch (erro) {
    mostrarErro('Seu navegador não conseguiu iniciar o WebGL.');
    return;
  }
  let proporcaoPixel = Math.min(window.devicePixelRatio, 1.5);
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
  cena.add(new THREE.HemisphereLight(0x6a6cff, 0x140a20, 0.85));
  const luar = new THREE.DirectionalLight(0x9fb4ff, 0.55);
  luar.position.set(30, 40, -20);
  cena.add(luar);

  const mundo = SLZ.mapa.criar(cena);
  const jogador = SLZ.carros.criarJogador(cena);
  const rastros = SLZ.carros.criarRastros(cena);
  const transito = SLZ.carros.criarTransito(cena);
  const hud = SLZ.hud.criar();
  const carro = jogador.grupo;

  /* ---------------------------------------------------------------
   * 3. ESTADO DO JOGO
   * ------------------------------------------------------------- */
  const estado = {
    modo: 'menu',        // 'menu' | 'correndo' | 'pausado' | 'saiu'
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
    if (document.activeElement) document.activeElement.blur();
  }

  function correr() {
    posicionarNaLargada();
    transito.reiniciar(estado.x, estado.z);
    transito.visivel(true);
    mudarModo('correndo');
    hud.atualizar(0, estado, transito.carros, true);
  }

  function irAoMenu() {
    posicionarNaLargada();
    transito.visivel(false); // no menu o carro posa sozinho
    document.body.classList.remove('nitro-ativo');
    mudarModo('menu');
  }

  // O navegador só deixa fechar janelas abertas por script; se não deixar,
  // mostramos a tela de despedida.
  function sair() {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    mudarModo('saiu');
    window.close();
  }

  el('botao-correr').addEventListener('click', correr);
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
  const OPCOES = {
    pintura: [['Prata Original', '#b4b9c4'], ['Azul', '#2a35c8'], ['Vermelho', '#b3121f'], ['Preto', '#14141c'],
      ['Amarelo', '#d9a406'], ['Verde', '#0f8a4a']],
    neon: [['Roxo', '#a23bff'], ['Azul', '#19c8ff'], ['Rosa', '#ff2fb9'],
      ['Verde', '#2bff7a'], ['Vermelho', '#ff2438'], ['Laranja', '#ff8a1f']],
  };
  const aplicar = { pintura: jogador.pintar, neon: jogador.neon };

  // localStorage pode estar bloqueado (ex.: aba anônima): o jogo segue sem salvar
  const lembrar = (chave, valor) => { try { localStorage.setItem(chave, valor); } catch (e) { /* ok */ } };
  const lembrado = (chave) => { try { return localStorage.getItem(chave); } catch (e) { return null; } };

  Object.entries(OPCOES).forEach(([tipo, lista]) => {
    const salvo = lembrado('slz-' + tipo);
    const inicial = lista.some(([, cor]) => cor === salvo) ? salvo : lista[0][1];
    lista.forEach(([nome, cor]) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'amostra';
      b.style.setProperty('--cor', cor);
      b.title = nome;
      b.setAttribute('aria-label', nome);
      b.setAttribute('aria-pressed', String(cor === inicial));
      b.addEventListener('click', () => {
        aplicar[tipo](cor);
        lembrar('slz-' + tipo, cor);
        [...b.parentElement.children].forEach((o) => o.setAttribute('aria-pressed', String(o === b)));
      });
      el('cores-' + tipo).appendChild(b);
    });
    aplicar[tipo](inicial);
  });

  // Escada no teto: liga o Modo Turbo (um pouco mais de final e de nitro)
  let turbo = false;
  function definirTurbo(sim) {
    turbo = sim;
    jogador.escada(sim);
    el('botao-escada').setAttribute('aria-pressed', String(sim));
    el('selo-turbo').hidden = !sim;
    lembrar('slz-escada', sim ? '1' : '0');
  }
  el('botao-escada').addEventListener('click', () => definirTurbo(!turbo));
  definirTurbo(lembrado('slz-escada') === '1');

  /* ---------------------------------------------------------------
   * 6. TECLADO
   * ------------------------------------------------------------- */
  window.addEventListener('keydown', (e) => {
    if (e.code === 'F11') {
      if (!e.repeat) alternarTelaCheia(e);
      return;
    }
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

    const ganhoVel = turbo ? CONFIG.turbo.velocidade : 1;
    const velMaxima = CONFIG.velMaxima * ganhoVel;
    const velNitro = CONFIG.velNitro * ganhoVel;
    const aceleracaoNitro = CONFIG.aceleracaoNitro * (turbo ? CONFIG.turbo.aceleracaoNitro : 1);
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
      else v = Math.max(v - CONFIG.aceleracao * 0.5 * dt, -CONFIG.velRe);
    } else if (v > velMaxima) {
      v = Math.max(v - 18 * dt, velMaxima);
    } else if (acelerando) {
      const folga = 1 - Math.max(v, 0) / velMaxima;
      v = Math.min(v + CONFIG.aceleracao * (0.25 + 0.75 * folga) * dt, velMaxima);
    } else {
      v = Math.sign(v) * Math.max(Math.abs(v) - CONFIG.atrito * dt, 0);
    }

    // Direção: parado não vira; muito rápido vira menos
    estado.direcao = THREE.MathUtils.damp(estado.direcao, volante, 10, dt);
    const rapidez = Math.abs(v);
    estado.drift = mao && rapidez > 8;
    const curva = THREE.MathUtils.lerp(2.1, 1.05, THREE.MathUtils.clamp((rapidez - 20) / 45, 0, 1));
    estado.giro -= estado.direcao * curva * (estado.drift ? 1.5 : 1) *
      Math.min(rapidez / 9, 1) * Math.sign(v) * dt;

    // O rumo persegue o giro; com pouca aderência o carro sai de lado
    const aderencia = estado.drift ? CONFIG.aderenciaDrift : CONFIG.aderencia;
    estado.rumo += menorAngulo(estado.giro - estado.rumo) * (1 - Math.exp(-aderencia * dt));

    estado.x -= Math.sin(estado.rumo) * v * dt;
    estado.z -= Math.cos(estado.rumo) * v * dt;
    estado.distancia += rapidez * dt;
    estado.velocidade = v;

    estado.protecao = Math.max(0, estado.protecao - dt);
    colidirComBordas(dt);
    colidirComTransito();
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

    if (impacto > 0.5 && Math.abs(estado.velocidade) > 15) bater(impacto * 0.6);
    estado.velocidade *= Math.exp(-impacto * impacto * 6 * dt);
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

  // Cada carro vira dois círculos (frente e traseira): simples e barato
  const RAIO_CIRCULO = 1.1;
  function colidirComTransito() {
    for (const c of transito.carros) {
      if (Math.abs(c.x - estado.x) > 6 || Math.abs(c.z - estado.z) > 6) continue;
      for (const a of [-1.2, 1.2]) {
        for (const b of [-1.2, 1.2]) {
          const dx = (c.x - Math.sin(c.giro) * b) - (estado.x - Math.sin(estado.giro) * a);
          const dz = (c.z - Math.cos(c.giro) * b) - (estado.z - Math.cos(estado.giro) * a);
          const d = Math.hypot(dx, dz);
          const sobra = RAIO_CIRCULO * 2 - d;
          if (sobra <= 0 || d === 0) continue;
          const nx = dx / d;
          const nz = dz / d;
          // Separa os dois carros
          estado.x -= nx * sobra * 0.6;
          estado.z -= nz * sobra * 0.6;
          c.x += nx * sobra * 0.4;
          c.z += nz * sobra * 0.4;
          // Velocidade de aproximação define a força da batida
          const meu = -(Math.sin(estado.rumo) * nx + Math.cos(estado.rumo) * nz) * estado.velocidade;
          const dele = -(Math.sin(c.giro) * nx + Math.cos(c.giro) * nz) * c.velocidade;
          const choque = meu - dele;
          if (choque > 3 && c.batido <= 0) {
            bater(Math.min(choque / 30, 1));
            estado.velocidade *= 0.4;
            c.batido = 2;
            c.empurraX = nx * choque * 0.5;
            c.empurraZ = nz * choque * 0.5;
          }
        }
      }
    }
  }

  function bater(forca) {
    if (estado.protecao > 0) return;
    estado.protecao = 0.6;
    estado.tremor = Math.max(estado.tremor, forca);
    estado.batidas++;
    estado.nitroAtivo = false;
  }

  /* ---------------------------------------------------------------
   * 8. ANIMAÇÃO DO CARRO E CÂMERAS
   * ------------------------------------------------------------- */
  function animarCarro(dt) {
    const proporcao = estado.velocidade / CONFIG.velMaxima;
    carro.position.set(estado.x, 0, estado.z);
    carro.rotation.y = estado.giro;
    jogador.carroceria.rotation.z = estado.direcao * 0.05 * proporcao;
    jogador.carroceria.position.y = Math.sin(estado.tempo * 38) * 0.006 * Math.abs(proporcao);
    for (const { eixo, roda, dianteira } of jogador.rodas) {
      roda.rotation.x -= (estado.velocidade / jogador.raioRoda) * dt;
      if (dianteira) eixo.rotation.y = -estado.direcao * 0.38;
    }
    for (const chama of jogador.chamas) {
      chama.visible = estado.nitroAtivo;
      chama.scale.z = 0.8 + Math.random() * 0.6;
    }
    const tamanho = apertada('KeyS', 'ArrowDown') || teclas.has('Space') ? 2 : 1.1;
    for (const h of jogador.halosLanterna) h.scale.set(tamanho, tamanho, 1);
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
      transito.atualizar(dt, estado.x, estado.z);
      animarCarro(dt);
      rastros.atualizar(dt, carro, estado.velocidade, estado.nitroAtivo);
      cameraCorrida(dt);
      hud.atualizar(dt, estado, transito.carros);
    } else if (estado.modo !== 'pausado') {
      cameraMenu(dt);
    }
  }

  function quadro() {
    requestAnimationFrame(quadro);
    const real = relogio.getDelta();
    if (estado.modo === 'correndo') vigiarDesempenho(real);
    passo(Math.min(real, 0.05));
    mundo.atualizar(camera.position, estado.tempo);
    renderizador.render(cena, camera);
  }

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderizador.setSize(window.innerWidth, window.innerHeight);
  });

  // Acesso para depuração no console do navegador (F12)
  SLZ.jogo = { estado, transito, renderizador, teclas, passo, CONFIG };

  irAoMenu();
  quadro();
})();
