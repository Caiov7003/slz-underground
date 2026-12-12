/* =====================================================================
 * CLIMA: alterna sozinho entre noite limpa e chuva, com transição suave.
 *   - chuva: um único THREE.Points (1 draw call), animado na placa de vídeo
 *   - asfalto molhado, neblina e céu mais fechados
 *   - som da chuva e das ondas do mar (ver audio.js)
 * ===================================================================== */
(function () {
  'use strict';
  const SLZ = window.SLZ;
  if (!window.THREE) return;

  const GOTAS = 2600;
  const LARGURA = 70;   // caixa de chuva em volta da câmera (m)
  const ALTURA = 30;

  const VERTICE = `
    uniform float uTempo;
    uniform vec3 uCam;
    uniform float uEscala;
    attribute float aVel;
    varying float vAlfa;
    varying float vTam;
    void main() {
      float cai = mod(position.y - uTempo * (16.0 + aVel * 7.0), ${ALTURA.toFixed(1)});
      vec2 rel = mod(position.xz - uCam.xz + ${(LARGURA / 2).toFixed(1)}, ${LARGURA.toFixed(1)}) - ${(LARGURA / 2).toFixed(1)};
      vec4 mv = viewMatrix * vec4(uCam.x + rel.x, cai, uCam.z + rel.y, 1.0);
      gl_Position = projectionMatrix * mv;
      float prof = max(-mv.z, 0.1);
      float tam = clamp(uEscala * 0.9 / prof, 2.0, 70.0);
      gl_PointSize = tam;
      vTam = tam;
      vAlfa = smoothstep(55.0, 12.0, prof) * smoothstep(0.1, 1.2, prof);
    }`;
  const FRAGMENTO = `
    uniform float uAlfa;
    varying float vAlfa;
    varying float vTam;
    void main() {
      float larg = max(0.035, 0.9 / vTam);
      float d = abs(gl_PointCoord.x - 0.5);
      float a = smoothstep(larg, 0.0, d) * smoothstep(0.0, 0.2, gl_PointCoord.y) * smoothstep(1.0, 0.7, gl_PointCoord.y);
      gl_FragColor = vec4(0.72, 0.8, 1.0, a * vAlfa * uAlfa);
    }`;

  function criar(cena, camera, renderizador, mundo, luzes) {
    // ---------- Gotas ----------
    const pos = new Float32Array(GOTAS * 3);
    const vel = new Float32Array(GOTAS);
    for (let i = 0; i < GOTAS; i++) {
      pos[i * 3] = Math.random() * LARGURA;
      pos[i * 3 + 1] = Math.random() * ALTURA;
      pos[i * 3 + 2] = Math.random() * LARGURA;
      vel[i] = Math.random();
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aVel', new THREE.BufferAttribute(vel, 1));
    const material = new THREE.ShaderMaterial({
      uniforms: { uTempo: { value: 0 }, uCam: { value: new THREE.Vector3() }, uEscala: { value: 500 }, uAlfa: { value: 0 } },
      vertexShader: VERTICE, fragmentShader: FRAGMENTO,
      transparent: true, depthWrite: false, fog: false,
    });
    material.userData.semRelevo = true;
    const chuvaPontos = new THREE.Points(geo, material);
    chuvaPontos.frustumCulled = false;
    chuvaPontos.visible = false;
    cena.add(chuvaPontos);

    // ---------- Cores secas x chuvosas ----------
    const nevoaSeca = new THREE.Color(0x1a1038);
    const nevoaChuva = new THREE.Color(0x151a2b);
    const tinta = new THREE.Color();
    const base = {
      hemi: luzes.hemisferio.intensity, luar: luzes.luar.intensity,
      perto: cena.fog.near, longe: cena.fog.far,
    };

    const clima = {
      modo: 'auto',            // 'auto' | 'limpo' | 'chuva'
      chuva: 0,                // 0 a 1, o que vale na tela
      alvo: 0,
      troca: 55,               // segundos até a próxima mudança (modo auto)
      tempoChuva: 0,
    };

    function sortear() {
      // Noite limpa dura mais; a chuva vem em pancadas
      clima.troca = clima.alvo ? 50 + Math.random() * 55 : 70 + Math.random() * 90;
    }
    function definir(modo) {
      clima.modo = modo;
      if (modo === 'limpo') clima.alvo = 0;
      else if (modo === 'chuva') clima.alvo = 1;
      else { clima.alvo = Math.random() < 0.4 ? 1 : 0; sortear(); }
      try { localStorage.setItem('slz-clima', modo); } catch (e) { /* ok */ }
    }
    clima.definir = definir;
    clima.alternar = () => definir(clima.chuva > 0.5 || clima.alvo ? 'limpo' : 'chuva');

    function aplicar() {
      const v = clima.chuva;
      cena.fog.color.copy(nevoaSeca).lerp(nevoaChuva, v);
      cena.fog.near = base.perto * (1 - 0.35 * v);
      cena.fog.far = base.longe * (1 - 0.32 * v);
      luzes.hemisferio.intensity = base.hemi * (1 - 0.2 * v);
      luzes.luar.intensity = base.luar * (1 - 0.55 * v);
      const c = mundo.ceu;
      c.domo.material.color.copy(tinta.setScalar(1 - 0.55 * v));
      c.estrelas.material.opacity = 1 - v;
      c.estrelas.material.transparent = true;
      c.lua.material.opacity = 1 - v * 0.95;
      c.lua.visible = v < 0.97;
      c.luaHalo.material.opacity = 0.6 * (1 - v);
      mundo.molhar(v);
    }

    const tamanho = new THREE.Vector2();
    return {
      estado: clima,
      definir,
      // Chamado a cada quadro. interior = câmera dentro do carro (abafa os sons)
      atualizar(dt, tempo, cameraPos, interior, praia) {
        if (clima.modo === 'auto') {
          clima.troca -= dt;
          if (clima.troca <= 0) { clima.alvo = clima.alvo ? 0 : 1; sortear(); }
        }
        // ~8 s para virar o tempo
        const antes = clima.chuva;
        clima.chuva = THREE.MathUtils.clamp(clima.chuva + Math.sign(clima.alvo - clima.chuva) *
          Math.min(Math.abs(clima.alvo - clima.chuva), dt / 8), 0, 1);
        if (clima.chuva !== antes || antes === 0) aplicar();

        const v = clima.chuva;
        chuvaPontos.visible = v > 0.01;
        if (chuvaPontos.visible) {
          renderizador.getDrawingBufferSize(tamanho);
          material.uniforms.uTempo.value = tempo;
          material.uniforms.uCam.value.copy(cameraPos);
          material.uniforms.uEscala.value = camera.projectionMatrix.elements[5] * tamanho.y * 0.5 * 0.55;
          material.uniforms.uAlfa.value = 0.15 + 0.6 * v;
          geo.setDrawRange(0, Math.max(1, Math.floor(GOTAS * Math.min(1, v * 1.1))));
        }
        SLZ.audio.ambiente(v, interior, praia);
      },
    };
  }

  SLZ.clima = { criar };
})();
