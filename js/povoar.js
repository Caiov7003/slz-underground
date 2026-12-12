/* =====================================================================
 * POVOADOR: desenha milhares de postes, palmeiras e prédios com poucas
 * chamadas de desenho. Cada tipo de objeto é um InstancedMesh por material;
 * a cada ~0.3 s só as cópias perto da câmera (e do lado para onde ela olha)
 * são escritas nas instâncias.
 * ===================================================================== */
(function () {
  'use strict';
  const SLZ = window.SLZ;
  if (!window.THREE) return;
  const CEL = 100;

  // partes: [{ geometria, material }]; raio: distância máxima de desenho
  function criar(cena, partes, capacidade, raio, opcoes = {}) {
    const malhas = partes.map((p) => {
      const m = new THREE.InstancedMesh(p.geometria, p.material, capacidade);
      m.frustumCulled = false;
      m.count = 0;
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      cena.add(m);
      return m;
    });
    const dados = [];            // [x, y, z, giro, sx, sy, sz]
    const celulas = new Map();
    const quat = new THREE.Quaternion();
    const eixoY = new THREE.Vector3(0, 1, 0);
    const pos = new THREE.Vector3();
    const esc = new THREE.Vector3();
    const mat = new THREE.Matrix4();
    const dir = new THREE.Vector3();
    let ultimo = { x: 1e9, z: 1e9, t: -1 };
    let relogio = 0;

    function adicionar(x, z, giro = 0, sx = 1, sy = 1, sz = 1, y = 0) {
      const i = dados.length;
      dados.push([x, y, z, giro, sx, sy, sz]);
      const k = Math.floor(x / CEL) * 4096 + Math.floor(z / CEL);
      let c = celulas.get(k);
      if (!c) celulas.set(k, (c = []));
      c.push(i);
      return i;
    }

    function atualizar(camera, dt, forcar) {
      relogio += dt;
      const cx = camera.position.x;
      const cz = camera.position.z;
      if (!forcar && relogio < 0.3 && Math.hypot(cx - ultimo.x, cz - ultimo.z) < 25) return;
      relogio = 0;
      ultimo.x = cx; ultimo.z = cz;
      camera.getWorldDirection(dir);
      const r2 = raio * raio;
      const n0 = Math.floor((cx - raio) / CEL);
      const n1 = Math.floor((cx + raio) / CEL);
      const m0 = Math.floor((cz - raio) / CEL);
      const m1 = Math.floor((cz + raio) / CEL);
      let n = 0;
      for (let a = n0; a <= n1; a++) {
        for (let b = m0; b <= m1; b++) {
          const c = celulas.get(a * 4096 + b);
          if (!c) continue;
          for (let j = 0; j < c.length; j++) {
            const d = dados[c[j]];
            const dx = d[0] - cx;
            const dz = d[2] - cz;
            const q = dx * dx + dz * dz;
            if (q > r2) continue;
            // Atrás da câmera e longe: não precisa
            if (q > 4900 && dx * dir.x + dz * dir.z < -0.25 * Math.sqrt(q)) continue;
            if (n >= capacidade) break;
            quat.setFromAxisAngle(eixoY, d[3]);
            pos.set(d[0], d[1], d[2]);
            esc.set(d[4], d[5], d[6]);
            mat.compose(pos, quat, esc);
            for (let k = 0; k < malhas.length; k++) malhas[k].setMatrixAt(n, mat);
            n++;
          }
        }
      }
      for (const m of malhas) { m.count = n; m.instanceMatrix.needsUpdate = true; }
    }
    return { adicionar, atualizar, malhas, dados, total: () => dados.length };
  }

  SLZ.povoar = { criar };
})();
