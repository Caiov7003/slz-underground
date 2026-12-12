/* =====================================================================
 * Otimiza os .glb originais (assets/fontes) e grava as versões leves
 * que o jogo carrega (assets/models). Rode só se trocar um modelo:
 *   npm i --no-save @gltf-transform/core @gltf-transform/extensions \
 *       @gltf-transform/functions sharp meshoptimizer
 *   node tools/otimizar-modelos.mjs
 * O que faz: aplica as transformações dos nós, junta as malhas por material,
 * normaliza escala/origem/orientação, tira normal/rugosidade (o jogo é noturno),
 * reduz as texturas e converte para WebP.
 * ===================================================================== */
import { Document, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { textureCompress, prune } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
await MeshoptSimplifier.ready;

/* ---------- utilidades ---------- */
// Coleta cada primitiva já no espaço do mundo
function coletar(doc, filtroNo) {
  const saida = [];
  const visita = (no) => {
    const malha = no.getMesh();
    if (malha && (!filtroNo || filtroNo(no))) {
      const W = no.getWorldMatrix();
      for (const prim of malha.listPrimitives()) {
        const pos = prim.getAttribute('POSITION').getArray();
        const nor = prim.getAttribute('NORMAL')?.getArray();
        const uv = prim.getAttribute('TEXCOORD_0')?.getArray();
        const n = pos.length / 3;
        const P = new Float32Array(n * 3);
        const N = new Float32Array(n * 3);
        for (let i = 0; i < n; i++) {
          const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
          P[i * 3] = W[0] * x + W[4] * y + W[8] * z + W[12];
          P[i * 3 + 1] = W[1] * x + W[5] * y + W[9] * z + W[13];
          P[i * 3 + 2] = W[2] * x + W[6] * y + W[10] * z + W[14];
          if (nor) {
            const a = nor[i * 3], b = nor[i * 3 + 1], c = nor[i * 3 + 2];
            const nx = W[0] * a + W[4] * b + W[8] * c, ny = W[1] * a + W[5] * b + W[9] * c, nz = W[2] * a + W[6] * b + W[10] * c;
            const l = Math.hypot(nx, ny, nz) || 1;
            N[i * 3] = nx / l; N[i * 3 + 1] = ny / l; N[i * 3 + 2] = nz / l;
          }
        }
        const idx = prim.getIndices() ? Uint32Array.from(prim.getIndices().getArray()) : Uint32Array.from({ length: n }, (_, i) => i);
        saida.push({ no: no.getName(), material: prim.getMaterial(), P, N: nor ? N : null, uv: uv ? Float32Array.from(uv) : null, idx });
      }
    }
    no.listChildren().forEach(visita);
  };
  doc.getRoot().listScenes()[0].listChildren().forEach(visita);
  return saida;
}
// Junta peças numa só
function unir(pecas) {
  let nv = 0, ni = 0;
  for (const p of pecas) { nv += p.P.length / 3; ni += p.idx.length; }
  const P = new Float32Array(nv * 3), N = new Float32Array(nv * 3), UV = new Float32Array(nv * 2), idx = new Uint32Array(ni);
  const temUV = pecas.every((p) => p.uv);
  let ov = 0, oi = 0;
  for (const p of pecas) {
    P.set(p.P, ov * 3);
    if (p.N) N.set(p.N, ov * 3);
    if (temUV) UV.set(p.uv, ov * 2);
    for (let i = 0; i < p.idx.length; i++) idx[oi + i] = p.idx[i] + ov;
    ov += p.P.length / 3; oi += p.idx.length;
  }
  return { P, N, UV: temUV ? UV : null, idx, material: pecas[0].material };
}
function caixa(g) {
  const mn = [1e12, 1e12, 1e12], mx = [-1e12, -1e12, -1e12];
  for (let i = 0; i < g.P.length; i += 3) for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], g.P[i + k]); mx[k] = Math.max(mx[k], g.P[i + k]); }
  return { mn, mx };
}
function transformar(g, fn) {
  for (let i = 0; i < g.P.length; i += 3) {
    const [x, y, z] = fn(g.P[i], g.P[i + 1], g.P[i + 2]);
    g.P[i] = x; g.P[i + 1] = y; g.P[i + 2] = z;
  }
}
function girarNormais(g, fn) {
  for (let i = 0; i < g.N.length; i += 3) {
    const [x, y, z] = fn(g.N[i], g.N[i + 1], g.N[i + 2]);
    g.N[i] = x; g.N[i + 1] = y; g.N[i + 2] = z;
  }
}
function reduzir(g, razao, erro = 0.02) {
  const alvo = Math.max(36, Math.floor((g.idx.length * razao) / 3) * 3);
  const [novo] = MeshoptSimplifier.simplify(g.idx, g.P, 3, alvo, erro);
  g.idx = Uint32Array.from(novo);
  return g;
}
// Escreve uma malha no documento
function criarMalha(doc, buffer, nome, g) {
  const aloca = (arr, tipo, itemSize) => doc.createAccessor().setType(tipo).setArray(arr).setBuffer(buffer);
  const prim = doc.createPrimitive()
    .setAttribute('POSITION', aloca(g.P, 'VEC3'))
    .setIndices(doc.createAccessor().setType('SCALAR').setArray(g.idx).setBuffer(buffer));
  if (g.N) prim.setAttribute('NORMAL', aloca(g.N, 'VEC3'));
  if (g.UV) prim.setAttribute('TEXCOORD_0', aloca(g.UV, 'VEC2'));
  if (g.material) prim.setMaterial(g.material);
  return doc.createNode(nome).setMesh(doc.createMesh(nome).addPrimitive(prim));
}
function esvaziar(doc) {
  const cena = doc.getRoot().listScenes()[0];
  const todos = [];
  const rec = (n) => { todos.push(n); n.listChildren().forEach(rec); };
  cena.listChildren().forEach(rec);
  cena.listChildren().forEach((n) => cena.removeChild(n));
  todos.forEach((n) => { const m = n.getMesh(); n.dispose(); if (m) m.listPrimitives().forEach((p) => p.dispose()); if (m) m.dispose(); });
  doc.getRoot().listAccessors().forEach((a) => { if (a.listParents().filter((p) => p.propertyType !== 'Root').length === 0) a.dispose(); });
}
async function texturas(doc, tamanho, { manterTudo = false } = {}) {
  if (!manterTudo) {
    for (const m of doc.getRoot().listMaterials()) {
      m.setNormalTexture(null).setMetallicRoughnessTexture(null).setOcclusionTexture(null);
      m.setRoughnessFactor(Math.max(m.getRoughnessFactor(), 0.7)).setMetallicFactor(Math.min(m.getMetallicFactor(), 0.3));
    }
  }
  await doc.transform(prune(), textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [tamanho, tamanho], quality: 80 }));
}
async function gravar(doc, nome) {
  await doc.transform(prune());
  await io.write(path.join(RAIZ, 'assets/models', nome), doc);
  console.log('gravado', nome);
}
const ler = (nome) => io.read(path.join(RAIZ, 'assets/fontes', nome));
const cena0 = (doc) => doc.getRoot().listScenes()[0];

