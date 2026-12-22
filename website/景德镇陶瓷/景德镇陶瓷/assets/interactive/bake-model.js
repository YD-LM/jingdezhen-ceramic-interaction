/*
 * bake-model.js —— 把模型烘焙成粒子展厅可直接使用的点云数据
 *   支持 .glb（网格表面采样 + 贴图取色）和 .ply（顶点色点云）
 *   1) GLB：解析 POSITION/NORMAL/TEXCOORD_0/indices，解码 baseColor 贴图（内建 PNG 解码）
 *           按面积加权在三角形表面采样，UV 取色 + 兰伯特着色
 *   2) PLY：直接读取顶点与颜色，随机抽稀
 *   3) 统一归一化到半径 3，Int16 量化坐标 + Uint8 颜色，base64 写入 model-data.js
 * 用法：node bake-model.js <模型1> [模型2 ...]      （.glb / .ply 可混用）
 */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

/* ---------- PNG 解码（8bit，非隔行） ---------- */
function decodePNG(buf) {
  let p = 8, w = 0, h = 0, bitDepth = 8, colorType = 6, interlace = 0;
  const idat = [];
  while (p + 8 <= buf.length) {
    const len = buf.readUInt32BE(p);
    const type = buf.toString('ascii', p + 4, p + 8);
    const data = buf.slice(p + 8, p + 8 + len);
    if (type === 'IHDR') {
      w = data.readUInt32BE(0); h = data.readUInt32BE(4);
      bitDepth = data[8]; colorType = data[9]; interlace = data[12];
    } else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') break;
    p += 12 + len;
  }
  const ch = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[colorType] || 0;
  if (!ch || bitDepth !== 8 || interlace) throw new Error('unsupported PNG: ct=' + colorType + ' bd=' + bitDepth);
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const stride = w * ch, out = Buffer.alloc(stride * h);
  let prev = Buffer.alloc(stride);
  for (let y = 0; y < h; y++) {
    const ft = raw[y * (stride + 1)], cur = Buffer.alloc(stride);
    for (let x = 0; x < stride; x++) {
      const a = x >= ch ? cur[x - ch] : 0, b = prev[x], c = x >= ch ? prev[x - ch] : 0;
      const v = raw[y * (stride + 1) + 1 + x];
      let val;
      if (ft === 0) val = v;
      else if (ft === 1) val = v + a;
      else if (ft === 2) val = v + b;
      else if (ft === 3) val = v + ((a + b) >> 1);
      else {
        const pa = Math.abs(b - c), pb = Math.abs(a - c), pc = Math.abs(a + b - 2 * c);
        val = v + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c);
      }
      cur[x] = val & 255;
    }
    cur.copy(out, y * stride);
    prev = cur;
  }
  return { w, h, ch, data: out };
}

/* ---------- PNG 编码（RGBA） ---------- */
const CRC_T = (() => {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c; }
  return t;
})();
function crc32(buf) { let c = -1; for (let i = 0; i < buf.length; i++) c = CRC_T[(c ^ buf[i]) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; }
function pngChunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function encodePNG(w, h, rgba) {
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) { raw[y * (w * 4 + 1)] = 0; rgba.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4); }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr), pngChunk('IDAT', zlib.deflateSync(raw, { level: 9 })), pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

