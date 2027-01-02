(function (global) {
  'use strict';

  const ZONE_PRESETS = ['거실', '주방', '안방', '작은방', '욕실', '현관', '발코니'];
  const FL_CHIPS = [-150, -100, -50, 0, 50, 100];
  const CH_CHIPS = [2200, 2300, 2400, 2700];

  function toNum(v, fb) {
    const n = Number(v);
    return Number.isFinite(n) ? n : fb;
  }

  function toStr(v, fb) {
    return (typeof v === 'string' && v.trim()) ? v.trim() : fb;
  }

  function normalizeZone(z) {
    const src = z && typeof z === 'object' ? z : {};
    const id = toStr(src.id, 'zon_' + Math.random().toString(36).slice(2, 8));
    return {
      id,
      name: toStr(src.name, '구역'),
      floorLevelMm: Math.round(toNum(src.floorLevelMm, 0)),
      ceilingMm: Math.max(1500, Math.min(6000, Math.round(toNum(src.ceilingMm, 2300)))),
      wallIds: Array.isArray(src.wallIds) ? src.wallIds.filter((s) => typeof s === 'string') : [],
      xMm: Math.round(toNum(src.xMm, 0)),
      yMm: Math.round(toNum(src.yMm, 0)),
      note: typeof src.note === 'string' ? src.note : '',
      color: toStr(src.color, '#38bdf8'),
      visible: src.visible !== false,
      ghost: Boolean(src.ghost)
    };
  }

  function formatFl(mm) {
    const v = Math.round(toNum(mm, 0));
    if (v === 0) return 'FL±0';
    return v > 0 ? ('FL+' + v.toLocaleString('en-US')) : ('FL' + v.toLocaleString('en-US'));
  }

  function formatZoneLabel(z) {
    const name = toStr(z && z.name, '구역');
    const fl = formatFl(z && z.floorLevelMm);
    const ch = 'CH ' + Math.round(toNum(z && z.ceilingMm, 2300)).toLocaleString('en-US');
    return name + ' · ' + fl + ' · ' + ch;
  }

  function computeDocCenter(doc) {
    const walls = doc && Array.isArray(doc.walls) ? doc.walls : [];
    if (!walls.length) return { x: 0, y: 0 };
    let sx = 0, sy = 0, n = 0;
    for (let i = 0; i < walls.length; i += 1) {
      const w = walls[i];
      if (!w || !w.p1 || !w.p2) continue;
      sx += (Number(w.p1.x) || 0) + (Number(w.p2.x) || 0);
      sy += (Number(w.p1.y) || 0) + (Number(w.p2.y) || 0);
      n += 2;
    }
    return n > 0 ? { x: Math.round(sx / n), y: Math.round(sy / n) } : { x: 0, y: 0 };
  }

  function upsertZone(zoneData) {
    const snap = global.HashinState && global.HashinState.getSnapshot();
    if (!snap || !snap.doc) return null;
    const nextDoc = JSON.parse(JSON.stringify(snap.doc));
    if (!Array.isArray(nextDoc.zones)) nextDoc.zones = [];
    const norm = normalizeZone(zoneData);
    const idx = nextDoc.zones.findIndex((z) => z && z.id === norm.id);
    if (idx >= 0) nextDoc.zones[idx] = norm;
    else nextDoc.zones.push(norm);
    global.HashinState.setDocument(nextDoc, { reason: 'doc' });
    return norm;
  }

  function deleteZone(id) {
    if (!id) return false;
    const snap = global.HashinState && global.HashinState.getSnapshot();
    if (!snap || !snap.doc || !Array.isArray(snap.doc.zones)) return false;
    const nextDoc = JSON.parse(JSON.stringify(snap.doc));
    const idx = nextDoc.zones.findIndex((z) => z && z.id === id);
    if (idx < 0) return false;
    nextDoc.zones.splice(idx, 1);
    global.HashinState.setDocument(nextDoc, { reason: 'doc' });
    return true;
  }

  let layerEl = null;
  const pillPool = new Map();

  function ensureLayer() {
    if (layerEl) return layerEl;
    layerEl = document.getElementById('zonePillLayer');
    if (!layerEl) {
      layerEl = document.createElement('div');
      layerEl.id = 'zonePillLayer';
      layerEl.className = 'zone-pill-layer';
      layerEl.setAttribute('aria-label', '구역 태그');
      (document.getElementById('app') || document.body).appendChild(layerEl);
    }
    return layerEl;
  }

  function projectZone(world, z) {
    const rect = world.domElement.getBoundingClientRect();
    const cam = world.getActiveCamera();
    if (!rect.width || !rect.height || !cam || typeof global.THREE === 'undefined') return null;
    const vm = world.getViewMode();
    const pz = vm === 'plan' ? 120 : 120;
    const v = new global.THREE.Vector3(toNum(z.xMm, 0), toNum(z.yMm, 0), pz).project(cam);
    return {
      x: (v.x * 0.5 + 0.5) * rect.width + rect.left,
      y: (-v.y * 0.5 + 0.5) * rect.height + rect.top,
      z: v.z
    };
  }

  function syncPills(world) {
    if (!world || !global.HashinState) return;
    const layer = ensureLayer();
    const snap = global.HashinState.getSnapshot();
    const zones = (snap.doc && Array.isArray(snap.doc.zones)) ? snap.doc.zones : [];
    const vm = world.getViewMode();
    const show = vm === 'plan' || vm === '3d';
    const activeIds = new Set();

    if (!show || zones.length === 0) {
      pillPool.forEach((el) => { el.hidden = true; });
      return;
    }

    for (let i = 0; i < zones.length; i += 1) {
      const z = zones[i];
      if (!z || !z.id || z.visible === false) continue;
      activeIds.add(z.id);
      let el = pillPool.get(z.id);
      if (!el) {
        el = document.createElement('button');
        el.type = 'button';
        el.className = 'zone-tag-pill';
        el.dataset.zoneId = z.id;
        const openEdit = () => {
          if (global.HashinZonesUI && global.HashinZonesUI.openForEdit) {
            global.HashinZonesUI.openForEdit(el.dataset.zoneId);
          }
        };
        if (global.HashinZonePick && global.HashinZonePick.attachPillDrag) {
          global.HashinZonePick.attachPillDrag(el, el.dataset.zoneId, openEdit);
        } else {
          el.addEventListener('click', (ev) => { ev.stopPropagation(); openEdit(); });
        }
        layer.appendChild(el);
        pillPool.set(z.id, el);
      }
      el.textContent = formatZoneLabel(z);
      el.title = z.note || formatZoneLabel(z);
      const sc = projectZone(world, z);
      const vis = sc && sc.z >= -1 && sc.z <= 1 && sc.x >= -60 && sc.x <= global.innerWidth + 60 && sc.y >= -40 && sc.y <= global.innerHeight + 40;
      el.hidden = !vis;
      if (vis) {
        el.style.left = Math.round(sc.x) + 'px';
        el.style.top = Math.round(sc.y) + 'px';
      }
    }

    pillPool.forEach((el, id) => {
      if (!activeIds.has(id)) {
        el.remove();
        pillPool.delete(id);
      }
    });
  }

  function autoHook() {
    let tries = 0;
    function attempt() {
      const world = global.HashinApp && global.HashinApp.world;
      if (world && typeof world.onAfterRender === 'function') {
        ensureLayer();
        world.onAfterRender(() => syncPills(world));
        if (global.HashinState && global.HashinState.subscribe) {
          global.HashinState.subscribe(() => syncPills(world));
        }
        syncPills(world);
        return;
      }
      tries += 1;
      if (tries < 50) global.setTimeout(attempt, 30);
    }
    attempt();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', autoHook, { once: true });
  } else {
    autoHook();
  }

  global.HashinZones = {
    ZONE_PRESETS,
    FL_CHIPS,
    CH_CHIPS,
    normalizeZone,
    formatFl,
    formatZoneLabel,
    computeDocCenter,
    upsertZone,
    deleteZone,
    syncPills
  };
})(window);