/* ---------- CARRO ---------- */
// Escala 0.6, frente virada para -Z, centro em z=0 e rodas no chão.
{
  const doc = await ler('carro-principal.glb');
  for (const m of doc.getRoot().listMaterials()) {
    for (const e of m.listExtensions()) m.setExtension(e.extensionName, null);
  }
  const pecas = coletar(doc);
  const K = 0.6, ZC = -2.055;
  const mover = (x, y, z) => [-x * K, y * K, -(z - ZC) * K];
  const buckets = new Map();
  const RODAS_PNEU = ['Object_18', 'Object_20', 'Object_26', 'Object_38'];
  const RODAS_ARO = ['Object_16', 'Object_22', 'Object_24', 'Object_40'];
  const ESCADA = ['Object_42', 'Object_44'];
  const chave = (p) => {
    if (RODAS_PNEU.includes(p.no)) return 'pneu:' + p.no;
    if (RODAS_ARO.includes(p.no)) return 'aro:' + p.no;
    if (ESCADA.includes(p.no)) return 'escada';
    return {
      Material: 'pintura', 'Material.001': 'preto', material_0: 'plastico', 'Material.002': 'laranja',
      'Material.003': 'farol', 'Material.004': 'vidro', 'Material.005': 'lanterna',
    }[p.material.getName()] || 'preto';
  };
  for (const p of pecas) { const k = chave(p); (buckets.get(k) || buckets.set(k, []).get(k)).push(p); }
  esvaziar(doc);
  const buf = doc.getRoot().listBuffers()[0] || doc.createBuffer();
  const cena = cena0(doc);
  const grupos = {};
  for (const [k, lista] of buckets) {
    const g = unir(lista);
    transformar(g, mover);
    girarNormais(g, (x, y, z) => [-x, y, -z]);
    if (k.startsWith('aro:')) reduzir(g, 0.12, 0.03);
    grupos[k] = g;
  }
  // Rodas: agrupa pneu + aro e centraliza no eixo
  const ordem = [['Object_18', 'Object_16'], ['Object_20', 'Object_22'], ['Object_26', 'Object_24'], ['Object_38', 'Object_40']];
  for (const [pneu, aro] of ordem) {
    const gp = grupos['pneu:' + pneu], ga = grupos['aro:' + aro];
    const b = caixa(gp);
    const c = [(b.mn[0] + b.mx[0]) / 2, (b.mn[1] + b.mx[1]) / 2, (b.mn[2] + b.mx[2]) / 2];
    const nome = 'roda_' + (c[2] < 0 ? 'd' : 't') + (c[0] < 0 ? 'e' : 'd');
    for (const g of [gp, ga]) transformar(g, (x, y, z) => [x - c[0], y - c[1], z - c[2]]);
    const no = doc.createNode(nome).setTranslation(c);
    no.addChild(criarMalha(doc, buf, nome + '_pneu', gp));
    no.addChild(criarMalha(doc, buf, nome + '_aro', ga));
    cena.addChild(no);
    delete grupos['pneu:' + pneu]; delete grupos['aro:' + aro];
  }
  for (const [k, g] of Object.entries(grupos)) {
    // material próprio por peça, para o jogo trocar sem afetar as outras
    cena.addChild(criarMalha(doc, buf, k, g));
  }
  await gravar(doc, 'carro-principal.glb');
}