/* ---------- PLY 读取（binary_little_endian / ascii） ---------- */
const PLY_SIZE = {
  char: 1, uchar: 1, int8: 1, uint8: 1,
  short: 2, ushort: 2, int16: 2, uint16: 2,
  int: 4, uint: 4, int32: 4, uint32: 4, float: 4, float32: 4,
  double: 8, float64: 8,
};
function readPLY(file) {
  const buf = fs.readFileSync(file);
  // 找 end_header
  let hl = -1;
  for (let i = 0; i < Math.min(buf.length, 65536) - 12; i++) {
    if (buf.toString('ascii', i, i + 10) === 'end_header') { hl = i; break; }
  }
  if (hl < 0) throw new Error('PLY 头部未找到 end_header');
  const header = buf.toString('ascii', 0, hl).split(/\r?\n/);
  const dataStart = buf.toString('ascii', hl, hl + 12).indexOf('\n') + hl + 1;

  let fmt = 'ascii', elem = null, vCount = 0, stride = 0, off = {};
  const elements = [];
  for (const line of header) {
    const t = line.trim().split(/\s+/);
    if (t[0] === 'format') fmt = t[1];
    else if (t[0] === 'element') { elem = { name: t[1], count: +t[2], props: [], stride: 0 }; elements.push(elem); }
    else if (t[0] === 'property' && elem) {
      if (t[1] === 'list') { elem.hasList = true; continue; } // 面索引等变长列表，本工具不需要
      const sz = PLY_SIZE[t[1]];
      if (sz === undefined) throw new Error('未知属性类型 ' + t[1]);
      elem.props.push({ type: t[1], name: t[2], size: sz, offset: elem.stride });
      elem.stride += sz;
    }
  }
  const ve = elements.find(e => e.name === 'vertex');
  if (!ve) throw new Error('PLY 没有 vertex 元素');
  if (ve.hasList) throw new Error('vertex 元素含 list 属性，暂不支持');
  vCount = ve.count;
  for (const p of ve.props) off[p.name] = { offset: p.offset, type: p.type };
  for (const k of ['x', 'y', 'z']) if (!off[k]) throw new Error('PLY 缺少坐标属性 ' + k);
  const hasCol = !!(off.red && off.green && off.blue);

  const pos = new Float32Array(vCount * 3);
  const col = hasCol ? new Uint8Array(vCount * 3) : null;

  if (fmt === 'ascii') {
    const lines = buf.toString('ascii', dataStart).split(/\r?\n/);
    for (let i = 0; i < vCount; i++) {
      const v = lines[i].trim().split(/\s+/);
      const gi = (n) => +v[ve.props.findIndex(p => p.name === n)];
      pos[i * 3] = gi('x'); pos[i * 3 + 1] = gi('y'); pos[i * 3 + 2] = gi('z');
      if (hasCol) {
        const rf = off.red.type === 'float' || off.red.type === 'double';
        col[i * 3] = rf ? gi('red') * 255 : gi('red');
        col[i * 3 + 1] = rf ? gi('green') * 255 : gi('green');
        col[i * 3 + 2] = rf ? gi('blue') * 255 : gi('blue');
      }
    }
  } else if (fmt === 'binary_little_endian') {
    const need = vCount * ve.stride;
    if (dataStart + need > buf.length) throw new Error('PLY 数据不足');
    const dv = new DataView(buf.buffer, buf.byteOffset + dataStart, need);
    const rd = (name, base) => {
      const o = off[name], a = base + o.offset;
      switch (o.type) {
        case 'float': case 'float32': return dv.getFloat32(a, true);
        case 'double': case 'float64': return dv.getFloat64(a, true);
        case 'uchar': case 'uint8': return dv.getUint8(a);
        case 'char': case 'int8': return dv.getInt8(a);
        case 'short': case 'int16': return dv.getInt16(a, true);
        case 'ushort': case 'uint16': return dv.getUint16(a, true);
        case 'int': case 'int32': return dv.getInt32(a, true);
        case 'uint': case 'uint32': return dv.getUint32(a, true);
        default: return 0;
      }
    };
    const colIsFloat = hasCol && (off.red.type === 'float' || off.red.type === 'double');
    for (let i = 0; i < vCount; i++) {
      const b = i * ve.stride;
      pos[i * 3] = rd('x', b); pos[i * 3 + 1] = rd('y', b); pos[i * 3 + 2] = rd('z', b);
      if (hasCol) {
        const r = rd('red', b), g = rd('green', b), bl = rd('blue', b);
        col[i * 3] = colIsFloat ? r * 255 : r;
        col[i * 3 + 1] = colIsFloat ? g * 255 : g;
        col[i * 3 + 2] = colIsFloat ? bl * 255 : bl;
      }
    }
  } else throw new Error('暂不支持的 PLY 格式 ' + fmt);

  return { pos, col, n: vCount, hasCol, fmt, stride: ve.stride, elements: elements.map(e => e.name + ':' + e.count) };
}

