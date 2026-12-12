/* =====================================================================
 * RELEVO: subidas e descidas suaves da cidade.
 * A altura é uma função de (x, z): ondas largas multiplicadas por uma
 * máscara (textura) que zera o relevo perto do mar, dos rios e das pontes.
 * A mesma conta roda na JavaScript (câmera, física) e no shader de
 * vértices de todos os materiais, então ruas, prédios, carros e postes
 * acompanham o terreno sem custo extra de geometria.
 * ===================================================================== */
(function () {
  'use strict';
  const SLZ = window.SLZ;
  if (!window.THREE) return;

  const AMP = 2.6;
  const onda = (x, z) => 0.6 * Math.sin(x * 0.0043 + 1.3) + 0.5 * Math.sin(z * 0.0053 + 0.4) + 0.4 * Math.sin((x + z) * 0.0071);

  const tex = new THREE.DataTexture(new Uint8Array([0]), 1, 1, THREE.RedFormat, THREE.UnsignedByteType);
  tex.needsUpdate = true;
  const uniformes = {
    uRelevoTex: { value: tex },
    uRelevoBox: { value: new THREE.Vector4(0, 0, 1, 1) },
  };
  const grade = { dados: null, w: 1, h: 1, x0: 0, z0: 0, celula: 40 };

  function mascara(x, z) {
    if (!grade.dados) return 0;
    const fx = (x - grade.x0) / grade.celula - 0.5;
    const fz = (z - grade.z0) / grade.celula - 0.5;
    const ix = Math.floor(fx);
    const iz = Math.floor(fz);
    if (ix < 0 || iz < 0 || ix >= grade.w - 1 || iz >= grade.h - 1) return 0;
    const tx = fx - ix;
    const tz = fz - iz;
    const d = grade.dados;
    const w = grade.w;
    const a = d[iz * w + ix] * (1 - tx) + d[iz * w + ix + 1] * tx;
    const b = d[(iz + 1) * w + ix] * (1 - tx) + d[(iz + 1) * w + ix + 1] * tx;
    return (a * (1 - tz) + b * tz) / 255;
  }
  const altura = (x, z) => mascara(x, z) * AMP * onda(x, z);

  function definir(dados, w, h, x0, z0, celula) {
    Object.assign(grade, { dados, w, h, x0, z0, celula });
    const t = new THREE.DataTexture(dados, w, h, THREE.RedFormat, THREE.UnsignedByteType);
    t.minFilter = t.magFilter = THREE.LinearFilter;
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    t.needsUpdate = true;
    uniformes.uRelevoTex.value = t;
    uniformes.uRelevoBox.value.set(x0, z0, 1 / (w * celula), 1 / (h * celula));
  }

  const FUNCAO = `
uniform sampler2D uRelevoTex;
uniform vec4 uRelevoBox;
float alturaRelevo(vec2 p) {
  vec2 uv = (p - uRelevoBox.xy) * uRelevoBox.zw;
  float m = texture2D(uRelevoTex, uv).r;
  return m * ${AMP.toFixed(2)} * (0.6 * sin(p.x * 0.0043 + 1.3) + 0.5 * sin(p.y * 0.0053 + 0.4) + 0.4 * sin((p.x + p.y) * 0.0071));
}
vec4 relevoAplicar(vec4 mv) {
  vec3 w = transpose(mat3(viewMatrix)) * mv.xyz + cameraPosition;
  float h = alturaRelevo(w.xz);
  mv.xyz += h * vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  return mv;
}
`;
  // Todos os materiais embutidos ganham o deslocamento (exceto os marcados com semRelevo)
  THREE.Material.prototype.onBeforeCompile = function (shader) {
    if (this.userData && this.userData.semRelevo) return;
    let vs = shader.vertexShader;
    let feito = false;
    if (vs.includes('#include <begin_vertex>')) {
      // Desloca o vértice em y (espaço do objeto), assim o reflexo/ambiente também enxergam a altura certa
      vs = vs.replace('#include <begin_vertex>', `#include <begin_vertex>
 {
   mat4 mmR = modelMatrix;
   #ifdef USE_INSTANCING
   mmR = mmR * instanceMatrix;
   #endif
   vec3 wpR = (mmR * vec4(transformed, 1.0)).xyz;
   transformed.y += alturaRelevo(wpR.xz) / max(length(mmR[1].xyz), 0.0001);
 }`);
      feito = true;
    } else {
      const sprite = 'vec4 mvPosition = modelViewMatrix * vec4( 0.0, 0.0, 0.0, 1.0 );';
      if (vs.includes(sprite)) {
        vs = vs.replace(sprite, sprite + '\n mvPosition = relevoAplicar(mvPosition);');
        feito = true;
      }
    }
    if (!feito) return;
    vs = vs.replace('void main()', FUNCAO + '\nvoid main()');
    shader.vertexShader = vs;
    shader.uniforms.uRelevoTex = uniformes.uRelevoTex;
    shader.uniforms.uRelevoBox = uniformes.uRelevoBox;
  };
  THREE.Material.prototype.customProgramCacheKey = function () {
    return this.userData && this.userData.semRelevo ? 'plano' : 'relevo';
  };

  SLZ.relevo = { AMP, altura, mascara, definir };
})();
