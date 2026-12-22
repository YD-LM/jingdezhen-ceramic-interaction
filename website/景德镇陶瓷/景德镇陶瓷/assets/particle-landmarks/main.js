import * as THREE from './vendor/three.module.js';

/* ---------- 全局错误浮层：任何异常都显示可读原因，避免“默默加载不出” ---------- */
function showFatal(msg) {
  const el = document.getElementById('fatal');
  if (el) {
    el.style.display = 'flex';
    const p = document.getElementById('fatalMsg');
    if (p) p.textContent = msg;
  }
  const ldr = document.getElementById('loader');
  if (ldr) ldr.style.display = 'none';
}
window.addEventListener('error', (e) => {
  showFatal('运行出错：' + (e.message || e.error || '未知错误'));
});
window.addEventListener('unhandledrejection', (e) => {
  const r = e.reason;
  showFatal('加载/运行失败：' + (r && r.message ? r.message : r));
});

/* ---------- 协议检查：必须通过 http(s) 访问 ---------- */
/* 直接双击以 file:// 打开时，ES module 会被浏览器拦截、fetch 本地 PLY
   也会失败，页面会卡在加载层。此处给出明确指引而不是悄无声息地卡住。 */
if (location.protocol === 'file:') {
  const ldr = document.getElementById('loader');
  const sub = document.getElementById('loaderSub');
  if (ldr) ldr.style.opacity = '1';
  if (sub) {
    sub.style.whiteSpace = 'pre-line';
    sub.innerHTML = '检测到以 file:// 直接打开，点云无法加载。\n\n请改用本地服务器访问：\n  1) 在该文件夹运行  python -m http.server 8000\n  2) 浏览器打开  http://localhost:8000\n（不要直接双击 index.html）';
  }
  throw new Error('请通过 http://localhost:8000 访问，不要直接双击文件');
}

/* ============================================================
   景德镇 · 窑火与尘埃
   九处地标 / 馆藏的自然粒子流动游览
   - 原生 HTML/CSS/JS + Three.js（本地引入，无外部依赖）
   - 自写二进制 PLY 解析（float xyz + uchar rgb, little-endian，
     兼容含法向 n(x,y,z) 的文件；法向不参与渲染）
   - GPU 点云着色器：错峰聚合 + 自然漂浮
   - 滚动驱动叙事，地标逐个重生；相邻场景在色系上接近，
     使消散→聚拢的粒子变换自然衔接。
   - 归一化后默认「立起来」：最长轴旋到竖直 Y（最初版逻辑）；
     标记 noRotate 的模型（颜色釉 / 陶阳新村 / 名坊园）保留
     PLY 原始粒子朝向，不做旋转。
   ============================================================ */

/* 地标游览顺序（按景德镇的一条叙事动线，新件追加于后）：
     陶溪川 → 中国陶瓷博物馆·颜色釉 → 陶阳新村 → 名坊园
     → 陶阳里昌南阁 → 中国陶瓷博物馆·佛像
     → 中国陶瓷博物馆 → 御窑博物馆 → 陶阳里 */