/* ---------- GLB 解析 ---------- */
function parseGLB(file) {
  const b = fs.readFileSync(file);
  if (b.readUInt32LE(0) !== 0x46546c67) throw new Error('不是 GLB 文件: ' + file);
  let p = 12, json = null, bin = null;
  while (p + 8 <= b.length) {
    const len = b.readUInt32LE(p), type = b.readUInt32LE(p + 4), data = b.slice(p + 8, p + 8 + len);
    if (type === 0x4e4f534a) json = JSON.parse(data.toString('utf8'));
    else if (type === 0x004e4942) bin = data;
    p += 8 + len + ((4 - (len % 4)) % 4);
  }
  return { json, bin };
}
function readAccessor(gltf, i) {
  const { json, bin } = gltf;
  const a = json.accessors[i], bv = json.bufferViews[a.bufferView];
  const numComp = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[a.type];
  const o = (bv.byteOffset || 0) + (a.byteOffset || 0);
  const n = a.count * numComp;
  let arr;
  if (a.componentType === 5126) arr = new Float32Array(n);
  else if (a.componentType === 5125) arr = new Uint32Array(n);
  else if (a.componentType === 5123) arr = new Uint16Array(n);
  else if (a.componentType === 5121) arr = new Uint8Array(n);
  else throw new Error('unsupported componentType ' + a.componentType);
  const tmp = Buffer.from(bin.buffer, bin.byteOffset + o, n * arr.BYTES_PER_ELEMENT);
  new Uint8Array(arr.buffer, 0, tmp.length).set(Buffer.from(tmp));
  return { arr, count: a.count, numComp };
}
function getBaseColorTexture(gltf) {
  const { json, bin } = gltf;
  const mat = (json.materials || [])[0];
  if (!mat || !mat.pbrMetallicRoughness || !mat.pbrMetallicRoughness.baseColorTexture) return null;
  const tex = json.textures[mat.pbrMetallicRoughness.baseColorTexture.index];
  if (!tex || tex.source === undefined) return null;
  const img = json.images[tex.source];
  if (!img || img.bufferView === undefined) return null;
  const bv = json.bufferViews[img.bufferView];
  return decodePNG(bin.slice(bv.byteOffset || 0, (bv.byteOffset || 0) + bv.byteLength));
}
function concatF32(a, b) {
  const out = new Float32Array(a.arr.length + b.arr.length);
  out.set(a.arr, 0); out.set(b.arr, a.arr.length);
  return { arr: out, count: a.count + b.count, numComp: a.numComp };
}
function concatIdx(a, b) {
  const base = a.count, out = new Uint32Array(a.count + b.count), o = a.arr.length;
  out.set(a.arr, 0);
  for (let i = 0; i < b.count; i++) out[o + i] = b.arr[i] + base;
  return { arr: out, count: out.length, numComp: 1 };
}
function sampleSurface(gltf, N, seed) {
  const { json } = gltf;
  let pos = null, nor = null, uv = null, idx = null;
  for (const m of json.meshes || []) for (const pr of m.primitives) {
    if (pr.attributes.POSITION === undefined) continue;
    const p = readAccessor(gltf, pr.attributes.POSITION);
    pos = pos ? concatF32(pos, p) : p;
    if (pr.attributes.NORMAL !== undefined) { const n = readAccessor(gltf, pr.attributes.NORMAL); nor = nor ? concatF32(nor, n) : n; }
    if (pr.attributes.TEXCOORD_0 !== undefined) { const u = readAccessor(gltf, pr.attributes.TEXCOORD_0); uv = uv ? concatF32(uv, u) : u; }
    if (pr.indices !== undefined) { const ix = readAccessor(gltf, pr.indices); idx = idx ? concatIdx(idx, ix) : ix; }
  }
  if (!pos) throw new Error('没有 POSITION 属性');
  const vCount = pos.count, tri = idx ? idx.count / 3 : Math.floor(vCount / 3);
  const P = pos.arr, NR = nor ? nor.arr : null, UV = uv ? uv.arr : null, IA = idx ? idx.arr : null;
  const cum = new Float64Array(tri + 1);
  for (let t = 0; t < tri; t++) {
    const i0 = IA ? IA[t * 3] : t * 3, i1 = IA ? IA[t * 3 + 1] : t * 3 + 1, i2 = IA ? IA[t * 3 + 2] : t * 3 + 2;
    const ax = P[i0 * 3], ay = P[i0 * 3 + 1], az = P[i0 * 3 + 2];
    const bx = P[i1 * 3] - ax, by = P[i1 * 3 + 1] - ay, bz = P[i1 * 3 + 2] - az;
    const cx = P[i2 * 3] - ax, cy = P[i2 * 3 + 1] - ay, cz = P[i2 * 3 + 2] - az;
    const ex = by * cz - bz * cy, ey = bz * cx - bx * cz, ez = bx * cy - by * cx;
    cum[t + 1] = cum[t] + 0.5 * Math.sqrt(ex * ex + ey * ey + ez * ez);
  }
  const total = cum[tri] || 1;
  let s = seed >>> 0;
  const rnd = () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const outP = new Float32Array(N * 3), outN = new Float32Array(N * 3), outU = new Float32Array(N * 2);
  for (let i = 0; i < N; i++) {
    const target = rnd() * total;
    let lo = 0, hi = tri - 1;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (cum[mid + 1] < target) lo = mid + 1; else hi = mid; }
    const t = lo;
    let u = rnd(), v = rnd();
    if (u + v > 1) { u = 1 - u; v = 1 - v; }
    const w = 1 - u - v;
    const i0 = IA ? IA[t * 3] : t * 3, i1 = IA ? IA[t * 3 + 1] : t * 3 + 1, i2 = IA ? IA[t * 3 + 2] : t * 3 + 2;
    for (let k = 0; k < 3; k++) {
      outP[i * 3 + k] = P[i0 * 3 + k] * w + P[i1 * 3 + k] * u + P[i2 * 3 + k] * v;
      if (NR) outN[i * 3 + k] = NR[i0 * 3 + k] * w + NR[i1 * 3 + k] * u + NR[i2 * 3 + k] * v;
    }
    if (UV) {
      outU[i * 2] = UV[i0 * 2] * w + UV[i1 * 2] * u + UV[i2 * 2] * v;
      outU[i * 2 + 1] = UV[i0 * 2 + 1] * w + UV[i1 * 2 + 1] * u + UV[i2 * 2 + 1] * v;
    }
  }
  return { pos: outP, nor: outN, uv: outU, verts: vCount, tris: tri };
}

