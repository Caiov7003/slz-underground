/* =====================================================================
 * SLZ Underground — corrida noturna na Av. Litorânea (São Luís, MA)
 *
 * Ideia central para o jogo ficar leve: o carro NÃO anda no eixo Z.
 * Quem se move é o cenário, que é reciclado quando passa pela câmera.
 * Assim temos uma avenida infinita com um número fixo de objetos.
 *
 * Eixos: X = lateral (mar em +X), Y = altura, -Z = para frente.
 * ===================================================================== */
(function () {
  'use strict';

  // Se o CDN falhar, avisa em vez de mostrar uma tela preta.
  function mostrarErro(mensagem) {
    const aviso = document.getElementById('aviso-erro');
    aviso.textContent = mensagem;
    aviso.hidden = false;
    document.getElementById('botao-iniciar').hidden = true;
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
    atrito: 7,
    forcaDirecao: 15,          // velocidade lateral máxima (m/s)
    nitroGasto: 0.28,          // fração da barra por segundo
    nitroRecarga: 0.08,
    fovNormal: 65,
    fovNitro: 88,
    limiteX: 7.9,              // até onde o carro pode ir (meio-fio)
  };

  const COR = {
    ceuTopo: 0x03020c,
    neblina: 0x1a1038,
    azul: 0x19c8ff,
    roxo: 0xa23bff,
    sodio: 0xffb35c,           // luz amarelada dos postes
  };

  // Trecho de cenário que se repete (m). Objetos vão de FUNDO até FRENTE.
  const CICLO = 360;
  const FRENTE = 30;
  const FUNDO = FRENTE - CICLO;

  /* ---------------------------------------------------------------
   * 2. RENDERIZADOR, CENA E CÂMERA
   * ------------------------------------------------------------- */
  let renderizador;
  try {
    renderizador = new THREE.WebGLRenderer({
      canvas: document.getElementById('jogo'),
      antialias: true,
      powerPreference: 'high-performance',
    });
  } catch (erro) {
    mostrarErro('Seu navegador não conseguiu iniciar o WebGL.');
    return;
  }
  renderizador.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
  renderizador.setSize(window.innerWidth, window.innerHeight);

  const cena = new THREE.Scene();
  cena.background = new THREE.Color(COR.ceuTopo);
  cena.fog = new THREE.Fog(COR.neblina, 45, 300);

  const camera = new THREE.PerspectiveCamera(
    CONFIG.fovNormal, window.innerWidth / window.innerHeight, 0.1, 1200
  );
  camera.position.set(0, 3.1, 8);

  cena.add(new THREE.HemisphereLight(0x6a6cff, 0x140a20, 0.75));
  const luar = new THREE.DirectionalLight(0x9fb4ff, 0.45);
  luar.position.set(30, 40, -20);
  cena.add(luar);

  /* ---------------------------------------------------------------
   * 3. FUNÇÕES AUXILIARES (aleatório, texturas e geometrias)
   * ------------------------------------------------------------- */
  // Aleatório com semente: o cenário é sempre igual a cada partida.
  let semente = 1612; // ano de fundação de São Luís
  function aleatorio(min, max) {
    semente = (semente * 16807) % 2147483647;
    return min + (semente / 2147483647) * (max - min);
  }

  // Cria uma textura desenhando em um canvas (nenhuma imagem externa).
  function texturaCanvas(largura, altura, desenhar) {
    const tela = document.createElement('canvas');
    tela.width = largura;
    tela.height = altura;
    desenhar(tela.getContext('2d'), largura, altura);
    return new THREE.CanvasTexture(tela);
  }

  const texturaBrilho = texturaCanvas(128, 128, (c) => {
    const g = c.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.25, 'rgba(255,255,255,0.55)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = g;
    c.fillRect(0, 0, 128, 128);
  });

  // Material "luminoso": soma a cor ao que está atrás (neons, halos, fachos).
  function materialLuz(cor, opacidade) {
    return new THREE.MeshBasicMaterial({
      map: texturaBrilho, color: cor, transparent: true, opacity: opacidade,
      blending: THREE.AdditiveBlending, depthWrite: false,
    });
  }

  function criarHalo(cor, tamanho, opacidade = 1) {
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({
      map: texturaBrilho, color: cor, transparent: true, opacity: opacidade,
      blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    halo.scale.set(tamanho, tamanho, 1);
    return halo;
  }

  // Plano deitado no chão (usado para poças de luz).
  function planoNoChao(largura, comprimento, material, y) {
    const plano = new THREE.Mesh(new THREE.PlaneGeometry(largura, comprimento), material);
    plano.rotation.x = -Math.PI / 2;
    plano.position.y = y;
    return plano;
  }

  // Junta várias geometrias em uma só (menos chamadas de desenho = mais FPS).
  function juntarGeometrias(lista) {
    const posicoes = [];
    const normais = [];
    lista.forEach((geo) => {
      const solta = geo.index ? geo.toNonIndexed() : geo;
      posicoes.push(...solta.attributes.position.array);
      normais.push(...solta.attributes.normal.array);
    });
    const final = new THREE.BufferGeometry();
    final.setAttribute('position', new THREE.Float32BufferAttribute(posicoes, 3));
    final.setAttribute('normal', new THREE.Float32BufferAttribute(normais, 3));
    return final;
  }

  // Tudo que se move com a avenida entra nesta lista.
  const moveis = [];
  function adicionarMovel(objeto, x, z) {
    objeto.position.x = x;
    objeto.position.z = z;
    cena.add(objeto);
    moveis.push(objeto);
    return objeto;
  }

  /* ---------------------------------------------------------------
   * 4. CÉU, LUA E SILHUETAS DISTANTES (parados)
   * ------------------------------------------------------------- */
  function criarCeu() {
    // Domo com degradê: roxo no horizonte, quase preto no alto.
    const geo = new THREE.SphereGeometry(800, 24, 16);
    const topo = new THREE.Color(COR.ceuTopo);
    const horizonte = new THREE.Color(COR.neblina);
    const cores = [];
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const t = THREE.MathUtils.clamp(pos.getY(i) / 320, 0, 1);
      const cor = horizonte.clone().lerp(topo, Math.sqrt(t));
      cores.push(cor.r, cor.g, cor.b);
    }
    geo.setAttribute('color', new THREE.Float32BufferAttribute(cores, 3));
    cena.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
      vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false,
    })));

    // Estrelas
    const estrelas = [];
    for (let i = 0; i < 350; i++) {
      estrelas.push(aleatorio(-600, 600), aleatorio(90, 420), aleatorio(-650, -350));
    }
    const geoEstrelas = new THREE.BufferGeometry();
    geoEstrelas.setAttribute('position', new THREE.Float32BufferAttribute(estrelas, 3));
    cena.add(new THREE.Points(geoEstrelas, new THREE.PointsMaterial({
      color: 0xcfd8ff, size: 1.4, sizeAttenuation: false, fog: false,
    })));

    // Lua sobre o mar
    const lua = new THREE.Mesh(
      new THREE.CircleGeometry(16, 32),
      new THREE.MeshBasicMaterial({ color: 0xe8edff, fog: false })
    );
    lua.position.set(190, 120, -500);
    cena.add(lua);
    const haloLua = criarHalo(0x7f8cff, 130, 0.6);
    haloLua.material.fog = false;
    haloLua.position.copy(lua.position);
    cena.add(haloLua);
  }

  function criarHorizonte() {
    const matSilhueta = new THREE.MeshBasicMaterial({ color: 0x0b0720, fog: false });
    const matJanela = new THREE.MeshBasicMaterial({ color: 0xffd98a, fog: false });
    const geoCaixa = new THREE.BoxGeometry(1, 1, 1);

    function caixa(material, x, y, z, l, a, p) {
      const m = new THREE.Mesh(geoCaixa, material);
      m.position.set(x, y, z);
      m.scale.set(l, a, p);
      cena.add(m);
      return m;
    }

    // Prédios da Ponta d'Areia / Renascença ao longe
    for (let x = -260; x < 20; x += aleatorio(12, 22)) {
      const altura = aleatorio(18, 62);
      const largura = aleatorio(8, 15);
      caixa(matSilhueta, x, altura / 2 - 2, -420, largura, altura, 4);
      for (let i = 0; i < 7; i++) {
        caixa(matJanela, x + aleatorio(-largura / 2.5, largura / 2.5),
          aleatorio(3, altura - 5), -417.5, 0.9, 0.9, 0.2);
      }
    }

    // Ponte sobre a água (lembrando a Ponte do São Francisco)
    caixa(matSilhueta, 140, 7, -430, 230, 2, 4);
    for (let x = 35; x <= 250; x += 24) {
      caixa(matSilhueta, x, 2.5, -430, 3, 9, 3);
      const luz = criarHalo(COR.sodio, 7);
      luz.material.fog = false;
      luz.position.set(x, 10, -427);
      cena.add(luz);
    }
  }

  /* ---------------------------------------------------------------
   * 5. PISTA, CALÇADÃO, AREIA E MAR
   * ------------------------------------------------------------- */
  const COMPRIMENTO_CHAO = 700;
  const texturasRolantes = []; // { textura, metrosPorRepeticao }

  function faixaDeChao(xCentro, largura, y, textura, metros, material) {
    textura.wrapS = textura.wrapT = THREE.RepeatWrapping;
    textura.repeat.set(1, COMPRIMENTO_CHAO / metros);
    textura.anisotropy = renderizador.capabilities.getMaxAnisotropy();
    textura.needsUpdate = true; // necessário nas texturas clonadas
    material.map = textura;
    const faixa = planoNoChao(largura, COMPRIMENTO_CHAO, material, y);
    faixa.position.set(xCentro, y, -COMPRIMENTO_CHAO / 2 + 60);
    cena.add(faixa);
    texturasRolantes.push({ textura, metros });
  }

  function criarChao() {
    // Asfalto com faixas pintadas (a textura cobre 18 m x 18 m)
    const asfalto = texturaCanvas(512, 512, (c, w, h) => {
      c.fillStyle = '#23232e';
      c.fillRect(0, 0, w, h);
      for (let i = 0; i < 5000; i++) {
        const tom = Math.floor(aleatorio(20, 62));
        c.fillStyle = `rgb(${tom},${tom},${tom + 8})`;
        c.fillRect(aleatorio(0, w), aleatorio(0, h), 2, 2);
      }
      c.fillStyle = '#e8b62c';                       // faixa dupla central
      c.fillRect(w / 2 - 9, 0, 5, h);
      c.fillRect(w / 2 + 4, 0, 5, h);
      c.fillStyle = '#c9cbe0';
      c.fillRect(12, 0, 7, h);                       // bordas
      c.fillRect(w - 19, 0, 7, h);
      [w * 0.27, w * 0.73].forEach((x) => c.fillRect(x - 3, 0, 6, h * 0.45)); // tracejado
    });
    faixaDeChao(0, 18, 0, asfalto, 18, new THREE.MeshLambertMaterial());

    // Calçadão com desenho de pedras
    const calcada = texturaCanvas(128, 128, (c, w, h) => {
      c.fillStyle = '#4a4458';
      c.fillRect(0, 0, w, h);
      c.strokeStyle = '#2b2738';
      c.lineWidth = 3;
      for (let i = 0; i <= w; i += 32) {
        c.strokeRect(i, 0, 32, h);
        c.strokeRect(0, i, w, 32);
      }
    });
    faixaDeChao(12.2, 6.4, 0.03, calcada, 6.4, new THREE.MeshLambertMaterial());
    faixaDeChao(-11.7, 5.4, 0.03, calcada.clone(), 5.4, new THREE.MeshLambertMaterial());

    // Meio-fio branco e preto
    const meioFio = texturaCanvas(8, 64, (c) => {
      c.fillStyle = '#d6d6e6';
      c.fillRect(0, 0, 8, 32);
      c.fillStyle = '#15151c';
      c.fillRect(0, 32, 8, 32);
    });
    faixaDeChao(9.2, 0.4, 0.05, meioFio, 4, new THREE.MeshLambertMaterial());
    faixaDeChao(-9.2, 0.4, 0.05, meioFio.clone(), 4, new THREE.MeshLambertMaterial());

    // Terreno do lado da cidade e areia da praia
    const terra = planoNoChao(200, COMPRIMENTO_CHAO,
      new THREE.MeshLambertMaterial({ color: 0x0d0b18 }), -0.05);
    terra.position.set(-114, -0.05, -COMPRIMENTO_CHAO / 2 + 60);
    const areia = planoNoChao(7, COMPRIMENTO_CHAO,
      new THREE.MeshLambertMaterial({ color: 0x5c4a3c }), -0.02);
    areia.position.set(18.9, -0.02, -COMPRIMENTO_CHAO / 2 + 60);
    cena.add(terra, areia);

    // Mar (Baía de São Marcos) com reflexos
    const ondas = texturaCanvas(256, 256, (c, w, h) => {
      c.fillStyle = '#0a1238';
      c.fillRect(0, 0, w, h);
      for (let i = 0; i < 220; i++) {
        c.fillStyle = `rgba(${Math.floor(aleatorio(90, 170))},140,255,${aleatorio(0.1, 0.5)})`;
        c.fillRect(aleatorio(0, w), aleatorio(0, h), aleatorio(6, 26), 2);
      }
    });
    const matMar = new THREE.MeshBasicMaterial();
    faixaDeChao(222, 400, -0.3, ondas, 30, matMar);
    ondas.repeat.x = 400 / 30;
  }

  /* ---------------------------------------------------------------
   * 6. POSTES, COQUEIROS, PRÉDIOS E PLACAS (reciclados)
   * ------------------------------------------------------------- */
  function criarPostes() {
    // Haste + braço em uma única geometria (o braço aponta para -X)
    const haste = new THREE.CylinderGeometry(0.09, 0.16, 8, 6);
    haste.translate(0, 4, 0);
    const braco = new THREE.BoxGeometry(2.2, 0.12, 0.12);
    braco.translate(-1.05, 8, 0);
    const geoPoste = juntarGeometrias([haste, braco]);

    const matPoste = new THREE.MeshLambertMaterial({ color: 0x3a3a52 });
    const geoLampada = new THREE.BoxGeometry(0.7, 0.16, 0.34);
    const matLampada = new THREE.MeshBasicMaterial({ color: 0xfff0c8 });
    const matPoca = materialLuz(COR.sodio, 0.3);

    const quantidade = 12;
    for (let i = 0; i < quantidade; i++) {
      for (const lado of [-1, 1]) {
        const poste = new THREE.Group();
        const corpo = new THREE.Mesh(geoPoste, matPoste);
        const lampada = new THREE.Mesh(geoLampada, matLampada);
        lampada.position.set(-2.1, 7.92, 0);
        const halo = criarHalo(COR.sodio, 3.6, 0.9);
        halo.position.copy(lampada.position);
        // Poça de luz falsa: muito mais barata que uma luz de verdade
        const poca = planoNoChao(11, 15, matPoca, 0.07);
        poca.position.x = -3.4;
        poste.add(corpo, lampada, halo, poca);
        if (lado === -1) poste.rotation.y = Math.PI; // vira para a pista
        adicionarMovel(poste, lado * 9.8, FUNDO + i * (CICLO / quantidade));
      }
    }
  }

  function criarCoqueiros() {
    // Tronco curvado feito de segmentos
    const pedacos = [];
    for (let i = 0; i < 6; i++) {
      const seg = new THREE.CylinderGeometry(0.17 - i * 0.012, 0.2 - i * 0.012, 1.15, 6);
      seg.rotateZ(-i * 0.045);
      seg.translate(i * i * 0.04, 0.55 + i * 1.08, 0);
      pedacos.push(seg);
    }
    const geoTronco = juntarGeometrias(pedacos);

    // Folhas: cones achatados que caem a partir do topo
    const folhas = [];
    for (let i = 0; i < 8; i++) {
      const folha = new THREE.ConeGeometry(0.42, 3.2, 4);
      folha.scale(1, 1, 0.12);
      folha.rotateZ(-Math.PI / 2);       // deita a folha ao longo de +X
      folha.translate(1.6, 0, 0);
      folha.rotateZ(i % 2 ? 0.12 : -0.38);
      folha.rotateY((i / 8) * Math.PI * 2);
      folha.translate(1.0, 6.6, 0);
      folhas.push(folha);
    }
    const geoCopa = juntarGeometrias(folhas);

    const matTronco = new THREE.MeshLambertMaterial({ color: 0x4a3328 });
    const matCopa = new THREE.MeshLambertMaterial({ color: 0x14564a, emissive: 0x04150f });

    function plantar(x, z) {
      const coqueiro = new THREE.Group();
      coqueiro.add(new THREE.Mesh(geoTronco, matTronco), new THREE.Mesh(geoCopa, matCopa));
      coqueiro.scale.setScalar(aleatorio(0.85, 1.3));
      coqueiro.rotation.y = aleatorio(-0.8, 0.8);
      adicionarMovel(coqueiro, x, z);
    }
    for (let i = 0; i < 20; i++) plantar(aleatorio(13, 18), FUNDO + i * 18 + aleatorio(-4, 4));
    for (let i = 0; i < 8; i++) plantar(aleatorio(-14, -12), FUNDO + i * 45 + aleatorio(8, 22));
  }

  function criarPredios() {
    // Poucas texturas de janelas, reaproveitadas em todos os prédios
    const materiais = ['#ffd58a', '#7fd4ff', '#c79bff'].map((corJanela) => {
      const fachada = texturaCanvas(64, 128, (c, w, h) => {
        c.fillStyle = '#0e0b1e';
        c.fillRect(0, 0, w, h);
        for (let y = 6; y < h - 6; y += 10) {
          for (let x = 5; x < w - 6; x += 12) {
            c.fillStyle = aleatorio(0, 1) < 0.28 ? corJanela : '#1b1732';
            c.fillRect(x, y, 7, 5);
          }
        }
      });
      return new THREE.MeshBasicMaterial({ map: fachada });
    });
    const matTelhado = new THREE.MeshBasicMaterial({ color: 0x0a0818 });
    const geoCaixa = new THREE.BoxGeometry(1, 1, 1);

    // Casarão com azulejos e telhado, como no Centro Histórico
    const azulejo = texturaCanvas(128, 128, (c) => {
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
    });
    const matAzulejo = new THREE.MeshBasicMaterial({ map: azulejo, color: 0xb8b8d0 });
    const matTelha = new THREE.MeshLambertMaterial({ color: 0x7a3524 });

    for (let i = 0; i < 24; i++) {
      const z = FUNDO + i * (CICLO / 24);
      const predio = new THREE.Group();
      if (i % 6 === 3) {
        const casa = new THREE.Mesh(geoCaixa, matAzulejo);
        casa.scale.set(7, 7, 12);
        casa.position.y = 3.5;
        const telhado = new THREE.Mesh(geoCaixa, matTelha);
        telhado.scale.set(7.8, 0.7, 12.8);
        telhado.position.y = 7.3;
        predio.add(casa, telhado);
        adicionarMovel(predio, -19, z);
      } else {
        const altura = aleatorio(9, 30);
        const lateral = materiais[i % materiais.length];
        const torre = new THREE.Mesh(geoCaixa,
          [lateral, lateral, matTelhado, matTelhado, lateral, lateral]);
        torre.scale.set(aleatorio(7, 11), altura, aleatorio(8, 13));
        torre.position.y = altura / 2;
        predio.add(torre);
        adicionarMovel(predio, aleatorio(-30, -21), z);
      }
    }
  }

  function criarPlacas() {
    const nomes = ["PONTA D'AREIA", 'SÃO MARCOS', 'CALHAU', 'OLHO D’ÁGUA'];
    const geoPilar = new THREE.BoxGeometry(0.25, 7.6, 0.25);
    const matPilar = new THREE.MeshLambertMaterial({ color: 0x44445e });
    const geoViga = new THREE.BoxGeometry(19.6, 0.25, 0.25);

    nomes.forEach((nome, i) => {
      const arte = texturaCanvas(512, 128, (c, w, h) => {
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
      const portico = new THREE.Group();
      for (const x of [-9.7, 9.7]) {
        const pilar = new THREE.Mesh(geoPilar, matPilar);
        pilar.position.set(x, 3.8, 0);
        portico.add(pilar);
      }
      const viga = new THREE.Mesh(geoViga, matPilar);
      viga.position.y = 7.5;
      const placa = new THREE.Mesh(new THREE.PlaneGeometry(7, 1.75),
        new THREE.MeshBasicMaterial({ map: arte }));
      placa.position.set(-4.4, 6.6, 0.2);
      portico.add(viga, placa);
      adicionarMovel(portico, 0, -70 - i * (CICLO / nomes.length));
    });
  }

  /* ---------------------------------------------------------------
   * 7. O CARRO (apenas formas geométricas)
   * ------------------------------------------------------------- */
  // Extruda um perfil lateral [comprimento, altura] na largura do carro.
  function perfilExtrudado(pontos, largura, material) {
    const forma = new THREE.Shape();
    pontos.forEach(([x, y], i) => (i ? forma.lineTo(x, y) : forma.moveTo(x, y)));
    const geo = new THREE.ExtrudeGeometry(forma, {
      depth: largura, bevelEnabled: true,
      bevelThickness: 0.08, bevelSize: 0.06, bevelSegments: 2,
    });
    geo.translate(0, 0, -largura / 2);
    geo.rotateY(Math.PI / 2); // o "comprimento" passa a apontar para -Z
    return new THREE.Mesh(geo, material);
  }

  function criarCarro() {
    const carro = new THREE.Group();       // posição na pista
    const carroceria = new THREE.Group();  // inclina nas curvas
    carro.add(carroceria);

    const pintura = new THREE.MeshPhongMaterial({ color: 0x2a35c8, specular: 0xaaccff, shininess: 90 });
    const vidro = new THREE.MeshPhongMaterial({ color: 0x070a18, specular: 0x88aaff, shininess: 120 });
    const preto = new THREE.MeshPhongMaterial({ color: 0x0b0b10, shininess: 20 });
    const cromo = new THREE.MeshPhongMaterial({ color: 0xaab0c8, specular: 0xffffff, shininess: 100 });

    function bloco(material, l, a, p, x, y, z, pai = carroceria) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(l, a, p), material);
      m.position.set(x, y, z);
      pai.add(m);
      return m;
    }

    // Lataria (valores positivos no perfil = frente do carro)
    carroceria.add(perfilExtrudado([
      [-2.15, 0.34], [2.1, 0.34], [2.25, 0.55], [1.9, 0.74], [0.8, 0.92],
      [-1.55, 0.98], [-2.15, 0.9],
    ], 1.8, pintura));
    carroceria.add(perfilExtrudado([
      [-1.45, 0.96], [0.85, 0.92], [0.1, 1.38], [-0.75, 1.4],
    ], 1.46, vidro));
    bloco(pintura, 1.5, 0.07, 0.9, 0, 1.46, 0.33);             // teto

    // Saias laterais, para-choques e aerofólio
    for (const x of [-0.98, 0.98]) bloco(preto, 0.12, 0.2, 2.3, x, 0.36, 0);
    bloco(preto, 1.9, 0.2, 0.25, 0, 0.34, -2.18);
    bloco(preto, 1.9, 0.26, 0.2, 0, 0.4, 2.18);
    for (const x of [-0.65, 0.65]) bloco(preto, 0.09, 0.3, 0.16, x, 1.13, 1.95);
    bloco(pintura, 1.95, 0.07, 0.42, 0, 1.3, 2.0);

    // Faróis dianteiros e lanternas traseiras
    const matFarol = new THREE.MeshBasicMaterial({ color: 0xeaf6ff });
    const matLanterna = new THREE.MeshBasicMaterial({ color: 0xff1838 });
    const halosLanterna = [];
    for (const x of [-0.62, 0.62]) {
      bloco(matFarol, 0.42, 0.11, 0.12, x, 0.66, -2.17);
      const haloFarol = criarHalo(0xbfe4ff, 0.9);
      haloFarol.position.set(x, 0.66, -2.3);
      bloco(matLanterna, 0.52, 0.13, 0.08, x, 0.8, 2.23);
      const haloTraseiro = criarHalo(0xff1838, 1.1, 0.8);
      haloTraseiro.position.set(x, 0.8, 2.32);
      halosLanterna.push(haloTraseiro);
      carroceria.add(haloFarol, haloTraseiro);
    }

    // Escapamentos e chamas do nitro
    const chamas = [];
    const geoChama = new THREE.ConeGeometry(0.11, 1.1, 8, 1, true);
    geoChama.rotateX(Math.PI / 2);   // ponta para trás (+Z)
    geoChama.translate(0, 0, 0.55);
    const matChama = new THREE.MeshBasicMaterial({
      color: 0x55ccff, transparent: true, opacity: 0.85,
      blending: THREE.AdditiveBlending, depthWrite: false,
    });
    for (const x of [-0.5, 0.5]) {
      const cano = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.25, 10), cromo);
      cano.rotation.x = Math.PI / 2;
      cano.position.set(x, 0.42, 2.3);
      const chama = new THREE.Mesh(geoChama, matChama);
      chama.position.set(x, 0.42, 2.4);
      chama.visible = false;
      chama.add(criarHalo(COR.roxo, 0.8));
      chamas.push(chama);
      carroceria.add(cano, chama);
    }

    // Rodas: o grupo externo esterça, o interno gira
    const rodas = [];
    const geoPneu = new THREE.CylinderGeometry(0.42, 0.42, 0.34, 20);
    geoPneu.rotateZ(Math.PI / 2);
    const geoAro = new THREE.CylinderGeometry(0.29, 0.29, 0.36, 16);
    geoAro.rotateZ(Math.PI / 2);
    for (const z of [-1.38, 1.38]) {
      for (const x of [-0.93, 0.93]) {
        const eixo = new THREE.Group();
        eixo.position.set(x, 0.42, z);
        const roda = new THREE.Group();
        roda.add(new THREE.Mesh(geoPneu, preto), new THREE.Mesh(geoAro, cromo));
        for (let i = 0; i < 3; i++) {
          bloco(preto, 0.38, 0.07, 0.52, 0, 0, 0, roda).rotation.x = (i * Math.PI) / 3;
        }
        eixo.add(roda);
        carro.add(eixo);
        rodas.push({ eixo, roda, dianteira: z < 0 });
      }
    }

    // Neon sob o chassi: mancha no chão + tubos + uma luz colorida
    const matNeon = materialLuz(COR.roxo, 0.95);
    carro.add(planoNoChao(4.4, 6.8, matNeon, 0.09));
    const matTubo = new THREE.MeshBasicMaterial({ color: COR.roxo });
    for (const x of [-1.02, 1.02]) bloco(matTubo, 0.06, 0.05, 2.2, x, 0.25, 0);
    const luzNeon = new THREE.PointLight(COR.roxo, 1.6, 9);
    luzNeon.position.set(0, 0.35, 0);
    carro.add(luzNeon);

    // Faróis iluminando a pista
    const facho = new THREE.SpotLight(0xdcecff, 1.5, 75, 0.42, 0.6);
    facho.position.set(0, 1.1, -2);
    facho.target.position.set(0, 0, -28);
    carro.add(facho, facho.target);

    cena.add(carro);
    return { carro, carroceria, rodas, chamas, halosLanterna };
  }

  /* ---------------------------------------------------------------
   * 8. RASTROS DAS LANTERNAS (vermelho normal, azul no nitro)
   * ------------------------------------------------------------- */
  const PONTOS_RASTRO = 24;
  const COR_RASTRO = new THREE.Color(0xff1838);
  const COR_RASTRO_NITRO = new THREE.Color(0x22d8ff);

  function criarRastro(deslocamentoX) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(PONTOS_RASTRO * 6), 3));
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(PONTOS_RASTRO * 6), 3));
    const indices = [];
    for (let i = 0; i < PONTOS_RASTRO - 1; i++) {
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
    return { geo, deslocamentoX };
  }

  const rastros = [criarRastro(-0.62), criarRastro(0.62)];
  const historico = []; // posições recentes do carro: { x, d }
  const corRastro = COR_RASTRO.clone();

  function atualizarRastros(dt) {
    historico.unshift({ x: carro.position.x, d: estado.distancia });
    const comprimento = estado.nitroAtivo ? 15 : 6;
    // Descarta pontos que já ficaram longe demais
    while (historico.length > 2 && estado.distancia - historico[historico.length - 2].d > comprimento) {
      historico.pop();
    }
    corRastro.lerp(estado.nitroAtivo ? COR_RASTRO_NITRO : COR_RASTRO, 1 - Math.exp(-10 * dt));
    const forca = THREE.MathUtils.clamp(Math.abs(estado.velocidade) / 30, 0, 1);

    rastros.forEach(({ geo, deslocamentoX }) => {
      const pos = geo.attributes.position;
      const cor = geo.attributes.color;
      for (let i = 0; i < PONTOS_RASTRO; i++) {
        // Amostra o histórico de forma uniforme
        const t = i / (PONTOS_RASTRO - 1);
        const p = historico[Math.round(t * (historico.length - 1))];
        const x = p.x + deslocamentoX;
        const z = 2.3 + Math.min(estado.distancia - p.d, comprimento);
        const brilho = (1 - t) * forca;
        pos.setXYZ(i * 2, x, 0.72, z);
        pos.setXYZ(i * 2 + 1, x, 0.88, z);
        cor.setXYZ(i * 2, corRastro.r * brilho, corRastro.g * brilho, corRastro.b * brilho);
        cor.setXYZ(i * 2 + 1, corRastro.r * brilho, corRastro.g * brilho, corRastro.b * brilho);
      }
      pos.needsUpdate = true;
      cor.needsUpdate = true;
    });
  }

  /* ---------------------------------------------------------------
   * 9. MONTAGEM DO MUNDO
   * ------------------------------------------------------------- */
  criarCeu();
  criarHorizonte();
  criarChao();
  criarPostes();
  criarCoqueiros();
  criarPredios();
  criarPlacas();
  const { carro, carroceria, rodas, chamas, halosLanterna } = criarCarro();

  /* ---------------------------------------------------------------
   * 10. CONTROLES
   * ------------------------------------------------------------- */
  const teclas = new Set();
  const menu = document.getElementById('menu');
  const botao = document.getElementById('botao-iniciar');
  let rodando = false;

  function iniciar() {
    rodando = true;
    menu.hidden = true;
    botao.blur();
  }
  function pausar() {
    rodando = false;
    teclas.clear();
    botao.textContent = 'Continuar';
    menu.hidden = false;
  }

  botao.addEventListener('click', iniciar);

  window.addEventListener('keydown', (e) => {
    if (e.code === 'Escape' || e.code === 'KeyP') {
      if (!e.repeat) rodando ? pausar() : iniciar();
      return;
    }
    if (!rodando) {
      if (e.code === 'Enter' && document.activeElement !== botao) iniciar();
      return;
    }
    if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault();
    teclas.add(e.code);
  });
  window.addEventListener('keyup', (e) => teclas.delete(e.code));
  // Sem isso, trocar de aba deixaria teclas "presas"
  window.addEventListener('blur', () => { if (rodando) pausar(); });

  const apertada = (...codigos) => codigos.some((c) => teclas.has(c));

  /* ---------------------------------------------------------------
   * 11. FÍSICA ARCADE
   * ------------------------------------------------------------- */
  const estado = {
    velocidade: 0,     // m/s
    direcao: 0,        // -1 (esquerda) a 1 (direita), suavizada
    nitro: 1,          // 0 a 1
    nitroAtivo: false,
    distancia: 0,      // metros percorridos
    tempo: 0,
  };

  function atualizarFisica(dt) {
    const acelerando = apertada('KeyW', 'ArrowUp');
    const freando = apertada('KeyS', 'ArrowDown');
    const volante = (apertada('KeyD', 'ArrowRight') ? 1 : 0) - (apertada('KeyA', 'ArrowLeft') ? 1 : 0);
    const shift = apertada('ShiftLeft', 'ShiftRight');

    // Nitro: precisa estar andando para frente e ter carga.
    // Depois de zerar, só volta a ligar com um mínimo de carga.
    const podeLigar = estado.nitroAtivo ? estado.nitro > 0 : estado.nitro > 0.08;
    estado.nitroAtivo = shift && !freando && estado.velocidade > 3 && podeLigar;
    estado.nitro = THREE.MathUtils.clamp(
      estado.nitro + (estado.nitroAtivo ? -CONFIG.nitroGasto : (shift ? 0 : CONFIG.nitroRecarga)) * dt,
      0, 1
    );

    // Aceleração, freio e ré
    let v = estado.velocidade;
    if (estado.nitroAtivo) {
      v = Math.min(v + CONFIG.aceleracaoNitro * dt, CONFIG.velNitro);
    } else if (freando) {
      if (v > 0) v = Math.max(v - CONFIG.freio * dt, 0);
      else v = Math.max(v - CONFIG.aceleracao * 0.5 * dt, -CONFIG.velRe);
    } else if (v > CONFIG.velMaxima) {
      v = Math.max(v - 18 * dt, CONFIG.velMaxima);        // fim do nitro
    } else if (acelerando) {
      // A aceleração diminui perto da velocidade máxima
      const folga = 1 - Math.max(v, 0) / CONFIG.velMaxima;
      v = Math.min(v + CONFIG.aceleracao * (0.25 + 0.75 * folga) * dt, CONFIG.velMaxima);
    } else {
      v = Math.sign(v) * Math.max(Math.abs(v) - CONFIG.atrito * dt, 0);
    }

    // Direção: parado não vira
    estado.direcao = THREE.MathUtils.damp(estado.direcao, volante, 9, dt);
    const aderencia = THREE.MathUtils.clamp(Math.abs(v) / 18, 0, 1);
    carro.position.x += estado.direcao * CONFIG.forcaDirecao * aderencia * Math.sign(v) * dt;

    // Raspando no meio-fio: segura o carro e perde velocidade
    if (Math.abs(carro.position.x) > CONFIG.limiteX) {
      carro.position.x = Math.sign(carro.position.x) * CONFIG.limiteX;
      if (Math.abs(v) > 20) v -= Math.sign(v) * 24 * dt;
    }

    estado.velocidade = v;
    estado.distancia += v * dt;
    estado.tempo += dt;
  }

  /* ---------------------------------------------------------------
   * 12. ANIMAÇÃO DO CENÁRIO, DO CARRO E DA CÂMERA
   * ------------------------------------------------------------- */
  function atualizarCenario(dt) {
    const passo = estado.velocidade * dt;
    for (const obj of moveis) {
      obj.position.z += passo;
      if (obj.position.z > FRENTE) obj.position.z -= CICLO;       // passou: volta ao fundo
      else if (obj.position.z < FUNDO) obj.position.z += CICLO;   // andando de ré
    }
    for (const { textura, metros } of texturasRolantes) {
      textura.offset.y = (estado.distancia / metros) % 1;
    }
  }

  function animarCarro(dt) {
    const proporcao = estado.velocidade / CONFIG.velMaxima;
    carro.rotation.y = -estado.direcao * 0.11 * Math.min(Math.abs(proporcao) * 3, 1);
    carroceria.rotation.z = estado.direcao * 0.045 * proporcao;
    carroceria.position.y = Math.sin(estado.tempo * 38) * 0.006 * Math.abs(proporcao);

    for (const { eixo, roda, dianteira } of rodas) {
      roda.rotation.x -= (estado.velocidade / 0.42) * dt;
      if (dianteira) eixo.rotation.y = -estado.direcao * 0.38;
    }
    for (const chama of chamas) {
      chama.visible = estado.nitroAtivo;
      chama.scale.z = 0.8 + Math.random() * 0.6;
    }
    // Lanternas acendem mais forte ao frear
    const tamanho = apertada('KeyS', 'ArrowDown') ? 2 : 1.1;
    for (const halo of halosLanterna) halo.scale.set(tamanho, tamanho, 1);
  }

  const alvoCamera = new THREE.Vector3(0, 1.1, -7);

  function atualizarCamera(dt) {
    const suavizar = (atual, alvo, forca) => THREE.MathUtils.damp(atual, alvo, forca, dt);
    camera.position.x = suavizar(camera.position.x, carro.position.x * 0.88, 5);
    camera.position.z = suavizar(camera.position.z, estado.nitroAtivo ? 8.6 : 7.8, 3);
    camera.position.y = 3.1;
    if (estado.nitroAtivo) {
      camera.position.x += (Math.random() - 0.5) * 0.035;
      camera.position.y += (Math.random() - 0.5) * 0.035;
    }
    alvoCamera.x = suavizar(alvoCamera.x, carro.position.x, 8);
    camera.lookAt(alvoCamera);

    const ganho = Math.max(estado.velocidade, 0) / CONFIG.velMaxima;
    const fov = estado.nitroAtivo ? CONFIG.fovNitro : CONFIG.fovNormal + Math.min(ganho, 1) * 6;
    camera.fov = suavizar(camera.fov, fov, 4);
    camera.updateProjectionMatrix();
  }

  /* ---------------------------------------------------------------
   * 13. HUD
   * ------------------------------------------------------------- */
  const mostrador = document.getElementById('mostrador').getContext('2d');
  const elVelocidade = document.getElementById('velocidade');
  const elNitro = document.getElementById('nitro-barra');
  const elNitroValor = document.getElementById('nitro-valor');
  const elDistancia = document.getElementById('distancia');

  function desenharMostrador(kmh) {
    const c = mostrador;
    const inicio = Math.PI * 0.75;
    const varredura = Math.PI * 1.5;
    const angulo = inicio + varredura * Math.min(kmh / 320, 1);
    c.clearRect(0, 0, 440, 440);
    c.save();
    c.translate(220, 220);

    c.lineWidth = 16;
    c.strokeStyle = 'rgba(255,255,255,0.09)';
    c.beginPath();
    c.arc(0, 0, 190, inicio, inicio + varredura);
    c.stroke();

    c.strokeStyle = estado.nitroAtivo ? '#ff3bd4' : '#19c8ff';
    c.shadowColor = c.strokeStyle;
    c.shadowBlur = 24;
    c.beginPath();
    c.arc(0, 0, 190, inicio, angulo);
    c.stroke();
    c.shadowBlur = 0;

    // Marcações a cada 20 km/h, números a cada 40
    c.font = 'bold 22px Orbitron, sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    for (let v = 0; v <= 320; v += 20) {
      const a = inicio + varredura * (v / 320);
      const grande = v % 40 === 0;
      c.strokeStyle = v >= 240 ? '#ff3bd4' : '#a23bff';
      c.lineWidth = grande ? 5 : 2;
      c.beginPath();
      c.moveTo(Math.cos(a) * 172, Math.sin(a) * 172);
      c.lineTo(Math.cos(a) * (grande ? 154 : 162), Math.sin(a) * (grande ? 154 : 162));
      c.stroke();
      if (grande) {
        c.fillStyle = '#cfe6ff';
        c.fillText(String(v), Math.cos(a) * 128, Math.sin(a) * 128);
      }
    }

    // Ponteiro
    c.rotate(angulo);
    c.strokeStyle = '#ff2d55';
    c.shadowColor = '#ff2d55';
    c.shadowBlur = 18;
    c.lineWidth = 6;
    c.beginPath();
    c.moveTo(55, 0);
    c.lineTo(168, 0);
    c.stroke();
    c.restore();
  }

  function atualizarHUD() {
    const kmh = Math.abs(estado.velocidade) * 3.6;
    desenharMostrador(kmh);
    elVelocidade.textContent = Math.round(kmh);
    elNitro.style.width = (estado.nitro * 100).toFixed(1) + '%';
    elNitroValor.textContent = Math.round(estado.nitro * 100) + '%';
    elDistancia.textContent = (Math.max(estado.distancia, 0) / 1000).toFixed(2).replace('.', ',');
    document.body.classList.toggle('nitro-ativo', estado.nitroAtivo);
  }

  /* ---------------------------------------------------------------
   * 14. LAÇO PRINCIPAL
   * ------------------------------------------------------------- */
  const relogio = new THREE.Clock();

  function quadro() {
    requestAnimationFrame(quadro);
    // Limita o dt para não "teleportar" depois de um engasgo
    const dt = Math.min(relogio.getDelta(), 0.05);
    if (rodando) {
      atualizarFisica(dt);
      atualizarCenario(dt);
      animarCarro(dt);
      atualizarRastros(dt);
      atualizarCamera(dt);
      atualizarHUD();
    }
    renderizador.render(cena, camera);
  }

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderizador.setSize(window.innerWidth, window.innerHeight);
  });

  camera.lookAt(alvoCamera);
  atualizarHUD();
  quadro();
})();