/* ---------- ESTRADA ---------- */
// Trecho 1 x 1,5 (largura x comprimento), superfície em y=0, para escalar pela largura da via
{
  const doc = await ler('estrada.glb');
  const [g] = [unir(coletar(doc))];
  const b = caixa(g);
  console.log('estrada bbox', b);
  const K = 1 / (b.mx[0] - b.mn[0]);
  const cx = (b.mx[0] + b.mn[0]) / 2, cz = (b.mx[2] + b.mn[2]) / 2;
  transformar(g, (x, y, z) => [(x - cx) * K, y * K, (z - cz) * K]);
  esvaziar(doc);
  const buf = doc.getRoot().listBuffers()[0] || doc.createBuffer();
  cena0(doc).addChild(criarMalha(doc, buf, 'estrada', g));
  const mat = doc.getRoot().listMaterials()[0];
  await texturas(doc, 1024);
  await gravar(doc, 'estrada.glb');
}

/* ---------- PALMEIRA ---------- */
// Altura de 8 m, base na origem
{
  const doc = await ler('palmeira.glb');
  const pecas = coletar(doc);
  const grupos = new Map();
  for (const p of pecas) { const k = p.material.getName(); (grupos.get(k) || grupos.set(k, []).get(k)).push(p); }
  const todos = unir(pecas);
  const b = caixa(todos);
  const K = 8 / (b.mx[1] - b.mn[1]);
  const base = [(b.mn[0] + b.mx[0]) / 2, b.mn[1], (b.mn[2] + b.mx[2]) / 2];
  esvaziar(doc);
  const buf = doc.getRoot().listBuffers()[0] || doc.createBuffer();
  for (const [k, lista] of grupos) {
    const g = unir(lista);
    transformar(g, (x, y, z) => [(x - base[0]) * K, (y - base[1]) * K, (z - base[2]) * K]);
    cena0(doc).addChild(criarMalha(doc, buf, 'palmeira_' + k, g));
  }
  for (const m of doc.getRoot().listMaterials()) m.setDoubleSided(true);
  await texturas(doc, 512);
  await gravar(doc, 'palmeira.glb');
}

/* ---------- POSTE ---------- */
// Altura de 9 m, base na origem, simplificado
{
  const doc = await ler('poste.glb');
  const g = unir(coletar(doc));
  const b = caixa(g);
  const K = 9 / (b.mx[1] - b.mn[1]);
  const cx = (b.mn[0] + b.mx[0]) / 2, cz = (b.mn[2] + b.mx[2]) / 2;
  transformar(g, (x, y, z) => [(x - cx) * K, (y - b.mn[1]) * K, (z - cz) * K]);
  reduzir(g, 0.2, 0.02);
  const nb = caixa(g);
  // Pontas dos braços (onde ficam as lâmpadas): vértices mais altos nos extremos de x
  let esq = null, dir = null;
  for (let i = 0; i < g.P.length; i += 3) {
    if (g.P[i + 1] < 6.5) continue;
    if (!esq || g.P[i] < esq[0]) esq = [g.P[i], g.P[i + 1], g.P[i + 2]];
    if (!dir || g.P[i] > dir[0]) dir = [g.P[i], g.P[i + 1], g.P[i + 2]];
  }
  console.log('poste bbox', nb, 'pontas', esq, dir, 'tris', g.idx.length / 3);
  esvaziar(doc);
  const buf = doc.getRoot().listBuffers()[0] || doc.createBuffer();
  const no = criarMalha(doc, buf, 'poste', g);
  no.setExtras({ pontas: [esq, dir] });
  cena0(doc).addChild(no);
  await texturas(doc, 512, { manterTudo: false });
  await gravar(doc, 'poste.glb');
}

