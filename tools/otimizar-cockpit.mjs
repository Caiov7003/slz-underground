/* =====================================================================
 * Otimiza interior.glb, volante.glb e maos.glb (cabine da 1ª pessoa): lê de assets/fontes e grava as versões leves
 * que o jogo carrega (assets/models). Rode só se trocar um modelo:
 *   npm i --no-save @gltf-transform/core @gltf-transform/extensions \
 *       @gltf-transform/functions sharp meshoptimizer
 *   node tools/otimizar-cockpit.mjs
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


/* ---------- PAINEL (interior.glb) ---------- */
// Largura de 1,42 m, centrada em x/z, com o topo em y=0 (o jogo posiciona pelo topo do painel)
{
  const doc = await ler('interior.glb');
  const g = unir(coletar(doc));
  const b = caixa(g);
  const K = 1.42 / (b.mx[0] - b.mn[0]);
  const cx = (b.mx[0] + b.mn[0]) / 2, cz = (b.mx[2] + b.mn[2]) / 2;
  transformar(g, (x, y, z) => [(x - cx) * K, (y - b.mx[1]) * K, (z - cz) * K]);
  reduzir(g, 0.4, 0.01);
  esvaziar(doc);
  const buf = doc.getRoot().listBuffers()[0] || doc.createBuffer();
  cena0(doc).addChild(criarMalha(doc, buf, 'painel', g));
  await gravar(doc, 'interior.glb');
}

/* ---------- VOLANTE (volante.glb) ---------- */
// Diâmetro de 0,36 m, centro do aro na origem, plano do aro em z=0, face para +Z
{
  const doc = await ler('volante.glb');
  const pecas = coletar(doc);
  const todos = unir(pecas);
  const b = caixa(todos);
  const K = 0.36 / (b.mx[0] - b.mn[0]);
  const cx = (b.mx[0] + b.mn[0]) / 2, cy = (b.mx[1] + b.mn[1]) / 2;
  const grupos = new Map();
  for (const p of pecas) { const k = p.material.getName(); (grupos.get(k) || grupos.set(k, []).get(k)).push(p); }
  esvaziar(doc);
  const buf = doc.getRoot().listBuffers()[0] || doc.createBuffer();
  for (const [k, lista] of grupos) {
    const g = unir(lista);
    transformar(g, (x, y, z) => [(x - cx) * K, (y - cy) * K, z * K]);
    if (g.idx.length > 6000) reduzir(g, 0.25, 0.01);
    cena0(doc).addChild(criarMalha(doc, buf, 'volante_' + k, g));
  }
  await texturas(doc, 256);
  await gravar(doc, 'volante.glb');
}

/* ---------- MÃOS (maos.glb) ---------- */
// Malha com esqueleto: só recomprime as texturas e tira a animação
{
  const doc = await ler('maos.glb');
  doc.getRoot().listAnimations().forEach((a) => a.dispose());
  await doc.transform(prune(), textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [512, 512], quality: 80 }));
  await gravar(doc, 'maos.glb');
}
