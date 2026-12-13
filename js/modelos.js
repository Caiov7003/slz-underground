/* =====================================================================
 * Modelos 3D (.glb) — carregados do disco, sem internet nem CDN.
 * Usa o GLTFLoader local (vendor/GLTFLoader.js). A leitura é por
 * XMLHttpRequest, que funciona tanto no Electron (file://) quanto no
 * GitHub Pages; os arquivos ficam em assets/models/.
 * ===================================================================== */
(function () {
  'use strict';
  const SLZ = window.SLZ;
  const ARQUIVOS = {
    carro: 'assets/models/carro-principal.glb',
    estrada: 'assets/models/estrada.glb',
    predios: 'assets/models/predios.glb',
    palmeira: 'assets/models/palmeira.glb',
    poste: 'assets/models/poste.glb',
    interior: 'assets/models/interior.glb',
    volante: 'assets/models/volante.glb',
    maos: 'assets/models/maos.glb',
  };

  function baixar(url) {
    return new Promise((resolve, reject) => {
      const x = new XMLHttpRequest();
      x.open('GET', url, true);
      x.responseType = 'arraybuffer';
      x.onload = () => ((x.status === 200 || (x.status === 0 && x.response && x.response.byteLength))
        ? resolve(x.response) : reject(new Error(url + ' (' + x.status + ')')));
      x.onerror = () => reject(new Error('não foi possível ler ' + url));
      x.send();
    });
  }

  function carregar(url) {
    return baixar(url).then((dados) => new Promise((resolve, reject) => {
      new THREE.GLTFLoader().parse(dados, url.replace(/[^/]*$/, ''), (g) => resolve(g.scene), reject);
    }));
  }

  // Cada modelo é independente: se um falhar, o jogo usa a versão geométrica dele.
  function carregarTodos() {
    const dados = {};
    const falhas = [];
    return Promise.all(Object.entries(ARQUIVOS).map(([nome, url]) => carregar(url)
      .then((cena) => { dados[nome] = cena; })
      .catch((e) => { falhas.push(nome); console.warn('Modelo não carregado:', nome, e); })))
      .then(() => { SLZ.modelos.dados = dados; SLZ.modelos.falhas = falhas; return dados; });
  }

  SLZ.modelos = { ARQUIVOS, carregar, carregarTodos, dados: {}, falhas: [] };
})();