const MODELS = [
  {
    file: 'assets/sm/woodcarving.ply', name: '陶溪川', sub: '老厂新生',
    poem: '红砖老厂里，新火又点燃。\n夜市的灯，照见千年窑都的另一面。',
    maxPoints: 90000, cam: { dist: 6.2, height: 0.30, rot: 0.060 }, align: 'left'
  },
  {
    file: 'assets/sm/color_glaze.ply', name: '中国陶瓷博物馆·颜色釉', sub: '一色千秋',
    poem: '不绘一图，单色亦成山河。\n千度窑火，把一抹釉色淬成永恒。',
    maxPoints: 90000, cam: { dist: 6.3, height: 0.25, rot: 0.055 }, align: 'right', noRotate: true
  },
  {
    file: 'assets/sm/plate_beige.ply', name: '陶阳新村', sub: '里弄烟火',
    poem: '老里弄的烟火，混着瓷土的清香。\n一户户人家，把日子烧成了青花。',
    maxPoints: 90000, cam: { dist: 6.5, height: 0.30, rot: 0.050 }, align: 'left', noRotate: true
  },
  {
    file: 'assets/sm/yingqing_plate.ply', name: '名坊园', sub: '名坊荟萃',
    poem: '名坊聚于一园，匠手各擅其长。\n火与土的交锋，在此静默成器。',
    maxPoints: 90000, cam: { dist: 6.5, height: 0.30, rot: 0.050 }, align: 'right', noRotate: true
  },
  {
    file: 'assets/sm/vase_bluewhite.ply', name: '陶阳里昌南阁', sub: '昌南揽胜',
    poem: '陶阳里深处的阁，望尽千年窑火。\n一城青白，都收进这飞檐的影子。',
    maxPoints: 90000, cam: { dist: 6.0, height: 0.25, rot: 0.070 }, align: 'left'
  },
  {
    file: 'assets/sm/buddha.ply', name: '中国陶瓷博物馆·佛像', sub: '万事皆空',
    poem: '低眉不语，万事皆作尘埃。\n当粒子散尽，剩下的，是亘古的安宁。',
    maxPoints: 90000, cam: { dist: 6.3, height: 0.20, rot: 0.045 }, align: 'right'
  },
  {
    file: 'assets/sm/white_plate.ply', name: '中国陶瓷博物馆', sub: '馆藏千年',
    poem: '一馆沉静，收尽千年窑火。\n瓷片与记忆，在此安然对望。',
    maxPoints: 260000, cam: { dist: 6.4, height: 0.30, rot: 0.050 }, align: 'left', noRotate: true, vivid: true
  },
  {
    file: 'assets/sm/brown_jar.ply', name: '御窑博物馆', sub: '官窑遗韵',
    poem: '御窑旧址，土与火曾在此称臣。\n残瓷断壁间，仍见当年的郑重。',
    maxPoints: 260000, cam: { dist: 6.0, height: 0.30, rot: 0.060 }, align: 'right', noRotate: true, vivid: true
  },
  {
    file: 'assets/sm/pottery_fig.ply', name: '陶阳里', sub: '老城新生',
    poem: '陶阳里的巷，弯弯绕绕。\n一砖一瓦，都是窑都的旧梦新声。',
    maxPoints: 260000, cam: { dist: 6.2, height: 0.25, rot: 0.055 }, align: 'left', noRotate: true, vivid: true
  }
];

/* ---------- 基础场景 ---------- */
const canvas = document.getElementById('scene');
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
} catch (e) {
  showFatal('你的浏览器/环境未启用 WebGL，无法渲染点云。请更换支持 WebGL 的浏览器。');
  throw e;
}
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 100);
camera.position.set(0, 0.4, 6.2);
camera.lookAt(0, 0, 0);

const world = new THREE.Group();
scene.add(world);

const clock = new THREE.Clock();

/* ---------- 背景尘埃（增加空间纵深） ---------- */
(function buildDust() {
  const N = 1600;
  const pos = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) {
    const r = 12 + Math.random() * 14;
    const t = Math.random() * Math.PI * 2;
    const p = Math.acos(2 * Math.random() - 1);
    pos[i * 3] = r * Math.sin(p) * Math.cos(t);
    pos[i * 3 + 1] = r * Math.cos(p);
    pos[i * 3 + 2] = r * Math.sin(p) * Math.sin(t);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const m = new THREE.PointsMaterial({
    size: 0.05, color: 0xb9c7d2, transparent: true, opacity: 0.45,
    sizeAttenuation: true, depthWrite: false, blending: THREE.NormalBlending
  });
  const dust = new THREE.Points(g, m);
  scene.add(dust);
  dust.userData.spin = 0.02;
  window.__dust = dust;
})();

/* ---------- 着色器 ---------- */
const VERT = `
  attribute vec3 aColor;
  attribute vec3 aScatter;
  attribute float aSeed;
  uniform float uTime;
  uniform float uProgress;
  uniform float uSize;
  uniform float uPixelRatio;
  uniform float uDrift;
  varying vec3 vColor;
  varying float vAlpha;

  void main(){
    vColor = aColor;
    // 错峰聚合：每颗粒子在不同进度阈值处就位，形成流动汇聚
    float p = clamp((uProgress - aSeed * 0.45) / 0.55, 0.0, 1.0);
    p = p * p * (3.0 - 2.0 * p);

    vec3 target = position;
    // 自然漂浮：聚合后的细微游走
    float t = uTime * 0.001 + aSeed * 6.2831;
    vec3 drift = vec3(
      sin(t * 0.7 + target.y * 1.4),
      cos(t * 0.6 + target.x * 1.4),
      sin(t * 0.5 + target.z * 1.4)
    ) * uDrift;

    vec3 pos = mix(aScatter, target + drift, p);
    vec4 mv = modelViewMatrix * vec4(pos, 1.0);
    gl_Position = projectionMatrix * mv;

    float sz = uSize * uPixelRatio * (1.0 / -mv.z);
    gl_PointSize = clamp(sz, 1.0, 14.0);
    vAlpha = p;
  }
`;

