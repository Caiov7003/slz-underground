/* =====================================================================
 * HUD: velocímetro, barra de nitro, nome da rua e minimapa.
 * O que não muda é desenhado uma vez só e depois apenas copiado.
 * ===================================================================== */
(function () {
  'use strict';
  const SLZ = window.SLZ;
  if (!window.THREE) return;
  const { mapa } = SLZ;
  const el = (id) => document.getElementById(id);

  const INICIO = Math.PI * 0.75;
  const VARREDURA = Math.PI * 1.5;

  function telaOculta(largura, altura, desenhar) {
    const t = document.createElement('canvas');
    t.width = largura;
    t.height = altura;
    desenhar(t.getContext('2d'));
    return t;
  }

  // Fundo fixo do velocímetro
  const face = telaOculta(440, 440, (c) => {
    c.translate(220, 220);
    c.lineWidth = 16;
    c.strokeStyle = 'rgba(255,255,255,0.09)';
    c.beginPath();
    c.arc(0, 0, 190, INICIO, INICIO + VARREDURA);
    c.stroke();
    c.font = 'bold 18px Orbitron, sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    for (let v = 0; v <= 360; v += 20) {
      const a = INICIO + VARREDURA * (v / 360);
      const grande = v % 40 === 0;
      c.strokeStyle = v >= 280 ? '#ff3bd4' : '#a23bff';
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
  });

  // Minimapa: costa, pontes e avenidas são desenhadas uma única vez
  const { limites } = mapa;
  const MAPA = {
    x0: limites.x0 - 200, z0: limites.z0 - 200,
    largura: limites.x1 - limites.x0 + 400, altura: limites.z1 - limites.z0 + 400,
    escala: 0.4,
  };
  const ruasDesenhadas = telaOculta(MAPA.largura * MAPA.escala, MAPA.altura * MAPA.escala, (c) => {
    c.fillStyle = '#07143a'; // mar e rio
    c.fillRect(0, 0, c.canvas.width, c.canvas.height);
    c.scale(MAPA.escala, MAPA.escala);
    c.translate(-MAPA.x0, -MAPA.z0);
    c.lineCap = c.lineJoin = 'round';
    c.fillStyle = '#1d1636';
    c.strokeStyle = '#c9a46b'; // linha da costa
    c.lineWidth = 7;
    mapa.terras.forEach((poligono) => {
      c.beginPath();
      poligono.forEach(([x, z], i) => (i ? c.lineTo(x, z) : c.moveTo(x, z)));
      c.closePath();
      c.fill();
      c.stroke();
    });
    mapa.ruas.forEach((r) => {
      c.strokeStyle = r.ponte ? '#ffb35c' : r.destaque ? '#19c8ff' : '#8f7ad0';
      c.lineWidth = r.meia * (r.ponte ? 2.4 : 1.7);
      c.beginPath();
      r.pontos.forEach(([x, z], j) => (j ? c.lineTo(x, z) : c.moveTo(x, z)));
      c.stroke();
    });
    // Garage SLZ no minimapa (o tamanho está em metros do jogo, antes da escala)
    SLZ.iconeOficina(c, mapa.oficina.x, mapa.oficina.z, 24);
  });

  function criar() {
    const mostrador = el('mostrador').getContext('2d');
    const mini = el('minimapa').getContext('2d');
    const textos = new Map(); // só mexe no DOM quando o valor muda
    function escrever(id, valor) {
      if (textos.get(id) === valor) return;
      textos.set(id, valor);
      el(id).textContent = valor;
    }

    function desenharMostrador(kmh, nitro) {
      const c = mostrador;
      const angulo = INICIO + VARREDURA * Math.min(kmh / 360, 1);
      c.clearRect(0, 0, 440, 440);
      c.drawImage(face, 0, 0);
      c.save();
      c.translate(220, 220);
      c.strokeStyle = nitro ? '#ff3bd4' : '#19c8ff';
      c.lineWidth = 16;
      c.beginPath();
      c.arc(0, 0, 190, INICIO, angulo);
      c.stroke();
      c.rotate(angulo);
      c.strokeStyle = '#ff2d55';
      c.lineWidth = 6;
      c.beginPath();
      c.moveTo(55, 0);
      c.lineTo(168, 0);
      c.stroke();
      c.restore();
    }

    function desenharMinimapa(x, z, giro, transito, gps) {
      const w = mini.canvas.width;
      const h = mini.canvas.height;
      const e = MAPA.escala;
      const px = (x - MAPA.x0) * e;
      const pz = (z - MAPA.z0) * e;
      mini.clearRect(0, 0, w, h);
      mini.save();
      mini.translate(w / 2 - px, h / 2 - pz);  // jogador sempre no centro
      mini.drawImage(ruasDesenhadas, 0, 0);
      mini.fillStyle = '#ff4060';
      for (const c of transito) {
        mini.fillRect((c.x - MAPA.x0) * e - 2, (c.z - MAPA.z0) * e - 2, 4, 4);
      }
      // Rota do GPS em neon
      if (gps && gps.rota) {
        const rota = gps.rota;
        mini.lineJoin = mini.lineCap = 'round';
        mini.beginPath();
        mini.moveTo(px, pz);
        for (let i = gps.indice + 1; i < rota.length; i++) {
          mini.lineTo((rota[i].x - MAPA.x0) * e, (rota[i].z - MAPA.z0) * e);
        }
        mini.strokeStyle = 'rgba(255,47,185,0.4)';
        mini.lineWidth = 11;
        mini.stroke();
        mini.strokeStyle = '#ffd0f0';
        mini.lineWidth = 3.5;
        mini.stroke();
      }
      mini.restore();
      if (gps && gps.destino) {
        // Fora da área visível, o destino fica preso na borda
        const dx = (gps.destino.x - x) * e;
        const dz = (gps.destino.z - z) * e;
        mini.fillStyle = '#ff2fb9';
        mini.strokeStyle = '#fff';
        mini.lineWidth = 2;
        mini.beginPath();
        mini.arc(w / 2 + Math.max(-w / 2 + 9, Math.min(w / 2 - 9, dx)),
          h / 2 + Math.max(-h / 2 + 9, Math.min(h / 2 - 9, dz)), 7, 0, Math.PI * 2);
        mini.fill();
        mini.stroke();
      }
      mini.save();
      mini.translate(w / 2, h / 2);
      mini.rotate(-giro);
      mini.fillStyle = '#ffffff';
      mini.beginPath();
      mini.moveTo(0, -10);
      mini.lineTo(7, 8);
      mini.lineTo(-7, 8);
      mini.fill();
      mini.restore();
    }

    let espera = 0;
    let nomeRua = 'Av. Litorânea';
    return {
      atualizar(dt, estado, transito, forcar, gps) {
        espera -= dt;
        if (espera > 0 && !forcar) return;
        espera = 1 / 30; // 30 atualizações por segundo bastam

        const kmh = Math.abs(estado.velocidade) * 3.6;
        desenharMostrador(kmh, estado.nitroAtivo);
        desenharMinimapa(estado.x, estado.z, estado.giro, transito, gps);
        const aviso = (gps && gps.aviso) || '';
        escrever('gps-aviso', aviso);
        el('gps-aviso').hidden = !aviso;

        const rua = mapa.consultar(estado.x, estado.z).rua;
        if (rua >= 0) nomeRua = mapa.ruas[rua].nome;
        escrever('trecho', nomeRua);
        escrever('bairro', mapa.bairro(estado.x, estado.z));
        escrever('velocidade', String(Math.round(kmh)));
        escrever('distancia', (estado.distancia / 1000).toFixed(2).replace('.', ','));
        escrever('nitro-valor', Math.round(estado.nitro * 100) + '%');
        el('nitro-barra').style.width = (estado.nitro * 100).toFixed(1) + '%';
        document.body.classList.toggle('nitro-ativo', estado.nitroAtivo);
      },
    };
  }

  SLZ.hud = { criar };
})();
