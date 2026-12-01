/* game.js — карта, столкновения, команды 5×5, боты с ИИ, разброс, плавающий джойстик.
   Подключать ПОСЛЕ hands.js: <script src="game.js"></script> */
document.write('<script src="https://cdn.jsdelivr.net/npm/three@0.128.0/examples/js/utils/SkeletonUtils.js"></script>');
(function () {
  const V = THREE.Vector3, MATCH = 120;
  const solids = [], walls = [], score = { A: 0, B: 0 };
  const squads = { A: [], B: [] }, intel = { A: null, B: null };
  const stats = [], mine = new Set(), took = new Map(), gave = new Map();      // таблица матча; кто бил игрока
  const _prof = (() => { try { return JSON.parse(localStorage.getItem('profile_v1')) || {}; } catch (e) { return {}; } })();   // профиль из меню
  const me = { name: _prof.nick || 'Вы', team: 'A', kills: 0, assists: 0, deaths: 0, ping: 40 + Math.floor(Math.random() * 86), id: _prof.id || (10000000 + Math.floor(Math.random() * 89999999)) }; stats.push(me);
  const MS = { hits: 0, headHits: 0, headKills: 0, wk: {} };            // статистика игрока за матч: попадания, хедшоты, убийства по оружию
  const BOMB = /[?&]mode=bomb/.test(location.search), RANGE = /[?&]mode=range/.test(location.search);
  let lastCYaw = 0, lastCPitch = 0;
  const SIDE_Q = (location.search.match(/[?&]side=(CT|T)/) || [])[1] || 'CT';
  const TDMSIDE = SIDE_Q === 'T' ? { A: 'T', B: 'CT' } : { A: 'CT', B: 'T' };
  let bm = null, bLk = false, hasPrim = true, hasPist = true, drops = [], dropUi = null;
  const CTRL = (() => {
    let c = {};
    try { c = JSON.parse(localStorage.getItem('ctrl_v1')) || {}; } catch (e) {}
    return { sens: +c.sens || 1, ads: +c.ads || 1, invY: !!c.invY, vm: typeof c.vm === 'number' ? c.vm : 0.7, vg: typeof c.vg === 'number' ? c.vg : 0.7, btn: c.btn && typeof c.btn === 'object' ? c.btn : {}, gfx: Object.assign({ tex: 'mid', model: 'mid', res: 'high', fps: 'max', shadows: 'low', corpses: 'fade' }, c.gfx || {}), xh: Object.assign({ on: false, color: '#3dff3d', size: 10, thick: 2, gap: 4, dot: false, op: 1 }, c.xh || {}), autoPick: c.autoPick !== false, hideUI: !!c.hideUI };
  })();
  const RESK = ({ low: 0.6, mid: 0.85, high: 1 })[CTRL.gfx.res] || 1, MSTEP = ({ low: 3, mid: 2, high: 1 })[CTRL.gfx.model] || 2;
  const SKIN_OF = { m9cb: 'm9', glock_camo: 'glock', usp_print: 'usp', deagle_mecha: 'deagle', deagle_ocean: 'deagle', p250_classic: 'p250' };
  const EQ = (() => { try { const p = JSON.parse(localStorage.getItem('profile_v1')) || {}; return p.equip && typeof p.equip === 'object' ? p.equip : {}; } catch (e) { return {}; } })();
  const skinKey = n => (EQ[n] && SKIN_OF[EQ[n]] === n ? EQ[n] : n);
  const WSW_ICON = {
    knife: '<svg viewBox="0 0 40 24" width="34" height="22"><path d="M2 14 L26 8 L38 11 L26 15 L8 17 Z" fill="#fff"/><rect x="2" y="13" width="9" height="5" rx="1" fill="#9fb0c0"/></svg>',
    pistol: '<svg viewBox="0 0 40 24" width="30" height="22"><rect x="6" y="4" width="28" height="7" rx="2" fill="#fff"/><polygon points="12,11 21,11 19,21 13,21" fill="#fff" opacity=".9"/></svg>',
    rifle: '<svg viewBox="0 0 40 24" width="36" height="22"><path d="M1 11h9l3-3h14l4 3h8v3H20l-2 7h-5l1-7H6l-5-2z" fill="#fff"/></svg>'
  };
  function wswIcon() { const sw = document.getElementById('wsw'); if (sw) sw.innerHTML = WSW_ICON[curW] || WSW_ICON.rifle; }
  const sideOfTeam = team => (BOMB && bm ? bm.side[team] : TDMSIDE[team]);
  const homeA = b => sideOfTeam(b.team) === 'CT';
  const moveFactor = m => m < 0.1 ? 0 : m <= 0.6 ? 0.25 + 0.25 * (m - 0.1) / 0.5 : m < 0.85 ? 0.5 + 0.5 * (m - 0.6) / 0.25 : 1;
  const CTRL_ALIAS = { gear: ['btn-settings', 'settings-btn', 'btn-gear', 'gear-btn', 'gear', 'settings', 'btn-set'] };
  const ctrlEl = id => document.getElementById(id) || (CTRL_ALIAS[id] || []).map(a => document.getElementById(a)).find(Boolean) || null;
  function applyFps() {
    if (typeof renderer === 'undefined' || !renderer || renderer.__cap) return;
    renderer.__cap = true;
    const fps = CTRL.gfx.fps === 'max' ? 0 : +CTRL.gfx.fps || 0;
    if (!fps) return;
    const raw = renderer.render.bind(renderer);
    let last = 0;
    renderer.render = (s, c) => { const t = performance.now(); if (t - last < 1000 / fps - 1.5) return; last = t; raw(s, c); };
  }
  setInterval(applyFps, 500);
  function applyCrosshair() {
    const X = CTRL.xh, orig = document.getElementById('crosshair');
    let el = document.getElementById('xh');
    if (!X.on) { if (el) el.style.display = 'none'; if (orig) orig.style.visibility = ''; return; }
    if (orig) orig.style.visibility = 'hidden';
    if (!el) { el = document.createElement('div'); el.id = 'xh'; el.style.cssText = 'position:fixed;left:50%;top:50%;width:0;height:0;pointer-events:none;z-index:9'; document.body.appendChild(el); }
    const sig = JSON.stringify(X);
    if (el.dataset.sig !== sig) {
      el.dataset.sig = sig;
      const t = +X.thick, s = +X.size, gp = +X.gap, col = /^#[0-9a-f]{3,8}$/i.test(X.color) ? X.color : '#3dff3d';
      const bar = (l, tp, w, hh) => '<i style="position:absolute;left:' + l + 'px;top:' + tp + 'px;width:' + w + 'px;height:' + hh + 'px;background:' + col + ';opacity:' + X.op + '"></i>';
      el.innerHTML = bar(-t / 2, -gp - s, t, s) + bar(-t / 2, gp, t, s) + bar(-gp - s, -t / 2, s, t) + bar(gp, -t / 2, s, t) + (X.dot ? '<i style="position:absolute;left:' + (-t) + 'px;top:' + (-t) + 'px;width:' + (t * 2) + 'px;height:' + (t * 2) + 'px;border-radius:50%;background:' + col + ';opacity:' + X.op + '"></i>' : '');
    }
    el.style.display = (started && !over && !scoped && !player.dead) ? 'block' : 'none';
  }
  setInterval(applyCrosshair, 120);
  (function () {
    const st = document.createElement('style');
    st.textContent = ['#hud', '#wsw', '#cart', '#sbtn', '#scb', '#bact', '#bbomb', '#bdrop', '#bpick', '#bmoney', '#bhud', '#bbanner', '#btoast', '#rgb', '#rgh', '#xh', '#kf', '#specp', '#specb'].map(x => 'body.hideui ' + x).join(',') + '{opacity:0!important}';
    document.head.appendChild(st);
    if (CTRL.hideUI) document.body.classList.add('hideui');
  })();
  function applyControls() {
    Object.keys(CTRL.btn).forEach(id => {
      const s = CTRL.btn[id], el = ctrlEl(id);
      if (!el || !s || typeof s.x !== 'number' || typeof s.y !== 'number') return;
      el.style.position = 'fixed'; el.style.left = (s.x * 100) + 'vw'; el.style.top = (s.y * 100) + 'vh';
      el.style.right = 'auto'; el.style.bottom = 'auto'; el.style.margin = '0';
      el.style.transform = 'translate(-50%,-50%) scale(' + (s.s || 1) + ')';
    });
  }
  applyControls();
  window.addEventListener('load', applyControls);
  setInterval(applyControls, 1000);
  let AUTO = false, AUTODONE = false;                                    // автозапуск матча из меню (?play=1)
  if (/[?&]play=1/.test(location.search)) AUTO = true;                  // пришли из меню
  let tabOn = false, grid = null, tg = null, curW = 'rifle', shopEnd = 0, lookScale = 1, scoped = false, jumpHeld = false, lastLand = 0, hopMul = 1, mapOK = false;
  const NICKS = ['Саша_61', 'ваня', 'Тимур', 'Дэн', 'Кирилл', 'Макс', 'Артём', 'Лёха', 'Рома', 'Стас', 'Егор', 'Никита'];
  let T = 0, timeLeft = MATCH, started = false, over = false, respawnIn = 0, burst = 0, lastShot = 0;
  const SPREAD = { base: 0.004, move: 0.014, air: 0.05, crouch: 0.5, perShot: 0.005, max: 0.04, recover: 0.03 };

  // ---------- карта (данные: x, z, ширина, глубина, высота) ----------
  window.buildMap = function () {
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(90, 90), new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.8 }));
    floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor); colliders.push(floor);
    const grid = new THREE.GridHelper(90, 45, 0x3b82f6, 0x334155); grid.position.y = 0.01; scene.add(grid);
    const wallMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.7 });
    const crateMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.6 });
    const add = (x, z, w, d, h, m) => {
      const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
      b.position.set(x, h / 2, z); b.castShadow = b.receiveShadow = true;
      scene.add(b); colliders.push(b); walls.push(b);
      solids.push({ x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2, h });
    };
    [[0, -40.5, 82, 1], [0, 40.5, 82, 1], [-40.5, 0, 1, 82], [40.5, 0, 1, 82]].forEach(a => add(a[0], a[1], a[2], a[3], 5, wallMat));
    add(0, 0, 4, 4, 3, crateMat);
    // половина карты, вторая — зеркально (справедливо для обеих команд)
    [[-14, 8, 12, 1.5, 3.5, 1], [15, 15, 1.5, 9, 3.5, 1], [-27, 20, 6, 3, 3], [0, 22, 5, 3, 2.5], [-8, 31, 3, 3, 2.5],
     [26, 29, 5, 3, 2.5], [-30, 6, 3, 10, 3.5, 1], [8, -4, 4, 3, 2.5]].forEach(a => {
      const m = a[5] ? wallMat : crateMat;
      add(a[0], a[1], a[2], a[3], a[4], m); add(-a[0], -a[1], a[2], a[3], a[4], m);
    });
  };
  window.spawnBotCS = function () {};   // старые боты не нужны

  // ---------- столкновения и линия видимости ----------
  function groundAt(x, z, feet) {                 // на чём стоим: самая высокая поверхность не выше ступеньки
    if (!grid) return 0;
    const i = Math.floor((x - grid.x0) / grid.cs), j = Math.floor((z - grid.z0) / grid.cs);
    if (i < 0 || j < 0 || i >= grid.nx || j >= grid.nz) return 0;
    const L = grid.layers[i * grid.nz + j];
    if (!L) return 0;
    let best = -1;
    for (let q = 0; q < L.length; q++) if (L[q] <= feet + 0.55 && L[q] > best) best = L[q];
    return best < 0 ? 0 : best;
  }
  function resolveGrid(p, r, feet) {
    const i0 = Math.floor((p.x - grid.x0) / grid.cs), j0 = Math.floor((p.z - grid.z0) / grid.cs);
    for (let it = 0; it < 2; it++) for (let i = i0 - 2; i <= i0 + 2; i++) for (let j = j0 - 2; j <= j0 + 2; j++) {
      if (i < 0 || j < 0 || i >= grid.nx || j >= grid.nz || grid.oH[i * grid.nz + j] <= feet + 0.5) continue;
      const bx = grid.x0 + i * grid.cs, bz = grid.z0 + j * grid.cs, cx = Math.max(bx, Math.min(p.x, bx + grid.cs)), cz = Math.max(bz, Math.min(p.z, bz + grid.cs));
      const dx = p.x - cx, dz = p.z - cz, d = Math.hypot(dx, dz);
      if (d >= r) continue;
      if (d < 1e-6) p.x += (p.x < bx + grid.cs / 2 ? -1 : 1) * r; else { p.x = cx + dx / d * r; p.z = cz + dz / d * r; }
    }
    p.x = Math.max(grid.x0 + r, Math.min(grid.x0 + grid.nx * grid.cs - r, p.x)); p.z = Math.max(grid.z0 + r, Math.min(grid.z0 + grid.nz * grid.cs - r, p.z));
  }
  function losGrid(a, b) {                       // обзор по сетке: высокие объекты закрывают
    const dx = b.x - a.x, dz = b.z - a.z, n = Math.ceil(Math.hypot(dx, dz) / 0.3);
    for (let k = 1; k < n; k++) {
      const i = Math.floor((a.x + dx * k / n - grid.x0) / grid.cs), j = Math.floor((a.z + dz * k / n - grid.z0) / grid.cs);
      if (i < 0 || j < 0 || i >= grid.nx || j >= grid.nz || grid.tall[i * grid.nz + j]) return false;
    }
    return true;
  }
  function gridBlocked(x, z, r) {
    if (!grid) return solids.some(s => x > s.x0 - r && x < s.x1 + r && z > s.z0 - r && z < s.z1 + r);
    const i0 = Math.floor((x - r - grid.x0) / grid.cs), i1 = Math.floor((x + r - grid.x0) / grid.cs), j0 = Math.floor((z - r - grid.z0) / grid.cs), j1 = Math.floor((z + r - grid.z0) / grid.cs);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) if (i < 0 || j < 0 || i >= grid.nx || j >= grid.nz || grid.low[i * grid.nz + j]) return true;
    return false;
  }
  function freeNear(x, z) {
    for (let r = 0; r < 25; r += 0.5) for (let a = 0; a < 6.28; a += 0.4) { const px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r; if (!gridBlocked(px, pz, 0.9)) return [px, pz]; }
    return [x, z];
  }
  function resolve(p, r, feet) {
    if (tg) { const c = resolveChars(p, r), a = resolveTG(p, r, feet); return a || c; }
    if (grid) return resolveGrid(p, r, feet);
    for (let it = 0; it < 2; it++) solids.forEach(s => {
      if (feet >= s.h) return;
      const cx = Math.max(s.x0, Math.min(p.x, s.x1)), cz = Math.max(s.z0, Math.min(p.z, s.z1));
      const dx = p.x - cx, dz = p.z - cz, d = Math.hypot(dx, dz);
      if (d >= r) return;
      if (d < 1e-6) {
        const l = p.x - s.x0, rr = s.x1 - p.x, t = p.z - s.z0, b = s.z1 - p.z, m = Math.min(l, rr, t, b);
        if (m === l) p.x = s.x0 - r; else if (m === rr) p.x = s.x1 + r; else if (m === t) p.z = s.z0 - r; else p.z = s.z1 + r;
      } else { p.x = cx + dx / d * r; p.z = cz + dz / d * r; }
    });
  }
  const ray = new THREE.Raycaster();
  function los(a, b) {
    if (tg) return losTG(a, b);
    if (grid) return losGrid(a, b);
    const d = new V().subVectors(b, a), dist = d.length();
    ray.set(a, d.normalize()); ray.far = dist;
    return ray.intersectObjects(walls).length === 0;
  }

  // ---------- сетка проходимости и поиск пути (A*) ----------
  const N = 80, CS = 1, blocked = new Uint8Array(N * N);
  const cellOf = v => Math.min(N - 1, Math.max(0, Math.floor((v + 40) / CS)));
  function buildNav() {
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) blocked[i * N + j] = gridBlocked(-40 + (i + 0.5) * CS, -40 + (j + 0.5) * CS, 0.9) ? 1 : 0;
  }
  function findPath(from, to) {
    const s = cellOf(from.x) * N + cellOf(from.z);
    let g = cellOf(to.x) * N + cellOf(to.z);
    if (blocked[g]) {
      let best = g, bd = 1e9;
      for (let k = 0; k < N * N; k++) if (!blocked[k]) { const d = Math.hypot((k / N | 0) - (g / N | 0), k % N - g % N); if (d < bd) { bd = d; best = k; } }
      g = best;
    }
    const gs = new Float32Array(N * N).fill(1e9), prev = new Int16Array(N * N).fill(-1), closed = new Uint8Array(N * N), open = [s];
    gs[s] = 0;
    while (open.length) {
      let bi = 0, bf = 1e9;
      open.forEach((k, ii) => { const f = gs[k] + Math.hypot((k / N | 0) - (g / N | 0), k % N - g % N); if (f < bf) { bf = f; bi = ii; } });
      const c = open.splice(bi, 1)[0];
      if (c === g) break;
      closed[c] = 1;
      const ci = c / N | 0, cj = c % N;
      for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) {
        if (!di && !dj) continue;
        const ni = ci + di, nj = cj + dj;
        if (ni < 0 || nj < 0 || ni >= N || nj >= N) continue;
        const nk = ni * N + nj;
        if (blocked[nk] || closed[nk]) continue;
        if (di && dj && (blocked[ni * N + cj] || blocked[ci * N + nj])) continue;
        const ng = gs[c] + (di && dj ? 1.414 : 1);
        if (ng < gs[nk]) { gs[nk] = ng; prev[nk] = c; if (!open.includes(nk)) open.push(nk); }
      }
    }
    const path = [];
    for (let k = g; k !== -1 && k !== s; k = prev[k]) path.push(new V(-40 + ((k / N | 0) + 0.5) * CS, 0, -40 + ((k % N) + 0.5) * CS));
    return path.reverse();
  }

  // ---------- боты ----------
  const COL = { A: 0x2563eb, B: 0xd97706 };
  const SPAWN = { A: [-8, -4, 0, 4, 8].map(x => [x, 34]), B: [-8, -4, 0, 4, 8].map(x => [x, -34]) };
  const LA = [[[-30, 24], [-34, 0], [-30, -24]], [[0, 16], [0, -16]], [[30, 24], [34, 0], [30, -24]]];   // маршруты по линиям
  const LANES = { A: LA.map(l => l.map(p => new V(p[0], 0, p[1]))), B: LA.map(l => l.map(p => new V(-p[0], 0, -p[1]))) };

  // ---------- модели ботов (GLB): спецназ — команда A (твоя), террористы — B ----------
  const FILES = { A: 'counter_strike_urban.glb', B: 'counter_strike_leet.glb' };   // A — спецназ (синий), B — террорист
  const CLIPS = {};
  const FACE = 0;                 // если боты идут задом наперёд — поставь Math.PI
  const tpl = {}, GUN = {};
  function bounds(root) {         // точный габарит с учётом скелета
    root.updateMatrixWorld(true);
    const box = new THREE.Box3(), v = new V();
    root.traverse(o => {
      if (!o.isMesh || !o.visible) return;
      const p = o.geometry.attributes.position, sk = o.isSkinnedMesh && o.boneTransform;
      for (let i = 0; i < p.count; i++) { if (sk) o.boneTransform(i, v); else v.fromBufferAttribute(p, i); box.expandByPoint(v.applyMatrix4(o.matrixWorld)); }
    });
    return box;
  }
  function fitTo(scene, size, human) {   // человек: рост = size, ноги на полу; оружие: длина = size, по центру
    scene.traverse(o => { if (o.isMesh) (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => { if (m.metalness > 0.3) m.metalness = 0.1; m.side = THREE.DoubleSide;
      if (human) { m.color.set(0xffffff); m.metalness = 0; m.roughness = 1; m.vertexColors = false; if (m.map && m.emissive) { m.emissive.set(0xffffff); m.emissiveIntensity = 1.4; m.emissiveMap = m.map; } else if (!m.emissive) m.color.setRGB(1.7, 1.7, 1.7); m.needsUpdate = true; } }); });
    const bx = bounds(scene), sz = bx.getSize(new V()), c = bx.getCenter(new V());
    const k = size / (human ? sz.y : Math.max(sz.x, sz.y, sz.z));
    const fit = new THREE.Group();
    fit.add(scene); fit.scale.setScalar(k);
    fit.position.set(-c.x * k, human ? -bx.min.y * k : -c.y * k, -c.z * k);
    return fit;
  }
  const SIDE = { l: /left|bipl|^l(?=upper|fore|hand|arm|thigh|calf|leg)/, r: /right|bipr|^r(?=upper|fore|hand|arm|thigh|calf|leg)/ };
  const pick = (bones, side, re) => bones.find(o => {
    const n = o.name.toLowerCase().replace(/[^a-z]/g, '');
    return SIDE[side].test(n) && re.test(n) && !/finger|thumb|index|middle|ring|pinky/.test(n);
  });
  function aim(bone, child, dir) {      // повернуть кость так, чтобы она смотрела по dir (в мире), не зная её осей
    const bp = bone.getWorldPosition(new V()), cp = child.getWorldPosition(new V());
    const dq = new THREE.Quaternion().setFromUnitVectors(cp.sub(bp).normalize(), dir.clone().normalize());
    const bq = bone.getWorldQuaternion(new THREE.Quaternion());
    const pq = bone.parent.getWorldQuaternion(new THREE.Quaternion()).invert();
    bone.quaternion.copy(pq.multiply(dq).multiply(bq));
    bone.updateMatrixWorld(true);
  }
  function ik(up, fo, hd, target, hint) {   // рука тянется к оружию (двухсуставная)
    const S = up.getWorldPosition(new V()), E0 = fo.getWorldPosition(new V()), H0 = hd.getWorldPosition(new V());
    const a = S.distanceTo(E0), c = E0.distanceTo(H0), d0 = target.clone().sub(S);
    const d = Math.min(Math.max(d0.length(), Math.abs(a - c) + 0.01), a + c - 0.01), dir = d0.normalize();
    const x = (a * a - c * c + d * d) / (2 * d), h = Math.sqrt(Math.max(0, a * a - x * x));
    const pole = hint.clone().sub(dir.clone().multiplyScalar(hint.dot(dir))).normalize();
    const E = S.clone().addScaledVector(dir, x).addScaledVector(pole, h);
    aim(up, fo, E.clone().sub(S));
    aim(fo, hd, target.clone().sub(E));
  }
  // запасной поиск руки по геометрии (если имена костей нестандартные): в Т-позе рука тянется вбок на уровне плеч
  function geoArm(bones, P, sign, H) {
    const side = bones.filter(o => { const p = P(o); return sign * p.x > 0.12 && p.y > 0.55 * H && p.y < 0.95 * H; });
    if (!side.length) return null;
    const set = new Set(side), ax = o => Math.abs(P(o).x);
    let cur = side.filter(o => !set.has(o.parent)).sort((a, c) => ax(a) - ax(c))[0];
    const chain = [];
    while (cur) { chain.push(cur); cur = cur.children.filter(k => set.has(k)).sort((a, c) => ax(c) - ax(a))[0]; }
    for (let i = 0; i + 2 < chain.length; i++) if (P(chain[i]).distanceTo(P(chain[i + 1])) > 0.2) return { up: chain[i], fo: chain[i + 1], hd: chain[i + 2] };
    return null;
  }
  // ---------- боты в стиле Minecraft: суставы управляются кодом ----------
  const BOT = { lean: 0.12, head: 0.05, rp: -0.35, ry: 0.75, re: -1.55, lp: -0.75, ly: -0.6, le: -1.0 };   // как в Block Strike: оба локтя согнуты, автомат у груди
  try { Object.assign(BOT, JSON.parse(localStorage.getItem('bot_v4'))); } catch (e) {}
  const saveBot = () => { try { localStorage.setItem('bot_v4', JSON.stringify(BOT)); } catch (e) {} };
  // Цвета одежды. A — спецназ (синие штаны), B — террорист (оранжевый комбинезон, чёрные штаны)
  const SK = { B: { top: '#e8590c', vest: '#8f3f0c', pants: '#1c1c1c' }, A: { top: '#2f5fd0', vest: '#1b3a8a', pants: '#2447b3' } };
  const PXS = 1.8 / 32, SKINS = {};                  // 1 пиксель текстуры = 5.6 см, рост 1.8 м
  function ptex(w, h, draw) {                        // пиксельная текстура без сглаживания
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const x = c.getContext('2d'); draw((col, px, py, pw, ph) => { x.fillStyle = col; x.fillRect(px, py, pw, ph); });
    const t = new THREE.CanvasTexture(c); t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter; return t;
  }
  function skins(team) {
    if (SKINS[team]) return SKINS[team];
    const ct = team === 'A', skin = '#e0ac69';
    const U = ct
      ? { jac: '#1a2a4a', jacL: '#2a4272', jacD: '#0f1a30', pnt: '#152238', pntL: '#21345a', bal: '#5b6068', helm: null, glove: '#0b0b0b' }
      : { jac: '#2e4a2b', jacL: '#436a3d', jacD: '#1b2c19', pnt: '#3a2a1c', pntL: '#503a26', bal: '#131313', helm: null, glove: null };
    const M = t => new THREE.MeshLambertMaterial({ map: t, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.55 });
    const hf = ptex(8, 8, f => {
      f(U.bal, 0, 0, 8, 8);
      if (U.helm) { f(U.helm, 0, 0, 8, 2); f('#2b3649', 0, 2, 8, 1); }
      f(skin, 1, 3, 6, 2);
      f('#ffffff', 1, 3, 2, 1); f('#ffffff', 5, 3, 2, 1); f('#1b2b4f', 2, 3, 1, 1); f('#1b2b4f', 5, 3, 1, 1);
      f(ct ? '#474c54' : '#0a0a0a', 2, 6, 4, 1);
    });
    const hs = ptex(8, 8, f => { f(U.bal, 0, 0, 8, 8); if (U.helm) f(U.helm, 0, 0, 8, 3); });
    const ht = ptex(8, 8, f => f(U.helm || U.bal, 0, 0, 8, 8));
    const hd = ptex(8, 8, f => f(U.bal, 0, 0, 8, 8));
    const pocket = (f, x, y) => { f(U.jacL, x, y, 2, 3); f(U.jac, x, y + 1, 2, 2); f(U.jacD, x, y + 3, 2, 1); f('#9aa1ab', x, y + 1, 1, 1); };
    const tf = ptex(8, 12, f => { f(U.jac, 0, 0, 8, 12); f(U.jacD, 3, 0, 1, 10); f(U.jacL, 4, 0, 1, 10); pocket(f, 0, 3); pocket(f, 6, 3); f('#0c0c0c', 0, 10, 8, 1); f(U.pnt, 0, 11, 8, 1); });
    const tb = ptex(8, 12, f => { f(U.jac, 0, 0, 8, 12); f(U.jacD, 0, 4, 8, 1); f('#0c0c0c', 0, 10, 8, 1); f(U.pnt, 0, 11, 8, 1); });
    const ts = ptex(4, 12, f => { f(U.jac, 0, 0, 4, 12); f(U.jacD, 0, 0, 4, 1); f('#0c0c0c', 0, 10, 4, 1); f(U.pnt, 0, 11, 4, 1); });
    const tt = ptex(8, 4, f => f(U.jac, 0, 0, 8, 4)), tbm = ptex(8, 4, f => f(U.pnt, 0, 0, 8, 4));
    const au = ptex(4, 6, f => { f(U.jac, 0, 0, 4, 6); f(U.jacD, 0, 5, 4, 1); f(U.jacL, 0, 0, 1, 5); });
    const af = ptex(4, 6, f => { f(U.jac, 0, 0, 4, 6); f(U.jacD, 0, 3, 4, 1); f(U.glove || skin, 0, 4, 4, 2); });
    const at = ptex(4, 4, f => f(U.jac, 0, 0, 4, 4)), ab = ptex(4, 4, f => f(U.glove || skin, 0, 0, 4, 4));
    const ls = ptex(4, 12, f => { f(U.pnt, 0, 0, 4, 12); f(U.pntL, 1, 2, 2, 3); f(U.pnt, 1, 3, 2, 1); f('#1a1a1a', 0, 9, 4, 1); f('#0b0b0b', 0, 10, 4, 2); });
    const lt = ptex(4, 4, f => f(U.pnt, 0, 0, 4, 4)), lb = ptex(4, 4, f => f('#0b0b0b', 0, 0, 4, 4));
    return (SKINS[team] = {
      head: [M(hs), M(hs), M(ht), M(hd), M(hf), M(hs)], torso: [M(ts), M(ts), M(tt), M(tbm), M(tf), M(tb)],
      armU: [M(au), M(au), M(at), M(at), M(au), M(au)], armF: [M(af), M(af), M(at), M(ab), M(af), M(af)], leg: [M(ls), M(ls), M(lt), M(lb), M(ls), M(ls)],
      cap: null
    });
  }
  function makeMC(team) {
    const K = skins(team), S = PXS, g = new THREE.Group();
    const mk = (w, h, d, mats, x, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w * S, h * S, d * S), mats); m.position.set(x * S, y * S, z * S); return m; };
    const pv = (x, y, z) => { const p = new THREE.Group(); p.position.set(x * S, y * S, z * S); return p; };
    const legL = pv(2, 12, 0), legR = pv(-2, 12, 0), upper = pv(0, 12, 0), head = pv(0, 12, 0), armL = pv(6, 12, 0), armR = pv(-6, 12, 0);
    legL.add(mk(4, 12, 4, K.leg, 0, -6, 0)); legR.add(mk(4, 12, 4, K.leg, 0, -6, 0));
    upper.add(mk(8, 12, 4, K.torso, 0, 6, 0)); head.add(mk(8, 8, 8, K.head, 0, 4, 0)); if (K.cap) { head.add(mk(9, 2.4, 9, K.cap, 0, 8.4, 0)); head.add(mk(9, 1.6, 2, K.cap, 0, 6.6, 4.6)); } upper.add(head);
    [armL, armR].forEach(a => {                       // плечо + локоть + предплечье
      a.add(mk(4, 6, 4, K.armU, 0, -3, 0)); a.rotation.order = 'YXZ';
      const el = pv(0, -6, 0); el.add(mk(4, 6, 4, K.armF, 0, -3, 0));
      const tip = new THREE.Object3D(); tip.position.set(0, -6 * S, 0); el.add(tip);
      a.add(el); a.userData.tip = tip; a.userData.elbow = el; upper.add(a);
    });
    g.add(legL, legR, upper);
    g.traverse(o => { o.castShadow = true; });
    return { group: g, legL, legR, upper, head, armL, armR };
  }
  function poseMC(b) {                              // стойка: корпус вперёд, обе руки вперёд к автомату
    const m = b.mc;
    m.upper.rotation.x = BOT.lean; m.head.rotation.x = -BOT.lean * 0.8 - BOT.head;
    const P = b.wp === 'knife' ? POSE_KNIFE : (b.wp && b.wp !== 'rifle') ? POSE_PISTOL : BOT;   // поза рук зависит от оружия
    m.armR.rotation.set(P.rp, P.ry, 0); m.armL.rotation.set(P.lp, P.ly, 0);
    m.armR.userData.elbow.rotation.x = P.re; m.armL.userData.elbow.rotation.x = P.le;
  }
  const GRIP = new V(0, -0.06, -0.14);
  function alignGun(b) {                            // автомат лежит в руках: правая — рукоять, левая — цевьё
    const m = b.mc; b.mesh.updateMatrixWorld(true);
    const r = b.inner.worldToLocal(m.armR.userData.tip.getWorldPosition(new V())), l = b.inner.worldToLocal(m.armL.userData.tip.getWorldPosition(new V()));
    if (b.wp === 'knife') { b.gun.rotation.set(-0.6, 0, 0); b.gun.position.copy(r); return; }
    if (b.wp && b.wp !== 'rifle') { b.gun.quaternion.identity(); b.gun.position.copy(r).lerp(l, 0.5); b.gun.position.y -= 0.02; return; }
    b.gun.quaternion.setFromUnitVectors(new V(0, 0, 1), l.sub(r).normalize());
    b.gun.position.copy(r).sub(GRIP.clone().applyQuaternion(b.gun.quaternion));
  }
  function mcAnim(b, sw, dt) {                      // бег ногами, прыжок, присед
    const m = b.mc, air = b.jy > 0.02;
    m.legL.rotation.x = air ? 0.7 : sw * 1.3; m.legR.rotation.x = air ? -0.5 : -sw * 1.3;
    const lean = BOT.lean + (b.crouch ? 0.3 : 0);
    m.upper.rotation.x += (lean - m.upper.rotation.x) * Math.min(1, 10 * dt);
    m.head.rotation.x = -m.upper.rotation.x * 0.8 - BOT.head;
    alignGun(b);
  }
  // ======================= каталог оружия: доступно ОБЕИМ сторонам =======================
  const PRIM = {                                   // mag — в магазине, res — запас; price — цена в режиме «Закладка бомбы» (в командном бою всё бесплатно)
    rifle:    { name: 'AK-47',        mag: 30,  res: 120, int: 110,  spd: 6.2, price: 3000 },
    awp:      { name: 'AWP',          mag: 5,   res: 30,  int: 1400, spd: 6.2, price: 4000 },
    m4a4:     { name: 'M4A4',         mag: 30,  res: 120, int: 90,   spd: 6.2, price: 3000 },
    m16:      { name: 'M16A4',        mag: 30,  res: 120, int: 95,   spd: 6.1, price: 3200 },
    m249:     { name: 'M249',         mag: 100, res: 200, int: 70,   spd: 4.8, price: 3600 },
    mossberg: { name: 'Mossberg 590', mag: 7,   res: 42,  int: 750,  spd: 6.0, pellets: 8, price: 1000 },
    m870:     { name: 'M870',         mag: 7,   res: 42,  int: 700,  spd: 6.0, pellets: 8, price: 1000 }
  };
  const PIST = {
    usp:    { name: 'USP-S',        mag: 12, res: 72, int: 190, spd: 6.8, price: 200 },
    deagle: { name: 'Desert Eagle', mag: 7,  res: 42, int: 190, spd: 6.8, price: 700 },
    glock:  { name: 'Glock',        mag: 17, res: 68, int: 190, spd: 6.8, price: 200 },
    p250:   { name: 'P250',         mag: 13, res: 52, int: 170, spd: 6.8, price: 400 }
  };
  const KNV = { m9: { name: 'M9 Bayonet' }, m9cb: { name: 'M9 Bayonet | Cherry Burgundy' }, knife: { name: 'Нож' }, karambit: { name: 'Керамбит' } };
  const PRIM_T = { rifle: 1, awp: 1, m4a4: 1, m16: 1, m249: 1, mossberg: 1, m870: 1 };   // первичные (держатся двумя руками)
  const GUNS = {};                                 // загруженные модели оружия для ботов
  const BW = {      // оружие ботов: интервал выстрела, урон по игроку / по боту, меткость, дальность
    rifle: { int: 0.16, dp: 9, db: 12, acc: 1, range: 45 }, usp: { int: 0.3, dp: 12, db: 15, acc: 0.9, range: 30 },
    deagle: { int: 0.75, dp: 38, db: 45, acc: 0.8, range: 35 }, glock: { int: 0.14, dp: 8, db: 10, acc: 0.75, range: 25 }, awp: { int: 1.5, dp: 100, db: 100, acc: 0.8, range: 80 },
    knife: { int: 0.6, dp: 100, db: 100, acc: 1, range: 2, melee: true }
  };
  Object.assign(BW, {
    m4a4: { int: 0.13, dp: 8, db: 11, acc: 1, range: 45 }, m16: { int: 0.15, dp: 9, db: 12, acc: 1, range: 48 },
    m249: { int: 0.07, dp: 7, db: 9, acc: 0.7, range: 45 }, mossberg: { int: 0.9, dp: 26, db: 30, acc: 0.85, range: 16, close: 1 },
    m870: { int: 0.85, dp: 24, db: 28, acc: 0.85, range: 16, close: 1 }, p250: { int: 0.3, dp: 11, db: 14, acc: 0.9, range: 28 } });
  const BWN = { rifle: 'AK-47', awp: 'AWP', m4a4: 'M4A4', m16: 'M16A4', m249: 'M249', mossberg: 'Mossberg 590', m870: 'M870', usp: 'USP-S', deagle: 'Desert Eagle', glock: 'Glock', p250: 'P250', m9: 'M9 Bayonet', m9cb: 'M9 Bayonet | Cherry Burgundy', knife: 'Нож', karambit: 'Керамбит' };
  const POSE_PISTOL = { rp: -1.25, ry: 0.42, re: -0.2, lp: -1.25, ly: -0.42, le: -0.2 }, POSE_KNIFE = { rp: -0.7, ry: 0.15, re: -1.1, lp: -0.2, ly: -0.1, le: -0.5 };
  const rollWeapon = () => 'rifle';     // реальный набор оружия бот получает в rollLoadout
  function blockGun(type) {                         // простое оружие из блоков для ботов (дуло смотрит в +Z)
    const g = new THREE.Group(), bx = (w, h, d, c, x, y, z) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshLambertMaterial({ color: c })); o.position.set(x, y, z); g.add(o); };
    if (type === 'knife' || type === 'karambit' || type === 'm9' || type === 'm9cb') { bx(0.025, 0.025, 0.12, 0x222222, 0, 0, 0); bx(0.012, 0.045, type === 'karambit' ? 0.14 : 0.2, 0xd0d4da, 0, 0, 0.14); }
    else if (type === 'usp' || type === 'deagle' || type === 'glock' || type === 'p250') {
      const L = { usp: 0.24, deagle: 0.28, glock: 0.22, p250: 0.23 }[type], col = { usp: 0x2b2b2b, deagle: 0xc8ccd2, glock: 0x1f1f22, p250: 0x3a3d44 }[type];
      bx(0.04, 0.05, L, col, 0, 0.03, L / 2 - 0.05); bx(0.035, 0.1, 0.05, 0x222222, 0, -0.03, -0.02);
      if (type === 'usp') bx(0.03, 0.03, 0.12, 0x111111, 0, 0.03, L + 0.04);
    } else if (type === 'm4a4' || type === 'm16') {
      bx(0.05, 0.075, 0.36, 0x1c1d21, 0, 0.03, 0.2); bx(0.055, 0.055, 0.28, 0x24262b, 0, 0.02, 0.55); bx(0.02, 0.02, type === 'm16' ? 0.3 : 0.2, 0x101113, 0, 0.03, 0.82);
      bx(0.045, 0.085, 0.22, 0x1c1d21, 0, 0, -0.12); bx(0.04, 0.14, 0.06, 0x15161a, 0, -0.08, 0.2); bx(0.035, 0.09, 0.04, 0x15161a, 0, -0.06, 0.03); bx(0.04, 0.04, 0.09, 0x101113, 0, 0.09, 0.2);
    } else if (type === 'm249') {
      bx(0.07, 0.09, 0.42, 0x23262b, 0, 0.03, 0.2); bx(0.05, 0.05, 0.3, 0x2d3036, 0, 0.04, 0.58); bx(0.025, 0.025, 0.34, 0x111214, 0, 0.04, 0.9);
      bx(0.1, 0.12, 0.13, 0x3b3f2a, 0, -0.1, 0.18); bx(0.05, 0.1, 0.26, 0x23262b, 0, 0, -0.16); bx(0.035, 0.09, 0.04, 0x15161a, 0, -0.06, 0.02);
    } else if (type === 'mossberg' || type === 'm870') {
      bx(0.03, 0.03, 0.62, 0x15171a, 0, 0.04, 0.5); bx(0.03, 0.03, 0.5, 0x1b1d21, 0, 0.0, 0.46); bx(0.048, 0.05, 0.2, 0x5a3b1f, 0, -0.01, 0.42);
      bx(0.05, 0.09, 0.22, 0x1b1d21, 0, 0.03, 0.08); bx(0.045, 0.09, 0.3, 0x5a3b1f, 0, 0, -0.2); bx(0.035, 0.09, 0.04, 0x15161a, 0, -0.06, 0.02);
    } else if (type === 'awp') {
      bx(0.05, 0.08, 0.5, 0x33402e, 0, 0.03, 0.1); bx(0.022, 0.022, 0.55, 0x111214, 0, 0.04, 0.62); bx(0.04, 0.04, 0.16, 0x0f1012, 0, 0.1, 0.2);
      bx(0.05, 0.1, 0.3, 0x33402e, 0, -0.005, -0.28); bx(0.04, 0.12, 0.05, 0x15161a, 0, -0.08, 0.1); bx(0.035, 0.09, 0.04, 0x15161a, 0, -0.06, -0.05);
    } else { bx(0.05, 0.07, 0.8, 0x111111, 0, 0.03, 0.3); }
    return g;
  }
  const boxGun = () => new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.12, 0.8), new THREE.MeshStandardMaterial({ color: 0x111111 }));
  const makeGun = type => type === 'rifle' ? (GUN.obj ? GUN.obj.clone(true) : boxGun()) : blockGun(type);
  function setBotWeapon(b, type) {
    if (b.gun) b.inner.remove(b.gun);
    b.wp = type; b.gun = makeGun(type); b.inner.add(b.gun); b.stat.weapon = BWN[type];
    if (b.mc) { poseMC(b); alignGun(b); }
  }
  function dress(b) {
    if (b.mc) return;
    b.mc = makeMC(RANGE ? (b.rgSkin || b.team) : (sideOfTeam(b.team) === 'CT' ? 'A' : 'B')); b.inner.add(b.mc.group); b.vis.visible = false;
    setBotWeapon(b, rollWeapon());
  }
  const repose = b => { if (b.mc) { poseMC(b); alignGun(b); } };
  function botPanel() {                             // ползунки позы ботов внутри ⚙
    const panel = document.getElementById('hn-p');
    if (!panel) return;
    const title = document.createElement('div'); title.textContent = 'Боты (меняются сразу)'; title.style.cssText = 'margin-top:8px;color:#94a3b8';
    const g = document.createElement('div'); g.id = 'hn-g';
    [['lean', 0, 0.8, 0.01, 'Сутулость'], ['head', -0.3, 0.6, 0.01, 'Голова вверх'], ['rp', -1.8, 0.4, 0.01, 'Прав. плечо'], ['ry', -0.5, 1.2, 0.01, 'Прав. внутрь'], ['re', -2.2, 0, 0.01, 'Прав. локоть'], ['lp', -1.8, 0.4, 0.01, 'Лев. плечо'], ['ly', -1.2, 0.5, 0.01, 'Лев. внутрь'], ['le', -2.2, 0, 0.01, 'Лев. локоть']].forEach(([k, lo, hi, st, name]) => {
      const r = document.createElement('label');
      r.innerHTML = '<span>' + name + '</span><input type="range" min="' + lo + '" max="' + hi + '" step="' + st + '" value="' + BOT[k] + '">';
      r.querySelector('input').addEventListener('input', e => { BOT[k] = +e.target.value; saveBot(); bots.forEach(repose); });
      g.appendChild(r);
    });
    panel.appendChild(title); panel.appendChild(g);
  }
  function dbg(txt) {                          // подсказка на экране, если что-то не нашлось
    const d = document.createElement('div');
    d.style.cssText = 'position:absolute;left:4px;bottom:4px;z-index:300;color:#fff;font:10px monospace;background:rgba(0,0,0,.65);max-width:70%;pointer-events:none';
    d.textContent = txt; document.body.appendChild(d);
  }
  const pickClip = (list, res) => { for (const re of res) { const c = list.find(x => re.test(x.name.toLowerCase())); if (c) return c; } return null; };
  const LOWER = /pelvis|thigh|calf|foot|toe|hip|knee|leg/i, ROOT = /^(bip\d*|root|armature|scene)$/i;
  const trackNode = tr => tr.name.split('.')[0];
  const cut = (clip, keep) => { const c = clip.clone(); c.tracks = c.tracks.filter(tr => keep(trackNode(tr), tr)); return c; };   // клип только с нужными костями
  function buildTeam(g, t) {
    const root = g.scene, all = g.animations || [], names = new Set();
    root.traverse(o => names.add(o.name));
    const usable = c => c && c.tracks.length && c.tracks.filter(tr => names.has(trackNode(tr))).length / c.tracks.length > 0.5;
    const ok = c => !/shoot|fire|reload|die|death|jump|swim|flinch|tread|pistol|knife|grenade|shotgun|sniper|para|mp5|awp|c4|deploy|draw/i.test(c.name);
    const std = all.filter(c => ok(c) && !/crouch/i.test(c.name)), cr = all.filter(c => ok(c) && /crouch/i.test(c.name));
    let aim = pickClip(std, [/ak47/, /rifle|m4a1|aug|sg552|galil|famas/, /aim/, /idle|stand/]);
    let run = pickClip(std, [/^run$/, /run/, /^walk$/, /walk/]);
    let crouch = pickClip(cr, [/ak47/, /rifle|m4a1|aug|sg552|galil|famas/, /aim|idle/]);
    aim = usable(aim) ? aim : null; run = usable(run) ? run : null; crouch = usable(crouch) ? crouch : null;
    if (aim || run) { const mx = new THREE.AnimationMixer(root); mx.clipAction(aim || run).play(); mx.update(0); }   // замерить рост в позе анимации
    else dbg('анимации не подошли (' + t + '). клипы: ' + all.slice(0, 40).map(c => c.name).join(', '));
    CLIPS[t] = (aim || run) ? {
      aim, run, crouch,
      upper: aim ? cut(aim, n => !LOWER.test(n)) : null,                                                   // руки и корпус держат автомат
      lower: run ? cut(run, (n, tr) => LOWER.test(n) && !(ROOT.test(n) && /position/.test(tr.name))) : null   // ноги бегут
    } : null;
    tpl[t] = fitTo(root, 1.8, true);
  }
  function setupAnim(b, root, gun) {
    const C = CLIPS[b.team], bones = []; root.traverse(o => { if (o.isBone) bones.push(o); });
    b.mixer = new THREE.AnimationMixer(root); b.act = {}; b.wt = {};
    [['aim', C.aim], ['up', C.upper], ['low', C.lower], ['run', C.run], ['cr', C.crouch]].forEach(([k, c]) => {
      if (c) { const a = b.mixer.clipAction(c); a.setEffectiveWeight(0); a.play(); b.act[k] = a; }
    });
    b.hr = pick(bones, 'r', /hand/); b.hl = pick(bones, 'l', /hand/); b.gun = gun;
  }
  function animate(b, dt) {
    const A = b.act, w = {};
    if (b.crouch && A.cr) w.cr = 1;
    else if (b.walk && A.up && A.low) { w.up = 1; w.low = 1; }
    else if (b.walk && A.run) w.run = 1;
    else w[A.aim ? 'aim' : 'run'] = 1;
    for (const n in A) { b.wt[n] = (b.wt[n] || 0) + ((w[n] || 0) - (b.wt[n] || 0)) * Math.min(1, 10 * dt); A[n].setEffectiveWeight(b.wt[n]); }
    if (A.run && !A.aim) A.run.timeScale = b.walk ? 1 : 0;
    b.mixer.update(dt);
    if (b.hr && b.hl) {                          // автомат держится в руках анимации
      b.mesh.updateMatrixWorld(true);
      const r = b.mesh.worldToLocal(b.hr.getWorldPosition(new V())), l = b.mesh.worldToLocal(b.hl.getWorldPosition(new V()));
      b.gun.quaternion.setFromUnitVectors(new V(0, 0, 1), l.sub(r).normalize());
      b.gun.position.copy(r).sub(new V(0, -0.06, -0.14).applyQuaternion(b.gun.quaternion));
    }
  }
  function loadModels() {
    new THREE.GLTFLoader().load('ak-47_low_poly.glb', g => { GUN.obj = fitTo(g.scene, 0.88, false); bots.forEach(b => dress(b)); }, undefined, () => bots.forEach(b => dress(b)));
  }

  // ---------- карта Crid ----------
  const MAPFILE = 'lowpoly__fps__tdm__game__map_by_resoforge.glb';
  function loadMap() {
    (RANGE ? { load: (f, ok) => ok({ scene: buildArena() }) } : new THREE.GLTFLoader()).load(MAPFILE, g => {
      try { applyMap(g.scene); } catch (e) { console.log('карта', e); dbg('ошибка карты: ' + e.message); mapOK = true; mapBtn(); }
    }, e => { if (e && e.lengthComputable) setLoadProgress(e.loaded / e.total); }, () => { dbg('не загрузилась карта ' + MAPFILE); mapOK = true; mapBtn(); });
  }
  function asphaltTex(w, d) {                       // асфальт: зерно, пятна и трещины
    const c = document.createElement('canvas'); c.width = c.height = 256;
    const x = c.getContext('2d'); x.fillStyle = '#41444a'; x.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 6000; i++) { const v = 45 + Math.random() * 60 | 0; x.fillStyle = 'rgba(' + v + ',' + v + ',' + (v + 5) + ',.6)'; x.fillRect(Math.random() * 256, Math.random() * 256, 1 + Math.random() * 2, 1 + Math.random() * 2); }
    for (let i = 0; i < 5; i++) { x.fillStyle = 'rgba(25,25,28,.12)'; x.beginPath(); x.arc(Math.random() * 256, Math.random() * 256, 12 + Math.random() * 30, 0, 6.3); x.fill(); }
    x.strokeStyle = 'rgba(15,15,18,.55)'; x.lineWidth = 1;
    for (let i = 0; i < 4; i++) { let px = Math.random() * 256, py = Math.random() * 256; x.beginPath(); x.moveTo(px, py); for (let k = 0; k < 7; k++) { px += (Math.random() - 0.5) * 30; py += (Math.random() - 0.5) * 30; x.lineTo(px, py); } x.stroke(); }
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(w / 5, d / 5); t.anisotropy = 4; return t;
  }
  function applyMap(m) {
    const wrap = new THREE.Group(); wrap.add(m); m.updateMatrixWorld(true);
    let box = new THREE.Box3().setFromObject(wrap); const sz = box.getSize(new V());
    wrap.rotation.y = sz.x > sz.z ? Math.PI / 2 : 0;               // длинная сторона вдоль z (спавны по краям)
    wrap.scale.setScalar(76 / Math.max(sz.x, sz.z));
    wrap.updateMatrixWorld(true);
    const a = new V(), b = new V(), c = new V(), tris = [];
    let floorY = null, fa = 0;
    wrap.traverse(o => {                                           // собираем треугольники и ищем уровень пола
      if (!o.isMesh) return;
      const pos = o.geometry.attributes.position, idx = o.geometry.index, cnt = idx ? idx.count : pos.count;
      for (let t = 0; t < cnt; t += 3) {
        a.fromBufferAttribute(pos, idx ? idx.getX(t) : t).applyMatrix4(o.matrixWorld);
        b.fromBufferAttribute(pos, idx ? idx.getX(t + 1) : t + 1).applyMatrix4(o.matrixWorld);
        c.fromBufferAttribute(pos, idx ? idx.getX(t + 2) : t + 2).applyMatrix4(o.matrixWorld);
        tris.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
        const n = new V().crossVectors(b.clone().sub(a), c.clone().sub(a)), area = n.length() / 2;
        if (area > fa && Math.abs(n.y) / (n.length() || 1) > 0.95) { fa = area; floorY = a.y; }
      }
    });
    box = new THREE.Box3().setFromObject(wrap);
    const ctr = box.getCenter(new V()), dx = -ctr.x, dy = -(floorY === null ? box.min.y : floorY), dz = -ctr.z;
    wrap.position.set(dx, dy, dz); wrap.updateMatrixWorld(true);
    const bb = new THREE.Box3().setFromObject(wrap), cs = 0.5, x0 = bb.min.x, z0 = bb.min.z, nx = Math.ceil((bb.max.x - x0) / cs), nz = Math.ceil((bb.max.z - z0) / cs);
    const low = new Uint8Array(nx * nz), tall = new Uint8Array(nx * nz), oH = new Float32Array(nx * nz), oLo = new Float32Array(nx * nz).fill(99), layers = new Array(nx * nz);
    const cellK = (x, zz) => { const i = Math.floor((x - x0) / cs), j = Math.floor((zz - z0) / cs); return (i >= 0 && j >= 0 && i < nx && j < nz) ? i * nz + j : -1; };
    for (let t = 0; t < 0; t += 9) {                               // (старая растеризация отключена — теперь точная геометрия)
      const ax = tris[t] + dx, ay = tris[t + 1] + dy, az = tris[t + 2] + dz, bx = tris[t + 3] + dx, by = tris[t + 4] + dy, bz = tris[t + 5] + dz, cx = tris[t + 6] + dx, cy = tris[t + 7] + dy, cz = tris[t + 8] + dz;
      const ux = bx - ax, uy = by - ay, uz = bz - az, vx = cx - ax, vy = cy - ay, vz = cz - az;
      const nxv = uy * vz - uz * vy, nyv = uz * vx - ux * vz, nzv = ux * vy - uy * vx, nl = Math.hypot(nxv, nyv, nzv) || 1;
      const lo = Math.min(ay, by, cy), hi = Math.max(ay, by, cy), walk = Math.abs(nyv / nl) > 0.6;   // смотрит вверх — по нему можно ходить
      if (walk ? (hi > 14 || hi < -0.1) : (hi < 0.35 || lo > 1.9)) continue;
      const L = Math.max(Math.hypot(ax - bx, az - bz), Math.hypot(bx - cx, bz - cz), Math.hypot(cx - ax, cz - az)), st = Math.max(1, Math.ceil(L / 0.25));
      for (let u = 0; u <= st; u++) for (let v = 0; v <= st - u; v++) {
        const p = u / st, q = v / st, w = 1 - p - q, k = cellK(ax * w + bx * p + cx * q, az * w + bz * p + cz * q);
        if (k < 0) continue;
        if (walk) { const h = Math.round((ay * w + by * p + cy * q) * 10) / 10, Ls = layers[k] || (layers[k] = []); if (Ls.indexOf(h) < 0) Ls.push(h); }
        else { if (hi > oH[k]) oH[k] = hi; if (lo < oLo[k]) oLo[k] = lo; if (hi > 1.4) tall[k] = 1; }
      }
    }
    for (let k = 0; k < nx * nz; k++) low[k] = (oH[k] > 0.5 && oLo[k] < 1.8) ? 1 : 0;
    const rects = [];
    for (let i = 0; i < nx; i++) { let j = 0; while (j < nz) { if (!low[i * nz + j]) { j++; continue; } let k = j; while (k < nz && low[i * nz + k]) k++; rects.push({ x0: x0 + i * cs, x1: x0 + (i + 1) * cs, z0: z0 + j * cs, z1: z0 + k * cs, h: 3 }); j = k; } }
    colliders.forEach(o => scene.remove(o)); scene.children.filter(o => o.type === 'GridHelper').forEach(o => scene.remove(o));
    colliders.length = 0; walls.length = 0; solids.length = 0;
    const fl = new THREE.Mesh(new THREE.PlaneGeometry(bb.max.x - bb.min.x, bb.max.z - bb.min.z), new THREE.MeshStandardMaterial({ map: asphaltTex(bb.max.x - bb.min.x, bb.max.z - bb.min.z), color: 0xdddddd, roughness: 0.95, metalness: 0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    fl.rotation.x = -Math.PI / 2; fl.position.set((bb.min.x + bb.max.x) / 2, 0.01, (bb.min.z + bb.max.z) / 2); fl.receiveShadow = true;
    scene.add(fl); colliders.push(fl);
    scene.background = new THREE.Color(0x6f98c2); if (scene.fog) { scene.fog.color.set(0x8aa9c8); scene.fog.density = 0.014; }   // дневное небо                                  // белый пол
    const dk = new Set();
    scene.add(wrap); wrap.traverse(o => { if (o.isMesh) { colliders.push(o); o.castShadow = o.receiveShadow = true; (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => { if (m.color && !dk.has(m)) { dk.add(m); m.color.multiplyScalar(0.68); } }); } });   // карта темнее
    grid = { x0, z0, cs, nx, nz, low, tall, oH, oLo, layers, rects };
    { const sc = 4, cv = document.createElement('canvas'); cv.width = Math.ceil(nx * cs * sc); cv.height = Math.ceil(nz * cs * sc); const g2 = cv.getContext('2d'); g2.fillStyle = 'rgba(148,163,184,.4)'; rects.forEach(r => g2.fillRect((r.x0 - x0) * sc, (r.z0 - z0) * sc, (r.x1 - r.x0) * sc, (r.z1 - r.z0) * sc)); grid.cv = cv; grid.cvs = sc; }   // карта стен для радара
    tg = buildTG(tris, dx, dy, dz, bb); miniFromTG();
    buildNav();
    const xs = [-6, -3, 0, 3, 6];
    SPAWN.A = xs.map(x => freeNear(x, 32)); SPAWN.B = xs.map(x => freeNear(x, -32)); makePOIs();
    const f = Math.min(1, (bb.max.x - bb.min.x) / 2 * 0.6 / 30);   // маршруты ботов под ширину карты
    ['A', 'B'].forEach(t => LANES[t].forEach(l => l.forEach(pt => { pt.x *= f; })));
    if (!started) { bots.forEach(spawnAt); respawnPlayer(); }
    mapOK = true; mapBtn(); setGfx(gfxLevel);
  }

  function makeBot(team, idx) {
    const g = new THREE.Group(), inner = new THREE.Group(), vis = new THREE.Group(), shirt = COL[team];   // vis — запасной блочный бот
    g.add(inner); inner.add(vis);
    const part = (w, h, d, c, x, y, z) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardMaterial({ color: c }));
      m.position.set(x, y, z); m.castShadow = true; vis.add(m);
    };
    part(0.5, 0.6, 0.3, shirt, 0, 1.05, 0);
    part(0.35, 0.35, 0.35, 0xfca5a5, 0, 1.55, 0);
    part(0.15, 0.5, 0.15, shirt, -0.35, 1.1, 0.05);
    part(0.15, 0.15, 0.5, shirt, 0.25, 1.2, 0.25);
    part(0.08, 0.1, 0.6, 0x111111, 0.25, 1.25, 0.5);
    const leg = x => {
      const p = new THREE.Group(); p.position.set(x, 0.75, 0);
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.6, 0.18), new THREE.MeshStandardMaterial({ color: 0x334155 }));
      m.position.y = -0.3; p.add(m); vis.add(p); return p;
    };
    const hb = (w, h, d, x, y, zone) => {      // невидимые хитбоксы по зонам: голова, корпус, ноги, руки
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ visible: false }));
      m.position.set(x, y, 0); m.userData.hb = true; m.userData.zone = zone; if (zone === 'head') m.userData.isHead = true; inner.add(m);
    };
    hb(0.3, 0.3, 0.3, 0, 1.62, 'head'); hb(0.46, 0.62, 0.34, 0, 1.15, 'torso'); hb(0.46, 0.84, 0.3, 0, 0.42, 'leg'); hb(0.17, 0.6, 0.26, -0.32, 1.15, 'arm'); hb(0.17, 0.6, 0.26, 0.32, 1.15, 'arm');
    const lane = idx % 3;
    if (!squads[team][lane]) squads[team][lane] = { bots: [], turn: 0, wp: 0, arr: 0 };
    const stat = { name: NICKS[stats.length % NICKS.length], team, kills: 0, assists: 0, deaths: 0, ping: 40 + Math.floor(Math.random() * 86), id: 10000000 + Math.floor(Math.random() * 89999999) }; stats.push(stat);
    const b = { mesh: g, inner, vis, model: null, legs: null, stat, dmg: new Set(), team, idx, lane, sq: squads[team][lane], hp: 100, dead: false, respawn: 0,
      lL: leg(0.15), rL: leg(-0.15), path: [], goal: null, nextPath: 0, think: Math.random() * 0.2, react: 0, last: 0, target: null, anim: 0, walk: false, chk: -1,
      mt: 0, sdir: 1, jt: 2 + Math.random() * 5, jy: 0, vy: 0, cs: 1, crouch: false };
    b.sq.bots.push(b);
    scene.add(g); bots.push(b); spawnAt(b);
  }
  function spawnAt(b) {
    const s = SPAWN[b.team][Math.floor(Math.random() * 5)];
    b.mesh.position.set(s[0], 0, s[1]); b.mesh.rotation.y = b.team === 'A' ? Math.PI : 0;
    b.hp = 100; b.dead = false; b.mesh.visible = true; b.path = []; b.goal = null; b.target = null; b.ls = null; b.dmg.clear(); b.jy = 0; b.vy = 0; b.crouch = false; if (b.mc) setBotWeapon(b, rollWeapon());
  }
  const eye = b => new V(b.mesh.position.x, b.mesh.position.y + 1.5 * b.cs + b.jy, b.mesh.position.z);
  function turnTo(b, yaw, dt, rate) {
    const d = Math.atan2(Math.sin(yaw - b.mesh.rotation.y), Math.cos(yaw - b.mesh.rotation.y)), st = (rate || 6) * dt;
    b.mesh.rotation.y += Math.max(-st, Math.min(st, d));
  }
  function follow(b, goal, dt, speed) {
    const pos = b.mesh.position;
    if (!b.goal || b.goal.distanceTo(goal) > 2 || b.nextPath <= 0) { b.goal = goal.clone(); b.path = findPath(pos, goal); b.nextPath = 1.5; }
    const w = b.path[0];
    if (!w) return;
    const dx = w.x - pos.x, dz = w.z - pos.z, d = Math.hypot(dx, dz);
    if (d < 0.8) { b.path.shift(); return; }
    pos.x += dx / d * speed * dt; pos.z += dz / d * speed * dt;
    resolve(pos, 0.4, pos.y);
    turnTo(b, Math.atan2(dx, dz), dt); b.walk = true;
  }
  function perceive(b) {
    const pos = b.mesh.position, fx = Math.sin(b.mesh.rotation.y), fz = Math.cos(b.mesh.rotation.y);
    let best = null, bd = 1e9;
    const foes = bots.filter(o => !o.dead && o.team !== b.team).map(o => ({ pos: o.mesh.position, bot: o }));
    if (b.team === 'B' && !player.dead) foes.push({ pos: player.pos, ply: true });
    foes.forEach(e => {
      const dx = e.pos.x - pos.x, dz = e.pos.z - pos.z, d = Math.hypot(dx, dz);
      if (d > 45 || d >= bd) return;
      if (d > 7 && (dx * fx + dz * fz) / d < 0.35) return;            // вне поля зрения
      if (los(eye(b), new V(e.pos.x, e.ply ? e.pos.y - 0.2 : 1.3, e.pos.z))) { best = e; bd = d; }
    });
    if (best && !b.target) b.react = 0.3 + Math.random() * 0.4;       // время реакции
    b.target = best;
    if (best) intel[b.team] = { pos: new V(best.pos.x, best.ply ? best.pos.y - player.currentHeight : best.pos.y, best.pos.z), t: T };   // сообщил команде
  }
  function damageBot(o, dmg, team, from, byPlayer, who) {
    if (o.dead) return;
    o.hp -= dmg; if (who) o.dmg.add(who);
    if (who === me) { const r = gave.get(o.stat) || { dmg: 0, hits: 0 }; r.dmg += dmg; r.hits++; gave.set(o.stat, r); }
    intel[o.team] = { pos: new V(from.x, 0, from.z), t: T };
    if (o.hp <= 0) {
      o.dead = true; o.mesh.visible = false; o.respawn = 3; score[team]++; o.stat.deaths++; o.ls = null; if (who) feed(who, o.stat);
      if (who) { who.kills++; o.dmg.forEach(a => { if (a !== who && a.team === who.team) a.assists++; }); }   // П: бил, а добил сокомандник
      if (byPlayer) { player.score++; updateUI(); }
    }
  }
  function hurt(d, who) {
    if (player.dead || over) return;
    player.hp = Math.max(0, player.hp - d); updateUI(); if (who) { mine.add(who); const r = took.get(who) || { dmg: 0, hits: 0 }; r.dmg += d; r.hits++; took.set(who, r); }
    const h = document.getElementById('hurt'); h.style.opacity = 1; setTimeout(() => { h.style.opacity = 0; }, 80);
    if (player.hp <= 0) { player.dead = true; respawnIn = 3; score.B++; me.deaths++; if (who) { feed(who, me); showCard(who); } if (who) { who.kills++; mine.forEach(a => { if (a !== who) a.assists++; }); } document.getElementById('msg').textContent = 'ВЫ УБИТЫ'; }
  }
  function respawnPlayer() {
    unscope();
    const s = (sideOfTeam('A') === 'T' ? SPAWN.B : SPAWN.A)[Math.floor(Math.random() * 5)];
    player.pos.set(s[0], 1.6, s[1]); hopMul = 1; player.vel.set(0, 0, 0); player.hp = 100; player.dead = false;
    resetLoadout(); openShop(); cameraYaw = sideOfTeam('A') === 'T' ? Math.PI : 0; cameraPitch = 0;
    mine.clear(); took.clear(); gave.clear(); const kc = document.getElementById('kcard'); if (kc) kc.style.display = 'none';
    document.getElementById('msg').textContent = ''; updateUI();
  }

  window.updateBots = function (dt) {
    if (!started || over) return;
    T += dt; timeLeft -= dt;
    if (timeLeft <= 0) endMatch();
    bots.forEach(b => {
      if (b.dead) { b.respawn -= dt; if (b.respawn <= 0) spawnAt(b); return; }
      const pos = b.mesh.position;
      b.walk = false; b.react -= dt; b.nextPath -= dt; b.think -= dt;
      if (b.think <= 0) { b.think = 0.2 + Math.random() * 0.1; perceive(b); }
      if (b.target) {
        const e = b.target, dx = e.pos.x - pos.x, dz = e.pos.z - pos.z, d = Math.hypot(dx, dz);
        turnTo(b, Math.atan2(dx, dz), dt, 9);
        const BX = BW[b.wp] || BW.rifle;
        b.mt -= dt;                                   // каждые ~1 с: присесть / стрейфить / иногда подпрыгнуть
        if (b.mt <= 0) { b.mt = 0.6 + Math.random() * 1.2; b.sdir = Math.random() < 0.5 ? -1 : 1; b.crouch = !BX.melee && d > 14 && Math.random() < 0.5; if (!b.crouch && b.jy === 0 && Math.random() < 0.12) b.vy = 5.5; }
        if (!BX.melee && !b.crouch && d > 5) { pos.x += -dz / d * b.sdir * 2.6 * dt; pos.z += dx / d * b.sdir * 2.6 * dt; resolve(pos, 0.4, pos.y); b.walk = true; }
        if (b.react <= 0 && T - b.last > BX.int && (!BX.melee || d < 1.9)) {
          b.last = T;
          const pr = BX.melee ? 0.9 : Math.max(0.08, 0.55 - d * 0.012) * BX.acc * (d > BX.range ? 0.3 : 1) * (b.crouch ? 1.25 : 1) * (b.jy > 0 ? 0.4 : 1) * (b.walk ? 0.8 : 1);
          if (Math.random() < pr) e.ply ? hurt(BX.dp, b.stat) : damageBot(e.bot, BX.db, b.team, pos, false, b.stat);
        }
        if (BX.melee ? d > 1.5 : d > 22) follow(b, e.ply ? new V(e.pos.x, e.pos.y - player.currentHeight, e.pos.z) : e.pos, dt, BX.melee ? 6.5 : 4.5);   // с ножом бегут вплотную
      } else {
        const it = intel[b.team];
        if (it && T - it.t < 10 && b.chk !== it.t && Math.hypot(it.pos.x - pos.x, it.pos.z - pos.z) < 40) {
          b.crouch = false; follow(b, it.pos, dt, 5.5);                                  // проверить позицию вместе с командой
          if (Math.hypot(it.pos.x - pos.x, it.pos.z - pos.z) < 3.5) b.chk = it.t;
        } else {
          const sq = b.sq, wps = LANES[b.team][b.lane], alive = sq.bots.filter(x => !x.dead).length;
          while (sq.bots[sq.turn].dead) sq.turn = (sq.turn + 1) % sq.bots.length;
          if (sq.bots[sq.turn] === b) {                                // идёт один, остальные держат углы
            const g = wps[sq.wp % wps.length];
            b.crouch = false; follow(b, g, dt, 5);
            if (Math.hypot(g.x - pos.x, g.z - pos.z) < 3.5) {
              sq.arr++; sq.turn = (sq.turn + 1) % sq.bots.length;
              if (sq.arr >= alive) { sq.arr = 0; sq.wp++; }
            }
          } else { b.crouch = Math.sin(T * 0.3 + b.idx * 3) > 0.4; turnTo(b, (b.team === 'A' ? Math.PI : 0) + Math.sin(T * 0.9 + b.idx * 2) * 1.1, dt, 3); }
        }
      }
      if (grid) pos.y = groundAt(pos.x, pos.z, pos.y);
      b.jt -= dt;                                       // прыжки на бегу + физика
      if (b.walk && b.jt <= 0) { b.jt = 3 + Math.random() * 6; if (!b.crouch && b.jy === 0 && Math.random() < 0.35) b.vy = 5.5; }
      if (b.jy > 0 || b.vy > 0) { b.vy -= 18 * dt; b.jy = Math.max(0, b.jy + b.vy * dt); if (b.jy === 0) b.vy = 0; }
      b.cs += (((b.crouch && !(b.act && b.act.crouch)) ? 0.78 : 1) - b.cs) * Math.min(1, 10 * dt);
      b.inner.position.y = b.jy; b.inner.scale.y = b.cs;
      b.anim += (b.walk ? dt * 9 : 0);
      const sw = b.walk ? Math.sin(b.anim) * 0.6 : 0;
      b.lL.rotation.x = sw; b.rL.rotation.x = -sw;
      if (b.legs) b.legs.forEach((l, i) => { if (l) l.o.quaternion.copy(new THREE.Quaternion().setFromAxisAngle(l.axis, i ? -sw : sw).multiply(l.base)); });
      if (b.mixer) animate(b, dt);
      if (b.mc) mcAnim(b, sw, dt);
    });
    const t = Math.max(0, Math.ceil(timeLeft));
    document.getElementById('sa').textContent = score.A; document.getElementById('sb').textContent = score.B;
    document.getElementById('st').textContent = Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0');
  };
  function tabUI() {
    const css = document.createElement('style');
    css.textContent = '#tab{position:absolute;top:0;left:0;width:100%;height:100%;z-index:150;background:rgba(0,0,0,.45);display:none;flex-direction:column;justify-content:center;align-items:center;font-family:sans-serif;color:#fff;pointer-events:none}' +
      '#tabw{display:flex;width:min(1000px,96vw);background:rgba(15,15,18,.9)}#tabw>div{flex:1;min-width:0}#tabw>div+div{border-left:2px solid rgba(255,255,255,.15)}' +
      '.t{display:flex;justify-content:space-between;padding:6px 12px;font:800 19px sans-serif}.r{display:flex;align-items:center;padding:4px 12px;font-size:13px;color:#cbd5e1}' +
      '.r.h{color:#94a3b8}.r.me{background:rgba(255,255,255,.14);color:#fff}.r i{width:24px;font-style:normal}.r span{flex:1;overflow:hidden;white-space:nowrap}.r b{width:42px;text-align:center;font-weight:600}' +
      '#tabf{width:min(1000px,96vw);padding:6px 12px;background:rgba(15,15,18,.9);font-size:13px;color:#cbd5e1;box-sizing:border-box}';
    document.head.appendChild(css);
    const d = document.createElement('div');
    d.id = 'tab';
    d.innerHTML = '<div id="tabw"><div id="tabA"></div><div id="tabB"></div></div><div id="tabf">Командный бой 5х5 | Crid | Россия</div>';
    document.body.appendChild(d);
  }
  function fillTab() {                            // таблица: в конце матча и по кнопке статистики
    const rows = t => stats.filter(x => x.team === t).sort((a, b) => b.kills - a.kills).map((x, i) =>
      '<div class="r' + (x === me ? ' me' : '') + '"><i>' + (i + 1) + '</i><span>' + x.name + '</span><b>' + x.kills + '</b><b>' + x.assists + '</b><b>' + x.deaths + '</b><b>' + x.ping + '</b></div>').join('');
    const head = '<div class="r h"><i>#</i><span>Имя</span><b>У</b><b>П</b><b>С</b><b>Пинг</b></div>';
    const ctA = sideOfTeam('A') === 'CT';
  document.getElementById('tabA').innerHTML = '<div class=\"t\" style=\"color:' + (ctA ? '#7aa7ff' : '#f59e0b') + '\"><span>' + (ctA ? 'Спецназ (КТ)' : 'Террористы (Т)') + '</span><b>' + score.A + '</b></div>' + head + rows('A');
    document.getElementById('tabB').innerHTML = '<div class=\"t\" style=\"color:' + (ctA ? '#f59e0b' : '#7aa7ff') + '\"><span>' + (ctA ? 'Террористы (Т)' : 'Спецназ (КТ)') + '</span><b>' + score.B + '</b></div>' + head + rows('B');
  }
  function endMatch() {
    over = true; tabOn = false; fillTab();
    document.getElementById('res').textContent = score.A > score.B ? 'ПОБЕДА' : score.A < score.B ? 'ПОРАЖЕНИЕ' : 'НИЧЬЯ';
    document.getElementById('resd').textContent = 'Счёт ' + score.A + ' : ' + score.B + ' · Ваши убийства: ' + me.kills;
    try {                                                              // место среди своей команды по убийствам — для наград в меню
      const team = stats.filter(x => x.team === 'A'), place = 1 + team.filter(x => x !== me && (x.kills > me.kills || (x.kills === me.kills && x.deaths < me.deaths))).length;
      localStorage.setItem('lastMatch', JSON.stringify({ ts: Date.now(), place, kills: me.kills, deaths: me.deaths, assists: me.assists, headKills: MS.headKills, hits: MS.hits, headHits: MS.headHits, wk: MS.wk, win: score.A > score.B ? 1 : score.A < score.B ? -1 : 0, applied: false, level: _prof.level || 1,
        rows: stats.map(x => ({ n: x.name, t: x.team, k: x.kills, a: x.assists, d: x.deaths, p: x.ping, me: x === me ? 1 : 0 })), sc: { A: score.A, B: score.B }, map: 'Crid', mode: BOMB ? 'Закладка бомбы' : 'Командный бой', sideA: sideOfTeam('A') }));
    } catch (e) {}
    const tab = document.getElementById('tab');
    tab.style.display = 'flex';
    setTimeout(() => { location.href = 'menu.html?rewards=1'; }, 6000);   // таблица матча 6 секунд, дальше — экран наград в меню   // таб висит 7 секунд
  }

  // киллчат: ник убийцы, череп, ник убитого
  const tc = t => t === 'A' ? '#60a5fa' : '#f59e0b';
  function feed(k, v) {
    const kf = document.getElementById('kf'), d = document.createElement('div');
    d.className = 'k' + (k === me || v === me ? ' me' : '');
    d.innerHTML = '<span style="color:' + tc(k.team) + '">' + k.name + '</span> 💀 <span style="color:' + tc(v.team) + '">' + v.name + '</span>';
    kf.appendChild(d);
    while (kf.children.length > 5) kf.removeChild(kf.firstChild);
    setTimeout(() => { d.style.opacity = 0; setTimeout(() => d.remove(), 500); }, 5000);
  }
  function uiExtra() {
    uiWeapons(); botPanel(); botCopy(); exitBtn(); gfxUI(); fixShop();
    const css = document.createElement('style');
    css.textContent = '#kf{position:absolute;right:138px;top:68px;z-index:20;display:flex;flex-direction:column;align-items:flex-end;gap:3px;pointer-events:none}' +
      '.k{background:rgba(15,23,42,.72);border-radius:6px;padding:2px 8px;font:700 12px sans-serif;color:#fff;transition:opacity .5s}.k.me{outline:1px solid rgba(255,255,255,.7)}' +
      '#sbtn{position:absolute;right:138px;top:20px;z-index:160;width:38px;height:38px;border-radius:50%;border:1px solid rgba(255,255,255,.4);background:rgba(15,23,42,.78);display:flex;flex-direction:column;align-items:flex-start;justify-content:center;gap:3px;padding:0 0 0 10px}' +
      '#sbtn i{display:block;height:2.5px;background:#fff;border-radius:2px}#sbtn i:nth-child(1){width:10px}#sbtn i:nth-child(2){width:14px}#sbtn i:nth-child(3){width:18px}';
    document.head.appendChild(css);
    const kf = document.createElement('div'); kf.id = 'kf'; document.body.appendChild(kf);
    const sb = document.createElement('button');
    sb.id = 'sbtn'; sb.className = 'interactive-ui'; sb.innerHTML = '<i></i><i></i><i></i>';
    const toggle = () => { if (over) return; tabOn = !tabOn; if (tabOn) fillTab(); document.getElementById('tab').style.display = tabOn ? 'flex' : 'none'; };
    sb.addEventListener('touchstart', e => { e.preventDefault(); toggle(); }, { passive: false });
    sb.addEventListener('click', toggle);
    document.body.appendChild(sb);
    setInterval(() => { if (tabOn && !over) fillTab(); }, 500);
  }

  // мини-карта: стены, сектор обзора, свои — синие, я — белый.
  // Враг виден на экране → красная точка; пропал из виду → пустое кольцо на последнем месте, тает 3 секунды.
  window.renderMinimap = function () {
    const ctx = document.getElementById('minimap-canvas').getContext('2d'), c = 55, k = 1.4;
    camera.updateMatrixWorld();
    ctx.clearRect(0, 0, 110, 110);
    ctx.save(); ctx.beginPath(); ctx.arc(c, c, 54, 0, 6.283); ctx.clip();
    const px = player.pos.x, pz = player.pos.z;
    ctx.fillStyle = 'rgba(148,163,184,.4)';
    if (grid && grid.cv) ctx.drawImage(grid.cv, c + (grid.x0 - px) * k, c + (grid.z0 - pz) * k, grid.nx * grid.cs * k, grid.nz * grid.cs * k); else solids.forEach(s => ctx.fillRect(c + (s.x0 - px) * k, c + (s.z0 - pz) * k, (s.x1 - s.x0) * k, (s.z1 - s.z0) * k));
    const ang = Math.atan2(-Math.cos(cameraYaw), -Math.sin(cameraYaw)), hf = Math.atan(Math.tan(camera.fov * 0.5 * Math.PI / 180) * camera.aspect);
    ctx.fillStyle = 'rgba(255,255,255,.16)'; ctx.beginPath(); ctx.moveTo(c, c); ctx.arc(c, c, 42, ang - hf, ang + hf); ctx.closePath(); ctx.fill();
    const dot = (x, y, col, r) => { ctx.fillStyle = col; ctx.beginPath(); ctx.arc(x, y, r, 0, 6.283); ctx.fill(); };
    const ring = (x, y, a) => { ctx.strokeStyle = 'rgba(239,68,68,' + a + ')'; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.arc(x, y, 2.7, 0, 6.283); ctx.stroke(); };
    bots.forEach(b => {
      if (b.dead) return;
      const bx = b.mesh.position.x, bz = b.mesh.position.z;
      if (b.team === 'A') { dot(c + (bx - px) * k, c + (bz - pz) * k, '#3b82f6', 3.2); return; }
      const v = new V(bx, 1.2, bz), q = v.clone().project(camera);
      const mine = !player.dead && q.z < 1 && Math.abs(q.x) < 1 && Math.abs(q.y) < 1 && los(camera.position, v);
      if (mine || bots.some(a => !a.dead && a.team === 'A' && a.target && a.target.bot === b)) b.ls = { x: bx, z: bz, t: T };   // вижу я или кто-то из своих
      const l = b.ls;
      if (!l) return;
      if (T - l.t < 0.1) dot(c + (bx - px) * k, c + (bz - pz) * k, '#ef4444', 3.4);
      else if (T - l.t < 3) ring(c + (l.x - px) * k, c + (l.z - pz) * k, 1 - (T - l.t) / 3);
    });
    ctx.restore();
    dot(c, c, '#fff', 4);
    ctx.fillStyle = '#fff'; ctx.beginPath();                                    // стрелка: куда смотрю
    ctx.moveTo(c + Math.cos(ang) * 14, c + Math.sin(ang) * 14);
    ctx.lineTo(c + Math.cos(ang + 2.6) * 7, c + Math.sin(ang + 2.6) * 7); ctx.lineTo(c + Math.cos(ang - 2.6) * 7, c + Math.sin(ang - 2.6) * 7);
    ctx.closePath(); ctx.fill();
  };

  // ---------- оружие: колесо выбора, магазин на 10 секунд, хитмаркер ----------
  const WS = { rifle: { mag: 30, int: 110, name: 'AK-47', spd: 6.2 }, pistol: { mag: 12, int: 190, name: '', spd: 6.8 }, knife: { mag: 0, int: 550, name: 'НОЖ', spd: 7.8 } };   // spd — скорость бега
  const PN = { usp: 'USP-S', deagle: 'Desert Eagle', glock: 'Glock', p250: 'P250' };
  const loadout = { pistol: 'usp', primary: 'rifle', knife: 'knife' }, store = { rifle: { mag: PRIM.rifle.mag, res: PRIM.rifle.res }, pistol: { mag: PIST.usp.mag, res: PIST.usp.res } };
  const wname = () => curW === 'pistol' ? PIST[loadout.pistol].name : curW === 'rifle' ? PRIM[loadout.primary].name : curW === 'knife' ? KNV[loadout.knife || 'knife'].name : WS[curW].name;
  function equip(slot) {
    if ((slot === 'rifle' && !hasPrim) || (slot === 'pistol' && !hasPist)) return;
    unscope();
    if (store[curW]) { store[curW].mag = player.ammoInMag; store[curW].res = player.reserveAmmo; }
    curW = slot;
    const w = slot === 'rifle' ? PRIM[loadout.primary] : slot === 'pistol' ? PIST[loadout.pistol] : WS[slot], st = store[slot] || { mag: 0, res: 0 };
    player.maxMag = w.mag; player.ammoInMag = st.mag; player.reserveAmmo = st.res; player.shootInterval = w.int; player.isReloading = false;
    document.getElementById('weapon-name').innerText = ''; updateUI();
    wswIcon();
    if (window.HW_set) window.HW_set(slot === 'pistol' ? skinKey(loadout.pistol) : slot === 'rifle' ? loadout.primary : slot === 'knife' ? skinKey(loadout.knife || 'knife') : slot);
  }
  window.GAME_SET = n => {                          // переключение из ⚙ тоже меняет оружие в игре (нож бьёт, а не стреляет)
    if (PN[n]) { loadout.pistol = n; if (curW === 'pistol') { document.getElementById('weapon-name').innerText = ''; wswIcon(); if (window.HW_set) window.HW_set(skinKey(n)); } else equip('pistol'); }
    else if (n !== curW) equip(n); else if (window.HW_set) window.HW_set(n);
  };
  function resetLoadout() {
    hasPrim = true; hasPist = true;
    if (BOMB && bm) return bombResetLoadout(); store.rifle = { mag: PRIM[loadout.primary].mag, res: PRIM[loadout.primary].res }; store.pistol = { mag: PIST[loadout.pistol].mag, res: PIST[loadout.pistol].res }; curW = 'knife'; equip('rifle'); }
  window.updateUI = function () {
    document.getElementById('hp-val').innerText = Math.round(player.hp);
    document.getElementById('hp-bar-fill').style.width = player.hp + '%';
    document.getElementById('score-val').innerText = player.score;
    document.getElementById('ammo-count').innerText = curW === 'knife' ? '—' : player.ammoInMag + ' / ' + player.reserveAmmo;
  };
  window.reloadAmmo = function () {
    if (curW === 'knife' || player.isReloading || player.reserveAmmo <= 0 || player.ammoInMag === player.maxMag) return;
    player.isReloading = true; if (window.HW_stop) window.HW_stop(); document.getElementById('weapon-name').innerText = 'ПЕРЕЗАРЯДКА...';
    const w = curW;
    setTimeout(() => {
      if (curW !== w) return;
      const take = Math.min(player.maxMag - player.ammoInMag, player.reserveAmmo);
      player.ammoInMag += take; player.reserveAmmo -= take; player.isReloading = false;
      document.getElementById('weapon-name').innerText = ''; updateUI();
    }, w === 'pistol' ? 1200 : 1500);
  };
  function knifeHit(now) {
    if (window.HW_stop) window.HW_stop();
    player.lastShootTime = now; weaponContainer.position.z = 0.08;
    const fx = -Math.sin(cameraYaw), fz = -Math.cos(cameraYaw);
    let best = null, bd = 1e9;
    bots.forEach(b => {
      if (b.dead || b.team === 'A') return;
      const dx = b.mesh.position.x - player.pos.x, dz = b.mesh.position.z - player.pos.z, d = Math.hypot(dx, dz);
      if (d < 1.9 && (dx * fx + dz * fz) / (d || 1) > 0.5 && d < bd && (!tg || los(camera.position, new V(b.mesh.position.x, b.mesh.position.y + 1.1, b.mesh.position.z)))) { bd = d; best = b; }   // через стену не ударить
    });
    if (best) { damageBot(best, 55, 'A', player.pos, true, me); hm(best.dead); }
  }
  let hmT = null;
  function hm(kill) {                              // белый хитмаркер — попал, красный — убил
    const el = document.getElementById('hm'); if (!el) return;
    el.style.color = kill ? '#ef4444' : '#fff'; el.style.opacity = 1;
    clearTimeout(hmT); hmT = setTimeout(() => { el.style.opacity = 0; }, kill ? 320 : 150);
  }
  function openShop() { shopEnd = performance.now() + (BOMB && bm ? (Math.max(0.5, bm.t) + bm.C.shopAfter) * 1000 + 300 : RANGE ? 1e12 : 10000); }
  function shopTick() {
    const cart = document.getElementById('cart'), shop = document.getElementById('shop');
    if (!cart) return;
    const left = Math.max(0, (shopEnd - performance.now()) / 1000), on = left > 0 && started && !over && !player.dead;
    cart.style.display = on ? 'flex' : 'none';
    if (!on) { shop.style.display = 'none'; return; }
    if (shop.style.display === 'block') {
      document.getElementById('shT').textContent = 'Покупка оружия 00:' + String(Math.ceil(left)).padStart(2, '0');
      document.getElementById('shB').firstChild.style.width = (left / 10 * 100) + '%';
    }
  }
  function showCard(k) {                           // мини-меню: кто убил, чем, сколько урона
    const c = document.getElementById('kcard'); if (!c) return;
    const t = took.get(k) || { dmg: 0, hits: 0 }, g = gave.get(k) || { dmg: 0, hits: 0 };
    document.getElementById('kcn').textContent = k.name; document.getElementById('kci').textContent = 'ID: ' + k.id; document.getElementById('kcw').textContent = k.weapon || 'AK-47';
    document.getElementById('kcs').innerHTML = Math.round(t.dmg) + ' урона получено | ' + t.hits + ' попаданий<br>' + Math.round(g.dmg) + ' урона нанесено | ' + g.hits + ' попаданий';
    c.style.display = 'flex';
  }
  function uiCard() {
    const css = document.createElement('style');
    css.textContent = '#kcard{position:absolute;left:50%;bottom:14px;width:340px;margin-left:-170px;transform:rotate(-3deg);z-index:35;display:none;align-items:center;gap:10px;background:#3b3d4a;border:2px solid #3b82f6;border-radius:4px;padding:8px 10px;color:#fff;font-family:sans-serif;pointer-events:none;box-sizing:border-box}' +
      '#kcard canvas{width:52px;height:52px;image-rendering:pixelated;background:#22c3e0;flex:none}#kcn{font-size:17px}#kci{font-size:11px;opacity:.8}#kcw{font-size:12px;opacity:.7;margin:2px 0}#kcs{font-size:11px}';
    document.head.appendChild(css);
    const d = document.createElement('div'); d.id = 'kcard';
    d.innerHTML = '<canvas id="kca" width="8" height="8"></canvas><div><b id="kcn"></b><div id="kci"></div><div id="kcw"></div><div id="kcs"></div></div>';
    document.body.appendChild(d);
    const x = document.getElementById('kca').getContext('2d');
    x.fillStyle = '#c68642'; x.fillRect(0, 0, 8, 8); x.fillStyle = '#141414'; x.fillRect(0, 0, 8, 2); x.fillRect(0, 2, 1, 2); x.fillRect(7, 2, 1, 2);
    x.fillStyle = '#fff'; x.fillRect(1, 4, 2, 1); x.fillRect(5, 4, 2, 1); x.fillStyle = '#2b3a8a'; x.fillRect(2, 4, 1, 1); x.fillRect(5, 4, 1, 1); x.fillStyle = '#7a4a24'; x.fillRect(3, 6, 2, 1);
  }
  function uiWeapons() {
    uiCard();
    const css = document.createElement('style');
    css.textContent = '#ammo-panel{min-width:112px;box-sizing:border-box}' +
      '#hm{position:absolute;left:50%;top:50%;width:0;height:0;z-index:25;pointer-events:none;opacity:0;color:#fff}' +
      '#hm i{position:absolute;left:-6px;top:-1px;width:12px;height:2.5px;background:currentColor;box-shadow:0 0 2px #000}' +
      '#hm i:nth-child(1){transform:translate(-13px,-13px) rotate(45deg)}#hm i:nth-child(2){transform:translate(13px,-13px) rotate(-45deg)}#hm i:nth-child(3){transform:translate(-13px,13px) rotate(-45deg)}#hm i:nth-child(4){transform:translate(13px,13px) rotate(45deg)}' +
      '#wheel{position:absolute;left:50%;top:50%;width:200px;height:200px;margin:-100px 0 0 -100px;border-radius:50%;background:rgba(15,23,42,.72);z-index:40;display:none;pointer-events:none;color:#fff;font:700 13px sans-serif}' +
      '#wheel div{position:absolute;left:50%;top:50%;width:70px;height:46px;margin:-23px 0 0 -35px;border-radius:10px;display:flex;flex-direction:column;align-items:center;justify-content:center;opacity:.6;font-size:18px}#wheel div span{font-size:12px}#wheel div.on{opacity:1;background:rgba(255,255,255,.25)}' +
      '#wsw{position:absolute;right:236px;bottom:96px;z-index:30;width:60px;height:60px;border-radius:50%;border:1px solid rgba(255,255,255,.5);background:rgba(15,23,42,.78);color:#fff;font:700 10px sans-serif;line-height:1.1;padding:0}' +
      '#cart{position:absolute;left:18px;bottom:20px;z-index:30;width:46px;height:46px;border-radius:50%;border:1px solid rgba(255,255,255,.5);background:rgba(15,23,42,.75);font-size:22px;display:none;align-items:center;justify-content:center}' +
      '#shop{position:absolute;top:0;left:0;width:100%;height:100%;z-index:120;background:rgba(10,12,18,.9);color:#fff;font-family:sans-serif;display:none}' +
      '#shT{position:absolute;left:14px;top:8px;font-size:14px}#shB{position:absolute;left:14px;right:60px;top:30px;height:4px;background:#333}#shB i{display:block;height:100%;background:#fff}' +
      '#shX{position:absolute;right:14px;top:6px;font-size:26px}#shC{position:absolute;left:14px;right:14px;top:48px;bottom:8px;display:flex;gap:10px;align-items:flex-start;overflow-y:auto;-webkit-overflow-scrolling:touch;touch-action:pan-y;overscroll-behavior:contain}#shop{touch-action:pan-y}' +
      '#shC .col{flex:1}#shC h4{margin:0 0 4px;font-size:12px;color:#94a3b8}#shC .it{padding:9px 8px;margin-bottom:4px;touch-action:manipulation;background:rgba(255,255,255,.1);border-radius:6px;font-size:13px}';
    document.head.appendChild(css);
    const d = document.createElement('div');
    d.innerHTML = '<div id="hm"><i></i><i></i><i></i><i></i></div>' +
      '<div id="wheel"><div id="wk" style="margin-left:-105px"><span>Нож</span></div><div id="wp" style="margin-left:35px"><span>Пистолет</span></div><div id="wr" style="margin-top:47px"><span>Автомат</span></div></div>' +
      '<button id="cart" class="interactive-ui">🛒</button><button id="wsw" class="interactive-ui">AK-47</button>' +
      '<div id="shop" class="interactive-ui"><div id="shT"></div><div id="shB"><i></i></div><div id="shX">✕</div><div id="shC"><div class="col"><h4>Пистолеты</h4><div class="it" data-p="usp">USP-S</div><div class="it" data-p="deagle">Desert Eagle</div><div class="it" data-p="glock">Glock</div><div class="it" data-p="p250">P250</div></div><div class="col"><h4>Винтовки и дробовики</h4><div class="it" data-r="rifle">AK-47</div><div class="it" data-r="awp">AWP</div><div class="it" data-r="m4a4">M4A4</div><div class="it" data-r="m16">M16A4</div><div class="it" data-r="m249">M249</div><div class="it" data-r="mossberg">Mossberg 590</div><div class="it" data-r="m870">M870</div></div><div class="col"><h4>Ножи</h4><div class="it" data-k="knife">Нож</div><div class="it" data-k="m9">M9 Bayonet</div></div></div></div>';
    document.body.appendChild(d);
    const $ = id => document.getElementById(id), shop = $('shop'), cart = $('cart');
    const toggle = () => { shop.style.display = shop.style.display === 'block' ? 'none' : 'block'; };
    cart.addEventListener('touchstart', e => { e.preventDefault(); toggle(); }, { passive: false });
    cart.addEventListener('click', toggle);
    $('shX').addEventListener('click', () => { shop.style.display = 'none'; });
    shop.addEventListener('click', e => {
      const it = e.target.closest('.it');
      if (!it || player.dead) return;
      if (it.dataset.p) { loadout.pistol = it.dataset.p; store.pistol = { mag: PIST[loadout.pistol].mag, res: PIST[loadout.pistol].res }; curW = 'knife'; equip('pistol'); }
      else if (it.dataset.k) { loadout.knife = it.dataset.k; curW = 'rifle'; equip('knife'); }
      else { loadout.primary = it.dataset.r; store.rifle = { mag: PRIM[loadout.primary].mag, res: PRIM[loadout.primary].res }; curW = 'knife'; equip('rifle'); }
      shop.style.display = 'none';
    });
    // колесо оружия: зажми панель патронов и потяни — влево нож, вверх или вправо пистолет, вниз винтовка
    const ap = $('ammo-panel'), wheel = $('wheel'), ids = { knife: 'wk', pistol: 'wp', rifle: 'wr' };
    ap.classList.add('interactive-ui');
    let sx = 0, sy = 0, pk = null;
    const choose = (dx, dy) => Math.hypot(dx, dy) < 22 ? null : Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 'knife' : 'pistol') : (dy > 0 ? 'rifle' : null);
    const mark = k => { for (const n in ids) $(ids[n]).classList.toggle('on', n === k); };
    for (const el of [ap, $('wsw')]) el.addEventListener('touchstart', e => { const t = e.changedTouches[0]; sx = t.clientX; sy = t.clientY; pk = null; mark(null); wheel.style.display = 'block'; e.preventDefault(); }, { passive: false });
    for (const el of [ap, $('wsw')]) el.addEventListener('touchmove', e => { const t = e.changedTouches[0]; pk = choose(t.clientX - sx, t.clientY - sy); mark(pk); e.preventDefault(); }, { passive: false });
    const done = () => { wheel.style.display = 'none'; if (pk && pk !== curW && !player.dead) equip(pk); pk = null; };
    for (const el of [ap, $('wsw')]) el.addEventListener('touchend', done); for (const el of [ap, $('wsw')]) el.addEventListener('touchcancel', done);
  }

  // ---------- игрок: движение с коллизиями ----------
  window.updatePlayer = function (dt) {
    shopTick();
    player.speed = WS[curW].spd * (player.isCrouching ? 0.5 : 1);
    if (player.dead && (respawnIn -= dt) <= 0 && !over) respawnPlayer();
    player.vel.y -= 22 * dt;
    const mv = (player.dead || bLk) ? { x: 0, y: 0 } : moveJoystick;
    const move = new V(mv.x, 0, -mv.y).normalize().applyEuler(new THREE.Euler(0, cameraYaw, 0, 'YXZ'));
    player.pos.x += move.x * player.speed * dt; player.pos.z += move.z * player.speed * dt; player.pos.y += player.vel.y * dt;
    player.currentHeight = THREE.MathUtils.lerp(player.currentHeight, player.targetHeight, 12 * dt);
    resolve(player.pos, 0.4, player.pos.y - player.currentHeight);
    const gy = groundAt(player.pos.x, player.pos.z, player.pos.y - player.currentHeight, 0.55, true);
    if (player.pos.y - player.currentHeight <= gy) { player.pos.y = gy + player.currentHeight; player.vel.y = 0; player.onGround = true; }
    else if (Math.abs(player.vel.y) > 0.5) player.onGround = false;
    recoilPitch = THREE.MathUtils.lerp(recoilPitch, 0, 10 * dt);
    recoilYaw = THREE.MathUtils.lerp(recoilYaw, 0, 10 * dt);
    weaponContainer.position.z = THREE.MathUtils.lerp(weaponContainer.position.z, 0, 12 * dt);
    camera.rotation.y = cameraYaw + recoilYaw; camera.rotation.x = cameraPitch + recoilPitch; camera.position.copy(player.pos);
  };

  // ---------- стрельба с разбросом ----------
  window.processShoot = function (now) {
    if (!started || over || player.dead || player.isReloading || bLk) return;
    if (now - player.lastShootTime < player.shootInterval) return;
    if (curW === 'knife') { knifeHit(now); return; }
    if (player.ammoInMag <= 0) { reloadAmmo(); return; }
    if (window.HW_stop) window.HW_stop();
    player.ammoInMag--; player.lastShootTime = now; updateUI();
    recoilPitch += 0.022; recoilYaw += (Math.random() - 0.5) * 0.012; weaponContainer.position.z = 0.05;
    // разброс: стоя — средний, сидя — меньше, бег — больше, прыжок — сильно больше, очередь накапливает
    burst = Math.max(0, burst - (now - lastShot) / 1000 * SPREAD.recover); lastShot = now;
    let s = SPREAD.base + burst;
    if (Math.hypot((bLk ? 0 : moveJoystick.x), (bLk ? 0 : moveJoystick.y)) > 0.1) s += SPREAD.move;
    if (!player.onGround) s += SPREAD.air;
    if (player.isCrouching) s *= SPREAD.crouch;
    burst = Math.min(burst + SPREAD.perShot, SPREAD.max);
    const a = Math.random() * 6.283, r = Math.sqrt(Math.random()) * s;
    raycaster.setFromCamera(new THREE.Vector2(Math.cos(a) * r / camera.aspect, Math.sin(a) * r), camera);
    const targets = colliders.slice();
    bots.forEach(b => { if (!b.dead) b.mesh.traverse(c => { if (c.userData.hb) { c.userData.bot = b; targets.push(c); } }); });
    const hit = raycaster.intersectObjects(targets)[0];
    if (!hit) return;
    const b = hit.object.userData.bot;
    if (b) { if (b.team !== 'A' && !b.dead) { damageBot(b, hit.object.userData.isHead ? 100 : 35, 'A', player.pos, true, me); hm(b.dead); } }
    else if (hit.face) createBulletHole(hit.point, hit.face.normal.clone().transformDirection(hit.object.matrixWorld));
  };

  // ---------- интерфейс и управление ----------
  function hud() {
    const css = document.createElement('style');
    css.textContent = '#sc{position:absolute;top:6px;left:50%;transform:translateX(-50%);z-index:20;display:flex;gap:10px;align-items:center;color:#fff;font:800 18px sans-serif;background:rgba(15,23,42,.7);border-radius:10px;padding:4px 12px;pointer-events:none}' +
      '#sc b{padding:2px 10px;border-radius:6px}#msg{position:absolute;top:35%;width:100%;text-align:center;z-index:30;color:#fff;font:900 28px sans-serif;text-shadow:0 2px 6px #000;pointer-events:none}' +
      '#hurt{position:absolute;top:0;left:0;width:100%;height:100%;z-index:15;background:rgba(220,38,38,.45);opacity:0;transition:opacity .4s;pointer-events:none}' +
      '#end{position:absolute;top:0;left:0;width:100%;height:100%;z-index:200;background:rgba(10,10,15,.9);color:#fff;display:none;flex-direction:column;align-items:center;justify-content:center;font-family:sans-serif}' +
      '#end button{margin-top:16px;padding:14px 34px;font-size:18px;font-weight:700;background:#22c55e;color:#fff;border:0;border-radius:8px}';
    document.head.appendChild(css);
    const d = document.createElement('div');
    d.innerHTML = '<div id="sc"><b id="sa" style="background:#2563eb">0</b><span id="st">2:00</span><b id="sb" style="background:#d97706">0</b></div><div id="msg"></div><div id="hurt"></div>' +
      '<div id="end" class="interactive-ui"><div id="res" style="font-size:44px;font-weight:900"></div><div id="resd" style="margin-top:8px;font-size:18px"></div><button onclick="location.href=\'menu.html?rewards=1\'">ПОЛУЧИТЬ НАГРАДЫ</button></div>';
    document.body.appendChild(d); tabUI(); uiExtra();
  }
  function initMatch() {
    buildNav(); hud();
    for (let i = 0; i < 5; i++) { if (i < 4) makeBot('A', i); makeBot('B', i); }
    respawnPlayer();
  }

  window.setupControls = function () {
    document.getElementById('start-btn').addEventListener('click', () => { if (!mapOK) return; document.getElementById('start-overlay').style.display = 'none'; started = true; if (BOMB) bombBegin(); else { respawnPlayer(); openShop(); } });
    if (/[?&]play=1/.test(location.search)) { AUTO = true; showLoading(); }   // пришли из меню: без стартового экрана, сразу в бой, когда загрузится карта
    mapBtn();
    initMatch(); loadModels(); loadMap();
    // плавающий джойстик: появляется там, куда ткнул в левой нижней части экрана
    const zone = document.getElementById('joystick-zone');
    Object.assign(zone.style, { left: '0', bottom: '0', width: '45%', height: '65%' });
    const joy = nipplejs.create({ zone, mode: 'dynamic', color: 'white', multitouch: true });
    joy.on('move', (e, data) => {
      if (!data.vector) return;
      const half = ((data.instance && data.instance.options && data.instance.options.size) || 100) / 2;
      const f = Math.max(0, Math.min(1, (typeof data.distance === 'number' ? data.distance : (data.force || 1) * half) / half)), vl = Math.hypot(data.vector.x, data.vector.y) || 1;
      moveJoystick.x = data.vector.x / vl * f; moveJoystick.y = data.vector.y / vl * f;
    });
    joy.on('end', () => { moveJoystick.x = 0; moveJoystick.y = 0; });

    let lookId = null, fireId = null, lx = 0, ly = 0;
    const fireBtn = document.getElementById('btn-fire');
    window.addEventListener('touchstart', e => {
      for (const t of e.changedTouches) {
        const r = fireBtn.getBoundingClientRect();
        if (t.clientX >= r.left && t.clientX <= r.right && t.clientY >= r.top && t.clientY <= r.bottom) { fireId = t.identifier; isFiring = true; lx = t.clientX; ly = t.clientY; continue; }
        if (t.target.closest('.interactive-ui')) continue;
        if (t.clientX > window.innerWidth * 0.45 && lookId === null) { lookId = t.identifier; lx = t.clientX; ly = t.clientY; }
      }
    }, { passive: false });
    window.addEventListener('touchmove', e => {
      for (const t of e.changedTouches) if (t.identifier === lookId || t.identifier === fireId) {
        cameraYaw -= (t.clientX - lx) * 0.0045 * CTRL.sens * (scoped ? CTRL.ads : 1) * lookScale;
        cameraPitch = Math.max(-1.4, Math.min(1.4, cameraPitch - (t.clientY - ly) * 0.0045 * CTRL.sens * (scoped ? CTRL.ads : 1) * (CTRL.invY ? -1 : 1) * lookScale));
        lx = t.clientX; ly = t.clientY;
      }
    }, { passive: false });
    const end = e => { for (const t of e.changedTouches) { if (t.identifier === lookId) lookId = null; if (t.identifier === fireId) { fireId = null; isFiring = false; } } };
    window.addEventListener('touchend', end); window.addEventListener('touchcancel', end);

    // кнопки реагируют на касание, а не на click: click не приходит, пока другой палец держит джойстик
    const tap = (el, fn) => { el.addEventListener('touchstart', e => { e.preventDefault(); fn(); }, { passive: false }); el.addEventListener('click', fn); };
    const crouchBtn = document.getElementById('btn-crouch');
    const setCrouch = on => { player.isCrouching = on; player.targetHeight = on ? 0.9 : 1.6; player.speed = on ? 3.5 : 7; crouchBtn.classList.toggle('btn-active', on); };
    tap(crouchBtn, () => { if (player.onGround && !player.dead) setCrouch(!player.isCrouching); });   // в воздухе присесть нельзя
    window.__setCrouch = setCrouch;
    const jb = document.getElementById('btn-jump'), jr = () => { jumpHeld = false; };
    jb.addEventListener('touchstart', e => { e.preventDefault(); jumpHeld = true; tryJump(); }, { passive: false });   // зажал — прыгает снова и снова
    jb.addEventListener('touchend', jr); jb.addEventListener('touchcancel', jr);
    jb.addEventListener('click', tryJump);
    tap(document.getElementById('btn-reload'), () => { if (player.dead) return; if (curW === 'knife' || (player.ammoInMag === player.maxMag && !player.isReloading)) { if (window.HW_inspect) window.HW_inspect(); return; } if (player.onGround) reloadAmmo(); });   // с ножом R — осмотр   // в прыжке не перезарядиться
  };

  // ===================================================================================
  //  ДОПОЛНЕНИЯ: прыжок с удержанием + антибанихоп, залезание, прицел AWP, урон по зонам,
  //  киллчат с силуэтами, боты с набором оружия, обзор по высоте
  // ===================================================================================
  function tryJump() {
    if (bLk) return;
    if (!player.onGround || player.dead || performance.now() - lastLand < 90) return;   // антибанихоп: пауза после приземления
    if (player.isCrouching && window.__setCrouch) window.__setCrouch(false);
    player.vel.y = 7.5; player.onGround = false;
    if (Math.hypot(moveJoystick.x, moveJoystick.y) > 0.3) hopMul = Math.max(0.5, hopMul * 0.9);
  }
  function climb(move) {                           // упёрся в уступ/вышку и держишь прыжок — карабкаешься вверх
    const feet = player.pos.y - player.currentHeight, px = player.pos.x + move.x * 0.6, pz = player.pos.z + move.z * 0.6;
    const i = Math.floor((px - grid.x0) / grid.cs), j = Math.floor((pz - grid.z0) / grid.cs);
    if (i < 0 || j < 0 || i >= grid.nx || j >= grid.nz) return;
    const k = i * grid.nz + j, top = grid.oH[k];
    if (top <= feet + 0.5 || top > feet + 9) return;
    const L = grid.layers[k];
    if (!L || !L.some(h => Math.abs(h - top) < 0.45)) return;                            // сверху нет площадки
    player.vel.y = 3.4; player.onGround = false;
    if (feet >= top - 0.35) { player.pos.x += move.x * 0.9; player.pos.z += move.z * 0.9; }   // перелез на площадку
  }
  let scopeEl = null, scopeBtn = null, rdotEl = null;
  function mkScope() {
    if (!scopeEl) {
      const css = document.createElement('style');
      css.textContent = '#scope{position:absolute;top:0;left:0;width:100%;height:100%;z-index:5;display:none;pointer-events:none;background:radial-gradient(circle at 50% 50%,rgba(0,0,0,0) 0,rgba(0,0,0,0) 30vh,#000 31vh)}' +
        '#scope.red::before,#scope.red::after{display:none}#scope::before,#scope::after{content:"";position:absolute;background:#000}#scope::before{left:0;right:0;top:50%;height:2px;margin-top:-1px}#scope::after{top:0;bottom:0;left:50%;width:2px;margin-left:-1px}' +
        '#scb{position:absolute;right:150px;bottom:120px;z-index:30;width:56px;height:56px;border-radius:50%;border:1px solid rgba(255,255,255,.5);background:rgba(15,23,42,.78);color:#fff;font:700 10px sans-serif;display:none;align-items:center;justify-content:center;padding:0}' +
        '#rdot{position:absolute;left:50%;top:50%;width:9px;height:9px;margin:-4.5px 0 0 -4.5px;border-radius:50%;background:#ff2b2b;box-shadow:0 0 6px 2px rgba(255,40,40,.85);z-index:5;display:none;pointer-events:none}';
      document.head.appendChild(css);
      scopeEl = document.createElement('div'); scopeEl.id = 'scope'; document.body.appendChild(scopeEl);
      rdotEl = document.createElement('div'); rdotEl.id = 'rdot'; document.body.appendChild(rdotEl);
      scopeBtn = document.createElement('button'); scopeBtn.id = 'scb'; scopeBtn.className = 'interactive-ui'; scopeBtn.textContent = 'ПРИЦЕЛ'; document.body.appendChild(scopeBtn);
      scopeBtn.addEventListener('touchstart', e => { e.preventDefault(); toggleScope(); }, { passive: false });
      scopeBtn.addEventListener('click', toggleScope);
    }
    scopeBtn.style.display = (started && curW === 'rifle' && (loadout.primary === 'awp' || loadout.primary === 'm16') && !player.dead) ? 'flex' : 'none';
  }
  function toggleScope() {
    if (scoped) { unscope(); return; }
    const dot = curW === 'rifle' && loadout.primary === 'm16';                                   // M16: оптика с красной точкой по центру
    if (!(curW === 'rifle' && (loadout.primary === 'awp' || dot)) || player.dead || player.isReloading) return;
    scoped = true; lookScale = dot ? 0.6 : 0.35; camera.fov = dot ? 34 : 22; camera.updateProjectionMatrix();
    scopeEl.className = dot ? 'red' : ''; scopeEl.style.display = 'block'; if (dot) rdotEl.style.display = 'block'; const ch = document.getElementById('crosshair'); if (ch) ch.style.display = 'none';
    if (window.HW_visible) window.HW_visible(false);
  }
  function unscope() {
    if (!scoped) return;
    scoped = false; lookScale = 1; camera.fov = 75; camera.updateProjectionMatrix();
    if (scopeEl) scopeEl.style.display = 'none'; if (rdotEl) rdotEl.style.display = 'none';
    const ch = document.getElementById('crosshair'); if (ch) ch.style.display = '';
    if (window.HW_visible) window.HW_visible(true);
  }

  // ---- поверхности и обзор ----
  function groundAt(x, z, feet, step) {
    if (!grid) return 0;
    const i = Math.floor((x - grid.x0) / grid.cs), j = Math.floor((z - grid.z0) / grid.cs);
    if (i < 0 || j < 0 || i >= grid.nx || j >= grid.nz) return 0;
    const L = grid.layers[i * grid.nz + j];
    if (!L) return 0;
    let best = -1; const lim = feet + (step || 0.55);
    for (let q = 0; q < L.length; q++) if (L[q] <= lim && L[q] > best) best = L[q];
    return best < 0 ? 0 : best;
  }
  function gridBlocked(x, z, r, th) {
    th = th === undefined ? 0.5 : th;
    if (!grid) return solids.some(s => x > s.x0 - r && x < s.x1 + r && z > s.z0 - r && z < s.z1 + r);
    const i0 = Math.floor((x - r - grid.x0) / grid.cs), i1 = Math.floor((x + r - grid.x0) / grid.cs), j0 = Math.floor((z - r - grid.z0) / grid.cs), j1 = Math.floor((z + r - grid.z0) / grid.cs);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) if (i < 0 || j < 0 || i >= grid.nx || j >= grid.nz || grid.oH[i * grid.nz + j] > th) return true;
    return false;
  }
  function buildNav() {                             // боты проходят уступы до ~1.2 м (запрыгивают)
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) blocked[i * N + j] = gridBlocked(-40 + (i + 0.5) * CS, -40 + (j + 0.5) * CS, 0.9, 1.25) ? 1 : 0;
  }
  function losGrid(a, b) {                          // обзор с учётом высоты: стену закрывает, а стоящего на возвышении — видно
    const dx = b.x - a.x, dz = b.z - a.z, n = Math.ceil(Math.hypot(dx, dz) / 0.3);
    for (let k = 1; k < n; k++) {
      const f = k / n, i = Math.floor((a.x + dx * f - grid.x0) / grid.cs), j = Math.floor((a.z + dz * f - grid.z0) / grid.cs);
      if (i < 0 || j < 0 || i >= grid.nx || j >= grid.nz) return false;
      const c = i * grid.nz + j;
      if (grid.tall[c] && grid.oH[c] > a.y + (b.y - a.y) * f + 0.05) return false;
    }
    return true;
  }

  // ---- оружие и позы ботов ----
  function blockGun(type) {
    const g = new THREE.Group(), bx = (w, h, d, c, x, y, z) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshLambertMaterial({ color: c })); o.position.set(x, y, z); g.add(o); };
    if (type === 'knife') { bx(0.025, 0.025, 0.12, 0x222222, 0, 0, 0); bx(0.012, 0.045, 0.2, 0xd0d4da, 0, 0, 0.16); }
    else if (type === 'awp') { bx(0.05, 0.07, 1.1, 0x3b4a3a, 0, 0, 0.25); bx(0.03, 0.03, 0.5, 0x111111, 0, 0.01, 0.95); bx(0.045, 0.05, 0.28, 0x111111, 0, 0.075, 0.2); bx(0.06, 0.12, 0.3, 0x3b4a3a, 0, -0.03, -0.35); }
    else {
      const L = { usp: 0.24, deagle: 0.28, glock: 0.2 }[type] || 0.22, col = { usp: 0x2b2b2b, deagle: 0xe3c35a, glock: 0x2f2f33 }[type] || 0x333333;
      bx(0.04, 0.05, L, col, 0, 0.03, L / 2 - 0.05); bx(0.035, 0.1, 0.05, 0x222222, 0, -0.03, -0.02);
      if (type === 'usp') bx(0.03, 0.03, 0.12, 0x111111, 0, 0.03, L + 0.04);
    }
    return g;
  }
  function poseMC(b) {
    const m = b.mc, two = PRIM_T[b.wp] === 1 || !b.wp;
    m.upper.rotation.x = BOT.lean; m.head.rotation.x = -BOT.lean * 0.8 - BOT.head;
    const P = b.wp === 'knife' ? POSE_KNIFE : two ? BOT : POSE_PISTOL;
    m.armR.rotation.set(P.rp, P.ry, 0); m.armL.rotation.set(P.lp, P.ly, 0);
    m.armR.userData.elbow.rotation.x = P.re; m.armL.userData.elbow.rotation.x = P.le;
  }
  function alignGun(b) {
    const m = b.mc; b.mesh.updateMatrixWorld(true);
    const r = b.inner.worldToLocal(m.armR.userData.tip.getWorldPosition(new V())), l = b.inner.worldToLocal(m.armL.userData.tip.getWorldPosition(new V()));
    if (b.wp === 'knife') { b.gun.rotation.set(-0.6, 0, 0); b.gun.position.copy(r); return; }
    if (b.wp && !PRIM_T[b.wp]) { b.gun.quaternion.identity(); b.gun.position.copy(r).lerp(l, 0.5); b.gun.position.y -= 0.02; return; }
    b.gun.quaternion.setFromUnitVectors(new V(0, 0, 1), l.sub(r).normalize());
    b.gun.position.copy(r).sub(GRIP.clone().applyQuaternion(b.gun.quaternion));
  }
  function mcAnim(b, sw, dt) {                       // бег ногами, прыжок, присед, взгляд вверх/вниз
    const m = b.mc, air = b.jy > 0.02, ap = b.aimPitch || 0;
    m.legL.rotation.x = air ? 0.7 : sw * 1.3; m.legR.rotation.x = air ? -0.5 : -sw * 1.3;
    const lean = BOT.lean + (b.crouch ? 0.3 : 0) - ap * 0.45;
    m.upper.rotation.x += (lean - m.upper.rotation.x) * Math.min(1, 10 * dt);
    m.head.rotation.x = -m.upper.rotation.x * 0.8 - BOT.head - ap * 0.7;
    alignGun(b);
  }
  function rollLoadout(b) {
    if (BOMB && bm) return bombBotLoadout(b);                         // у бота: автомат или AWP, пистолет и нож
    const PRI_POOL = ['rifle', 'rifle', 'rifle', 'awp', 'm4a4', 'm4a4', 'm16', 'm249', 'mossberg', 'm870'], PIS_POOL = ['usp', 'deagle', 'glock', 'p250'];
    b.loadout = { primary: PRI_POOL[Math.floor(Math.random() * PRI_POOL.length)], pistol: PIS_POOL[Math.floor(Math.random() * PIS_POOL.length)] };
    b.fled = false; b.fleeEnd = 0; b.switchT = 0; b.drawT = 0; b.holdUntil = 0; b.stillT = 0; b.aimPitch = 0;
    if (b.mc) setBotWeapon(b, b.loadout.primary);
  }
  function spawnAt(b) {
    const reg = sideOfTeam(b.team) === 'CT' ? 'A' : 'B', s = SPAWN[reg][b.idx % 5];                                   // каждый на своём месте, не друг в друге
    b.mesh.position.set(s[0], 0, s[1]); b.dying = null; b.mesh.quaternion.set(0, 0, 0, 1); b.mesh.rotation.set(0, reg === 'A' ? Math.PI : 0, 0);
    if (!b.tr) rollTraits(b);
    b.hp = 100; b.dead = false; b.mesh.visible = true; b.path = []; b.goal = null; b.target = null; b.ls = null; b.dmg.clear(); b.jy = 0; b.vy = 0; b.crouch = false; b.plan = null; b.stuck = 0; b.sx = undefined; b.sT = 0; b.ghostUntil = 0; b.noPath = 0; b.nudge = null;
    rollLoadout(b);
  }
  function perceive(b) {                            // видят и вверх, и вниз
    const pos = b.mesh.position, fx = Math.sin(b.mesh.rotation.y), fz = Math.cos(b.mesh.rotation.y), ey = eye(b);
    let best = null, bd = 1e9;
    const foes = bots.filter(o => !o.dead && o.team !== b.team).map(o => ({ pos: o.mesh.position, bot: o }));
    if (b.team === 'B' && !player.dead) foes.push({ pos: player.pos, ply: true });
    foes.forEach(e => {
      const dx = e.pos.x - pos.x, dz = e.pos.z - pos.z, d = Math.hypot(dx, dz);
      if (d > 60 || d >= bd) return;
      if (d > 8 && (dx * fx + dz * fz) / d < 0.3 && T - (b.hitT || -9) > 1.5) return;       // вне поля зрения, если по ним только что не стреляли
      const ty = e.ply ? e.pos.y - 0.25 : e.pos.y + 1.3;
      if (los(ey, new V(e.pos.x, ty, e.pos.z))) { best = e; bd = d; b.aimDy = ty - ey.y; }
    });
    if (best && !b.target) b.react = ((BW[b.wp] && BW[b.wp].melee ? 0.08 : 0.12) + Math.random() * 0.2 + (b.wp === 'awp' ? 0.22 : 0)) * (b.tr ? b.tr.react : 1);
    b.target = best;
    if (best) { b.seenT = T; intel[b.team] = { pos: new V(best.pos.x, best.ply ? best.pos.y - player.currentHeight : best.pos.y, best.pos.z), t: T }; }
  }
  function follow(b, goal, dt, speed) {
    const pos = b.mesh.position;
    if ((!b.goal || b.goal.distanceTo(goal) > 2 || b.nextPath <= 0) && pathBudget > 0) { pathBudget--; b.goal = goal.clone(); b.path = findPath(pos, goal); b.nextPath = 1.2 + Math.random() * 0.8; }   // не больше одного поиска пути за кадр
    const w = b.path[0];
    if (!w) return;
    const dx = w.x - pos.x, dz = w.z - pos.z, d = Math.hypot(dx, dz);
    if (d < 0.8) { b.path.shift(); return; }
    pos.x += dx / d * speed * dt; pos.z += dz / d * speed * dt;
    resolve(pos, 0.4, pos.y + 0.75);
    turnTo(b, Math.atan2(dx, dz), dt); b.walk = true;
  }

  // ---- киллчат: ник, силуэт оружия, (череп при хедшоте), ник ----
  const ICON = { rifle: ['0 0 40 12', 'M1 4h8l2-2h10v2h16v2H22l-2 2h-4l-1 3h-3l1-3H9v-1H1z'], awp: ['0 0 46 12', 'M0 6h46v2H0zM10 3h16v2H10zM22 8l-2 4h-3l2-4zM2 4h8v2H2z'], pistol: ['0 0 24 12', 'M1 2h17v3h-3l-1 2v5h-4V7H1z'], knife: ['0 0 30 10', 'M0 4l17-3 11 2-11 4H9L0 7z'] };
  const wicon = t => { const k = (t === 'rifle' || t === 'awp' || t === 'knife') ? t : 'pistol', i = ICON[k]; return '<svg viewBox="' + i[0] + '" width="' + (k === 'awp' ? 38 : k === 'rifle' ? 32 : 22) + '" height="11" style="vertical-align:middle;margin:0 3px"><path d="' + i[1] + '" fill="#fff"/></svg>'; };
  function feed(k, v, wt, head) {
    const kf = document.getElementById('kf'), d = document.createElement('div');
    d.className = 'k' + (k === me || v === me ? ' me' : '');
    d.innerHTML = '<span style="color:' + tc(k.team) + '">' + k.name + '</span>' + wicon(wt) + (head ? '💀 ' : '') + '<span style="color:' + tc(v.team) + '">' + v.name + '</span>';
    kf.appendChild(d);
    while (kf.children.length > 5) kf.removeChild(kf.firstChild);
    setTimeout(() => { d.style.opacity = 0; setTimeout(() => d.remove(), 500); }, 5000);
  }

  // ---- урон ----
  function damageBot(o, dmg, team, from, byPlayer, who, head, wt) {
    if (RANGE && !o.dead) rgHit(o, dmg, head);
    if (o.dead) return;
    o.hp -= dmg; o.hitT = T; if (who) o.dmg.add(who);
    if (who === me) { const r = gave.get(o.stat) || { dmg: 0, hits: 0 }; r.dmg += dmg; r.hits++; gave.set(o.stat, r); if (wt !== 'knife') { MS.hits++; if (head) MS.headHits++; } }
    intel[o.team] = { pos: new V(from.x, 0, from.z), t: T };
    if (o.hp <= 0) {
      o.dead = true; startDeath(o, from && typeof from.x === 'number' ? from : null); o.respawn = (BOMB || RANGE) ? 1e9 : 3; if (RANGE) rgKill(o); if (!BOMB && !RANGE) score[team]++; o.stat.deaths++; o.ls = null; if (BOMB) bombOnDeath('b' + bots.indexOf(o), who, wt);
      if (who) { feed(who, o.stat, wt, head); who.kills++; o.dmg.forEach(a => { if (a !== who && a.team === who.team) a.assists++; }); }
      if (who === me) { const w = wt || 'rifle'; MS.wk[w] = (MS.wk[w] || 0) + 1; if (head) MS.headKills++; }
      if (byPlayer) { player.score++; updateUI(); }
    }
  }
  function hurt(d, who, head, wt) {
    if (player.dead || over) return;
    player.hp = Math.max(0, player.hp - d); updateUI();
    if (who) { mine.add(who); const r = took.get(who) || { dmg: 0, hits: 0 }; r.dmg += d; r.hits++; took.set(who, r); }
    const h = document.getElementById('hurt'); h.style.opacity = 1; setTimeout(() => { h.style.opacity = 0; }, 80);
    if (player.hp <= 0) {
      player.dead = true; respawnIn = BOMB ? 1e9 : 3; if (!BOMB) score.B++; me.deaths++; unscope(); if (BOMB) bombOnDeath('P', typeof who !== 'undefined' ? who : null, typeof wt !== 'undefined' ? wt : null);
      if (who) { feed(who, me, wt, head); showCard(who); who.kills++; mine.forEach(a => { if (a !== who) a.assists++; }); }
      document.getElementById('msg').textContent = 'ВЫ УБИТЫ';
    }
  }
  function knifeHit(now) {                          // нож: один удар — 100 урона куда угодно
    if (window.HW_fire) window.HW_fire('knife');
    player.lastShootTime = now; weaponContainer.position.z = 0.08;
    const fx = -Math.sin(cameraYaw), fz = -Math.cos(cameraYaw);
    let best = null, bd = 1e9;
    bots.forEach(b => {
      if (b.dead || b.team === 'A') return;
      const dx = b.mesh.position.x - player.pos.x, dz = b.mesh.position.z - player.pos.z, d = Math.hypot(dx, dz);
      if (d < 1.9 && (dx * fx + dz * fz) / (d || 1) > 0.5 && d < bd && (!tg || los(camera.position, new V(b.mesh.position.x, b.mesh.position.y + 1.1, b.mesh.position.z)))) { bd = d; best = b; }   // через стену не ударить
    });
    if (best) { damageBot(best, 100, 'A', player.pos, true, me, false, 'knife'); hm(best.dead); }
  }
  window.GAME_SET = n => {                          // переключение из ⚙: любое оружие из каталога
    if (PIST[n]) { if (loadout.pistol !== n) { loadout.pistol = n; store.pistol = { mag: PIST[n].mag, res: PIST[n].res }; } equip('pistol'); }
    else if (PRIM[n]) { if (loadout.primary !== n || curW !== 'rifle') { loadout.primary = n; store.rifle = { mag: PRIM[n].mag, res: PRIM[n].res }; curW = 'knife'; equip('rifle'); } else if (window.HW_set) window.HW_set(n); }
    else if (KNV[n]) { loadout.knife = n; curW = 'rifle'; equip('knife'); }
    else if (n !== curW) equip(n); else if (window.HW_set) window.HW_set(n);
  };
  window.reloadAmmo = function () {
    if (curW === 'knife' || player.isReloading || player.reserveAmmo <= 0 || player.ammoInMag === player.maxMag) return;
    unscope(); player.isReloading = true;
    const ms = curW === 'pistol' ? 1200 : (curW === 'rifle' && loadout.primary === 'awp') ? 2200 : 1500;
    if (window.HW_reload) window.HW_reload(ms);
    document.getElementById('weapon-name').innerText = 'ПЕРЕЗАРЯДКА...';
    const w = curW;
    setTimeout(() => {
      if (curW !== w) return;
      const take = Math.min(player.maxMag - player.ammoInMag, player.reserveAmmo);
      player.ammoInMag += take; player.reserveAmmo -= take; player.isReloading = false;
      document.getElementById('weapon-name').innerText = ''; updateUI();
    }, ms);
  };
  window.processShoot = function (now) {
    if (!started || over || player.dead || player.isReloading || bLk) return;
    if (now - player.lastShootTime < player.shootInterval) return;
    if (curW === 'knife') { knifeHit(now); return; }
    if (player.ammoInMag <= 0) { reloadAmmo(); return; }
    const awp = curW === 'rifle' && loadout.primary === 'awp';
    player.ammoInMag--; player.lastShootTime = now; updateUI();
    if (window.HW_fire) window.HW_fire(curW === 'rifle' ? loadout.primary : curW);
    recoilPitch += awp ? 0.06 : 0.022; recoilYaw += (Math.random() - 0.5) * (awp ? 0.02 : 0.012); weaponContainer.position.z = 0.05;
    // разброс: стоя — средний, сидя — меньше, бег — больше, прыжок — сильно больше; AWP без прицела очень неточна
    burst = Math.max(0, burst - (now - lastShot) / 1000 * SPREAD.recover); lastShot = now;
    const moving = Math.hypot((bLk ? 0 : moveJoystick.x), (bLk ? 0 : moveJoystick.y)) > 0.1;
    let sp = SPREAD.base + burst;
    if (moving) sp += SPREAD.move;
    if (!player.onGround) sp += SPREAD.air;
    if (player.isCrouching) sp *= SPREAD.crouch;
    burst = Math.min(burst + SPREAD.perShot, SPREAD.max);
    if (awp) sp = scoped ? 0.0006 + (moving ? 0.004 : 0) + (player.onGround ? 0 : 0.02) : 0.04 + sp;
    const a = Math.random() * 6.283, r = Math.sqrt(Math.random()) * sp;
    raycaster.setFromCamera(new THREE.Vector2(Math.cos(a) * r / camera.aspect, Math.sin(a) * r), camera); raycaster.far = 150;
    const targets = colliders.slice();
    bots.forEach(b => { if (!b.dead) b.mesh.traverse(c => { if (c.userData.hb) { c.userData.bot = b; targets.push(c); } }); });
    const hit = raycaster.intersectObjects(targets)[0];
    if (!hit) return;
    const b = hit.object.userData.bot;
    if (b) {
      if (b.team !== 'A' && !b.dead) {
        const zone = hit.object.userData.zone, head = zone === 'head';
        const dmg = awp ? ((zone === 'leg' || zone === 'arm') ? 40 : 100) : (head ? 100 : 35);   // AWP: везде 100, кроме ног и рук
        damageBot(b, dmg, 'A', player.pos, true, me, head, awp ? 'awp' : curW === 'pistol' ? loadout.pistol : 'rifle');
        hm(b.dead);
      }
    } else if (hit.face) createBulletHole(hit.point, hit.face.normal.clone().transformDirection(hit.object.matrixWorld));
  };
  window.updatePlayer = function (dt) {
    shopTick(); mkScope(); perfTick(dt);
    player.speed = (scoped ? 2.5 : WS[curW].spd) * (player.isCrouching ? 0.5 : 1);        // в прицеле медленно, с AWP без прицела — как с автоматом
    if (player.dead && (respawnIn -= dt) <= 0 && !over) respawnPlayer();
    if (jumpHeld) tryJump();
    player.vel.y -= 22 * dt;
    const mv = (player.dead || bLk) ? { x: 0, y: 0 } : moveJoystick;
    if (player.onGround && !jumpHeld) hopMul = Math.min(1, hopMul + 0.8 * dt);
    const move = new V(mv.x, 0, -mv.y).normalize().applyEuler(new THREE.Euler(0, cameraYaw, 0, 'YXZ'));
    const mf = moveFactor(Math.min(1, Math.hypot(mv.x, mv.y)));
    player.noise = mf === 0 ? 0 : mf <= 0.55 ? 0.3 : 1;
    player.pos.x += move.x * player.speed * mf * hopMul * dt; player.pos.z += move.z * player.speed * mf * hopMul * dt;
    if (window.HW_motion) { window.HW_motion({ speed: mf * (player.onGround ? 1 : 0.35) * hopMul, air: !player.onGround, dyaw: cameraYaw - lastCYaw, dpitch: cameraPitch - lastCPitch, crouch: player.isCrouching }); lastCYaw = cameraYaw; lastCPitch = cameraPitch; } player.pos.y += player.vel.y * dt;
    player.currentHeight = THREE.MathUtils.lerp(player.currentHeight, player.targetHeight, 12 * dt);
    if (grid && jumpHeld && !player.dead && (mv.x || mv.y)) climb(move);
    resolve(player.pos, 0.33, player.pos.y - player.currentHeight);
    const gy = groundAt(player.pos.x, player.pos.z, player.pos.y - player.currentHeight, 0.55, true);
    if (player.pos.y - player.currentHeight <= gy) { if (!player.onGround) lastLand = performance.now(); player.pos.y = gy + player.currentHeight; player.vel.y = 0; player.onGround = true; }
    else if (Math.abs(player.vel.y) > 0.5) player.onGround = false;
    recoilPitch = THREE.MathUtils.lerp(recoilPitch, 0, 10 * dt);
    recoilYaw = THREE.MathUtils.lerp(recoilYaw, 0, 10 * dt);
    weaponContainer.position.z = THREE.MathUtils.lerp(weaponContainer.position.z, 0, 12 * dt);
    if (!specCam()) { camera.rotation.y = cameraYaw + recoilYaw; camera.rotation.x = cameraPitch + recoilPitch; camera.position.copy(player.pos); }
  };

  // ---- мышление ботов ----
  window.updateBots = function (dt) {
    if (!started || over) return;
    T += dt; if (!BOMB && !RANGE) timeLeft -= dt; pathBudget = 1; fr++;
    if (BOMB) bombFrame(dt); else if (RANGE) { try { rgFrame(dt); } catch (e) { if (!rg.err) { rg.err = 1; console.error(e); } } } else if (timeLeft <= 0) endMatch();
    dropsFrame(dt);
    try { applyGraphics(); } catch (e) {}
    updateDeaths(dt);
    const bFreeze = BOMB && bm && bm.phase !== 'live' && bm.phase !== 'planted';
    bots.forEach(b => {
      if (b.dead) { b.respawn -= dt; if (b.respawn <= 0) spawnAt(b); return; }
      if (!b.loadout) rollLoadout(b);
        if (bFreeze) { b.walk = false; return; }
        if (RANGE) return;
      const pos = b.mesh.position;
      b.walk = false; b.react -= dt; b.nextPath -= dt; b.think -= dt;
      if (b.think <= 0) { b.think = 0.07 + Math.random() * 0.06; perceive(b); }
      const BX = BW[b.wp] || BW.rifle, prim = b.loadout.primary;
      let want = prim;
      if (b.target) {
        const e = b.target, dx = e.pos.x - pos.x, dz = e.pos.z - pos.z, d = Math.hypot(dx, dz);
        b.combatT = T;
        turnTo(b, Math.atan2(dx, dz), dt, 15);
        b.aimPitch += (Math.atan2(b.aimDy || 0, Math.max(d, 1)) - b.aimPitch) * Math.min(1, 8 * dt);     // смотрит вверх/вниз на цель
        if (b.hp < (b.tr ? b.tr.nerve : 35) && !b.fled && Math.random() < 0.02 + (b.tr ? (1 - b.tr.aggr) * 0.05 : 0)) { b.fled = true; b.fleeEnd = T + 3.5; }       // раненый отступает к своим
        if (T < b.fleeEnd) { const sp = SPAWN[homeA(b) ? 'A' : 'B'][0]; follow(b, new V(sp[0], 0, sp[1]), dt, 6.2); b.crouch = false; }
        else {
          b.mt -= dt;
          if (b.mt <= 0) {
            b.mt = (0.5 + Math.random() * 1.1) * (b.tr ? 1.4 - b.tr.aggr * 0.6 : 1); b.sdir = Math.random() < 0.5 ? -1 : 1;
            b.crouch = !BX.melee && b.wp !== 'awp' && d > 14 && Math.random() < (b.tr ? 0.1 + (1 - b.tr.aggr) * 0.5 : 0.45);
            if (!b.crouch && b.jy === 0 && Math.random() < (b.tr ? b.tr.jump : 0.1) + (T - (b.hitT || -9) < 1.2 ? 0.2 : 0)) b.vy = 5.5;
          }
          if (!BX.melee && b.wp !== 'awp' && !b.crouch && d > 5) { pos.x += -dz / d * b.sdir * 2.6 * (b.tr ? b.tr.strafe : 1) * dt; pos.z += dx / d * b.sdir * 2.6 * (b.tr ? b.tr.strafe : 1) * dt; resolve(pos, 0.4, pos.y + 0.75); b.walk = true; }
          if (b.react <= 0 && T > b.drawT && T - b.last > BX.int && (!BX.melee || d < 1.9)) {
            b.last = T;
            const pr = BX.melee ? 0.9 : Math.max(0.12, 0.66 - d * 0.012) * BX.acc * (b.tr ? b.tr.aim : 1) * (d > BX.range ? 0.3 : 1) * (b.crouch ? 1.25 : 1) * (b.jy > 0 ? 0.4 : 1) * (b.walk ? 0.8 : 1);
            const head = Math.random() < 0.12;
            if (Math.random() < pr && los(eye(b), new V(e.pos.x, e.ply ? e.pos.y - 0.25 : e.pos.y + 1.3, e.pos.z))) e.ply ? hurt(BX.dp, b.stat, head, b.wp) : damageBot(e.bot, BX.db, b.team, pos, false, b.stat, head, b.wp);
          }
          if (BX.melee ? d > 1.5 : (b.wp !== 'awp' && d > (BX.close ? 7 : (b.tr ? (b.tr.style === 'hold' ? 13 : 22 * (1.25 - 0.6 * b.tr.aggr) * (b.tr.style === 'push' ? 0.7 : 1)) : 22)))) follow(b, e.ply ? new V(e.pos.x, e.pos.y - player.currentHeight, e.pos.z) : e.pos, dt, BX.melee ? 6.5 : 4.5);
        }
      } else {
        b.aimPitch += (0 - b.aimPitch) * Math.min(1, 4 * dt);
        const mul = b.wp === 'knife' ? 1.28 : b.wp === 'awp' ? 0.85 : 1;       // с ножом бегут быстрее
        const it = intel[b.team];
        if (it && T - it.t < 10 && b.chk !== it.t && Math.hypot(it.pos.x - pos.x, it.pos.z - pos.z) < ((b.plan && (b.plan.role === 'hold' || b.plan.role === 'snipe')) ? 18 : 40) * (b.tr ? 0.5 + b.tr.aggr : 1)) {
          b.crouch = false; follow(b, it.pos, dt, 5.5 * mul);                    // идти проверять место вместе с командой
          if (Math.hypot(it.pos.x - pos.x, it.pos.z - pos.z) < 3.5) b.chk = it.t;
        } else {
          const bz = BOMB && bm && bombBotMove(b, pos, dt, mul);
          if (!bz && !b.plan) assignPlan(b);
          const pl = b.plan || { holdUntil: 0, dest: null, role: 'roam', giveUp: 0, last: [], stage: 0, face: 0 };
          if (bz) { } else if (T < pl.holdUntil) {                                                // держит позицию, поглядывая по сторонам
            b.crouch = pl.role !== 'rush' && Math.sin(T * 0.3 + b.idx * 3) > 0.5;
            turnTo(b, pl.face + Math.sin(T * 0.8 + b.idx * 2) * 0.9, dt, 3);
          } else {
            b.crouch = false;
            if (!pl.dest || T > pl.giveUp) pickDest(b, pos);
            if (pl.dest) {
              follow(b, pl.dest, dt, 5 * mul);
              if (Math.hypot(pl.dest.x - pos.x, pl.dest.z - pos.z) < 2.6 && Math.abs(pl.dest.y - pos.y) < 1.6) arriveDest(b);
              else if (b.noPath > 2) { pl.dest = null; pl.holdUntil = T + 0.5; b.noPath = 0; }      // пути нет — выберем другую точку
            }
          }
        }
        b.stillT = b.walk ? 0 : b.stillT + dt;
        want = (T - (b.combatT || -99) < 3 || b.stillT > 0.8) ? prim : 'knife';   // вне боя в движении достают нож
      }
      if (want !== b.wp && T >= (b.switchT || 0)) { setBotWeapon(b, want); b.drawT = T + 0.45; b.switchT = T + 0.9; }    // смена оружия
      // уступы до ~1.2 м: запрыгивают, спускаются плавно
      if (grid) {
        const gr = groundAt(pos.x, pos.z, pos.y, 1.25);
        if (gr > pos.y + 0.3 && b.jy === 0) b.vy = 5.5;
        pos.y += (gr - pos.y) * Math.min(1, (gr > pos.y ? 10 : 18) * dt);
        if (Math.abs(gr - pos.y) < 0.02) pos.y = gr;
      }
      b.jt -= dt;
      if (b.walk && b.jt <= 0) { b.jt = 3 + Math.random() * 6; if (!b.crouch && b.jy === 0 && Math.random() < 0.35) b.vy = 5.5; }
      if (b.jy > 0 || b.vy > 0) { b.vy -= 18 * dt; b.jy = Math.max(0, b.jy + b.vy * dt); if (b.jy === 0) b.vy = 0; }
      b.cs += (((b.crouch && !(b.act && b.act.crouch)) ? 0.78 : 1) - b.cs) * Math.min(1, 10 * dt);
      b.inner.position.y = b.jy; b.inner.scale.y = b.cs;
      b.anim += (b.walk ? dt * 9 : 0);
      const sw = b.walk ? Math.sin(b.anim) * 0.6 : 0;
      b.lL.rotation.x = sw; b.rL.rotation.x = -sw;
      const far = (pos.x - player.pos.x) * (pos.x - player.pos.x) + (pos.z - player.pos.z) * (pos.z - player.pos.z) > 1600;
      if (b.mc && (!far || (fr + b.idx) % MSTEP === 0)) mcAnim(b, sw, dt);        // дальних ботов анимируем через кадр
    });
    if (BOMB) bombHud(); else if (RANGE) { } else {
    const t = Math.max(0, Math.ceil(timeLeft));
    document.getElementById('sa').textContent = score.A; document.getElementById('sb').textContent = score.B;
    document.getElementById('st').textContent = Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0');
    }
  };


  // ---- оптимизация: динамическое разрешение, без теней, радар реже ----
  let pathBudget = 1, fr = 0, fpsAvg = 60, resT = 0, pr = Math.min(window.devicePixelRatio || 1, 1.5) * RESK, prMax = pr, perfInit = false;
  function perfTick(dt) {
    if (!perfInit) {
      perfInit = true;
      renderer.shadowMap.enabled = false;                                     // тени — самое дорогое на телефоне
      scene.traverse(o => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => { if (m) m.needsUpdate = true; }); } });
      renderer.setPixelRatio(pr); renderer.setSize(window.innerWidth, window.innerHeight);
    }
    fpsAvg += (1 / Math.max(dt, 0.001) - fpsAvg) * 0.05; resT += dt;
    if (resT < 1.5) return;
    resT = 0;
    let n = pr;
    if (fpsAvg < 40 && pr > 0.65) n = Math.max(0.65, pr - 0.15);             // слабый телефон: снижаем разрешение
    else if (fpsAvg > 56 && pr < prMax) n = Math.min(prMax, pr + 0.1);
    if (n !== pr) { pr = n; renderer.setPixelRatio(pr); renderer.setSize(window.innerWidth, window.innerHeight); }
  }
  function mapBtn() {                                                         // кнопка старта ждёт загрузки карты
    const b = document.getElementById('start-btn');
    if (!b) return;
    b.disabled = !mapOK; b.textContent = mapOK ? 'В БОЙ' : 'ЗАГРУЗКА КАРТЫ…'; b.style.opacity = mapOK ? 1 : 0.6;
    if (mapOK && AUTO && !AUTODONE) { AUTODONE = true; hideLoading(); setTimeout(() => b.click(), 30); }
  }
  const origMini = window.renderMinimap; let lastMini = 0;
  window.renderMinimap = function () { const n = performance.now(); if (n - lastMini < 50) return; lastMini = n; origMini(); };   // радар 20 раз в секунду


  // ---- столкновения и обзор без «невидимых стен» ----
  function resolveGrid(p, r, feet) {
    const i0 = Math.floor((p.x - grid.x0) / grid.cs), j0 = Math.floor((p.z - grid.z0) / grid.cs), m = 0.08, sz = grid.cs - 2 * m;
    for (let it = 0; it < 2; it++) for (let i = i0 - 2; i <= i0 + 2; i++) for (let j = j0 - 2; j <= j0 + 2; j++) {
      if (i < 0 || j < 0 || i >= grid.nx || j >= grid.nz) continue;
      const k = i * grid.nz + j;
      if (grid.oH[k] <= feet + 0.5 || grid.oLo[k] >= feet + 1.8) continue;          // ниже ступеньки или выше головы — не стена
      const bx = grid.x0 + i * grid.cs + m, bz = grid.z0 + j * grid.cs + m, cx = Math.max(bx, Math.min(p.x, bx + sz)), cz = Math.max(bz, Math.min(p.z, bz + sz));
      const dx = p.x - cx, dz = p.z - cz, d = Math.hypot(dx, dz);
      if (d >= r) continue;
      if (d < 1e-6) p.x += (p.x < bx + sz / 2 ? -1 : 1) * r; else { p.x = cx + dx / d * r; p.z = cz + dz / d * r; }
    }
    p.x = Math.max(grid.x0 + r, Math.min(grid.x0 + grid.nx * grid.cs - r, p.x)); p.z = Math.max(grid.z0 + r, Math.min(grid.z0 + grid.nz * grid.cs - r, p.z));
  }
  function gridBlocked(x, z, r, th) {
    th = th === undefined ? 0.5 : th;
    if (!grid) return solids.some(s => x > s.x0 - r && x < s.x1 + r && z > s.z0 - r && z < s.z1 + r);
    const i0 = Math.floor((x - r - grid.x0) / grid.cs), i1 = Math.floor((x + r - grid.x0) / grid.cs), j0 = Math.floor((z - r - grid.z0) / grid.cs), j1 = Math.floor((z + r - grid.z0) / grid.cs);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      if (i < 0 || j < 0 || i >= grid.nx || j >= grid.nz) return true;
      const k = i * grid.nz + j;
      if (grid.oH[k] > th && grid.oLo[k] < 1.8) return true;
    }
    return false;
  }
  function losGrid(a, b) {                          // стены закрывают обзор; пол и потолок между этажами — тоже
    const dx = b.x - a.x, dz = b.z - a.z, n = Math.ceil(Math.hypot(dx, dz) / 0.3);
    let py = a.y;
    for (let k = 1; k < n; k++) {
      const f = k / n, y = a.y + (b.y - a.y) * f, i = Math.floor((a.x + dx * f - grid.x0) / grid.cs), j = Math.floor((a.z + dz * f - grid.z0) / grid.cs);
      if (i < 0 || j < 0 || i >= grid.nx || j >= grid.nz) return false;
      const c = i * grid.nz + j;
      if (grid.tall[c] && y >= grid.oLo[c] - 0.05 && y <= grid.oH[c] + 0.05) return false;
      const L = grid.layers[c];
      if (L) for (let q = 0; q < L.length; q++) { const h = L[q]; if (h > 0.45 && (py - h) * (y - h) < 0) return false; }
      py = y;
    }
    return true;
  }

  // ---- графика: низкая / средняя / высокая ----
  const GFX = { low: { pr: 0.75, min: 0.5, far: 110, fog: 0.032 }, mid: { pr: 1.1, min: 0.65, far: 220, fog: 0.016 }, high: { pr: Math.min(window.devicePixelRatio || 1, 2), min: 0.9, far: 600, fog: 0.012 } };
  let gfxLevel = 'mid', prMin = 0.65;
  try { gfxLevel = localStorage.getItem('gfx') || 'mid'; } catch (e) {}
  if (!GFX[gfxLevel]) gfxLevel = 'mid';
  function setGfx(l) {
    gfxLevel = l; try { localStorage.setItem('gfx', l); } catch (e) {}
    const g = GFX[l]; prMax = g.pr * RESK; prMin = Math.min(g.min, prMax); pr = prMax;
    if (typeof renderer !== 'undefined' && renderer) { renderer.setPixelRatio(pr); renderer.setSize(window.innerWidth, window.innerHeight); }
    if (camera) { camera.far = g.far; camera.updateProjectionMatrix(); }
    if (scene && scene.fog) scene.fog.density = g.fog;
    document.querySelectorAll('.gfx button').forEach(b => b.classList.toggle('on', b.dataset.g === l));
  }
  function gfxUI() {                                // выбор графики на стартовом экране и в ⚙
    const css = document.createElement('style');
    css.textContent = '.gfx{display:flex;gap:6px;align-items:center;margin:8px 0;font:12px sans-serif;color:#fff;justify-content:center}.gfx button{padding:7px 12px;border-radius:8px;border:1px solid rgba(255,255,255,.35);background:#334155;color:#fff;font-size:12px;margin:0}.gfx button.on{background:#22c55e;border-color:#22c55e}';
    document.head.appendChild(css);
    const mk = () => { const d = document.createElement('div'); d.className = 'gfx interactive-ui'; d.innerHTML = '<span>Графика:</span><button data-g="low">Низкая</button><button data-g="mid">Средняя</button><button data-g="high">Высокая</button>'; d.addEventListener('click', e => { const g = e.target.dataset && e.target.dataset.g; if (g) setGfx(g); }); return d; };
    const so = document.getElementById('start-overlay'), sb = document.getElementById('start-btn');
    if (so && sb) so.insertBefore(mk(), sb);
    const panel = document.getElementById('hn-p');
    if (panel) panel.insertBefore(mk(), panel.children[1] || null);
    setGfx(gfxLevel);
  }
  function perfTick(dt) {
    if (!perfInit) {
      perfInit = true;
      renderer.shadowMap.enabled = false;                                     // тени — самое дорогое на телефоне
      scene.traverse(o => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => { if (m) m.needsUpdate = true; }); } });
      setGfx(gfxLevel);
    }
    fpsAvg += (1 / Math.max(dt, 0.001) - fpsAvg) * 0.05; resT += dt;
    if (resT < 1.5) return;
    resT = 0;
    let n = pr;
    if (fpsAvg < 40 && pr > prMin) n = Math.max(prMin, pr - 0.15);             // слабый телефон: ещё снижаем разрешение
    else if (fpsAvg > 56 && pr < prMax) n = Math.min(prMax, pr + 0.1);
    if (n !== pr) { pr = n; renderer.setPixelRatio(pr); renderer.setSize(window.innerWidth, window.innerHeight); }
  }

  // ======================= точная геометрия карты (треугольники) =======================
  // Столкновения, высота пола (ступени, пандусы, площадки) и обзор считаются по настоящим треугольникам карты,
  // поэтому нет «невидимых стен», нельзя стрелять и видеть сквозь стены и перекрытия.
  let _qx = 0, _qz = 0;
  const _d = { x: 0, y: 0, z: 0 };
  function buildTG(tris, dx, dy, dz, bb) {
    const n = tris.length / 9, v = new Float32Array(n * 9);
    for (let t = 0; t < n; t++) { const o = t * 9; for (let q = 0; q < 3; q++) { v[o + q * 3] = tris[o + q * 3] + dx; v[o + q * 3 + 1] = tris[o + q * 3 + 1] + dy; v[o + q * 3 + 2] = tris[o + q * 3 + 2] + dz; } }
    const cs = 2, x0 = bb.min.x - 1, z0 = bb.min.z - 1, nx = Math.ceil((bb.max.x - bb.min.x + 2) / cs), nz = Math.ceil((bb.max.z - bb.min.z + 2) / cs);
    const G = { v, n, cs, x0, z0, nx, nz, all: new Array(nx * nz), floor: new Array(nx * nz), wall: new Array(nx * nz), kind: new Int8Array(n), ymin: new Float32Array(n), ymax: new Float32Array(n), hn: new Float32Array(n * 2), stamp: new Uint32Array(n), q: 0, hitTri: -1, bx0: bb.min.x, bx1: bb.max.x, bz0: bb.min.z, bz1: bb.max.z };
    const ci = (x, lim) => Math.max(0, Math.min(lim - 1, Math.floor(x / cs)));
    for (let t = 0; t < n; t++) {
      const o = t * 9, ax = v[o], ay = v[o + 1], az = v[o + 2], bx = v[o + 3], by = v[o + 4], bz = v[o + 5], cx = v[o + 6], cy = v[o + 7], cz = v[o + 8];
      const ux = bx - ax, uy = by - ay, uz = bz - az, wx = cx - ax, wy = cy - ay, wz = cz - az;
      const nxv = uy * wz - uz * wy, nyv = uz * wx - ux * wz, nzv = ux * wy - uy * wx, nl = Math.hypot(nxv, nyv, nzv);
      if (nl < 1e-9) { G.kind[t] = -1; continue; }
      const kind = Math.abs(nyv / nl) > 0.6 ? 1 : 3;                       // 1 — пол/ступени/крыша (можно стоять), 3 — стена
      G.kind[t] = kind; G.ymin[t] = Math.min(ay, by, cy); G.ymax[t] = Math.max(ay, by, cy);
      const hl = Math.hypot(nxv, nzv) || 1; G.hn[t * 2] = nxv / hl; G.hn[t * 2 + 1] = nzv / hl;
      const i0 = ci(Math.min(ax, bx, cx) - x0, nx), i1 = ci(Math.max(ax, bx, cx) - x0, nx), j0 = ci(Math.min(az, bz, cz) - z0, nz), j1 = ci(Math.max(az, bz, cz) - z0, nz);
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
        const c = i * nz + j;
        (G.all[c] || (G.all[c] = [])).push(t);
        if (kind === 1) (G.floor[c] || (G.floor[c] = [])).push(t); else (G.wall[c] || (G.wall[c] = [])).push(t);
      }
    }
    return G;
  }
  function cidx(G, x, z) { const i = Math.floor((x - G.x0) / G.cs), j = Math.floor((z - G.z0) / G.cs); return (i < 0 || j < 0 || i >= G.nx || j >= G.nz) ? -1 : i * G.nz + j; }
  function groundTG(x, z, feet, step) {            // высота поверхности под ногами: самая высокая, до которой можно дотянуться шагом
    const G = tg, c = cidx(G, x, z); if (c < 0) return null;
    const L = G.floor[c]; if (!L) return null;
    const v = G.v, lim = feet + step; let best = -1e9;
    for (let k = 0; k < L.length; k++) {
      const t = L[k]; if (G.ymin[t] > lim) continue;
      const o = t * 9, ax = v[o], az = v[o + 2], bx = v[o + 3], bz = v[o + 5], cx = v[o + 6], cz = v[o + 8];
      const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz); if (Math.abs(d) < 1e-9) continue;
      const l1 = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d, l2 = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d, l3 = 1 - l1 - l2;
      if (l1 < -0.02 || l2 < -0.02 || l3 < -0.02) continue;
      const h = l1 * v[o + 1] + l2 * v[o + 4] + l3 * v[o + 7];
      if (h <= lim && h > best) best = h;
    }
    return best > -1e8 ? best : null;
  }
  function floorAbove(x, z, minH, maxH) {          // ближайшая площадка выше minH
    const G = tg, c = cidx(G, x, z); if (c < 0) return null;
    const L = G.floor[c]; if (!L) return null;
    const v = G.v; let best = 1e9;
    for (let k = 0; k < L.length; k++) {
      const t = L[k], o = t * 9, ax = v[o], az = v[o + 2], bx = v[o + 3], bz = v[o + 5], cx = v[o + 6], cz = v[o + 8];
      const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz); if (Math.abs(d) < 1e-9) continue;
      const l1 = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d, l2 = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d, l3 = 1 - l1 - l2;
      if (l1 < -0.02 || l2 < -0.02 || l3 < -0.02) continue;
      const h = l1 * v[o + 1] + l2 * v[o + 4] + l3 * v[o + 7];
      if (h > minH && h <= maxH && h < best) best = h;
    }
    return best < 1e8 ? best : null;
  }
  function distTri2D(v, o, px, pz) {               // расстояние от точки до проекции треугольника на землю; ближайшая точка в _qx,_qz (0 — внутри)
    const ax = v[o], az = v[o + 2], bx = v[o + 3], bz = v[o + 5], cx = v[o + 6], cz = v[o + 8];
    const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
    if (Math.abs(d) > 1e-7) {
      const l1 = ((bz - cz) * (px - cx) + (cx - bx) * (pz - cz)) / d, l2 = ((cz - az) * (px - cx) + (ax - cx) * (pz - cz)) / d;
      if (l1 >= 0 && l2 >= 0 && 1 - l1 - l2 >= 0) { _qx = px; _qz = pz; return 0; }
    }
    let best = 1e9;
    for (let e = 0; e < 3; e++) {
      const x1 = v[o + e * 3], z1 = v[o + e * 3 + 2], x2 = v[o + ((e + 1) % 3) * 3], z2 = v[o + ((e + 1) % 3) * 3 + 2];
      const ex = x2 - x1, ez = z2 - z1, L2 = ex * ex + ez * ez;
      let t = L2 > 1e-12 ? ((px - x1) * ex + (pz - z1) * ez) / L2 : 0; t = t < 0 ? 0 : t > 1 ? 1 : t;
      const qx = x1 + ex * t, qz = z1 + ez * t, dd = Math.hypot(px - qx, pz - qz);
      if (dd < best) { best = dd; _qx = qx; _qz = qz; }
    }
    return best;
  }
  function resolveTG(p, r, feet) {                 // выталкивает из стен; низкое (до ступеньки) и то, что выше головы, стеной не считается
    const G = tg, v = G.v, lo = feet + 0.45, hi = feet + 1.75;
    let pushed = false;
    for (let it = 0; it < 3; it++) {
      const i0 = Math.max(0, Math.floor((p.x - r - G.x0) / G.cs)), i1 = Math.min(G.nx - 1, Math.floor((p.x + r - G.x0) / G.cs));
      const j0 = Math.max(0, Math.floor((p.z - r - G.z0) / G.cs)), j1 = Math.min(G.nz - 1, Math.floor((p.z + r - G.z0) / G.cs));
      let moved = false;
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
        const L = G.wall[i * G.nz + j]; if (!L) continue;
        for (let k = 0; k < L.length; k++) {
          const t = L[k]; if (G.ymax[t] <= lo || G.ymin[t] >= hi) continue;
          const o = t * 9, d = distTri2D(v, o, p.x, p.z);
          if (d >= r) continue;
          let nx, nz, push;
          if (d < 1e-6) {
            nx = G.hn[t * 2]; nz = G.hn[t * 2 + 1];
            if ((p.x - v[o]) * nx + (p.z - v[o + 2]) * nz < 0) { nx = -nx; nz = -nz; }
            push = r;
          } else { nx = (p.x - _qx) / d; nz = (p.z - _qz) / d; push = r - d; }
          p.x += nx * push; p.z += nz * push; moved = pushed = true;
        }
      }
      if (!moved) break;
    }
    const cx = Math.max(G.bx0 + r, Math.min(G.bx1 - r, p.x)), cz = Math.max(G.bz0 + r, Math.min(G.bz1 - r, p.z));   // за край карты не выйти
    if (cx !== p.x || cz !== p.z) { p.x = cx; p.z = cz; pushed = true; }
    return pushed;
  }
  function wallNearTG(x, z, r, lo, hi) {           // верхняя точка стены рядом (или -1, если стены нет)
    const G = tg, v = G.v; let top = -1;
    const i0 = Math.max(0, Math.floor((x - r - G.x0) / G.cs)), i1 = Math.min(G.nx - 1, Math.floor((x + r - G.x0) / G.cs));
    const j0 = Math.max(0, Math.floor((z - r - G.z0) / G.cs)), j1 = Math.min(G.nz - 1, Math.floor((z + r - G.z0) / G.cs));
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const L = G.wall[i * G.nz + j]; if (!L) continue;
      for (let k = 0; k < L.length; k++) {
        const t = L[k]; if (G.ymax[t] <= lo || G.ymin[t] >= hi || G.ymax[t] <= top) continue;
        if (distTri2D(v, t * 9, x, z) < r) top = G.ymax[t];
      }
    }
    return top;
  }
  function rayTG(o, d, L) {                        // ближайшее пересечение луча с картой: расстояние или -1; номер треугольника в tg.hitTri
    const G = tg, v = G.v, n = Math.max(1, Math.ceil(L / 0.5)); G.q++;
    let best = L, bt = -1, lastC = -1;
    for (let s = 0; s <= n; s++) {
      const f = L * s / n, x = o.x + d.x * f, z = o.z + d.z * f, i = Math.floor((x - G.x0) / G.cs), j = Math.floor((z - G.z0) / G.cs);
      if (i < 0 || j < 0 || i >= G.nx || j >= G.nz) continue;
      const c = i * G.nz + j; if (c === lastC) continue; lastC = c;
      const Lc = G.all[c]; if (!Lc) continue;
      for (let k = 0; k < Lc.length; k++) {
        const t = Lc[k]; if (G.stamp[t] === G.q) continue; G.stamp[t] = G.q;
        const q = t * 9, e1x = v[q + 3] - v[q], e1y = v[q + 4] - v[q + 1], e1z = v[q + 5] - v[q + 2], e2x = v[q + 6] - v[q], e2y = v[q + 7] - v[q + 1], e2z = v[q + 8] - v[q + 2];
        const px = d.y * e2z - d.z * e2y, py = d.z * e2x - d.x * e2z, pz = d.x * e2y - d.y * e2x, det = e1x * px + e1y * py + e1z * pz;
        if (det > -1e-9 && det < 1e-9) continue;
        const inv = 1 / det, tx = o.x - v[q], ty = o.y - v[q + 1], tz = o.z - v[q + 2], u = (tx * px + ty * py + tz * pz) * inv;
        if (u < 0 || u > 1) continue;
        const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x, w = (d.x * qx + d.y * qy + d.z * qz) * inv;
        if (w < 0 || u + w > 1) continue;
        const tt = (e2x * qx + e2y * qy + e2z * qz) * inv;
        if (tt > 0.001 && tt < best) { best = tt; bt = t; }
      }
    }
    G.hitTri = bt;
    return bt >= 0 ? best : -1;
  }
  function losTG(a, b) {                           // видимость: стены, пол и потолок между этажами закрывают
    const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, L = Math.hypot(dx, dy, dz);
    if (L < 0.4) return true;
    _d.x = dx / L; _d.y = dy / L; _d.z = dz / L;
    return rayTG(a, _d, L - 0.2) < 0;
  }

  function miniFromTG() {                           // карта стен для радара по настоящим стенам
    const G = tg, sc = 4, cv = document.createElement('canvas');
    cv.width = Math.ceil(grid.nx * grid.cs * sc); cv.height = Math.ceil(grid.nz * grid.cs * sc);
    const g2 = cv.getContext('2d'), v = G.v;
    g2.fillStyle = g2.strokeStyle = 'rgba(148,163,184,.5)'; g2.lineWidth = 1.2; g2.beginPath();
    for (let t = 0; t < G.n; t++) {
      if (G.kind[t] !== 3 || G.ymax[t] <= 0.5 || G.ymin[t] >= 1.8) continue;
      const o = t * 9;
      g2.moveTo((v[o] - grid.x0) * sc, (v[o + 2] - grid.z0) * sc); g2.lineTo((v[o + 3] - grid.x0) * sc, (v[o + 5] - grid.z0) * sc); g2.lineTo((v[o + 6] - grid.x0) * sc, (v[o + 8] - grid.z0) * sc); g2.closePath();
    }
    g2.fill(); g2.stroke();
    grid.cv = cv; grid.cvs = sc;
  }
  function groundAt(x, z, feet, step, ride) {       // на чём стоим: самая высокая поверхность не выше ступеньки (ride — игрок может встать на голову бота)
    if (!tg) return 0;
    let h = groundTG(x, z, feet, step || 0.55); h = h === null ? 0 : h;
    if (ride) { const t = charTop(x, z, feet, step || 0.55); if (t > h) h = t; }
    return h;
  }
  function gridBlocked(x, z, r, th) {               // проходима ли точка: есть пол и нет стены нужной высоты
    th = th === undefined ? 0.5 : th;
    if (!tg) return solids.some(s => x > s.x0 - r && x < s.x1 + r && z > s.z0 - r && z < s.z1 + r);
    if (groundTG(x, z, 0, 1.3) === null) return true;
    return wallNearTG(x, z, r, th, 1.8) >= 0;
  }
  function climb(move) {                            // упёрся в уступ/вышку и держишь прыжок — карабкаешься вверх
    if (!tg) return;
    const feet = player.pos.y - player.currentHeight, px = player.pos.x + move.x * 0.55, pz = player.pos.z + move.z * 0.55;
    const top = floorAbove(px, pz, feet + 0.6, feet + 9);                       // ближайшая площадка выше ступеньки
    if (top === null) return;
    const wt = wallNearTG(px, pz, 0.25, feet + 0.5, feet + 1.8);                // перед нами настоящая стена, ведущая на эту площадку
    if (wt < 0 || Math.abs(wt - top) > 0.6) return;
    player.vel.y = 3.4; player.onGround = false;
    if (feet >= top - 0.35) { player.pos.x += move.x * 0.9; player.pos.z += move.z * 0.9; }   // перелез на площадку
  }
    function shotgunShot(now, pel) {                // дробовик: один патрон — несколько дробин с разбросом; стены и уровни учитываются
    player.ammoInMag--; player.lastShootTime = now; updateUI();
    if (window.HW_fire) window.HW_fire(loadout.primary);
    recoilPitch += 0.05; recoilYaw += (Math.random() - 0.5) * 0.03; weaponContainer.position.z = 0.07; lastShot = now;
    const moving = Math.hypot((bLk ? 0 : moveJoystick.x), (bLk ? 0 : moveJoystick.y)) > 0.1;
    let s = 0.075 + (moving ? 0.03 : 0) + (player.onGround ? 0 : 0.03);
    if (player.isCrouching) s *= 0.85;
    const og0 = camera.position.clone();
    for (let k = 0; k < pel; k++) {
      const a = Math.random() * 6.283, r = Math.sqrt(Math.random()) * s;
      raycaster.setFromCamera(new THREE.Vector2(Math.cos(a) * r / camera.aspect, Math.sin(a) * r), camera); raycaster.far = 60;
      const bt = []; bots.forEach(b => { if (!b.dead) b.mesh.traverse(c => { if (c.userData.hb) { c.userData.bot = b; bt.push(c); } }); });
      const hit = raycaster.intersectObjects(bt)[0];
      const og = raycaster.ray.origin, dr = raycaster.ray.direction;
      const wallD = tg ? rayTG(og, dr, 60) : -1;
      if (!hit || (wallD >= 0 && wallD < hit.distance)) continue;
      const b = hit.object.userData.bot;
      if (!b || b.team === 'A' || b.dead) continue;
      const zone = hit.object.userData.zone, head = zone === 'head';
      const dmg = head ? 40 : (zone === 'leg' || zone === 'arm') ? 10 : 14;      // 8 дробин в корпус ≈ 112, два-три в голову
      damageBot(b, dmg, 'A', player.pos, true, me, head, 'rifle');
      hm(b.dead);
    }
  }