const FRAG = `
  precision mediump float;
  varying vec3 vColor;
  varying float vAlpha;
  uniform float uSat;     // 饱和度系数（>1 更鲜亮）
  uniform float uBright;  // 亮度系数（>1 更明亮）
  void main(){
    vec2 uv = gl_PointCoord - 0.5;
    float d = length(uv);
    if (d > 0.5) discard;
    float soft = smoothstep(0.5, 0.12, d);
    // 鲜亮处理：先提饱和度，再提亮度
    float l = dot(vColor, vec3(0.299, 0.587, 0.114));
    vec3 c = mix(vec3(l), vColor, uSat);
    c = clamp(c * uBright, 0.0, 1.0);
    gl_FragColor = vec4(c, soft * vAlpha);
  }
`;

/* ---------- 二进制 PLY 解析（little-endian） ---------- */
function parseHeader(buf) {
  const bytes = new Uint8Array(buf);
  const marker = new TextEncoder().encode('end_header');
  let idx = -1;
  for (let i = 0; i < bytes.length - marker.length; i++) {
    let ok = true;
    for (let j = 0; j < marker.length; j++) { if (bytes[i + j] !== marker[j]) { ok = false; break; } }
    if (ok) { idx = i; break; }
  }
  if (idx < 0) throw new Error('PLY 头未找到 end_header');
  let dataStart = idx + marker.length;
  while (dataStart < bytes.length && (bytes[dataStart] === 0x0a || bytes[dataStart] === 0x0d)) dataStart++;

  const headerText = new TextDecoder().decode(bytes.subarray(0, idx));
  const lines = headerText.split(/\r?\n/);
  let vertexCount = 0;
  const props = [];
  const sizeOf = { float: 4, uchar: 1, uint8: 1, int: 4, uint: 4, double: 8, short: 2, ushort: 2 };
  let inVertex = false;
  for (const line of lines) {
    const parts = line.trim().split(/\s+/);
    if (parts[0] === 'element') {
      // 仅在 vertex 元素内收集属性；遇到 face 等其他元素立即停止
      inVertex = (parts[1] === 'vertex');
      if (inVertex) vertexCount = parseInt(parts[2], 10);
    } else if (parts[0] === 'property' && inVertex) {
      const type = parts[1];
      const name = parts[2];
      props.push({ type, name, size: sizeOf[type] || 4 });
    }
  }
  let stride = 0;
  const off = {};
  for (const p of props) { off[p.name] = stride; stride += p.size; }
  return { vertexCount, off, stride, dataStart };
}

