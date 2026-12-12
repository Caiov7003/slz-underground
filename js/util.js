/* Funções compartilhadas por todos os módulos (expostas em window.SLZ). */
(function () {
  'use strict';
  const SLZ = (window.SLZ = {});
  if (!window.THREE) return; // game.js mostra o aviso de erro

  // Aleatório com semente: a cidade é sempre a mesma a cada partida.
  let semente = 1612; // ano de fundação de São Luís
  SLZ.aleatorio = function (min, max) {
    semente = (semente * 16807) % 2147483647;
    return min + (semente / 2147483647) * (max - min);
  };

  // Cria uma textura desenhando em um canvas (nenhuma imagem externa).
  SLZ.textura = function (largura, altura, desenhar, repetir) {
    const tela = document.createElement('canvas');
    tela.width = largura;
    tela.height = altura;
    desenhar(tela.getContext('2d'), largura, altura);
    const t = new THREE.CanvasTexture(tela);
    if (repetir) t.wrapS = t.wrapT = THREE.RepeatWrapping;
    return t;
  };

  SLZ.texturaBrilho = SLZ.textura(64, 64, (c) => {
    const g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.25, 'rgba(255,255,255,0.55)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = g;
    c.fillRect(0, 0, 64, 64);
  });

  // Material "luminoso": soma a cor ao que está atrás (neon, halos, fachos).
  SLZ.materialLuz = function (cor, opacidade, mapa) {
    return new THREE.MeshBasicMaterial({
      map: mapa || SLZ.texturaBrilho, color: cor, transparent: true, opacity: opacidade,
      blending: THREE.AdditiveBlending, depthWrite: false,
    });
  };

  /*
   * Lote: acumula várias peças em UMA geometria. É o que mantém o jogo leve:
   * em vez de centenas de objetos, a placa de vídeo recebe poucos blocos.
   */
  const v = new THREE.Vector3();
  const n = new THREE.Vector3();
  const matrizNormal = new THREE.Matrix3();
  const corTemp = new THREE.Color();

  SLZ.Lote = class {
    constructor() {
      this.pos = [];
      this.nor = [];
      this.uv = [];
      this.cor = [];
    }

    // geo: geometria base; matriz: onde colocar; cor: cor dos vértices;
    // uvFn(indice, u, v): permite ajustar o mapeamento de textura.
    juntar(geo, matriz, cor = 0xffffff, uvFn) {
      const base = geo.index ? geo.toNonIndexed() : geo;
      const p = base.attributes.position;
      const nr = base.attributes.normal;
      const t = base.attributes.uv;
      matrizNormal.getNormalMatrix(matriz);
      corTemp.set(cor);
      for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i).applyMatrix4(matriz);
        n.fromBufferAttribute(nr, i).applyMatrix3(matrizNormal).normalize();
        this.pos.push(v.x, v.y, v.z);
        this.nor.push(n.x, n.y, n.z);
        let u = t ? t.getX(i) : 0;
        let w = t ? t.getY(i) : 0;
        if (uvFn) [u, w] = uvFn(i, u, w);
        this.uv.push(u, w);
        this.cor.push(corTemp.r, corTemp.g, corTemp.b);
      }
    }

    // Quadrilátero no chão: pontos [x, z] em ordem e suas coordenadas de textura.
    quad(a, b, c, d, y, uvs = [[0, 0], [1, 0], [1, 1], [0, 1]], cor = 0xffffff) {
      const p = [a, b, c, d];
      corTemp.set(cor);
      // Garante que a face aponte para cima
      const sentido = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
      const ordem = sentido < 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2];
      for (const i of ordem) {
        this.pos.push(p[i][0], y, p[i][1]);
        this.nor.push(0, 1, 0);
        this.uv.push(uvs[i][0], uvs[i][1]);
        this.cor.push(corTemp.r, corTemp.g, corTemp.b);
      }
    }

    // Triângulo no chão (pontos [x, z]); a face aponta para cima
    tri(a, b, c, y, cor = 0xffffff) {
      corTemp.set(cor);
      const sentido = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
      const p = sentido < 0 ? [a, b, c] : [a, c, b];
      for (const q of p) {
        this.pos.push(q[0], y, q[1]);
        this.nor.push(0, 1, 0);
        this.uv.push(0, 0);
        this.cor.push(corTemp.r, corTemp.g, corTemp.b);
      }
    }

    geometria() {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
      geo.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
      geo.setAttribute('color', new THREE.Float32BufferAttribute(this.cor, 3));
      geo.computeBoundingSphere();
      return geo;
    }
  };

  // Ícone da Garage SLZ (círculo neon com uma chave inglesa), usado nos mapas.
  SLZ.iconeOficina = function (c, x, y, r) {
    c.save();
    c.translate(x, y);
    c.fillStyle = '#1a0b3a';
    c.strokeStyle = '#19c8ff';
    c.lineWidth = Math.max(1.5, r * 0.18);
    c.beginPath();
    c.arc(0, 0, r, 0, Math.PI * 2);
    c.fill();
    c.stroke();
    c.rotate(-Math.PI / 4);
    c.fillStyle = '#e9c7ff';
    c.fillRect(-r * 0.12, -r * 0.45, r * 0.24, r * 0.95);   // cabo
    c.beginPath();
    c.arc(0, -r * 0.5, r * 0.3, 0, Math.PI * 2);            // cabeça
    c.fill();
    c.fillStyle = '#1a0b3a';
    c.fillRect(-r * 0.1, -r * 0.88, r * 0.2, r * 0.38);     // boca da chave
    c.restore();
  };

  // Atalho para montar matrizes de posição / rotação em Y / escala.
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  SLZ.matriz = function (x, y, z, giroY = 0, sx = 1, sy = 1, sz = 1) {
    q.setFromEuler(e.set(0, giroY, 0));
    return new THREE.Matrix4().compose(
      new THREE.Vector3(x, y, z), q, new THREE.Vector3(sx, sy, sz)
    );
  };
})();