window.processShoot = function (now) {
    if (!started || over || player.dead || player.isReloading || bLk) return;
    if (now - player.lastShootTime < player.shootInterval) return;
    if (curW === 'knife') { knifeHit(now); return; }
    if (player.ammoInMag <= 0) { reloadAmmo(); return; }
    if (curW === 'rifle' && PRIM[loadout.primary].pellets) { shotgunShot(now, PRIM[loadout.primary].pellets); return; }   // дробовик: несколько дробин
    const awp = curW === 'rifle' && loadout.primary === 'awp';
    player.ammoInMag--; player.lastShootTime = now; updateUI();
    if (window.HW_fire) window.HW_fire(curW === 'rifle' ? loadout.primary : curW);
    recoilPitch += awp ? 0.06 : 0.022; recoilYaw += (Math.random() - 0.5) * (awp ? 0.02 : 0.012); weaponContainer.position.z = 0.05;
    burst = Math.max(0, burst - (now - lastShot) / 1000 * SPREAD.recover); lastShot = now;
    const moving = Math.hypot((bLk ? 0 : moveJoystick.x), (bLk ? 0 : moveJoystick.y)) > 0.1;
    let sp = SPREAD.base + burst;
    if (moving) sp += SPREAD.move;
    if (!player.onGround) sp += SPREAD.air;
    if (player.isCrouching) sp *= SPREAD.crouch;
    burst = Math.min(burst + SPREAD.perShot, SPREAD.max);
    if (awp) sp = scoped ? 0.0006 + (moving ? 0.004 : 0) + (player.onGround ? 0 : 0.02) : 0.04 + sp;
    else if (scoped) sp *= 0.45;                                       // через прицел M16 стрельба точнее
    const a = Math.random() * 6.283, r = Math.sqrt(Math.random()) * sp;
    raycaster.setFromCamera(new THREE.Vector2(Math.cos(a) * r / camera.aspect, Math.sin(a) * r), camera); raycaster.far = 150;
    const bt = [];
    bots.forEach(b => { if (!b.dead) b.mesh.traverse(c => { if (c.userData.hb) { c.userData.bot = b; bt.push(c); } }); });
    let hit, wallD = -1;
    if (tg) {                                        // стены — по точным треугольникам: пуля не пролетает сквозь стену
      hit = raycaster.intersectObjects(bt)[0];
      const og = raycaster.ray.origin, dr = raycaster.ray.direction;
      wallD = rayTG(og, dr, 150);
    if (RANGE) rgBoardCheck(og, dr, wallD);
      if (hit && wallD >= 0 && wallD < hit.distance) hit = null;
      if (!hit) {
        if (wallD >= 0) {
          const q = tg.hitTri * 9, v = tg.v, e1x = v[q + 3] - v[q], e1y = v[q + 4] - v[q + 1], e1z = v[q + 5] - v[q + 2], e2x = v[q + 6] - v[q], e2y = v[q + 7] - v[q + 1], e2z = v[q + 8] - v[q + 2];
          const nrm = new V(e1y * e2z - e1z * e2y, e1z * e2x - e1x * e2z, e1x * e2y - e1y * e2x).normalize();
          if (nrm.dot(dr) > 0) nrm.negate();
          createBulletHole(new V(og.x + dr.x * wallD, og.y + dr.y * wallD, og.z + dr.z * wallD), nrm);
        }
        return;
      }
    } else {
      hit = raycaster.intersectObjects(colliders.concat(bt))[0];
      if (!hit) return;
    }
    const b = hit.object.userData.bot;
    if (b) {
      if (b.team !== 'A' && !b.dead) {
        const zone = hit.object.userData.zone, head = zone === 'head';
        const dmg = awp ? ((zone === 'leg' || zone === 'arm') ? 40 : 100) : (head ? 100 : 35);   // AWP: везде 100, кроме ног и рук
        damageBot(b, dmg, 'A', player.pos, true, me, head, awp ? 'awp' : curW === 'pistol' ? loadout.pistol : 'rifle');
        hm(b.dead);
      }
    } else if (hit.face) createBulletHole(hit.point, hit.face.normal.clone().transformDirection(hit.object.matrixWorld));
  };
  function fixShop() {                              // игра перехватывает касания для камеры — магазину нужен свой скролл
    const sh = document.getElementById('shop'); if (!sh) return;
    ['touchstart', 'touchmove', 'touchend'].forEach(ev => sh.addEventListener(ev, e => e.stopPropagation(), { passive: true }));
  }
  function exitBtn() {                              // кнопка «В меню» в панели настроек — выход из матча обратно в меню
    const panel = document.getElementById('hn-p'); if (!panel) return;
    const b = document.createElement('button'); b.textContent = '← В меню';
    b.style.cssText = 'margin:6px 0;padding:8px 12px;border-radius:8px;border:1px solid rgba(255,255,255,.35);background:#7a1f1f;color:#fff;font-size:13px;font-weight:700;width:100%';
    b.addEventListener('click', () => { if (confirm('Выйти из матча в меню? Матч не засчитается.')) location.href = 'menu.html'; });
    panel.appendChild(b);
  }
  function botCopy() {                              // кнопка «Копировать позу ботов» — чтобы прислать удачные значения
    const panel = document.getElementById('hn-p'); if (!panel) return;
    const b = document.createElement('button'); b.textContent = 'Показать значения ботов'; b.style.cssText = 'margin:6px 0;padding:6px 10px;border-radius:8px;border:1px solid rgba(255,255,255,.35);background:#334155;color:#fff;font-size:12px';
    b.addEventListener('click', () => { const t = JSON.stringify(BOT); try { navigator.clipboard.writeText(t); } catch (e) {} prompt('Значения поз ботов (скопируй и пришли):', t); });
    panel.appendChild(b);
  }

  // ======================= многоуровневая сетка путей и точки интереса =======================
  // Узлы стоят на каждой проходимой поверхности (земля, ступени, площадки), рёбра — шаг/прыжок до ~1.2 м вверх и спуск вниз.
  // По ней боты поднимаются по ступенькам и пандусам на верхние площадки; точки интереса нужны для разных тактик.
  const NAVR = 0.7, NAVJ = 1.18;                 // запас от стен; выше этого препятствие уже не перепрыгнуть
  let NAV = null, POIS = [];
  const _upv = { x: 0, y: 1, z: 0 }, _ov = { x: 0, y: 0, z: 0 }, _dv = { x: 0, y: 0, z: 0 };
  function floorsAtTG(x, z) {                    // высоты всех поверхностей в точке (этажи)
    const G = tg, c = cidx(G, x, z); if (c < 0) return [];
    const L = G.floor[c]; if (!L) return [];
    const v = G.v, hs = [];
    for (let k = 0; k < L.length; k++) {
      const t = L[k], o = t * 9, ax = v[o], az = v[o + 2], bx = v[o + 3], bz = v[o + 5], cx = v[o + 6], cz = v[o + 8];
      const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz); if (Math.abs(d) < 1e-9) continue;
      const l1 = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d, l2 = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d, l3 = 1 - l1 - l2;
      if (l1 < -0.02 || l2 < -0.02 || l3 < -0.02) continue;
      const h = l1 * v[o + 1] + l2 * v[o + 4] + l3 * v[o + 7];
      if (!hs.some(q => Math.abs(q - h) < 0.12)) hs.push(h);
    }
    return hs.sort((a, b) => a - b);
  }
  function buildNav() {
    if (!tg) { NAV = null; return; }
    const cell = new Array(N * N), nodes = [];
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
      const x = -40 + (i + 0.5) * CS, z = -40 + (j + 0.5) * CS, hs = floorsAtTG(x, z);
      for (let q = 0; q < hs.length; q++) {
        const h = hs[q];
        _ov.x = x; _ov.y = h + 0.1; _ov.z = z;
        if (rayTG(_ov, _upv, 1.75) >= 0) continue;                              // низкий потолок
        if (wallNearTG(x, z, NAVR, h + NAVJ, h + 1.85) >= 0) continue;           // стена рядом
        const n = { x, y: h, z, i, j, id: nodes.length, e: null, reach: false };
        nodes.push(n); (cell[i * N + j] || (cell[i * N + j] = [])).push(n);
      }
    }
    NAV = { nodes, cell, gen: 0, gs: null, pv: null, st: null, cl: null };
  }
  function adjOK(n, i, j) { const L = (i < 0 || j < 0 || i >= N || j >= N) ? null : NAV.cell[i * N + j]; return !!L && L.some(m => Math.abs(m.y - n.y) <= NAVJ + 0.02); }
  function navEdges(n) {
    if (n.e) return n.e;
    const out = [];
    for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) {
      if (!di && !dj) continue;
      const ni = n.i + di, nj = n.j + dj; if (ni < 0 || nj < 0 || ni >= N || nj >= N) continue;
      const L = NAV.cell[ni * N + nj]; if (!L) continue;
      for (let q = 0; q < L.length; q++) {
        const m = L[q], dh = m.y - n.y;
        if (dh > NAVJ + 0.02 || dh < -3) continue;
        if (di && dj && (!adjOK(n, n.i + di, n.j) || !adjOK(n, n.i, n.j + dj))) continue;      // по диагонали — только если соседние клетки тоже проходимы
        const lo = Math.max(Math.min(n.y, m.y) + NAVJ, Math.max(n.y, m.y) + 0.05);
        if (wallNearTG((n.x + m.x) / 2, (n.z + m.z) / 2, 0.5, lo, Math.min(n.y, m.y) + 1.85) >= 0) continue;
        out.push({ m, c: Math.hypot(m.x - n.x, m.z - n.z) + Math.abs(dh) * 0.4 });
      }
    }
    return n.e = out;
  }
  function nearestNode(p, maxR, onlyReach) {       // ближайший узел к точке с учётом высоты
    const ci = cellOf(p.x), cj = cellOf(p.z); let best = null, bs = 1e9, bestR = 99;
    for (let r = 0; r <= maxR && r <= bestR + 1; r++) {
      for (let di = -r; di <= r; di++) for (let dj = -r; dj <= r; dj++) {
        if (Math.max(Math.abs(di), Math.abs(dj)) !== r) continue;
        const i = ci + di, j = cj + dj; if (i < 0 || j < 0 || i >= N || j >= N) continue;
        const L = NAV.cell[i * N + j]; if (!L) continue;
        for (let q = 0; q < L.length; q++) {
          const m = L[q]; if (onlyReach && !m.reach) continue;
          const s = Math.hypot(m.x - p.x, m.z - p.z) + Math.abs(m.y - p.y) * 1.5;
          if (s < bs) { bs = s; best = m; bestR = r; }
        }
      }
    }
    return best;
  }
  function findPath(from, to) {                    // A* по многоуровневой сетке; возвращает точки с высотой
    if (!NAV) return [new V(to.x, to.y || 0, to.z)];
    const s = nearestNode(from, 3, false), g = nearestNode(to, 6, true) || nearestNode(to, 6, false);
    if (!s || !g || s === g) return [];
    const nn = NAV.nodes.length, GS = NAV.gs || (NAV.gs = new Float32Array(nn)), PV = NAV.pv || (NAV.pv = new Int32Array(nn)), ST = NAV.st || (NAV.st = new Uint32Array(nn)), CL = NAV.cl || (NAV.cl = new Uint32Array(nn));
    const gen = ++NAV.gen, hf = [], hi = [];
    const hpush = (f, id) => { let k = hf.length; hf.push(f); hi.push(id); while (k > 0) { const p = (k - 1) >> 1; if (hf[p] <= f) break; hf[k] = hf[p]; hi[k] = hi[p]; k = p; } hf[k] = f; hi[k] = id; };
    const hpop = () => { const top = hi[0], lf = hf.pop(), li = hi.pop(); if (hf.length) { let k = 0; const n = hf.length; for (;;) { let c = 2 * k + 1; if (c >= n) break; if (c + 1 < n && hf[c + 1] < hf[c]) c++; if (hf[c] >= lf) break; hf[k] = hf[c]; hi[k] = hi[c]; k = c; } hf[k] = lf; hi[k] = li; } return top; };
    const hz = m => Math.hypot(m.x - g.x, m.z - g.z) + Math.abs(m.y - g.y) * 0.4;
    ST[s.id] = gen; GS[s.id] = 0; PV[s.id] = -1; hpush(hz(s), s.id);
    let it = 0, found = false;
    while (hf.length && it++ < 9000) {
      const cid = hpop(); if (CL[cid] === gen) continue; CL[cid] = gen;
      if (cid === g.id) { found = true; break; }
      const c = NAV.nodes[cid], es = navEdges(c);
      for (let k = 0; k < es.length; k++) {
        const m = es[k].m; if (CL[m.id] === gen) continue;
        const ng = GS[cid] + es[k].c;
        if (ST[m.id] !== gen || ng < GS[m.id]) { ST[m.id] = gen; GS[m.id] = ng; PV[m.id] = cid; hpush(ng + hz(m), m.id); }
      }
    }
    if (!found) return [];
    const path = [];
    for (let k = g.id; k !== -1 && k !== s.id; k = PV[k]) { const n = NAV.nodes[k]; path.push(new V(n.x, n.y, n.z)); }
    return path.reverse();
  }
  function makePOIs() {                            // точки интереса: равномерно по карте, с высотой и «открытостью» обзора
    POIS = []; if (!NAV) return;
    const seeds = [].concat(SPAWN.A, SPAWN.B).map(p => nearestNode({ x: p[0], y: 0, z: p[1] }, 6, false)).filter(Boolean);
    const stack = []; seeds.forEach(n => { if (!n.reach) { n.reach = true; stack.push(n); } });
    while (stack.length) { const n = stack.pop(); navEdges(n).forEach(e => { if (!e.m.reach) { e.m.reach = true; stack.push(e.m); } }); }
    const R = NAV.nodes.filter(n => n.reach); if (R.length < 8) return;
    const zA = SPAWN.A.reduce((s, p) => s + p[1], 0) / SPAWN.A.length, zB = SPAWN.B.reduce((s, p) => s + p[1], 0) / SPAWN.B.length, span = (zA - zB) || 1, W = (tg.bx1 - tg.bx0) || 40;
    const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z) + 2.5 * Math.abs(a.y - b.y);
    const mid = nearestNode({ x: 0, y: 0, z: (zA + zB) / 2 }, 12, true) || R[0];
    const chosen = [mid], md = new Float32Array(R.length);
    for (let k = 0; k < R.length; k++) md[k] = dist(R[k], mid);
    while (chosen.length < 22) {
      let bi = -1, bd = 7; for (let k = 0; k < R.length; k++) if (md[k] > bd) { bd = md[k]; bi = k; }
      if (bi < 0) break;
      const c = R[bi]; chosen.push(c);
      for (let k = 0; k < R.length; k++) { const d = dist(R[k], c); if (d < md[k]) md[k] = d; }
    }
    chosen.forEach(n => {
      let sum = 0; const K = 12;
      for (let a = 0; a < K; a++) { const an = a / K * 6.2832; _ov.x = n.x; _ov.y = n.y + 1.5; _ov.z = n.z; _dv.x = Math.cos(an); _dv.y = 0; _dv.z = Math.sin(an); const d = rayTG(_ov, _dv, 25); sum += d < 0 ? 25 : d; }
      const dA = Math.max(0, Math.min(1, (zA - n.z) / span));
      POIS.push({ x: n.x, y: n.y, z: n.z, open: sum / (K * 25), high: n.y > 1.4, side: n.x < -W / 6 ? -1 : n.x > W / 6 ? 1 : 0, dA, dB: 1 - dA });
    });
  }

  // ======================= игроки и боты — твёрдые тела (подсадка работает) =======================
  let CHL = null, CHM = null;
  function buildChars() {
    CHL = [{ p: player.pos, kind: 'p', b: null }];
    bots.forEach(b => CHL.push({ p: b.mesh.position, kind: 'b', b }));
    CHM = new Map(CHL.map(c => [c.p, c]));
  }
  const chFeet = c => c.kind === 'p' ? c.p.y - player.currentHeight : c.p.y + (c.b.jy || 0);
  const chH = c => c.kind === 'p' ? player.currentHeight + 0.15 : 1.8 * (c.b.cs || 1);
  const chLive = c => c.kind === 'p' ? !player.dead : !c.b.dead;
  function resolveChars(p, r) {                    // через других персонажей не пройти; если стоишь у кого-то на голове — не выталкивает
    if (!CHL || CHL.length !== bots.length + 1) buildChars();
    const me = CHM.get(p); if (!me) return false;
    const mf = chFeet(me), mh = chH(me), ghost = me.kind === 'b' && T < (me.b.ghostUntil || 0);
    let pushed = false;
    for (let it = 0; it < 2; it++) {                // два прохода: если рядом двое, выталкивание от одного не должно загнать в другого
      let moved = false;
      for (let k = 0; k < CHL.length; k++) {
        const o = CHL[k]; if (o === me || !chLive(o)) continue;
        if (ghost && o.kind === 'b') continue;     // застрявший бот ненадолго проходит сквозь своих, чтобы расцепиться
        const of = chFeet(o), oh = chH(o);
        if (mf >= of + oh - 0.35 || mf + mh <= of + 0.2) continue;
        const dx = p.x - o.p.x, dz = p.z - o.p.z, d = Math.hypot(dx, dz), R = r + 0.38;
        if (d >= R) continue;
        if (d < 1e-4) { p.x += (Math.random() - 0.5) * 0.12; p.z += (Math.random() - 0.5) * 0.12; moved = pushed = true; continue; }
        p.x += dx / d * (R - d); p.z += dz / d * (R - d); moved = pushed = true;
      }
      if (!moved) break;
    }
    let still = false;                             // всё ещё внутри кого-то (зажали между двумя)? тогда откат в последнюю свободную точку
    for (let k = 0; k < CHL.length && !still; k++) {
      const o = CHL[k]; if (o === me || !chLive(o) || (ghost && o.kind === 'b')) continue;
      const of = chFeet(o), oh = chH(o);
      if (mf >= of + oh - 0.35 || mf + mh <= of + 0.2) continue;
      if (Math.hypot(p.x - o.p.x, p.z - o.p.z) < r + 0.38 - 0.03) still = true;
    }
    if (still && me.sx !== undefined && Math.hypot(p.x - me.sx, p.z - me.sz) < 1.5) { p.x = me.sx; p.z = me.sz; pushed = true; }
    else if (!still) { me.sx = p.x; me.sz = p.z; }
    return pushed;
  }
  function charTop(x, z, feet, step) {             // голова бота под ногами (подсадка): высота или -1
    if (!CHL) return -1;
    let best = -1;
    for (let k = 1; k < CHL.length; k++) {
      const o = CHL[k]; if (!chLive(o)) continue;
      if (Math.hypot(x - o.p.x, z - o.p.z) > 0.34) continue;
      const top = chFeet(o) + chH(o) - 0.05;
      if (top <= feet + step && top > best) best = top;
    }
    return best;
  }

  // ======================= тактики ботов =======================
  const HOLD = { rush: [0.4, 1.4], flank: [1, 2.5], hold: [6, 12], roam: [1.5, 4], snipe: [8, 14] };
  function assignPlan(b) {                         // у каждого бота своя роль: одни рвутся вперёд, другие обходят с флангов, держат углы, снайперят
    const prim = b.loadout && b.loadout.primary, slot = ['rush', 'flank', 'flank', 'hold', 'roam'][b.idx % 5];
    let role = Math.random() < 0.55 ? slot : ['rush', 'flank', 'roam', 'hold'][Math.floor(Math.random() * 4)];
    if (prim === 'awp') role = Math.random() < 0.8 ? 'snipe' : 'hold';
    else if (prim === 'mossberg' || prim === 'm870') role = Math.random() < 0.7 ? 'rush' : 'flank';     // дробовик — вблизи
    else if (prim === 'm249') role = Math.random() < 0.6 ? 'hold' : 'roam';                           // пулемёт — подавляет с позиции
    b.plan = { role, side: (b.idx % 2 ? 1 : -1) * (Math.random() < 0.25 ? -1 : 1), dest: null, cur: null, holdUntil: 0, giveUp: 0, stage: 0, last: [], face: homeA(b) ? Math.PI : 0 };
  }
  function pickDest(b, pos) {
    const pl = b.plan; let best = null, bs = -1e9;
    POIS.forEach(p => {
      if (pl.last.indexOf(p) >= 0) return;
      const d = Math.hypot(p.x - pos.x, p.z - pos.z), dep = homeA(b) ? p.dA : p.dB;
      let s = Math.random() * 0.7;
      if (d < 5) s -= 2;
      if (pl.role === 'rush') s += dep * 2.2 - Math.abs(d - 18) * 0.03 + (p.high ? 0.2 : 0);
      else if (pl.role === 'flank') s += (p.side === pl.side ? 1.8 : -0.8) + dep * (pl.stage < 1 ? 0.6 : pl.stage < 3 ? 1.4 : 0.9);
      else if (pl.role === 'hold') s += (dep > 0.12 && dep < 0.6 ? 1.3 : -0.6) + p.open * 0.7 - d * 0.015;
      else if (pl.role === 'snipe') s += p.open * 2.2 + (p.high ? 1.3 : 0) - Math.abs(dep - 0.45) * 1.6 - d * 0.01;
      else s += Math.random() * 1.2 - d * 0.012;
      bots.forEach(o => { if (o !== b && !o.dead && o.team === b.team && o.plan && o.plan.cur === p) s -= 0.9; });   // не толпиться в одной точке
      if (s > bs) { bs = s; best = p; }
    });
    if (!best) { pl.dest = null; pl.holdUntil = T + 1; return; }
    pl.cur = best; pl.dest = new V(best.x, best.y, best.z); pl.giveUp = T + 30;
  }
  function arriveDest(b) {
    const pl = b.plan, r = HOLD[pl.role];
    pl.holdUntil = T + r[0] + Math.random() * (r[1] - r[0]);
    pl.last.push(pl.cur); if (pl.last.length > 3) pl.last.shift();
    pl.dest = null; pl.stage++;
    if (pl.role === 'flank' && pl.stage >= 3) pl.role = 'roam';          // обошёл — дальше действует по обстановке
    pl.face = (b.team === 'A' ? Math.PI : 0) + (Math.random() - 0.5) * 1.6;
  }
  function follow(b, goal, dt, speed) {            // идти к цели по сетке путей; если застрял — прыжок, обход, смена пути, на крайний случай шаг вперёд
    const pos = b.mesh.position;
    if ((!b.goal || b.goal.distanceTo(goal) > 2 || b.nextPath <= 0 || b.repath) && pathBudget > 0) {
      pathBudget--; b.repath = false; b.goal = goal.clone(); b.path = findPath(pos, goal); b.nextPath = 1.6 + Math.random() * 0.8;
      b.noPath = b.path.length ? 0 : (b.noPath || 0) + 1;
    }
    const w = b.path[0];
    if (!w) return;
    b.sT = (b.sT || 0) + dt;
    if (b.sT >= 0.6) {
      const mv = b.sx === undefined ? 9 : Math.hypot(pos.x - b.sx, pos.z - b.sz); b.sx = pos.x; b.sz = pos.z; b.sT = 0;
      if (mv < 0.3) {
        b.stuck = (b.stuck || 0) + 1;
        if (b.stuck === 2) { if (b.jy === 0) b.vy = 5.5; b.nudge = { s: Math.random() < 0.5 ? -1 : 1, t: 0.5 }; }
        else if (b.stuck === 4) { b.repath = true; b.ghostUntil = T + 1.6; }
        else if (b.stuck === 6) b.path.shift();
        else if (b.stuck >= 9) { pos.set(w.x, w.y, w.z); b.stuck = 0; b.path.shift(); return; }
      } else b.stuck = Math.max(0, (b.stuck || 0) - 1);
    }
    const dx = w.x - pos.x, dz = w.z - pos.z, d = Math.hypot(dx, dz);
    if (d < 0.7) { b.path.shift(); return; }
    let mx = dx / d, mz = dz / d;
    if (b.nudge && b.nudge.t > 0) { b.nudge.t -= dt; const px = -mz * b.nudge.s, pz = mx * b.nudge.s; mx += px * 0.9; mz += pz * 0.9; const l = Math.hypot(mx, mz) || 1; mx /= l; mz /= l; }
    pos.x += mx * speed * dt; pos.z += mz * speed * dt;
    resolve(pos, 0.4, pos.y + 0.75);
    turnTo(b, Math.atan2(dx, dz), dt); b.walk = true;
  }


  // ======================= экран загрузки матча =======================
  const MAP_ART = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 1600 900' preserveAspectRatio='xMidYMid slice'><defs><linearGradient id='sk' x1='0' y1='0' x2='0' y2='1'><stop offset='0' stop-color='#3f78bd'/><stop offset='1' stop-color='#c3dbf2'/></linearGradient><linearGradient id='gr' x1='0' y1='0' x2='0' y2='1'><stop offset='0' stop-color='#555860'/><stop offset='1' stop-color='#26282d'/></linearGradient><linearGradient id='or' x1='0' y1='0' x2='1' y2='0'><stop offset='0' stop-color='#e2501a'/><stop offset='1' stop-color='#b53a10'/></linearGradient></defs><rect width='1600' height='900' fill='url(#sk)'/><rect x='620' y='300' width='140' height='260' fill='#a8451e'/><rect x='760' y='250' width='110' height='310' fill='#c7551f'/><rect x='870' y='330' width='160' height='230' fill='#8f3a18'/><rect x='640' y='330' width='34' height='30' fill='#bcd6ee'/><rect x='790' y='290' width='34' height='30' fill='#bcd6ee'/><rect x='1030' y='360' width='90' height='200' fill='#6e6f76'/><rect y='560' width='1600' height='340' fill='url(#gr)'/><path d='M700 560 L420 900 M800 560 L800 900 M900 560 L1180 900' stroke='#6a6d75' stroke-width='3' opacity='.35'/><polygon points='0,150 640,300 640,650 0,820' fill='url(#or)'/><polygon points='0,150 640,300 640,330 0,185' fill='#9aa0a8'/><polygon points='0,430 640,420 640,445 0,460' fill='#8b9099'/><polygon points='1600,110 1000,300 1000,650 1600,830' fill='#b9390f'/><polygon points='1600,110 1000,300 1000,332 1600,146' fill='#868b94'/><polygon points='430,620 640,600 640,760 430,790' fill='#8a5a2b'/><polygon points='430,620 540,560 700,560 640,600' fill='#a8763a'/><rect x='1090' y='600' width='210' height='170' fill='#9c6a33'/><polygon points='1090,600 1170,560 1380,560 1300,600' fill='#b88444'/><rect x='820' y='540' width='170' height='62' fill='#b3171a'/><rect x='845' y='510' width='110' height='36' fill='#8f1215'/><rect x='830' y='600' width='28' height='20' fill='#16171a'/><rect x='950' y='600' width='28' height='20' fill='#16171a'/></svg>`;
  const LOAD_TIPS = ['Удерживай прыжок у уступа, чтобы забраться наверх.', 'Через стены не видно и не стреляют — ни тебе, ни ботам.', 'Хедшот из любого оружия — 100 урона.', 'Бот или игрок — стоять на голове можно (подсадка).', 'AWP убивает с одного попадания в тело.', 'Ножом можно ударить только того, кого видишь.'];
  let loadT = 0, loadReal = 0, loadFake = 0;
  function showLoading() {
    if (document.getElementById('autoload')) return;
    const st = document.createElement('style');
    st.textContent = '#start-overlay{display:none!important}#autoload{position:fixed;inset:0;z-index:9999;background:#0b0e11;color:#e9edf0;font-family:"Exo 2","Segoe UI",Roboto,Arial,sans-serif;overflow:hidden}'
      + '#autoload .bg{position:absolute;inset:0;background-size:cover;background-position:center}'
      + '#autoload .sh{position:absolute;inset:0;background:linear-gradient(90deg,rgba(8,10,12,.94) 0%,rgba(8,10,12,.5) 46%,rgba(8,10,12,.08) 100%),linear-gradient(0deg,rgba(8,10,12,.92) 0%,transparent 42%)}'
      + '#autoload .md{position:absolute;left:5vw;top:13vh;font:400 15px "Russo One","Arial Black",sans-serif;letter-spacing:3px;color:#f2b632}'
      + '#autoload .nm{position:absolute;left:5vw;top:19vh;font:400 clamp(46px,10vw,104px) "Russo One","Arial Black",Impact,sans-serif;line-height:1;text-shadow:0 4px 30px rgba(0,0,0,.6)}'
      + '#autoload .sb{position:absolute;left:5vw;top:calc(19vh + clamp(52px,11vw,112px));font-size:15px;color:#c3ccd4}'
      + '#autoload .br{position:absolute;left:5vw;right:5vw;bottom:13vh;height:6px;background:rgba(255,255,255,.14)}#autoload .br i{display:block;height:100%;width:0;background:linear-gradient(90deg,#c98a16,#f2b632);transition:width .25s}'
      + '#autoload .tp{position:absolute;left:5vw;right:5vw;bottom:6vh;font-size:14px;color:#aab4bd}#autoload .pl{position:absolute;left:5vw;bottom:15.5vh;font-size:13px;color:#8f9ba5}';
    document.head.appendChild(st);
    const d = document.createElement('div'); d.id = 'autoload';
    const art = 'url("data:image/svg+xml,' + encodeURIComponent(MAP_ART) + '")';
    d.innerHTML = '<div class="bg"></div><div class="sh"></div><div class="md">' + (BOMB ? 'ЗАКЛАДКА БОМБЫ' : RANGE ? 'ПОЛИГОН' : 'КОМАНДНЫЙ БОЙ') + '</div><div class="nm">CRID</div><div class="sb">' + (BOMB ? '5 на 5 · до 10 побед в раундах' : RANGE ? 'Тренировка · рекорды' : '5 на 5 · 2 минуты') + '</div>'
      + '<div class="pl">' + ((_prof && _prof.nick) ? _prof.nick : 'Игрок') + ' · загрузка карты…</div><div class="br"><i id="albar"></i></div><div class="tp">Подсказка: ' + LOAD_TIPS[Math.floor(Math.random() * LOAD_TIPS.length)] + '</div>';
    d.firstChild.style.backgroundImage = 'url(crid.jpg),' + art;                  // фон: твоя картинка crid.jpg, а если её нет — нарисованная карта
    (document.body || document.documentElement).appendChild(d);
    loadFake = 0; loadT = setInterval(() => { loadFake += (0.9 - loadFake) * 0.06; applyLoad(); }, 120);
  }
  function applyLoad() { const b = document.getElementById('albar'); if (b) b.style.width = Math.round(Math.max(loadReal, loadFake) * 100) + '%'; }
  function setLoadProgress(p) { loadReal = Math.max(loadReal, Math.min(0.95, p)); applyLoad(); }
  function hideLoading() {
    clearInterval(loadT); loadReal = 1; applyLoad();
    setTimeout(() => { const d = document.getElementById('autoload'); if (d) d.remove(); }, 300);
  }



  function rollTraits(b) {
    const r = Math.random, s = r();
    b.tr = { aim: 0.82 + r() * 0.36, react: 0.75 + r() * 0.7, aggr: r(), strafe: 0.4 + r() * 1.1, nerve: 18 + r() * 34, jump: r() * 0.25, style: s < 0.25 ? 'push' : s < 0.6 ? 'hold' : 'mix', delay: 0 };
  }
  // ======================= правила режима «Закладка бомбы» (движок раундов и денег; к игре подключается следующим шагом) =======================
  // Всё, что ты задал, лежит здесь: 25 с закупа, закладка 4 с, разминирование 10 с (5 с с набором сапёра), $800 на старте, до 10 побед, смена сторон после 9-го раунда.
  // Числа, которых ты не называл, взяты как в CS и помечены «(допущение)» — меняются прямо тут.
  const BOMB_CFG = {
    freeze: 10, announceAt: 10, shopAfter: 20,                       // время на закуп; «раунд начинается через 10» показываем в последние 10 с
    roundTime: 115, bombTime: 40, intermission: 5,    // (допущение) длительность раунда, таймер бомбы, пауза между раундами
    plantTime: 4, defuseTime: 10, defuseKitTime: 5,
    winRounds: 10, swapAfter: 9,                      // до 10 побед; стороны меняются после 9 сыгранных раундов
    startMoney: 800, maxMoney: 16000,
    reward: { winElim: 3250, winBomb: 3500, winDefuse: 3500, lossBase: 1400, lossStep: 500, lossMax: 3400, plantLoss: 800, kill: 300, killShotgun: 900, killKnife: 1500, killAwp: 100 },   // (допущение) как в CS
    price: { kit: 400, he: 300, flash: 200, smoke: 300 },                                       // (допущение) цены набора сапёра и гранат
    limit: { he: 1, flash: 2, smoke: 1 }
  };
  function bombCatalog() {                            // цены оружия — из каталога выше
    const c = { slot: {}, price: Object.assign({}, BOMB_CFG.price) };
    Object.keys(PRIM).forEach(k => { c.price[k] = PRIM[k].price; c.slot[k] = 'primary'; });
    Object.keys(PIST).forEach(k => { c.price[k] = PIST[k].price; c.slot[k] = 'pistol'; });
    ['he', 'flash', 'smoke'].forEach(k => { c.slot[k] = 'grenade'; }); c.slot.kit = 'kit';
    return c;
  }
  function bombCreate(players, cat, over) {           // players: [{ id, team: 'A' | 'B' }], команда A — твоя (сначала спецназ)
    const C = Object.assign({}, BOMB_CFG, over || {});
    return { C, cat, round: 0, side: { A: 'CT', B: 'T' }, score: { A: 0, B: 0 }, streak: { A: 0, B: 0 }, phase: 'idle', t: 0, bomb: null, plant: null, defuse: null, dropped: false,
      winner: null, reason: '', over: false, matchWinner: null, log: [],
      players: players.map(p => ({ id: p.id, team: p.team, alive: true, money: C.startMoney, kit: false, hasBomb: false, items: {}, nade: { he: 0, flash: 0, smoke: 0 } })) };
  }
  const bSide = (m, p) => m.side[p.team];
  const bPlayer = (m, id) => m.players.find(p => p.id === id);
  const bAlive = (m, side) => m.players.filter(p => p.alive && bSide(m, p) === side).length;
  function bombStartRound(m, rng) {
    rng = rng || Math.random; m.round++;
    if (m.round === m.C.swapAfter + 1) {                                     // половина матча: стороны меняются, деньги и снаряжение сбрасываются (допущение: как в CS)
      m.side = { A: m.side.A === 'CT' ? 'T' : 'CT', B: m.side.B === 'CT' ? 'T' : 'CT' }; m.streak = { A: 0, B: 0 }; m.log.push('swap');
      m.players.forEach(p => { p.money = m.C.startMoney; p.items = {}; p.kit = false; });
    }
    m.players.forEach(p => { p.alive = true; p.hasBomb = false; p.nade = { he: 0, flash: 0, smoke: 0 }; });
    const ts = m.players.filter(p => bSide(m, p) === 'T'); if (ts.length) ts[Math.floor(rng() * ts.length)].hasBomb = true;   // бомба случайному террористу
    m.phase = 'freeze'; m.t = m.C.freeze; m.elapsed = 0; m.bomb = null; m.plant = null; m.defuse = null; m.dropped = false; m.winner = null; m.reason = '';
  }
  function bombBuy(m, id, item) {
    const p = bPlayer(m, id), price = m.cat.price[item], slot = m.cat.slot[item];
    if (m.phase !== 'freeze' && !((m.phase === 'live' || m.phase === 'planted') && m.elapsed < m.C.shopAfter)) return { ok: false, err: 'Магазин закрыт' };
    if (!p || !p.alive) return { ok: false, err: 'Игрок недоступен' };
    if (price === undefined) return { ok: false, err: 'Такого товара нет' };
    if (item === 'kit' && bSide(m, p) !== 'CT') return { ok: false, err: 'Набор сапёра — только для спецназа' };
    if (item === 'kit' && p.kit) return { ok: false, err: 'Набор сапёра уже куплен' };
    if (slot === 'grenade' && p.nade[item] >= m.C.limit[item]) return { ok: false, err: 'Больше этих гранат не унести' };
    if (p.money < price) return { ok: false, err: 'Не хватает денег' };
    p.money -= price;
    if (item === 'kit') p.kit = true; else if (slot === 'grenade') p.nade[item]++; else p.items[slot] = item;
    return { ok: true, left: p.money };
  }
  function bombBeginPlant(m, id, site) {               // site — на какой точке стоит игрок (или null, если не на точке)
    const p = bPlayer(m, id);
    if (m.phase !== 'live' || !p || !p.alive || !p.hasBomb || !site || bSide(m, p) !== 'T') return false;
    m.plant = { id, site, t: 0 }; return true;
  }
  function bombCancelPlant(m) { m.plant = null; }
  function bombBeginDefuse(m, id) {
    const p = bPlayer(m, id);
    if (m.phase !== 'planted' || !p || !p.alive || bSide(m, p) !== 'CT') return false;
    m.defuse = { id, t: 0, need: p.kit ? m.C.defuseKitTime : m.C.defuseTime }; return true;
  }
  function bombCancelDefuse(m) { m.defuse = null; }
  function bombPickup(m, id) { const p = bPlayer(m, id); if (!m.dropped || !p || !p.alive || bSide(m, p) !== 'T') return false; p.hasBomb = true; m.dropped = false; return true; }
  function bombKillReward(m, weapon) { const r = m.C.reward; return weapon === 'knife' || weapon === 'karambit' || weapon === 'm9' || weapon === 'm9cb' ? r.killKnife : (weapon === 'mossberg' || weapon === 'm870') ? r.killShotgun : weapon === 'awp' ? r.killAwp : r.kill; }
  function bombDied(m, id, killerId, weapon) {
    const p = bPlayer(m, id); if (!p || !p.alive) return;
    p.alive = false; p.kit = false;
    if (p.hasBomb) { p.hasBomb = false; m.dropped = true; }
    if (m.plant && m.plant.id === id) m.plant = null;
    if (m.defuse && m.defuse.id === id) m.defuse = null;
    const k = killerId !== undefined && killerId !== null ? bPlayer(m, killerId) : null;
    if (k && k.team !== p.team) k.money = Math.min(m.C.maxMoney, k.money + bombKillReward(m, weapon));
    if (m.phase === 'live') { if (bAlive(m, 'T') === 0) bombEnd(m, 'CT', 'elim'); else if (bAlive(m, 'CT') === 0) bombEnd(m, 'T', 'elim'); }
    else if (m.phase === 'planted' && bAlive(m, 'CT') === 0) bombEnd(m, 'T', 'elim');          // после закладки: все спецназовцы мертвы — бомба сработает
  }
  function bombEnd(m, winSide, reason) {
    if (m.phase === 'end' || m.phase === 'over') return;
    const R = m.C.reward, planted = !!m.bomb; m.phase = 'end'; m.t = m.C.intermission; m.winner = winSide; m.reason = reason; m.plant = null; m.defuse = null;
    const winTeam = m.players.find(p => bSide(m, p) === winSide).team, loseTeam = winTeam === 'A' ? 'B' : 'A';
    m.score[winTeam]++;
    const winPay = reason === 'explode' ? R.winBomb : reason === 'defuse' ? R.winDefuse : R.winElim;
    const lossPay = Math.min(R.lossMax, R.lossBase + R.lossStep * m.streak[loseTeam]);
    m.players.forEach(p => {
      let add = 0;
      if (p.team === winTeam) add = winPay; else { add = lossPay; if (planted && bSide(m, p) === 'T') add += R.plantLoss; }
      p.money = Math.min(m.C.maxMoney, p.money + add);
    });
    m.streak[loseTeam] = Math.min(4, m.streak[loseTeam] + 1); m.streak[winTeam] = Math.max(0, m.streak[winTeam] - 1);
    if (m.score[winTeam] >= m.C.winRounds) { m.over = true; m.matchWinner = winTeam; }
    m.log.push('round ' + m.round + ': ' + winSide + ' ' + reason);
  }
  function bombTick(m, dt, rng) {
    if (m.phase === 'live' || m.phase === 'planted') m.elapsed += dt;
    if (m.phase === 'freeze') { m.t -= dt; if (m.t <= 0) { m.phase = 'live'; m.t = m.C.roundTime; } }
    else if (m.phase === 'live') {
      m.t -= dt;
      if (m.plant) { m.plant.t += dt; if (m.plant.t >= m.C.plantTime) { const c = bPlayer(m, m.plant.id); m.bomb = { site: m.plant.site, t: m.C.bombTime, by: m.plant.id }; if (c) c.hasBomb = false; m.plant = null; m.phase = 'planted'; m.t = 0; m.log.push('planted ' + m.bomb.site); return; } }
      if (m.t <= 0) bombEnd(m, 'CT', 'time');
    } else if (m.phase === 'planted') {
      m.bomb.t -= dt;
      if (m.defuse) { m.defuse.t += dt; if (m.defuse.t >= m.defuse.need) { bombEnd(m, 'CT', 'defuse'); return; } }
      if (m.bomb.t <= 0) bombEnd(m, 'T', 'explode');
    } else if (m.phase === 'end') { m.t -= dt; if (m.t <= 0) { if (m.over) m.phase = 'over'; else bombStartRound(m, rng); } }
  }


  let bSites = [], bBomb = null, bRoundSeen = 0, bHud = null, bBannerT = 0, bEnded = false, bHeld = false, bPrevCrouch = false, bPose = false, bDropPos = null, bDropT = 0, bToastT = 0;
  const bMe = () => bPlayer(bm, 'P');
  const bDist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
  const bId = x => {
    if (x === me || x === 'P') return 'P';
    const i = bots.findIndex(b => b === x || b.stat === x);
    return i >= 0 ? 'b' + i : null;
  };
  const bPos = id => {
    if (id === 'P') return { x: player.pos.x, y: player.pos.y - player.currentHeight, z: player.pos.z };
    const q = bots[+id.slice(1)].mesh.position;
    return { x: q.x, y: q.y, z: q.z };
  };
  function bombPickSites(pois, spawnA) {
    const cand = pois.filter(p => p.dA > 0.12 && p.dA < 0.6 && !p.high);
    let a = null, b = null, best = 18;
    for (let i = 0; i < cand.length; i++) for (let j = i + 1; j < cand.length; j++) {
      const d = Math.hypot(cand[i].x - cand[j].x, cand[i].z - cand[j].z);
      if (d > best) { best = d; a = cand[i]; b = cand[j]; }
    }
    if (!a) {
      const s0 = spawnA[0], s4 = spawnA[spawnA.length - 1];
      a = { x: s0[0] - 10, y: 0, z: s0[1] - 14 };
      b = { x: s4[0] + 10, y: 0, z: s4[1] - 14 };
    }
    if (a.x > b.x) { const t = a; a = b; b = t; }
    return [{ id: 'A', x: a.x, y: a.y, z: a.z, r: 5.5 }, { id: 'B', x: b.x, y: b.y, z: b.z, r: 5.5 }];
  }
  const bombSiteAt = (x, z, y) => bSites.find(s => Math.hypot(x - s.x, z - s.z) < s.r && Math.abs(y - s.y) < 2.6) || null;
  function bombMakeSites() {
    bSites = bombPickSites(POIS, SPAWN.A);
    bSites.forEach(s => {
      const ring = new THREE.Mesh(new THREE.RingGeometry(s.r - 0.3, s.r, 56), new THREE.MeshBasicMaterial({ color: 0xffd24a, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false }));
      const disc = new THREE.Mesh(new THREE.CircleGeometry(s.r, 56), new THREE.MeshBasicMaterial({ color: 0xffd24a, transparent: true, opacity: 0.12, side: THREE.DoubleSide, depthWrite: false }));
      [ring, disc].forEach(m => { m.rotation.x = -Math.PI / 2; m.position.set(s.x, s.y + 0.07, s.z); scene.add(m); });
      const cv = document.createElement('canvas');
      cv.width = cv.height = 128;
      const c2 = cv.getContext('2d');
      c2.fillStyle = '#ffd24a'; c2.font = '700 96px sans-serif'; c2.textAlign = 'center'; c2.textBaseline = 'middle'; c2.fillText(s.id, 64, 70);
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(cv), transparent: true, depthWrite: false }));
      sp.scale.set(3, 3, 1); sp.position.set(s.x, s.y + 3.2, s.z); scene.add(sp);
    });
  }
  function bombHudInit() {
    if (bHud) return;
    const st = document.createElement('style');
    st.textContent = '#bmoney{position:fixed;left:14px;top:176px;z-index:30;padding:6px 12px;background:rgba(15,20,26,.75);border:1px solid rgba(255,255,255,.18);border-radius:8px;color:#f2b632;font:700 20px sans-serif;pointer-events:none}'
      + '#bmoney small{display:block;color:#aab4bd;font:600 11px sans-serif;margin-top:1px}'
      + '#bhud{position:fixed;left:50%;top:62px;transform:translateX(-50%);z-index:30;padding:4px 14px;background:rgba(15,20,26,.7);border-radius:8px;color:#fff;font:700 14px sans-serif;pointer-events:none;white-space:nowrap}'
      + '#bbanner{position:fixed;left:50%;top:34%;transform:translate(-50%,-50%);z-index:31;padding:12px 26px;background:rgba(12,16,22,.84);border:2px solid #f2b632;border-radius:10px;color:#fff;font:800 22px sans-serif;text-align:center;white-space:pre-line;display:none;pointer-events:none}'
      + '#btoast{position:fixed;left:50%;bottom:150px;transform:translateX(-50%);z-index:33;padding:8px 16px;background:rgba(20,26,34,.92);border-radius:8px;color:#fff;font:700 14px sans-serif;display:none;pointer-events:none}'
      + '#bact,#bbomb{position:fixed;z-index:32;border-radius:50%;border:2px solid #f2b632;background:rgba(20,26,34,.9);display:none;touch-action:none;padding:0;-webkit-user-select:none;user-select:none;transform:translate(-50%,-50%)}'
      + '#bact{left:76vw;top:50vh;width:7.4vw;height:7.4vw;min-width:54px;min-height:54px}'
      + '#bbomb{left:57.5vw;top:66vh;width:6vw;height:6vw;min-width:46px;min-height:46px;border-color:rgba(255,255,255,.55);align-items:center;justify-content:center}'
      + '#bact svg,#bbomb svg{width:100%;height:100%;display:block}'
    document.head.appendChild(st);
    const mk = (id, cls) => { const d = document.createElement('div'); d.id = id; if (cls) d.className = cls; document.body.appendChild(d); return d; };
    bHud = { money: mk('bmoney'), status: mk('bhud'), banner: mk('bbanner'), toast: mk('btoast') };
    const BOMB_SVG = '<g fill="#fff"><circle cx="21" cy="25" r="9"/><rect x="23" y="12" width="4" height="6" rx="1" transform="rotate(35 25 15)"/></g><path d="M29 11 q3 -4 6 -2" stroke="#f2b632" stroke-width="2" fill="none" stroke-linecap="round"/><circle cx="36" cy="9" r="2" fill="#ff6b3d"/>';
    const DEFUSE_SVG = '<g stroke="#fff" stroke-width="3" fill="none" stroke-linecap="round"><path d="M13 31 L31 13"/><path d="M13 13 L31 31"/></g><circle cx="13" cy="31" r="3" fill="#f2b632"/><circle cx="13" cy="13" r="3" fill="#f2b632"/>';
    bHud.svgBomb = BOMB_SVG; bHud.svgDefuse = DEFUSE_SVG;
    const btn = mk('bact', 'interactive-ui');
    btn.innerHTML = '<svg viewBox="0 0 44 44"><circle cx="22" cy="22" r="20" fill="none" stroke="rgba(255,255,255,.15)" stroke-width="3"/><circle class="ring" cx="22" cy="22" r="20" fill="none" stroke="#f2b632" stroke-width="3" stroke-dasharray="125.66" stroke-dashoffset="125.66" transform="rotate(-90 22 22)" stroke-linecap="round"/><g class="ic">' + BOMB_SVG + '</g></svg>';
    bHud.act = btn; bHud.actRing = btn.querySelector('.ring'); bHud.actIcon = btn.querySelector('.ic'); bHud.actKind = '';
    const bomb2 = mk('bbomb', 'interactive-ui');
    bomb2.innerHTML = '<svg viewBox="0 0 44 44"><g class="ic">' + BOMB_SVG + '</g></svg>';
    bHud.drop = bomb2;
    bomb2.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); bombDropOwn(); });
    ['touchstart', 'touchmove', 'touchend'].forEach(n => bomb2.addEventListener(n, e => e.stopPropagation(), { passive: true }));
    const down = e => { e.preventDefault(); e.stopPropagation(); bHeld = true; };
    const up = e => { e.preventDefault(); e.stopPropagation(); bHeld = false; };
    ['pointerdown'].forEach(n => btn.addEventListener(n, down));
    ['pointerup', 'pointercancel', 'pointerleave'].forEach(n => btn.addEventListener(n, up));
    ['touchstart', 'touchmove', 'touchend'].forEach(n => btn.addEventListener(n, e => e.stopPropagation(), { passive: true }));
    const shC = document.getElementById('shC');
    if (shC) {
      const col = document.createElement('div');
      col.className = 'col';
      col.innerHTML = '<h4>Снаряжение</h4><div class="it" data-d="kit"></div>';
      shC.appendChild(col);
      shC.addEventListener('click', bombShopClick, true);
    }
  }
  function bombDropOwn() {
    if (!bm || player.dead) return;
    const p = bMe();
    if (!p.hasBomb || (bm.phase !== 'live' && bm.phase !== 'freeze')) return;
    if (bm.plant && bm.plant.id === 'P') bombCancelPlant(bm);
    const pos = bPos('P');
    p.hasBomb = false; bm.dropped = true; bDropT = T + 1.5;
    bDropPos = { x: pos.x - Math.sin(cameraYaw) * 0.9, y: pos.y, z: pos.z - Math.cos(cameraYaw) * 0.9 };
  }
  function bombToast(msg) {
    if (!bHud) return;
    bHud.toast.textContent = msg; bHud.toast.style.display = 'block'; bToastT = performance.now() + 1600;
  }
  function bombBanner(text, ms) {
    if (!bHud) return;
    bHud.banner.textContent = text; bHud.banner.style.display = 'block'; bBannerT = performance.now() + ms;
  }
  function bombShopLabels() {
    const side = bSide(bm, bMe());
    document.querySelectorAll('#shC .it').forEach(it => {
      const k = it.dataset.p || it.dataset.r || it.dataset.d;
      if (!k) return;
      const name = PIST[k] ? PIST[k].name : PRIM[k] ? PRIM[k].name : 'Режим сапера';
      it.textContent = name + '  $' + bm.cat.price[k];
      if (k === 'kit') it.style.display = side === 'CT' ? '' : 'none';
    });
  }
  function bombShopClick(e) {
    if (!BOMB || !bm) return;
    const it = e.target.closest ? e.target.closest('.it') : null;
    if (!it || !(it.dataset.p || it.dataset.r || it.dataset.d)) return;
    e.stopPropagation(); e.preventDefault();
    const k = it.dataset.p || it.dataset.r || it.dataset.d, res = bombBuy(bm, 'P', k);
    if (!res.ok) { bombToast(res.err); return; }
    if (PIST[k]) { hasPist = true; loadout.pistol = k; store.pistol = { mag: PIST[k].mag, res: PIST[k].res }; curW = 'knife'; equip('pistol'); }
    else if (PRIM[k]) { hasPrim = true; loadout.primary = k; store.rifle = { mag: PRIM[k].mag, res: PRIM[k].res }; curW = 'knife'; equip('rifle'); }
    bombToast('Куплено: ' + (PIST[k] ? PIST[k].name : PRIM[k] ? PRIM[k].name : 'Режим сапера'));
    updateUI(); bombShopLabels();
  }
  function bombResetLoadout() {
    const p = bMe(), side = bSide(bm, p), pist = p.items.pistol || (side === 'CT' ? 'usp' : 'glock');
    loadout.pistol = pist; store.pistol = { mag: PIST[pist].mag, res: PIST[pist].res };
    if (p.items.primary) { loadout.primary = p.items.primary; store.rifle = { mag: PRIM[p.items.primary].mag, res: PRIM[p.items.primary].res }; }
    else store.rifle = { mag: 0, res: 0 };
    hasPrim = !!p.items.primary; hasPist = true;
    curW = 'knife'; equip(p.items.primary ? 'rifle' : 'pistol');
    bombShopLabels();
  }
  function bombBotLoadout(b) {
    const id = 'b' + bots.indexOf(b), p = bPlayer(bm, id), side = bSide(bm, p), pist = p.items.pistol || (side === 'CT' ? 'usp' : 'glock');
    b.loadout = { primary: p.items.primary || pist, pistol: pist };
    b.fled = false; b.fleeEnd = 0; b.switchT = 0; b.drawT = 0; b.holdUntil = 0; b.stillT = 0; b.aimPitch = 0;
    if (b.mc) setBotWeapon(b, b.loadout.primary);
  }
  const BUY_W = { rifle: 1, m4a4: 1, m16: 0.6, awp: 0.55, m249: 0.35, mossberg: 0.45, m870: 0.45 };
  function bombBotBuy(m, id, rng) {
    const p = bPlayer(m, id), side = bSide(m, p), bo = typeof bots !== 'undefined' ? bots[+id.slice(1)] : null, style = bo && bo.tr ? bo.tr.style : 'mix', buy = k => bombBuy(m, id, k).ok;
    if (!p.items.primary && !(rng() < 0.1 && p.money < 5000)) {
      const opts = Object.keys(BUY_W).filter(k => p.money >= m.cat.price[k]).map(k => {
        let w = BUY_W[k];
        if (k === 'rifle') w *= side === 'T' ? 1.2 : 0.5;
        if (k === 'm4a4') w *= side === 'CT' ? 1.2 : 0.5;
        if (k === 'mossberg' || k === 'm870') w *= style === 'push' ? 2.2 : style === 'hold' ? 0.4 : 1;
        if (k === 'awp') w *= style === 'hold' ? 2 : style === 'push' ? 0.3 : 1;
        return [k, w];
      });
      let x = rng() * opts.reduce((s, o) => s + o[1], 0);
      for (const o of opts) { x -= o[1]; if (x < 0) { buy(o[0]); break; } }
    }
    if (!p.items.primary && !p.items.pistol) {
      const r = rng();
      if (p.money >= 700 && r < 0.35) buy('deagle');
      else if (p.money >= 400 && r < 0.6) buy('p250');
    }
    if (side === 'CT' && p.money >= 400 && rng() < 0.5) buy('kit');
  }
  function bombBegin() {
    const ps = [{ id: 'P', team: 'A' }];
    bots.forEach((b, i) => ps.push({ id: 'b' + i, team: b.team }));
    bm = bombCreate(ps, bombCatalog());
    bm.side = { A: TDMSIDE.A, B: TDMSIDE.B };
    bombMakeSites(); bombHudInit();
    bombStartRound(bm); bombRoundSetup();
  }
  function bombRoundSetup() {
    clearDrops(); bRoundSeen = bm.round; bEnded = false; bHeld = false; bDropPos = null; bm.tSite = Math.random() < 0.5 ? 'A' : 'B';
    bots.forEach((b, i) => bombBotBuy(bm, 'b' + i, Math.random));
    if (bm.round === bm.C.swapAfter + 1) bots.forEach(b => { if (b.mc) { b.inner.remove(b.mc.group); b.mc = null; } dress(b); });
    respawnPlayer();
    bots.forEach((b, i) => {
      spawnAt(b);
      const p = bPlayer(bm, 'b' + i), side = bSide(bm, p);
      b.siteGoal = side === 'T' ? (p.hasBomb || Math.random() < 0.7 ? bm.tSite : (bm.tSite === 'A' ? 'B' : 'A')) : (i % 2 ? 'A' : 'B');
      b.gAng = (i * 1.7) % 6.28; b.gRad = 1 + (i % 3) * 1.6;
      if (!b.tr) rollTraits(b);
      b.tr.delay = (side === 'T' && b.tr.style === 'hold' && Math.random() < 0.6) ? 6 + Math.random() * 14 : 0;
    });
    bombShopLabels();
    const side = bSide(bm, bMe());
    bombBanner((bm.round === bm.C.swapAfter + 1 ? 'Смена сторон\n' : '') + 'Раунд ' + bm.round + ' · вы ' + (side === 'CT' ? 'спецназ' : 'террорист'), 2600);
  }
  function bombOnDeath(vid, killerStat, weapon) {
    if (!bm) return;
    const p = bPlayer(bm, vid);
    if (p) {
      if (p.hasBomb) bDropPos = bPos(vid);
      if (p.items.primary) { const pos = bPos(vid), pr = PRIM[p.items.primary]; spawnDrop('rifle', p.items.primary, pr.mag, Math.floor(pr.res / 2), pos.x, pos.y, pos.z); }
      p.items = {};
    }
    bombDied(bm, vid, bId(killerStat), weapon);
  }
  function bombFlash() {
    const d = document.createElement('div');
    d.style.cssText = 'position:fixed;inset:0;z-index:40;background:#fff;opacity:.95;pointer-events:none;transition:opacity 1.4s';
    document.body.appendChild(d);
    requestAnimationFrame(() => { d.style.opacity = '0'; });
    setTimeout(() => d.remove(), 1600);
  }
  function bombPhase(before) {
    if (before === 'freeze' && bm.phase === 'live') { shopEnd = performance.now() + bm.C.shopAfter * 1000; bombBanner('Раунд ' + bm.round + ' начался', 1800); }
    else if (before === 'live' && bm.phase === 'planted') {
      bm.bomb.pos = bPos(bm.bomb.by); bDropPos = null;
      bombBanner('Бомба заложена · точка ' + bm.bomb.site, 2400);
    } else if (bm.phase === 'end') {
      if (bm.reason === 'explode') bombFlash();
      const why = { elim: bm.winner === 'CT' ? 'Террористы уничтожены' : 'Спецназ уничтожен', time: 'Время вышло', defuse: 'Бомба обезврежена', explode: 'Бомба взорвалась' }[bm.reason];
      bombBanner((bm.winner === 'CT' ? 'Победа спецназа' : 'Победа террористов') + '\n' + why + (bm.over ? '\nМатч окончен' : ''), 4200);
    }
  }
  function bombPlayerAct() {
    const p = bMe();
    let label = null, kind = null, site = null;
    if (!player.dead) {
      const pos = bPos('P'), side = bSide(bm, p);
      if (bm.phase === 'live' && side === 'T' && p.hasBomb) { site = bombSiteAt(pos.x, pos.z, pos.y); if (site) { kind = 'plant'; label = 'ЗАЛОЖИТЬ БОМБУ · точка ' + site.id; } }
      if (bm.phase === 'planted' && side === 'CT' && bm.bomb.pos && bDist(pos, bm.bomb.pos) < 2.4) { kind = 'defuse'; label = 'РАЗМИНИРОВАТЬ' + (p.kit ? ' (сапёр)' : ''); }
      if ((bm.phase === 'live' || bm.phase === 'freeze') && side === 'T' && bm.dropped && !p.hasBomb && bDropPos && T >= bDropT && bDist(pos, bDropPos) < 1.8) bombPickup(bm, 'P');
      const planting = bm.plant && bm.plant.id === 'P', defusing = bm.defuse && bm.defuse.id === 'P';
      if (kind === 'plant' && bHeld && !bm.plant) bombBeginPlant(bm, 'P', site.id);
      if (kind === 'defuse' && bHeld && !bm.defuse) bombBeginDefuse(bm, 'P');
      if (planting && (!bHeld || !site)) bombCancelPlant(bm);
      if (defusing && (!bHeld || kind !== 'defuse')) bombCancelDefuse(bm);
    }
    const planting = !!(bm.plant && bm.plant.id === 'P'), defusing = !!(bm.defuse && bm.defuse.id === 'P');
    if (planting && !bPose) { bPose = true; bPrevCrouch = player.isCrouching; }
    if (planting) player.isCrouching = true;
    if (!planting && bPose) { bPose = false; player.isCrouching = bPrevCrouch; }
    bHud.act.style.display = kind ? 'block' : 'none';
    if (kind) {
      if (bHud.actKind !== kind) { bHud.actKind = kind; bHud.actIcon.innerHTML = kind === 'plant' ? bHud.svgBomb : bHud.svgDefuse; }
      const prog = planting ? bm.plant.t / bm.C.plantTime : defusing ? bm.defuse.t / bm.defuse.need : 0;
      bHud.actRing.style.strokeDashoffset = String(125.66 * (1 - Math.min(1, prog)));
    }
    bHud.drop.style.display = (!player.dead && p.hasBomb && (bm.phase === 'live' || bm.phase === 'freeze')) ? 'flex' : 'none';
  }
  function bombBotsAct() {
    bots.forEach((b, i) => {
      const id = 'b' + i, p = bPlayer(bm, id);
      if (!p || !p.alive) return;
      const side = bSide(bm, p), pos = b.mesh.position;
      if (bm.phase === 'live' && side === 'T') {
        if (p.hasBomb && !bm.plant && !b.target) { const s = bombSiteAt(pos.x, pos.z, pos.y); if (s) bombBeginPlant(bm, id, s.id); }
        if (bm.dropped && !p.hasBomb && bDropPos && T >= bDropT && bDist(pos, bDropPos) < 1.6) bombPickup(bm, id);
        if (bm.plant && bm.plant.id === id && b.target) bombCancelPlant(bm);
      }
      if (bm.phase === 'planted' && side === 'CT') {
        if (!bm.defuse && bm.bomb.pos && bDist(pos, bm.bomb.pos) < 2.2 && !b.target) bombBeginDefuse(bm, id);
        if (bm.defuse && bm.defuse.id === id && b.target) bombCancelDefuse(bm);
      }
    });
  }
  const bGuard = (b, c, r) => new V(c.x + Math.cos(b.gAng) * r, c.y, c.z + Math.sin(b.gAng) * r);
  function bombBotMove(b, pos, dt, mul) {
    const id = 'b' + bots.indexOf(b), p = bPlayer(bm, id);
    if (!p || !p.alive) return false;
    if (bm.phase !== 'live' && bm.phase !== 'planted') return true;
    const planting = bm.plant && bm.plant.id === id, defusing = bm.defuse && bm.defuse.id === id;
    if (planting || defusing) { b.walk = false; b.crouch = !!planting; return true; }
    const side = bSide(bm, p), site = bSites.find(s => s.id === b.siteGoal) || bSites[0];
    let goal = null, stop = 1.8;
    if (side === 'T' && bm.phase === 'live' && !p.hasBomb && b.tr && bm.elapsed < b.tr.delay) { b.walk = false; return true; }
    const lackDr = !p.items.primary && !p.hasBomb ? dropSeek(pos, 18) : null;
    if (lackDr) { goal = new V(lackDr.x, lackDr.y, lackDr.z); stop = 0.7; }
    else if (side === 'T') {
      if (bm.phase === 'live') {
        if (p.hasBomb) { goal = new V(site.x, site.y, site.z); stop = 1.2; }
        else if (bm.dropped && bDropPos) goal = new V(bDropPos.x, bDropPos.y, bDropPos.z);
        else goal = bGuard(b, site, 2 + b.gRad);
      } else if (bm.bomb && bm.bomb.pos) goal = bGuard(b, bm.bomb.pos, 4 + b.gRad);
    } else if (bm.phase === 'live') goal = bGuard(b, site, 2.5 + b.gRad + (b.tr && b.tr.style === 'push' ? 8 : 0));
    else if (bm.bomb && bm.bomb.pos) {
      const cts = bots.map((x, i) => ({ x, id: 'b' + i })).filter(o => { const q = bPlayer(bm, o.id); return q && q.alive && bSide(bm, q) === 'CT'; })
        .sort((a, c) => bDist(a.x.mesh.position, bm.bomb.pos) - bDist(c.x.mesh.position, bm.bomb.pos));
      if (cts.length && cts[0].id === id) { goal = new V(bm.bomb.pos.x, bm.bomb.pos.y, bm.bomb.pos.z); stop = 1.3; }
      else goal = bGuard(b, bm.bomb.pos, 6 + b.gRad);
    }
    if (!goal) return false;
    b.crouch = false;
    if (Math.hypot(goal.x - pos.x, goal.z - pos.z) > stop) follow(b, goal, dt, 5 * mul);
    else b.walk = false;
    return true;
  }
  function bombBlink(tLeft, tNow) {
    if (tLeft <= 1.2) return true;
    const k = Math.max(0, Math.min(1, tLeft / 40)), period = 0.1 + 0.9 * Math.pow(k, 1.4);
    return (tNow % period) < period * 0.45;
  }
  function bombMesh() {
    let pos = null, planted = false;
    if (bm.phase === 'planted' && bm.bomb && bm.bomb.pos) { pos = bm.bomb.pos; planted = true; }
    else if (bm.dropped && bDropPos && (bm.phase === 'live' || bm.phase === 'freeze')) pos = bDropPos;
    if (!pos) { if (bBomb) bBomb.visible = false; return; }
    if (!bBomb) {
      bBomb = new THREE.Group();
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.18, 0.34), new THREE.MeshLambertMaterial({ color: 0x2a2f2a }));
      body.position.y = 0.09;
      const led = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 8), new THREE.MeshBasicMaterial({ color: 0xff2020 }));
      led.position.set(0.15, 0.21, 0);
      bBomb.add(body); bBomb.add(led); bBomb.userData.led = led;
      scene.add(bBomb);
    }
    bBomb.visible = true; bBomb.position.set(pos.x, pos.y, pos.z);
    bBomb.userData.led.visible = planted ? bombBlink(bm.bomb.t, T) : true;
  }
  function bombHud() {
    if (!bm || !bHud) return;
    const p = bMe(), side = bSide(bm, p), now = performance.now();
    const fmt = s => { s = Math.max(0, Math.ceil(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
    const ctTeam = bm.side.A === 'CT' ? 'A' : 'B', tTeam = ctTeam === 'A' ? 'B' : 'A';
    document.getElementById('sa').textContent = bm.score[ctTeam];
    document.getElementById('sb').textContent = bm.score[tTeam];
    document.getElementById('st').textContent = bm.phase === 'planted' ? 'БОМБА' : fmt(bm.phase === 'end' || bm.phase === 'over' ? 0 : bm.t);
    bHud.money.innerHTML = '$' + p.money + '<small>' + (side === 'CT' ? 'Спецназ' : 'Террористы') + (p.hasBomb ? ' · бомба у вас' : '') + (p.kit ? ' · сапёр' : '') + '</small>';
    let txt = '';
    if (bm.phase === 'freeze') txt = bm.t <= bm.C.announceAt ? 'Раунд начинается через ' + Math.ceil(bm.t) : 'Закупка · ' + fmt(bm.t);
    else if (bm.phase === 'live') txt = 'Раунд ' + bm.round + ' · ' + (side === 'T' ? 'заложи бомбу' : 'не дай заложить бомбу');
    else if (bm.phase === 'planted') txt = 'Бомба заложена · точка ' + bm.bomb.site;
    else txt = 'Раунд ' + bm.round + ' завершён';
    bHud.status.textContent = txt;
    bHud.status.style.color = bm.phase === 'planted' ? '#ff6b5e' : '#fff';
    bLk = bm.phase === 'freeze' || !!(bm.plant && bm.plant.id === 'P') || !!(bm.defuse && bm.defuse.id === 'P');
    if (bBannerT && now > bBannerT) { bHud.banner.style.display = 'none'; bBannerT = 0; }
    if (bToastT && now > bToastT) { bHud.toast.style.display = 'none'; bToastT = 0; }
  }
  function bombFrame(dt) {
    if (!bm || over) return;
    if (bm.round !== bRoundSeen && bm.phase === 'freeze') bombRoundSetup();
    const before = bm.phase;
    bombPlayerAct();
    bombBotsAct();
    bombTick(bm, dt, Math.random);
    if (bm.phase !== before) bombPhase(before);
    bombHud();
    bombMesh();
    if (bm.phase === 'over' && !bEnded) { bEnded = true; score.A = bm.score.A; score.B = bm.score.B; endMatch(); }
  }


  function dropMesh(name) {
    const grp = new THREE.Group(), gun = blockGun(name);
    gun.scale.set(1.3, 1.3, 1.3); gun.position.y = 0.14; grp.add(gun);
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.52, 28), new THREE.MeshBasicMaterial({ color: 0x4ad0ff, transparent: true, opacity: 0.8, side: THREE.DoubleSide, depthWrite: false }));
    ring.rotation.x = -Math.PI / 2; ring.position.y = 0.04; grp.add(ring);
    return grp;
  }
  function spawnDrop(slot, name, mag, res, x, y, z) {
    if (drops.length >= 14) { const o = drops.shift(); scene.remove(o.mesh); }
    const mesh = dropMesh(name);
    mesh.position.set(x, y, z); mesh.rotation.y = Math.random() * 6.28; scene.add(mesh);
    drops.push({ slot, name, mag, res, x, y, z, mesh, t: T, until: T + 1.5 });
  }
  function clearDrops() { drops.forEach(d => scene.remove(d.mesh)); drops = []; }
  function dropNear(x, y, z, r) {
    let best = null, bd = r;
    drops.forEach(d => { const dd = Math.hypot(d.x - x, d.z - z); if (dd < bd && Math.abs(d.y - y) < 1.8) { best = d; bd = dd; } });
    return best;
  }
  function dropSeek(pos, r) {
    let best = null, bd = r;
    drops.forEach(d => { if (d.slot !== 'rifle') return; const dd = Math.hypot(d.x - pos.x, d.z - pos.z); if (dd < bd && Math.abs(d.y - pos.y) < 3) { best = d; bd = dd; } });
    return best;
  }
  function dropWeapon() {
    if (!started || over || player.dead || curW === 'knife') return;
    const slot = curW;
    if ((slot === 'rifle' && !hasPrim) || (slot === 'pistol' && !hasPist)) return;
    const name = slot === 'rifle' ? loadout.primary : loadout.pistol, st = slot === 'rifle' ? store.rifle : store.pistol;
    spawnDrop(slot, name, st.mag, st.res, player.pos.x - Math.sin(cameraYaw) * 0.9, player.pos.y - player.currentHeight, player.pos.z - Math.cos(cameraYaw) * 0.9);
    if (slot === 'rifle') { hasPrim = false; store.rifle = { mag: 0, res: 0 }; } else { hasPist = false; store.pistol = { mag: 0, res: 0 }; }
    if (BOMB && bm) delete bMe().items[slot === 'rifle' ? 'primary' : 'pistol'];
    unscope();
    equip(slot === 'rifle' && hasPist ? 'pistol' : 'knife');
    updateUI();
  }
  function takeDrop(d) {
    const i = drops.indexOf(d);
    if (i < 0) return;
    scene.remove(d.mesh); drops.splice(i, 1);
    const slot = d.slot, had = slot === 'rifle' ? hasPrim : hasPist;
    if (had) {
      const nm = slot === 'rifle' ? loadout.primary : loadout.pistol, st = slot === 'rifle' ? store.rifle : store.pistol;
      spawnDrop(slot, nm, st.mag, st.res, d.x, d.y, d.z);
    }
    if (slot === 'rifle') { loadout.primary = d.name; store.rifle = { mag: d.mag, res: d.res }; hasPrim = true; }
    else { loadout.pistol = d.name; store.pistol = { mag: d.mag, res: d.res }; hasPist = true; }
    if (BOMB && bm) bMe().items[slot === 'rifle' ? 'primary' : 'pistol'] = d.name;
    unscope(); curW = 'knife'; equip(slot); updateUI();
  }
  function dropsInit() {
    if (dropUi) return;
    const st = document.createElement('style');
    st.textContent = '#bdrop,#bpick{position:fixed;z-index:12;display:none;color:#fff;touch-action:none;-webkit-user-select:none;user-select:none;font-family:sans-serif}'
      + '#bdrop{left:57.5vw;top:54.9vh;transform:translate(-50%,-50%);width:6vw;height:6vw;min-width:46px;min-height:46px;border-radius:50%;border:2px solid rgba(255,255,255,.55);background:rgba(20,26,34,.72);align-items:center;justify-content:center;flex-direction:column;font-size:9px;font-weight:700;padding:0}'
      + '#bpick{left:50vw;top:62vh;transform:translate(-50%,-50%);width:20vw;min-width:150px;padding:10px 14px;border-radius:12px;border:2px solid #4ad0ff;background:rgba(20,26,34,.92);text-align:center;font-size:14px;font-weight:800}';
    document.head.appendChild(st);
    const mk = (id, html) => { const b = document.createElement('div'); b.id = id; b.className = 'interactive-ui'; b.innerHTML = html; document.body.appendChild(b); return b; };
    dropUi = { drop: mk('bdrop', '<svg viewBox="0 0 24 24" width="22" height="22"><path d="M12 3v12m0 0l-5-5m5 5l5-5M5 20h14" stroke="#fff" stroke-width="2.4" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg><span>Бросить</span>'), pick: mk('bpick', ''), cur: null };
    const bind = (el, fn) => {
      el.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); fn(); });
      ['touchstart', 'touchmove', 'touchend'].forEach(n => el.addEventListener(n, e => e.stopPropagation(), { passive: true }));
    };
    bind(dropUi.drop, dropWeapon);
    bind(dropUi.pick, () => { if (dropUi.cur) takeDrop(dropUi.cur); });
  }
  function dropsFrame(dt) {
    dropsInit();
    const live = started && !over && !player.dead;
    dropUi.drop.style.display = live && ((curW === 'rifle' && hasPrim) || (curW === 'pistol' && hasPist)) ? 'flex' : 'none';
    drops = drops.filter(d => { if (T - d.t > 120) { scene.remove(d.mesh); return false; } return true; });
    let near = null;
    if (live && drops.length) {
      const d = dropNear(player.pos.x, player.pos.y - player.currentHeight, player.pos.z, 1.3);
      if (d) {
        const has = d.slot === 'rifle' ? hasPrim : hasPist;
        if (!has && CTRL.autoPick && T >= d.until) takeDrop(d); else near = d;
      }
    }
    dropUi.cur = near;
    if (near) { dropUi.pick.textContent = 'Подобрать · ' + (near.slot === 'rifle' ? PRIM[near.name].name : PIST[near.name].name); dropUi.pick.style.display = 'block'; }
    else dropUi.pick.style.display = 'none';
    if (BOMB && bm && (bm.phase === 'live' || bm.phase === 'planted')) bots.forEach((b, i) => {
      if (b.dead) return;
      const p = bPlayer(bm, 'b' + i);
      if (!p || !p.alive || p.items.primary) return;
      const q = b.mesh.position, d = dropNear(q.x, q.y, q.z, 1.3);
      if (d && d.slot === 'rifle' && T >= d.until) {
        scene.remove(d.mesh); drops.splice(drops.indexOf(d), 1);
        p.items.primary = d.name; b.loadout = { primary: d.name, pistol: b.loadout ? b.loadout.pistol : 'usp' }; setBotWeapon(b, d.name);
      }
    });
  }



  const spec = { t: null, hidden: null, ui: null };
  function specAllies() { return bots.filter(b => b.team === 'A' && !b.dead); }
  function specInit() {
    if (spec.ui) return;
    const st = document.createElement('style');
    st.textContent = '#specp{position:fixed;left:14px;top:176px;z-index:31;display:none;align-items:center;gap:10px;padding:8px 12px;background:rgba(15,20,26,.8);border:1px solid rgba(255,255,255,.18);border-radius:10px;color:#fff;font-family:sans-serif;pointer-events:none}'
      + '#specp .av{width:40px;height:40px;border-radius:5px;display:flex;align-items:center;justify-content:center;font:800 18px sans-serif}#specp .n{font:700 15px sans-serif}#specp .w{font:600 12px sans-serif;color:#aab4bd}'
      + '#specp .hp{height:5px;border-radius:3px;background:rgba(255,255,255,.18);margin-top:4px;overflow:hidden;width:120px}#specp .hp i{display:block;height:100%;background:#22c55e}'
      + '#specb{position:fixed;left:50%;bottom:26px;transform:translateX(-50%);z-index:32;display:none;gap:14px}#specb button{width:56px;height:56px;border-radius:50%;border:2px solid rgba(255,255,255,.5);background:rgba(20,26,34,.85);color:#fff;font-size:24px}';
    document.head.appendChild(st);
    const p = document.createElement('div'), bar = document.createElement('div');
    p.id = 'specp'; p.innerHTML = '<div class="av"></div><div><div class="n"></div><div class="w"></div><div class="hp"><i></i></div></div>';
    bar.id = 'specb'; bar.className = 'interactive-ui'; bar.innerHTML = '<button data-d="-1">◀</button><button data-d="1">▶</button>';
    document.body.appendChild(p); document.body.appendChild(bar);
    bar.querySelectorAll('button').forEach(b => {
      b.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); specStep(+b.dataset.d); });
      ['touchstart', 'touchmove', 'touchend'].forEach(n => b.addEventListener(n, e => e.stopPropagation(), { passive: true }));
    });
    spec.ui = { p, bar, av: p.querySelector('.av'), n: p.querySelector('.n'), w: p.querySelector('.w'), hp: p.querySelector('.hp i') };
  }
  function specStep(d) {
    const al = specAllies();
    if (al.length < 2) return;
    const i = Math.max(0, al.indexOf(spec.t));
    spec.t = al[(i + d + al.length) % al.length];
  }
  function specOff() {
    if (spec.hidden && spec.hidden.mc) spec.hidden.mc.group.visible = true;
    spec.hidden = null;
    if (spec.ui) { spec.ui.p.style.display = 'none'; spec.ui.bar.style.display = 'none'; }
    weaponContainer.visible = true;
  }
  function specCam() {
    const on = BOMB && bm && player.dead && (bm.phase === 'live' || bm.phase === 'planted');
    const al = on ? specAllies() : [];
    if (!al.length) {
      if (spec.t || spec.hidden || (spec.ui && spec.ui.p.style.display !== 'none')) specOff();
      spec.t = null;
      return false;
    }
    specInit();
    if (!spec.t || spec.t.dead) spec.t = al[0];
    const b = spec.t;
    if (spec.hidden !== b) { if (spec.hidden && spec.hidden.mc) spec.hidden.mc.group.visible = true; if (b.mc) b.mc.group.visible = false; spec.hidden = b; }
    weaponContainer.visible = false;
    const q = b.mesh.position;
    camera.position.set(q.x, q.y + (b.crouch ? 1.15 : 1.62), q.z);
    camera.rotation.y = b.mesh.rotation.y + Math.PI; camera.rotation.x = 0;
    const u = spec.ui, nm = b.stat && b.stat.name ? b.stat.name : 'Союзник', hue = [...nm].reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) % 360, 7);
    u.p.style.display = 'flex'; u.bar.style.display = al.length > 1 ? 'flex' : 'none';
    u.av.style.background = 'hsl(' + hue + ',55%,42%)'; u.av.textContent = nm.charAt(0).toUpperCase();
    u.n.textContent = nm; u.w.textContent = (PRIM[b.wp] || PIST[b.wp] || { name: 'Нож' }).name + ' · ' + Math.max(0, Math.round(b.hp)) + ' HP';
    u.hp.style.width = Math.max(0, Math.min(100, b.hp)) + '%';
    return true;
  }

  const SH = { low: { size: 1024, r: 22 }, mid: { size: 2048, r: 32 }, high: { size: 2048, r: 46 } };
  let gfxSun = null, gfxInit = false, gfxHemi = null;
  function gfxRecompile() {
    scene.traverse(o => { if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => { m.needsUpdate = true; }); });
  }
  function applyGraphics() {
    if (typeof scene === 'undefined' || typeof renderer === 'undefined' || !scene || !renderer) return;
    const lvl = CTRL.gfx.shadows, on = lvl !== 'off';
    if (!gfxInit) {
      gfxSun = scene.children.find(c => c.isDirectionalLight) || null;
      if (!gfxSun) return;
      gfxInit = true;
      if (on) {
        const q = SH[lvl] || SH.low;
        renderer.shadowMap.type = lvl === 'high' ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
        gfxSun.castShadow = true; gfxSun.shadow.mapSize.set(q.size, q.size);
        const c = gfxSun.shadow.camera; c.left = -q.r; c.right = q.r; c.top = q.r; c.bottom = -q.r; c.near = 1; c.far = 140; c.updateProjectionMatrix();
        gfxSun.shadow.bias = -0.0006; gfxSun.shadow.normalBias = 0.04;
        gfxSun.color.setHex(0xfff1d6); gfxSun.intensity = 1.15;
        scene.add(gfxSun.target);
        gfxHemi = new THREE.HemisphereLight(0xbfdcff, 0x8a7a5a, 0.3); scene.add(gfxHemi);
      } else gfxSun.castShadow = false;
    }
    if (on && !renderer.shadowMap.enabled) { renderer.shadowMap.enabled = true; gfxRecompile(); }
    if (!on && renderer.shadowMap.enabled) renderer.shadowMap.enabled = false;
    if (on && gfxSun && started) {
      gfxSun.target.position.set(player.pos.x, 0, player.pos.z);
      gfxSun.position.set(player.pos.x + 22, 44, player.pos.z + 12);
      gfxSun.target.updateMatrixWorld();
    }
  }
  const CORPSE_LIFE = 1.6, dq1 = new THREE.Quaternion(), dq2 = new THREE.Quaternion(), dax = new V(), dup = new V(0, 1, 0);
  function startDeath(o, from) {
    const px = o.mesh.position.x, pz = o.mesh.position.z, dx = px - (from ? from.x : px), dz = pz - (from ? from.z : pz + 1), len = Math.hypot(dx, dz) || 1;
    o.dying = { t0: T, ax: dz / len, az: -dx / len, yaw: o.mesh.rotation.y, a: 0, sp: 7 + Math.random() * 4 };
    o.mesh.visible = true;
  }
  function updateDeaths(dt) {
    bots.forEach(b => {
      const d = b.dying;
      if (!d) return;
      if (d.a < 1.5) {
        d.a = Math.min(1.5, d.a + dt * d.sp);
        dax.set(d.ax, 0, d.az); dq1.setFromAxisAngle(dax, d.a); dq2.setFromAxisAngle(dup, d.yaw);
        b.mesh.quaternion.copy(dq1.multiply(dq2));
      }
      if (CTRL.gfx.corpses !== 'round' && T - d.t0 > CORPSE_LIFE) { b.mesh.visible = false; b.dying = null; }
    });
  }

  const RG_KEY = 'range_v1', RG_NAMES = { free: 'Свободная стрельба', standing: 'Стоячие цели', moving: 'Движущиеся цели', reaction: 'Реакция' };
  const RG_SPEED = { slow: { spawn: 1.5, life: 4.2, move: 1.6, name: 'Медленно' }, mid: { spawn: 1.0, life: 3.0, move: 3.2, name: 'Средне' }, fast: { spawn: 0.6, life: 2.0, move: 5.2, name: 'Быстро' } };
  const rgRec = (() => { try { return JSON.parse(localStorage.getItem(RG_KEY)) || {}; } catch (e) { return {}; } })();
  const rgSave = () => { try { localStorage.setItem(RG_KEY, JSON.stringify(rgRec)); } catch (e) {} };
  const rgKey = (mode, speed, dur) => mode === 'reaction' ? 'reaction' : mode + '_' + speed + '_' + dur;
  const rg = { mode: 'free', speed: 'mid', dur: 60, running: false, t: 0, kills: 0, shots: 0, hits: 0, misses: 0, spawnT: 0, shotDmg: 0, shotT: -9, total: 0, lastPart: '', ready: false, ui: null, dmgBoard: null, reBoard: null, rx: { state: 'idle', tGo: 0, tWait: 0, tEnd: 0, time: 0 }, react: null, rxDrawn: '', decals: [], err: 0 };
  function buildArena() {
    const grp = new THREE.Group();
    const box = (w, h, d, x, y, z, col) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardMaterial({ color: col, roughness: 0.9 })); m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; grp.add(m); return m; };
    box(60, 0.5, 76, 0, -0.25, 0, 0x93a57c);
    box(0.6, 3.5, 76, -29.7, 1.75, 0, 0x6b7280); box(0.6, 3.5, 76, 29.7, 1.75, 0, 0x6b7280);
    box(60, 3.5, 0.6, 0, 1.75, -37.7, 0x6b7280); box(60, 3.5, 0.6, 0, 1.75, 37.7, 0x6b7280);
    for (let x = -29; x <= 29; x += 3) box(0.18, 1.5, 0.18, x, 0.75, 14, 0x5b4636);
    box(58.4, 0.12, 0.12, 0, 1.3, 14, 0x7a5c44); box(58.4, 0.12, 0.12, 0, 0.7, 14, 0x7a5c44);
    box(14, 6, 0.8, -20, 3, 8, 0xd8d2c4);
    box(2.2, 0.9, 2.2, 24, 0.45, 20, 0x7c6a52); box(2.2, 0.9, 2.2, -8, 0.45, 22, 0x7c6a52);
    return grp;
  }
  function rgPickSpot(rng, px, pz) {
    for (let i = 0; i < 12; i++) {
      const x = -8 + rng() * 30, z = -24 + rng() * 26;
      if (Math.hypot(x - px, z - pz) > 10) return { x, z };
    }
    return { x: 7, z: -10 };
  }
  function rgReactStart(rx, now, rng) { rx.state = 'wait'; rx.tWait = now + 1.5 + rng() * 3.5; }
  function rgReactTick(rx, now, rng) {
    if (rx.state === 'wait' && now >= rx.tWait) { rx.state = 'go'; rx.tGo = now; }
    else if ((rx.state === 'done' || rx.state === 'early') && now - rx.tEnd > 2) rgReactStart(rx, now, rng);
  }
  function rgReactHit(rx, now) {
    if (rx.state === 'go') { rx.state = 'done'; rx.time = now - rx.tGo; rx.tEnd = now; return { time: rx.time }; }
    if (rx.state === 'wait') { rx.state = 'early'; rx.tEnd = now; return { early: true }; }
    return null;
  }
  function rgFinishRun(r) {
    const key = rgKey(r.mode, r.speed, r.dur), prev = rgRec[key] || 0, isRecord = r.kills > prev;
    if (isRecord) { rgRec[key] = r.kills; rgSave(); }
    return { key, prev, isRecord, kills: r.kills, acc: r.shots ? Math.round(100 * r.hits / r.shots) : 0 };
  }
  function rgReactRecord(time) {
    const prev = rgRec.reaction || 0, isRecord = !prev || time < prev;
    if (isRecord) { rgRec.reaction = time; rgSave(); }
    return { prev, isRecord };
  }
  function rgAddHit(r, dmg, head, now) {
    if (now - r.shotT > 0.12) r.shotDmg = 0;
    r.shotDmg += dmg; r.shotT = now; r.total += dmg; r.hits++; r.lastPart = head ? 'ГОЛОВА' : 'ТЕЛО';
  }
  function rgMakeBoard(w, h, px, py, pz, cw, ch, axis, dir) {
    const cv = document.createElement('canvas');
    cv.width = cw; cv.height = ch;
    const tex = new THREE.CanvasTexture(cv), mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide }));
    mesh.position.set(px, py, pz); mesh.rotation.y = axis === 'x' ? dir * Math.PI / 2 : 0; scene.add(mesh);
    return { mesh, cv, ctx: cv.getContext('2d'), tex, w, h, axis: axis || 'z' };
  }
  function rgDraw(b, bg, lines) {
    const c = b.ctx;
    c.fillStyle = bg; c.fillRect(0, 0, b.cv.width, b.cv.height);
    c.textAlign = 'center';
    lines.forEach(l => { c.font = '800 ' + l.size + 'px sans-serif'; c.fillStyle = l.color || '#ffffff'; c.fillText(l.text, b.cv.width / 2, l.y); });
    b.tex.needsUpdate = true;
  }
  function rgDrawDamage() {
    if (!rg.dmgBoard) return;
    rgDraw(rg.dmgBoard, '#0f172a', [{ text: 'УРОН ВЫСТРЕЛА', size: 40, y: 52, color: '#94a3b8' }, { text: rg.shotDmg ? String(Math.round(rg.shotDmg)) : '—', size: 160, y: 200, color: rg.lastPart === 'ГОЛОВА' ? '#ef4444' : '#f2b632' }, { text: (rg.lastPart || '') + (rg.total ? '   ·   всего ' + Math.round(rg.total) : ''), size: 42, y: 270, color: '#ffffff' }]);
  }
  function rgDrawReact() {
    if (!rg.reBoard) return;
    const s = rg.rx.state, rec = rgRec.reaction, key = s + (s === 'done' ? rg.rx.time : '');
    if (rg.rxDrawn === key) return;
    rg.rxDrawn = key;
    if (s === 'wait') rgDraw(rg.reBoard, '#f4f4f5', [{ text: 'ЖДИ…', size: 120, y: 200, color: '#27272a' }, { text: rec ? 'рекорд ' + rec.toFixed(3) + ' с' : '', size: 40, y: 270, color: '#71717a' }]);
    else if (s === 'go') rgDraw(rg.reBoard, '#22c55e', [{ text: 'СТРЕЛЯЙ!', size: 120, y: 200, color: '#052e16' }]);
    else if (s === 'done') rgDraw(rg.reBoard, '#ef4444', [{ text: rg.rx.time.toFixed(3) + ' с', size: 130, y: 190, color: '#ffffff' }, { text: rg.react && rg.react.isRecord ? 'НОВЫЙ РЕКОРД!' : (rec ? 'рекорд ' + rec.toFixed(3) + ' с' : ''), size: 54, y: 280, color: '#fff7ed' }]);
    else if (s === 'early') rgDraw(rg.reBoard, '#f97316', [{ text: 'СЛИШКОМ РАНО', size: 90, y: 210, color: '#ffffff' }]);
    else rgDraw(rg.reBoard, '#334155', [{ text: 'РЕАКЦИЯ', size: 100, y: 200, color: '#cbd5e1' }, { text: 'выбери режим в меню полигона', size: 36, y: 270, color: '#94a3b8' }]);
  }
  function rgHit(o, dmg, head) {
    if (!rg.dmgBoard) return;
    if (o.rgMan) o.hp = 1e6;
    rgAddHit(rg, dmg, head, T);
    rgDrawDamage();
  }
  function rgKill(o) { if (rg.running && o.rgPool) rg.kills++; }
  function rgBoardCheck(og, dr, wallD) {
    rg.shots++;
    if (rg.mode !== 'reaction' || !rg.reBoard || rg.rx.state === 'idle') return;
    const bd = rg.reBoard, m = bd.mesh, ax = bd.axis === 'x', d1 = ax ? dr.x : dr.z;
    if (Math.abs(d1) < 1e-6) return;
    const t = ((ax ? m.position.x - og.x : m.position.z - og.z)) / d1;
    if (t <= 0 || (wallD > 0 && t > wallD)) return;
    const u = ax ? og.z + dr.z * t : og.x + dr.x * t, du = ax ? m.position.z : m.position.x;
    if (Math.abs(u - du) > bd.w / 2 || Math.abs(og.y + dr.y * t - m.position.y) > bd.h / 2) return;
    const res = rgReactHit(rg.rx, performance.now() / 1000);
    if (!res) return;
    if (res.time !== undefined) { const rec = rgReactRecord(res.time); rg.react = { time: res.time, isRecord: rec.isRecord, prev: rec.prev }; }
    rgDrawReact();
  }
  function rgSpawn(b, spot, sp) {
    b.dead = false; b.hp = 100; b.dying = null; b.mesh.quaternion.set(0, 0, 0, 1); b.mesh.rotation.set(0, 0, 0);
    b.mesh.position.set(spot.x, 0, spot.z); b.mesh.visible = true; b.rgLife = sp.life; b.rgDir = Math.random() < 0.5 ? -1 : 1;
  }
  function rgPose(b, tpose) {
    const m = b.mc;
    if (b.gun) b.gun.visible = false;
    [m.armL, m.armR].forEach(a => { a.rotation.set(0, 0, tpose ? Math.sign(a.position.x || 1) * Math.PI / 2 : 0); });
    m.legL.rotation.set(0, 0, 0); m.legR.rotation.set(0, 0, 0);
  }
  function rgPrepare() {
    if (!rg.dmgBoard && typeof scene !== 'undefined') {
      rg.dmgBoard = rgMakeBoard(7, 3.2, 19.5, 3.4, 30, 640, 292, 'x', -1); rgDrawDamage();
      rg.reBoard = rgMakeBoard(5, 3, -18, 2.2, 30, 640, 384, 'x', 1); rgDrawReact();
      window.createBulletHole = function (point, normal) {
        const m = new THREE.Mesh(rgDecalGeo, rgDecalMat);
        m.position.copy(point).addScaledVector(normal, 0.012); m.quaternion.setFromUnitVectors(new V(0, 0, 1), normal);
        scene.add(m); rg.decals.push(m);
        if (rg.decals.length > 500) scene.remove(rg.decals.shift());
      };
    }
    if (rg.ready || bots.length < 9 || !bots.every(b => b.mc)) return;
    rg.ready = true;
    bots.forEach((b, i) => {
      b.team = 'B'; b.rgMan = i < 2; b.rgPool = i >= 2; b.respawn = 1e9; b.rgSkin = i === 0 ? 'A' : i === 1 ? 'B' : (i % 2 ? 'A' : 'B');
      b.inner.remove(b.mc.group); b.mc = null; dress(b); rgPose(b, false);
      b.dying = null; b.mesh.quaternion.set(0, 0, 0, 1); b.mesh.rotation.set(0, 0, 0);
      if (b.rgMan) { b.dead = false; b.hp = 1e6; b.mesh.position.set(16.5, 0, i === 0 ? 28 : 32); b.mesh.rotation.set(0, -Math.PI / 2, 0); b.mesh.visible = true; }
      else { b.dead = true; b.mesh.visible = false; }
    });
  }
  const rgDecalGeo = new THREE.PlaneGeometry(0.12, 0.12), rgDecalMat = new THREE.MeshBasicMaterial({ color: 0x111111, polygonOffset: true, polygonOffsetFactor: -4, side: THREE.DoubleSide });
  function rgHidePool() { bots.forEach(b => { if (b.rgPool) { b.dead = true; b.dying = null; b.mesh.visible = false; } }); }
  function rgStartRun() {
    rg.kills = 0; rg.shots = 0; rg.hits = 0; rg.misses = 0; rg.t = 0; rg.spawnT = 0; rg.total = 0; rg.shotDmg = 0; rg.lastPart = ''; rg.react = null; rg.rxDrawn = '';
    rgHidePool(); rgDrawDamage();
    if (rg.mode === 'free') { rg.running = false; rg.rx.state = 'idle'; rgDrawReact(); }
    else if (rg.mode === 'reaction') { rg.running = true; rgReactStart(rg.rx, performance.now() / 1000, Math.random); rgDrawReact(); }
    else { rg.running = true; rg.rx.state = 'idle'; rgDrawReact(); }
    rgUiRefresh();
  }
  function rgEndRun() {
    rg.running = false; rgHidePool();
    const res = rgFinishRun(rg);
    rg.result = res;
    rgUiRefresh(true);
  }
  function rgFrame(dt) {
    if (!rg.ui) rgUi();
    rgPrepare();
    if (!rg.ready || !started) return;
    store.rifle.res = 999; store.pistol.res = 999;
    if (player.pos.z < 14.6) player.pos.z = 14.6;
    if (rg.running && (rg.mode === 'standing' || rg.mode === 'moving')) {
      const sp = RG_SPEED[rg.speed];
      rg.t += dt; rg.spawnT -= dt;
      if (rg.spawnT <= 0) {
        if (bots.filter(b => b.rgPool && !b.dead).length < 4) {
          const b = bots.find(x => x.rgPool && x.dead && !x.dying && !x.mesh.visible);
          if (b) rgSpawn(b, rgPickSpot(Math.random, player.pos.x, player.pos.z), sp);
        }
        rg.spawnT = sp.spawn;
      }
      bots.forEach(b => {
        if (!b.rgPool || b.dead) return;
        b.rgLife -= dt;
        if (rg.mode === 'moving') {
          b.mesh.position.x += b.rgDir * sp.move * dt;
          const bx = b.mesh.position.x; if (bx > 22 || bx < -8) { b.mesh.position.x = Math.max(-8, Math.min(22, bx)); b.rgDir = bx > 22 ? -1 : 1; }
          else if (Math.random() < dt * 0.4) b.rgDir = -b.rgDir;
        }
        if (b.rgLife <= 0) { b.dead = true; b.mesh.visible = false; rg.misses++; }
      });
      if (rg.t >= rg.dur) rgEndRun();
    }
    if (rg.mode === 'reaction' && rg.running) { rgReactTick(rg.rx, performance.now() / 1000, Math.random); rgDrawReact(); }
    rgHud();
  }
  const fmtT = s => { s = Math.max(0, Math.ceil(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
  function rgHud() {
    const u = rg.ui; if (!u) return;
    let txt = RG_NAMES[rg.mode];
    if (rg.running && (rg.mode === 'standing' || rg.mode === 'moving')) txt += ' · ' + fmtT(rg.dur - rg.t) + ' · убито ' + rg.kills + ' · промахов ' + rg.misses + ' · точность ' + (rg.shots ? Math.round(100 * rg.hits / rg.shots) : 0) + '%';
    else if (rg.mode === 'reaction' && rg.running) txt += rgRec.reaction ? ' · рекорд ' + rgRec.reaction.toFixed(3) + ' с' : '';
    u.hud.textContent = txt;
  }
  function rgUi() {
    const st = document.createElement('style');
    st.textContent = '#rgb{position:fixed;left:14px;top:176px;z-index:30;padding:8px 14px;border-radius:10px;border:1px solid rgba(255,255,255,.3);background:rgba(15,20,26,.8);color:#fff;font:700 14px sans-serif}'
      + '#rgh{position:fixed;left:50%;top:62px;transform:translateX(-50%);z-index:30;padding:4px 14px;background:rgba(15,20,26,.75);border-radius:8px;color:#fff;font:700 13px sans-serif;pointer-events:none;white-space:nowrap}'
      + '#rgp{position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);z-index:60;width:min(86vw,560px);max-height:92vh;overflow-y:auto;padding:14px 16px;border-radius:14px;border:1px solid rgba(255,255,255,.2);background:rgba(10,14,20,.96);color:#fff;font-family:sans-serif;display:none}'
      + '#rgp h3{margin:0 0 8px;font-size:18px}#rgp .row{display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin:8px 0}#rgp .row span{width:78px;color:#94a3b8;font-size:13px}'
      + '#rgp button{padding:8px 12px;border-radius:8px;border:1px solid rgba(255,255,255,.2);background:rgba(255,255,255,.06);color:#e2e8f0;font:600 13px sans-serif}'
      + '#rgp button.on{background:#f2b632;color:#1a1405;border-color:#f2b632}#rgp .go{background:#22c55e;color:#052e16;border-color:#22c55e}'
      + '#rgp .rec{margin:6px 0;color:#f2b632;font-size:14px;font-weight:700}';
    document.head.appendChild(st);
    const mk = (tag, id, cls, text) => { const e = document.createElement(tag); if (id) e.id = id; if (cls) e.className = cls; if (text) e.textContent = text; return e; };
    const btn = mk('button', 'rgb', 'interactive-ui', 'Полигон'), hud = mk('div', 'rgh'), panel = mk('div', 'rgp', 'interactive-ui');
    document.body.appendChild(btn); document.body.appendChild(hud); document.body.appendChild(panel);
    rg.ui = { btn, hud, panel };
    btn.addEventListener('click', () => { rgUiRefresh(); panel.style.display = 'block'; });
    rgUiRefresh();
    panel.style.display = 'block';
  }
  function rgUiRefresh(showResult) {
    const u = rg.ui; if (!u) return;
    const p = u.panel; p.innerHTML = '';
    const mk = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
    p.appendChild(mk('h3', '', 'Полигон'));
    if (showResult && rg.result) {
      const r = rg.result;
      p.appendChild(mk('div', 'rec', 'Время вышло · убито ' + r.kills + ' · точность ' + r.acc + '%' + (r.isRecord ? ' · НОВЫЙ РЕКОРД!' : r.prev ? ' · рекорд ' + r.prev : '')));
    }
    const seg = (label, opts, cur, on, hide) => {
      if (hide) return;
      const row = mk('div', 'row'); row.appendChild(mk('span', '', label));
      opts.forEach(o => { const b = mk('button', String(o[0]) === String(cur) ? 'on' : '', o[1]); b.addEventListener('click', () => { on(o[0]); rgUiRefresh(); }); row.appendChild(b); });
      p.appendChild(row);
    };
    const noRun = rg.mode === 'free' || rg.mode === 'reaction';
    seg('Режим', [['free', 'Свободная'], ['standing', 'Стоячие'], ['moving', 'Движущиеся'], ['reaction', 'Реакция']], rg.mode, v => { rg.mode = v; });
    seg('Скорость', [['slow', 'Медленно'], ['mid', 'Средне'], ['fast', 'Быстро']], rg.speed, v => { rg.speed = v; }, noRun);
    seg('Время', [[30, '30 с'], [60, '60 с'], [120, '2 мин'], [180, '3 мин']], rg.dur, v => { rg.dur = v; }, noRun);
    const best = rgRec[rgKey(rg.mode, rg.speed, rg.dur)];
    if (rg.mode === 'reaction') p.appendChild(mk('div', 'rec', best ? 'Лучшая реакция: ' + best.toFixed(3) + ' с' : 'Рекорда ещё нет'));
    else if (!noRun) p.appendChild(mk('div', 'rec', best ? 'Рекорд: ' + best + ' убийств' : 'Рекорда ещё нет'));
    const row = mk('div', 'row');
    const go = mk('button', 'go', rg.mode === 'free' ? 'Применить' : 'Начать'); go.addEventListener('click', () => { rg.result = null; rgStartRun(); p.style.display = 'none'; });
    const clr = mk('button', '', 'Очистить следы'); clr.addEventListener('click', () => { rg.decals.forEach(m => scene.remove(m)); rg.decals = []; });
    const cls = mk('button', '', 'Закрыть'); cls.addEventListener('click', () => { p.style.display = 'none'; });
    row.appendChild(go); row.appendChild(clr); row.appendChild(cls); p.appendChild(row);
    if (showResult) p.style.display = 'block';
  }

  try {                                            // если телефон отнял видеопамять — восстанавливаем сцену, а не оставляем чёрный экран
    if (typeof renderer !== 'undefined' && renderer.domElement) {
      renderer.domElement.addEventListener('webglcontextlost', e => { e.preventDefault(); }, false);
      renderer.domElement.addEventListener('webglcontextrestored', () => { try { scene.traverse(o => { if (o.isMesh) (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => { if (m) m.needsUpdate = true; }); }); } catch (e) {} }, false);
    }
  } catch (e) {}
  if (AUTO) showLoading();                         // экран загрузки показываем сразу, чтобы не мелькал старый стартовый экран
})();