/* ---------- PRÉDIOS ---------- */
// Cada prédio vira um nó "p_<nome>": centro da base na origem, em metros
{
  const doc = await ler('predios.glb');
  const escolhidos = ['LM_Paramount1', 'LM_Liquor', 'Filler_Housing', 'Filler_GunShop', 'LM_Clinic2', 'LM_Laundrette', 'LM_PawnShop1', 'group84'];
  const topo = [];
  const raiz = cena0(doc).listChildren()[0].listChildren()[0].listChildren()[0];
  raiz.listChildren().forEach((n) => { if (escolhidos.includes(n.getName())) topo.push(n); });
  const saida = [];
  for (const n of topo) {
    const pecas = [];
    const rec = (x) => {
      const m = x.getMesh();
      if (m) {
        const W = x.getWorldMatrix();
        for (const prim of m.listPrimitives()) {
          const nomeMat = prim.getMaterial().getName();
          if (nomeMat === 'RoadsGround') continue;
          const pos = prim.getAttribute('POSITION').getArray(), nor = prim.getAttribute('NORMAL')?.getArray(), uv = prim.getAttribute('TEXCOORD_0')?.getArray();
          const nn = pos.length / 3, P = new Float32Array(nn * 3), N = new Float32Array(nn * 3);
          for (let i = 0; i < nn; i++) {
            const x0 = pos[i * 3], y0 = pos[i * 3 + 1], z0 = pos[i * 3 + 2];
            P[i * 3] = W[0] * x0 + W[4] * y0 + W[8] * z0 + W[12];
            P[i * 3 + 1] = W[1] * x0 + W[5] * y0 + W[9] * z0 + W[13];
            P[i * 3 + 2] = W[2] * x0 + W[6] * y0 + W[10] * z0 + W[14];
            if (nor) {
              const a = nor[i * 3], b = nor[i * 3 + 1], c = nor[i * 3 + 2];
              const nx = W[0] * a + W[4] * b + W[8] * c, ny = W[1] * a + W[5] * b + W[9] * c, nz = W[2] * a + W[6] * b + W[10] * c;
              const l = Math.hypot(nx, ny, nz) || 1;
              N[i * 3] = nx / l; N[i * 3 + 1] = ny / l; N[i * 3 + 2] = nz / l;
            }
          }
          pecas.push({ P, N: nor ? N : null, uv: uv ? Float32Array.from(uv) : null, material: prim.getMaterial(),
            idx: prim.getIndices() ? Uint32Array.from(prim.getIndices().getArray()) : Uint32Array.from({ length: nn }, (_, i) => i) });
        }
      }
      x.listChildren().forEach(rec);
    };
    rec(n);
    saida.push([n.getName(), pecas]);
  }
  esvaziar(doc);
  const buf = doc.getRoot().listBuffers()[0] || doc.createBuffer();
  for (const [nome, pecas] of saida) {
    const porMat = new Map();
    for (const p of pecas) { const k = p.material.getName(); (porMat.get(k) || porMat.set(k, []).get(k)).push(p); }
    const todos = unir(pecas);
    // (unir exige o mesmo material, mas aqui só a caixa interessa)
    const b = caixa(todos);
    const cx = (b.mn[0] + b.mx[0]) / 2, cz = (b.mn[2] + b.mx[2]) / 2, base = b.mn[1];
    const grupo = doc.createNode('p_' + nome);
    for (const [matNome, lista] of porMat) {
      const g = unir(lista);
      transformar(g, (x, y, z) => [(x - cx) * 0.01, (y - base) * 0.01, (z - cz) * 0.01]);
      grupo.addChild(criarMalha(doc, buf, matNome, g));
    }
    grupo.setExtras({ largura: (b.mx[0] - b.mn[0]) * 0.01, altura: (b.mx[1] - base) * 0.01, fundo: (b.mx[2] - b.mn[2]) * 0.01 });
    cena0(doc).addChild(grupo);
    console.log(nome, grupo.getExtras());
  }
  await texturas(doc, 512, { manterTudo: true });
  await gravar(doc, 'predios.glb');
}
