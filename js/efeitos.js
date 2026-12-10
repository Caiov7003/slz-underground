/* =====================================================================
 * EFEITOS DE CHÃO: sombras de contato suaves sob cada veículo e fachos
 * dos faróis do trânsito no asfalto. Tudo instanciado: 2 draw calls.
 * ===================================================================== */
(function () {
  'use strict';
  const SLZ = window.SLZ;
  if (!window.THREE) return;

  function criar(cena, transito, jogador) {
    const carros = transito.carros;
    const total = carros.length;

    // ---------- Sombras de contato ----------
    const geoSombra = new THREE.PlaneGeometry(1, 1);
    geoSombra.rotateX(-Math.PI / 2);
    const texSombra = SLZ.textura(64, 128, (c, w, h) => {
      c.save();
      c.translate(w / 2, h / 2);
      c.scale(1, 2);
      const g = c.createRadialGradient(0, 0, 4, 0, 0, w / 2);
      g.addColorStop(0, 'rgba(0,0,0,0.85)');
      g.addColorStop(0.55, 'rgba(0,0,0,0.5)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = g;
      c.fillRect(-w / 2, -h / 2, w, h);
      c.restore();
    });
    const sombras = new THREE.InstancedMesh(geoSombra, new THREE.MeshBasicMaterial({
      map: texSombra, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2,
    }), total + 1);
    sombras.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    sombras.frustumCulled = false;
    sombras.renderOrder = 1;
    cena.add(sombras);

    // ---------- Fachos dos faróis do trânsito ----------
    const texFacho = SLZ.textura(64, 128, (c, w, h) => {
      c.save();
      c.translate(0, h);
      c.scale(1, 2.2);
      for (const x of [20, 44]) {
        const g = c.createRadialGradient(x, -6, 0, x, -6, 34);
        g.addColorStop(0, 'rgba(255,255,255,0.9)');
        g.addColorStop(1, 'rgba(255,255,255,0)');
        c.fillStyle = g;
        c.fillRect(x - 34, -h, 68, h);
      }
      c.restore();
    });
    const geoFacho = new THREE.PlaneGeometry(1, 1);
    geoFacho.rotateX(-Math.PI / 2);
    const matFacho = SLZ.materialLuz(0xbfd8ff, 0.3, texFacho);
    const fachos = new THREE.InstancedMesh(geoFacho, matFacho, total);
    fachos.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    fachos.frustumCulled = false;
    cena.add(fachos);

    const obj = new THREE.Object3D();
    const escondido = new THREE.Matrix4().makeScale(0, 0, 0);
    const meios = carros.map((c) => c.modelo.meio);

    let ativo = true;
    function colocar(malha, i, x, y, z, giro, sx, sz) {
      obj.position.set(x, y, z);
      obj.rotation.y = giro;
      obj.scale.set(sx, 1, sz);
      obj.updateMatrix();
      malha.setMatrixAt(i, obj.matrix);
    }

    return {
      visivel(sim) { ativo = sim; fachos.visible = sim; },
      atualizar(cameraPos, jogadorX, jogadorZ, jogadorGiro, chuva) {
        // O jogador é a instância 0
        colocar(sombras, 0, jogadorX, 0.075, jogadorZ, jogadorGiro, 2.5, 5.4);
        for (let i = 0; i < total; i++) {
          const c = carros[i];
          const perto = Math.abs(c.x - cameraPos.x) < 170 && Math.abs(c.z - cameraPos.z) < 170;
          if (!ativo || !perto) {
            sombras.setMatrixAt(i + 1, escondido);
            fachos.setMatrixAt(i, escondido);
            continue;
          }
          const m = meios[i];
          const moto = c.modelo.nome === 'moto';
          colocar(sombras, i + 1, c.x, 0.075, c.z, c.giro, moto ? 1.1 : 2.4, m * 2 + (moto ? 0.9 : 1.2));
          const fx = -Math.sin(c.giro);
          const fz = -Math.cos(c.giro);
          const d = m + 5.5;
          colocar(fachos, i, c.x + fx * d, 0.105, c.z + fz * d, c.giro, moto ? 3.2 : 5.2, 11);
        }
        sombras.instanceMatrix.needsUpdate = true;
        fachos.instanceMatrix.needsUpdate = true;
        matFacho.opacity = 0.28 + 0.22 * chuva;   // o asfalto molhado devolve mais luz
      },
    };
  }

  SLZ.efeitos = { criar };
})();