async function loadPLY(url, maxPoints, noRotate) {
  const res = await fetch(url);
  if (!res.ok) throw new Error('无法加载 ' + url);
  const buf = await res.arrayBuffer();
  const h = parseHeader(buf);
  const dv = new DataView(buf);

  const step = Math.max(1, Math.floor(h.vertexCount / maxPoints));
  const outCount = Math.ceil(h.vertexCount / step);

  const positions = new Float32Array(outCount * 3);
  const colors = new Float32Array(outCount * 3);
  let n = 0;
  for (let i = 0; i < h.vertexCount; i += step) {
    const base = h.dataStart + i * h.stride;
    positions[n * 3] = dv.getFloat32(base + h.off.x, true);
    positions[n * 3 + 1] = dv.getFloat32(base + h.off.y, true);
    positions[n * 3 + 2] = dv.getFloat32(base + h.off.z, true);
    colors[n * 3] = dv.getUint8(base + h.off.red) / 255;
    colors[n * 3 + 1] = dv.getUint8(base + h.off.green) / 255;
    colors[n * 3 + 2] = dv.getUint8(base + h.off.blue) / 255;
    n++;
  }

  // 归一化：居中 + 缩放到约 3.2 单位（统一尺度，便于镜头取景）
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (let i = 0; i < n; i++) {
    const x = positions[i * 3], y = positions[i * 3 + 1], z = positions[i * 3 + 2];
    if (x < minX) minX = x; if (x > maxX) maxX = x;
    if (y < minY) minY = y; if (y > maxY) maxY = y;
    if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
  }
  const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2, cz = (minZ + maxZ) / 2;
  const extX = maxX - minX, extY = maxY - minY, extZ = maxZ - minZ;

  // 默认「立起来」：最长轴旋到竖直方向 Y（已竖直的不旋转）。
  // 标记 noRotate 的模型（颜色釉 / 陶阳新村 / 名坊园）保留 PLY 原始粒子朝向。
  let standAxis = 'n';
  if (!noRotate) {
    if (extY >= extX && extY >= extZ) standAxis = 'y';       // 已竖直
    else if (extZ >= extX) standAxis = 'z';                  // 绕 X 轴 +90°：Z → Y
    else standAxis = 'x';                                    // 绕 Z 轴 +90°：X → Y
  }

  const maxAxis = Math.max(extX, extY, extZ) || 1;
  const scale = 3.2 / maxAxis;
  for (let i = 0; i < n; i++) {
    const x = positions[i * 3] - cx;
    const y = positions[i * 3 + 1] - cy;
    const z = positions[i * 3 + 2] - cz;
    let rx = x, ry = y, rz = z;
    if (standAxis === 'z') {        // 绕 X 轴 +90°：Z → Y
      rx = x; ry = -z; rz = y;
    } else if (standAxis === 'x') { // 绕 Z 轴 +90°：X → Y
      rx = -y; ry = x; rz = z;
    }
    positions[i * 3] = rx * scale;
    positions[i * 3 + 1] = ry * scale;
    positions[i * 3 + 2] = rz * scale;
  }

  return { positions, colors, count: n };
}

/* ---------- 构建点云模型 ---------- */
async function buildModel(m) {
  const { positions, colors, count } = await loadPLY(m.file, m.maxPoints, !!m.noRotate);

  const scatter = new Float32Array(count * 3);
  const seed = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const r = 5 + Math.random() * 4;
    const th = Math.random() * Math.PI * 2;
    const ph = Math.acos(2 * Math.random() - 1);
    scatter[i * 3] = r * Math.sin(ph) * Math.cos(th);
    scatter[i * 3 + 1] = r * Math.cos(ph);
    scatter[i * 3 + 2] = r * Math.sin(ph) * Math.sin(th);
    seed[i] = Math.random();
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  g.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
  g.setAttribute('aScatter', new THREE.BufferAttribute(scatter, 3));
  g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));

  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uProgress: { value: 0 },
      uSize: { value: 8.0 },
      uPixelRatio: { value: renderer.getPixelRatio() },
      uDrift: { value: 0.045 },
      uSat: { value: m.vivid ? 1.42 : 1.0 },
      uBright: { value: m.vivid ? 1.14 : 1.0 }
    },
    vertexShader: VERT,
    fragmentShader: FRAG,
    transparent: true,
    depthWrite: false,
    depthTest: false,
    blending: THREE.NormalBlending
  });

  const pts = new THREE.Points(g, mat);
  pts._prog = 0;
  return pts;
}

/* ---------- DOM：章节 / 导航点 ---------- */
const chaptersEl = document.getElementById('chapters');
const dotsEl = document.getElementById('dots');
const sectionRefs = [];
const dotRefs = [];

MODELS.forEach((m, i) => {
  const sec = document.createElement('section');
  sec.className = 'chapter ' + m.align;
  sec.dataset.index = i;
  sec.innerHTML = `
    <div class="chapter-card">
      <div class="chapter-index">${String(i + 1).padStart(2, '0')} / ${String(MODELS.length).padStart(2, '0')}</div>
      <h2 class="chapter-name">${m.name}</h2>
      <div class="chapter-sub">${m.sub}</div>
      <div class="chapter-rule"></div>
      <p class="chapter-poem">${m.poem}</p>
    </div>`;
  chaptersEl.appendChild(sec);
  sectionRefs.push(sec);

  const btn = document.createElement('button');
  btn.className = 'dot';
  btn.innerHTML = `<span class="ring"></span><span class="lbl">${m.name}</span>`;
  btn.addEventListener('click', () => goTo(i));
  dotsEl.appendChild(btn);
  dotRefs.push(btn);
});