/* ---------- 归一化 / 抽样 / 着色 / 预览 ---------- */
function normalize(pos) {
  const n = pos.length / 3;
  let cx = 0, cy = 0, cz = 0;
  for (let i = 0; i < n; i++) { cx += pos[i * 3]; cy += pos[i * 3 + 1]; cz += pos[i * 3 + 2]; }
  cx /= n; cy /= n; cz /= n;
  let r = 0;
  for (let i = 0; i < n; i++) {
    const dx = pos[i * 3] - cx, dy = pos[i * 3 + 1] - cy, dz = pos[i * 3 + 2] - cz;
    const d = dx * dx + dy * dy + dz * dz; if (d > r) r = d;
  }
  r = Math.sqrt(r) || 1;
  const k = 3 / r, out = new Float32Array(pos.length);
  for (let i = 0; i < n; i++) {
    out[i * 3] = (pos[i * 3] - cx) * k;
    out[i * 3 + 1] = (pos[i * 3 + 1] - cy) * k;
    out[i * 3 + 2] = (pos[i * 3 + 2] - cz) * k;
  }
  return out;
}
function subsample(src, N, seed) {
  const n = src.n;
  let s = seed >>> 0;
  const rnd = () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const idx = new Int32Array(n);
  for (let i = 0; i < n; i++) idx[i] = i;
  for (let i = 0; i < Math.min(N, n - 1); i++) {
    const j = i + ((rnd() * (n - i)) | 0);
    const t = idx[i]; idx[i] = idx[j]; idx[j] = t;
  }
  const pos = new Float32Array(N * 3), col = new Uint8Array(N * 3);
  for (let i = 0; i < N; i++) {
    const a = idx[i % n] * 3, b = i * 3;
    pos[b] = src.pos[a]; pos[b + 1] = src.pos[a + 1]; pos[b + 2] = src.pos[a + 2];
    if (src.col) { col[b] = src.col[a]; col[b + 1] = src.col[a + 1]; col[b + 2] = src.col[a + 2]; }
    else { col[b] = 190; col[b + 1] = 196; col[b + 2] = 205; }
  }
  return { pos, col };
}
function shade(s, tex, base) {
  const N = s.pos.length / 3, col = new Uint8Array(N * 3);
  const lx = 0.42, ly = 0.78, lz = 0.47, il = 1 / Math.hypot(lx, ly, lz);
  for (let i = 0; i < N; i++) {
    let r = base[0], g = base[1], b = base[2];
    if (tex) {
      const u = s.uv[i * 2], v = s.uv[i * 2 + 1];
      let px = ((u * tex.w) | 0) % tex.w; if (px < 0) px += tex.w;
      let py = (((1 - v) * tex.h) | 0) % tex.h; if (py < 0) py += tex.h;
      const o = (py * tex.w + px) * tex.ch;
      r = tex.data[o] / 255; g = tex.data[o + (tex.ch > 2 ? 1 : 0)] / 255; b = tex.data[o + (tex.ch > 2 ? 2 : 0)] / 255;
      if (tex.ch <= 2) { g = r; b = r; }
      r *= base[0]; g *= base[1]; b *= base[2];
    }
    let d = 0;
    if (s.nor) {
      const nx = s.nor[i * 3], ny = s.nor[i * 3 + 1], nz = s.nor[i * 3 + 2];
      const l = 1 / (Math.hypot(nx, ny, nz) || 1);
      d = Math.abs((nx * lx + ny * ly + nz * lz) * l * il);
    }
    const sh = 0.42 + 0.72 * d;
    col[i * 3] = Math.min(255, Math.round(255 * Math.pow(Math.min(1, r * sh), 0.85)));
    col[i * 3 + 1] = Math.min(255, Math.round(255 * Math.pow(Math.min(1, g * sh), 0.85)));
    col[i * 3 + 2] = Math.min(255, Math.round(255 * Math.pow(Math.min(1, b * sh), 0.85)));
  }
  return col;
}
function preview(pos, col, w, h, file) {
  const rgba = Buffer.alloc(w * h * 4);
  for (let i = 0; i < w * h; i++) { rgba[i * 4] = 16; rgba[i * 4 + 1] = 18; rgba[i * 4 + 2] = 21; rgba[i * 4 + 3] = 255; }
  const zb = new Float32Array(w * h).fill(Infinity);
  const N = pos.length / 3;
  const ca = Math.cos(0.42), sa = Math.sin(0.42), cb = Math.cos(-0.35), sb = Math.sin(-0.35);
  const sc = (h * 0.44) / 3;
  for (let i = 0; i < N; i++) {
    const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
    const x2 = x * ca - z * sa, z2 = x * sa + z * ca;
    const y2 = y * cb - z2 * sb, z3 = y * sb + z2 * cb;
    const px = Math.round(w / 2 + x2 * sc), py = Math.round(h / 2 - y2 * sc);
    if (px < 0 || py < 0 || px >= w || py >= h) continue;
    const o = py * w + px;
    if (z3 < zb[o]) {
      zb[o] = z3;
      rgba[o * 4] = col[i * 3]; rgba[o * 4 + 1] = col[i * 3 + 1]; rgba[o * 4 + 2] = col[i * 3 + 2];
    }
  }
  const out = Buffer.from(rgba);
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const o = (y * w + x) * 4;
    if (zb[y * w + x] === Infinity) {
      let best = -1, bo = -1;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const q = ((y + dy) * w + x + dx) * 4;
        const lum = rgba[q] + rgba[q + 1] + rgba[q + 2];
        if (zb[(y + dy) * w + x + dx] !== Infinity && lum > best) { best = lum; bo = q; }
      }
      if (bo >= 0) { out[o] = rgba[bo]; out[o + 1] = rgba[bo + 1]; out[o + 2] = rgba[bo + 2]; }
    }
  }
  fs.writeFileSync(file, encodePNG(w, h, out));
}
// 统计特征（用于无法看图时判断模型外观）
function stats(pos, col) {
  const n = pos.length / 3;
  const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) {
    const v = pos[i * 3 + k]; if (v < mn[k]) mn[k] = v; if (v > mx[k]) mx[k] = v;
  }
  let r = 0, g = 0, b = 0;
  const bins = new Array(8).fill(0);
  for (let i = 0; i < n; i++) {
    const R = col[i * 3], G = col[i * 3 + 1], B = col[i * 3 + 2];
    r += R; g += G; b += B;
    const mx2 = Math.max(R, G, B), mn2 = Math.min(R, G, B);
    let h = 0;
    if (mx2 !== mn2) {
      if (mx2 === R) h = ((G - B) / (mx2 - mn2) + 6) % 6;
      else if (mx2 === G) h = (B - R) / (mx2 - mn2) + 2;
      else h = (R - G) / (mx2 - mn2) + 4;
    }
    bins[Math.min(7, Math.floor(h / 6 * 8))]++;
  }
  const hueNames = ['红', '橙', '黄', '黄绿', '绿', '青', '蓝', '紫/品红'];
  const top = bins.map((c, i) => [hueNames[i], c / n]).sort((a, b) => b[1] - a[1]).slice(0, 3);
  return {
    尺寸: [0, 1, 2].map(k => +(mx[k] - mn[k]).toFixed(2)),
    宽高比: +((mx[0] - mn[0]) / (mx[1] - mn[1] || 1)).toFixed(2),
    平均色: `rgb(${(r / n) | 0}, ${(g / n) | 0}, ${(b / n) | 0})`,
    主色相: top.map(([nm, p]) => nm + ' ' + (p * 100).toFixed(0) + '%').join(' / '),
  };
}