/* ---------- 激活状态 / 场景衔接 ---------- */
let activeIndex = -1;
const cur = { dist: 6.2, height: 0.4, rot: 0.05 };

function setActive(i) {
  if (i === activeIndex) return;
  activeIndex = i;
  MODELS.forEach((m, idx) => { m._target = (idx === i) ? 1 : 0; });
  dotRefs.forEach((d, idx) => d.classList.toggle('active', idx === i));
}

/* 原地切换到第 i 个地标（不滚动页面） */
function goTo(i) {
  sectionRefs.forEach((s, k) => s.classList.toggle('active', k === i));
  setActive(i);
}

const observer = new IntersectionObserver((entries) => {
  entries.forEach((e) => {
    const i = +e.target.dataset.index;
    if (e.isIntersecting) {
      e.target.classList.add('active');
      setActive(i);
    } else {
      e.target.classList.remove('active');
    }
  });
}, { threshold: 0.55 });
sectionRefs.forEach((s) => observer.observe(s));

/* ---------- 鼠标视差 ---------- */
const mouse = { x: 0, y: 0 };
window.addEventListener('mousemove', (e) => {
  mouse.x = (e.clientX / window.innerWidth) * 2 - 1;
  mouse.y = (e.clientY / window.innerHeight) * 2 - 1;
});

/* ---------- 滚动进度条 ---------- */
const progressBar = document.getElementById('progressBar');
window.addEventListener('scroll', () => {
  const max = document.documentElement.scrollHeight - window.innerHeight;
  const p = max > 0 ? (window.scrollY / max) * 100 : 0;
  progressBar.style.width = p + '%';
}, { passive: true });

/* ---------- 重新开始 ---------- */
document.getElementById('restart').addEventListener('click', () => {
  window.scrollTo({ top: 0, behavior: 'smooth' });
});

/* ---------- 自适应 ---------- */
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

/* ---------- 加载全部模型 ---------- */
const loader = document.getElementById('loader');
const loaderSub = document.getElementById('loaderSub');
const loaderBar = document.getElementById('loaderBar');

async function loadAll() {
  for (let i = 0; i < MODELS.length; i++) {
    const m = MODELS[i];
    loaderSub.textContent = `${i} / ${MODELS.length} · ${m.name}`;
    const pts = await buildModel(m);
    m._points = pts;
    m._target = 0;
    pts._prog = 0;
    pts.visible = false;
    world.add(pts);
    loaderBar.style.width = ((i + 1) / MODELS.length * 100) + '%';
  }
  loader.style.opacity = '0';
  setTimeout(() => { loader.style.display = 'none'; }, 600);
  animate();
}

/* ---------- 渲染循环 ---------- */
function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  const t = performance.now();

  MODELS.forEach((m) => {
    const pts = m._points;
    if (!pts) return;
    pts._prog += (m._target - pts._prog) * Math.min(1, dt * 1.7);
    pts.material.uniforms.uProgress.value = pts._prog;
    pts.material.uniforms.uTime.value = t;
    pts.visible = (pts._prog > 0.003) || (m._target > 0.5);
  });

  const cam = (activeIndex >= 0) ? MODELS[activeIndex].cam : { dist: 6.2, height: 0.4, rot: 0.05 };
  cur.dist += (cam.dist - cur.dist) * Math.min(1, dt * 1.5);
  cur.height += (cam.height - cur.height) * Math.min(1, dt * 1.5);
  cur.rot += (cam.rot - cur.rot) * Math.min(1, dt * 1.5);

  world.rotation.y += dt * cur.rot;

  const px = mouse.x * 0.7;
  const py = mouse.y * 0.5;
  camera.position.x += (px - camera.position.x) * 0.05;
  camera.position.y += (cur.height + py - camera.position.y) * 0.05;
  camera.position.z = cur.dist;
  camera.lookAt(0, 0, 0);

  if (window.__dust) window.__dust.rotation.y += dt * window.__dust.userData.spin;

  renderer.render(scene, camera);
}

loadAll().catch((err) => {
  console.error(err);
  showFatal('点云加载失败：' + (err && err.message ? err.message : err) +
    '\n\n多为网络拦截或协议问题。请确认通过 http://localhost:8000 访问（不要直接双击 index.html）。');
});