/* ---------- 主流程 ---------- */
const files = process.argv.slice(2);
if (!files.length) { console.error('用法: node bake-model.js <模型1> [模型2 ...]'); process.exit(1); }
const N = 48000, SCALE = 10000;
const outDir = __dirname;
const out = {};
files.forEach((f, k) => {
  const ext = path.extname(f).toLowerCase();
  console.log('── ' + path.basename(f));
  let pos, col;
  if (ext === '.ply') {
    const p = readPLY(f);
    console.log('  PLY ' + p.fmt + ' · 元素 ' + p.elements.join(', ') + ' · 顶点色 ' + (p.hasCol ? '有' : '无'));
    const ss = subsample(p, N, 1000 + k * 37);
    pos = ss.pos; col = ss.col;
  } else if (ext === '.glb') {
    const gltf = parseGLB(f);
    const tex = getBaseColorTexture(gltf);
    console.log('  GLB 贴图 ' + (tex ? tex.w + 'x' + tex.h + ' ch=' + tex.ch : '无'));
    const mat = (gltf.json.materials || [])[0];
    const base = (mat && mat.pbrMetallicRoughness && mat.pbrMetallicRoughness.baseColorFactor) || [1, 1, 1, 1];
    const s = sampleSurface(gltf, N, 1000 + k * 37);
    console.log('  顶点 ' + s.verts + ' / 三角面 ' + s.tris + ' → 采样 ' + N + ' 点');
    const np = normalize(s.pos);
    pos = np; col = shade({ ...s, pos: np }, tex, base);
  } else throw new Error('不支持的扩展名 ' + ext);

  if (ext === '.ply') pos = normalize(pos);
  const st = stats(pos, col);
  console.log('  尺寸[X,Y,Z]=' + JSON.stringify(st.尺寸) + ' 宽高比=' + st.宽高比);
  console.log('  平均色=' + st.平均色 + '  主色相=' + st.主色相);

  preview(pos, col, 420, 420, path.join(outDir, '_preview_' + k + '.png'));

  const q = new Int16Array(N * 3);
  for (let i = 0; i < N * 3; i++) q[i] = Math.max(-32767, Math.min(32767, Math.round(pos[i] * SCALE)));
  out[path.basename(f).replace(/\.(glb|ply)$/i, '')] = {
    n: N, scale: SCALE,
    pos: Buffer.from(q.buffer).toString('base64'),
    col: Buffer.from(col.buffer).toString('base64'),
  };
});
const js = '/* 由 bake-model.js 自动生成：GLB / PLY → 粒子点云数据 */\n' +
  'window.GLB_PARTICLE_MODELS = ' + JSON.stringify(out) + ';\n';
fs.writeFileSync(path.join(outDir, 'model-data.js'), js);
console.log('已写出 model-data.js (' + (js.length / 1048576).toFixed(2) + ' MB) + _preview_*.png');
