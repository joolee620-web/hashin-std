(function (global) {
  'use strict';

  const UI_IGNORE_SEL = '#zoneEditorPop, #zonePickBanner, #layerFilterPop, .top-bar, #zoneStrip, #toolRail, #appMenu, .zf-popover';
  let picking = false;
  let onPickedCb = null;
  let bannerEl = null;
  let downPt = null;
  let prevTool = null;

  function screenToWorldXY(clientX, clientY) {
    const world = global.HashinApp && global.HashinApp.world;
    if (!world || !world.domElement || typeof global.THREE === 'undefined') return null;
    const rect = world.domElement.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    const ndc = new global.THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1
    );
    const rc = new global.THREE.Raycaster();
    rc.setFromCamera(ndc, world.getActiveCamera());
    const plane = new global.THREE.Plane(new global.THREE.Vector3(0, 0, 1), 0);
    const hit = new global.THREE.Vector3();
    return rc.ray.intersectPlane(plane, hit) ? { x: hit.x, y: hit.y } : null;
  }

  function pointToSegDist(px, py, ax, ay, bx, by) {
    const dx = bx - ax;
    const dy = by - ay;
    const l2 = dx * dx + dy * dy;
    if (l2 < 1e-6) return Math.hypot(px - ax, py - ay);
    const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2));
    return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
  }

  function detectRoomAt(doc, tx, ty) {
    const walls = (doc && Array.isArray(doc.walls)) ? doc.walls.filter((w) => w && w.p1 && w.p2) : [];
    const fallback = { enclosed: false, xMm: Math.round(tx), yMm: Math.round(ty), wallIds: [] };
    if (walls.length < 3) return fallback;

    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (let i = 0; i < walls.length; i += 1) {
      const w = walls[i];
      minX = Math.min(minX, Number(w.p1.x) || 0, Number(w.p2.x) || 0);
      maxX = Math.max(maxX, Number(w.p1.x) || 0, Number(w.p2.x) || 0);
      minY = Math.min(minY, Number(w.p1.y) || 0, Number(w.p2.y) || 0);
      maxY = Math.max(maxY, Number(w.p1.y) || 0, Number(w.p2.y) || 0);
    }
    const pad = 450;
    minX -= pad; maxX += pad; minY -= pad; maxY += pad;
    const spanX = Math.max(1000, maxX - minX);
    const spanY = Math.max(1000, maxY - minY);
    const maxCells = 140;
    const cell = Math.max(60, Math.max(spanX, spanY) / maxCells);
    const nx = Math.min(maxCells + 2, Math.max(12, Math.ceil(spanX / cell)));
    const ny = Math.min(maxCells + 2, Math.max(12, Math.ceil(spanY / cell)));

    // 0 = empty, -1 = barrier (wall), or store wall index list for boundary collection
    const grid = new Uint8Array(nx * ny);
    for (let i = 0; i < walls.length; i += 1) {
      const w = walls[i];
      const x1 = Number(w.p1.x) || 0, y1 = Number(w.p1.y) || 0;
      const x2 = Number(w.p2.x) || 0, y2 = Number(w.p2.y) || 0;
      const halfT = Math.max(cell * 0.65, (Number(w.thicknessMm) || 120) * 0.55);
      const gx0 = Math.max(0, Math.floor((Math.min(x1, x2) - halfT - minX) / cell));
      const gx1 = Math.min(nx - 1, Math.ceil((Math.max(x1, x2) + halfT - minX) / cell));
      const gy0 = Math.max(0, Math.floor((Math.min(y1, y2) - halfT - minY) / cell));
      const gy1 = Math.min(ny - 1, Math.ceil((Math.max(y1, y2) + halfT - minY) / cell));
      for (let gy = gy0; gy <= gy1; gy += 1) {
        const wy = minY + (gy + 0.5) * cell;
        for (let gx = gx0; gx <= gx1; gx += 1) {
          const wx = minX + (gx + 0.5) * cell;
          if (pointToSegDist(wx, wy, x1, y1, x2, y2) <= halfT) {
            grid[gy * nx + gx] = 1;
          }
        }
      }
    }

    const sx = Math.floor((tx - minX) / cell);
    const sy = Math.floor((ty - minY) / cell);
    if (sx < 0 || sx >= nx || sy < 0 || sy >= ny) return fallback;
    if (grid[sy * nx + sx] === 1) return fallback;

    const visited = new Uint8Array(nx * ny);
    const qx = new Int16Array(nx * ny);
    const qy = new Int16Array(nx * ny);
    let head = 0, tail = 0;
    visited[sy * nx + sx] = 1;
    qx[tail] = sx; qy[tail] = sy; tail += 1;

    let hitBorder = false;
    let sumX = 0, sumY = 0, count = 0;
    const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    const bndPts = [];

    while (head < tail) {
      const cx = qx[head], cy = qy[head]; head += 1;
      if (cx === 0 || cy === 0 || cx === nx - 1 || cy === ny - 1) {
        hitBorder = true;
        break;
      }
      const wx = minX + (cx + 0.5) * cell;
      const wy = minY + (cy + 0.5) * cell;
      sumX += wx; sumY += wy; count += 1;

      let touchesWall = false;
      for (let d = 0; d < 4; d += 1) {
        const rx = cx + dirs[d][0];
        const ry = cy + dirs[d][1];
        if (rx < 0 || ry < 0 || rx >= nx || ry >= ny) { hitBorder = true; continue; }
        const idx = ry * nx + rx;
        if (grid[idx] === 1) { touchesWall = true; continue; }
        if (!visited[idx]) {
          visited[idx] = 1;
          qx[tail] = rx; qy[tail] = ry; tail += 1;
        }
      }
      if (touchesWall) bndPts.push([wx, wy]);
    }

    if (hitBorder || count < 4) return fallback;

    // Collect distinct surrounding wallIds near flooded boundary
    const wallIdSet = new Set();
    const tol = Math.max(cell * 1.9, 180);
    for (let i = 0; i < bndPts.length; i += 1) {
      const bx = bndPts[i][0], by = bndPts[i][1];
      for (let j = 0; j < walls.length; j += 1) {
        const w = walls[j];
        if (!w.id || wallIdSet.has(w.id)) continue;
        const d = pointToSegDist(bx, by, Number(w.p1.x) || 0, Number(w.p1.y) || 0, Number(w.p2.x) || 0, Number(w.p2.y) || 0);
        if (d <= tol) wallIdSet.add(w.id);
      }
    }

    return {
      enclosed: true,
      xMm: Math.round(sumX / count),
      yMm: Math.round(sumY / count),
      wallIds: Array.from(wallIdSet)
    };
  }

  function ensureBanner() {
    if (bannerEl) return bannerEl;
    bannerEl = document.createElement('div');
    bannerEl.id = 'zonePickBanner';
    bannerEl.className = 'zone-pick-banner';
    bannerEl.hidden = true;
    const msg = document.createElement('span');
    msg.textContent = '평면에서 방 안쪽을 눌러줘';
    const cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.className = 'zone-pick-cancel';
    cancel.textContent = '취소';
    cancel.addEventListener('click', stopPick);
    bannerEl.appendChild(msg);
    bannerEl.appendChild(cancel);
    (document.getElementById('app') || document.body).appendChild(bannerEl);
    return bannerEl;
  }

  function cancelCanvasDrag(ev) {
    const world = global.HashinApp && global.HashinApp.world;
    const dom = world && world.domElement;
    if (!dom) return;
    try {
      if (ev && ev.pointerId != null && dom.hasPointerCapture && dom.hasPointerCapture(ev.pointerId)) {
        dom.releasePointerCapture(ev.pointerId);
      }
    } catch (_) {}
    try {
      dom.dispatchEvent(new PointerEvent('pointercancel', {
        pointerId: (ev && ev.pointerId) || 1,
        bubbles: false,
        cancelable: false
      }));
    } catch (_) {}
  }

  function onPointerDownCapture(ev) {
    if (!picking) return;
    if (ev.target && ev.target.closest && ev.target.closest(UI_IGNORE_SEL)) return;
    downPt = { x: ev.clientX, y: ev.clientY, id: ev.pointerId };
    ev.stopPropagation();
    ev.preventDefault();
    cancelCanvasDrag(ev);
  }

  function onPointerUpCapture(ev) {
    if (!picking) return;
    if (ev.target && ev.target.closest && ev.target.closest(UI_IGNORE_SEL)) return;
    ev.stopPropagation();
    ev.preventDefault();
    cancelCanvasDrag(ev);
    if (!downPt) return;
    const dist = Math.hypot(ev.clientX - downPt.x, ev.clientY - downPt.y);
    downPt = null;
    if (dist > 14) return;
    const worldPt = screenToWorldXY(ev.clientX, ev.clientY);
    if (!worldPt) return;
    const snap = global.HashinState && global.HashinState.getSnapshot();
    const res = detectRoomAt(snap && snap.doc, worldPt.x, worldPt.y);
    const cb = onPickedCb;
    stopPick();
    if (typeof cb === 'function') cb(res);
  }

  function onKeyDown(ev) {
    if (picking && ev.key === 'Escape') stopPick();
  }

  function startPick(cb) {
    const snap = global.HashinState && global.HashinState.getSnapshot();
    if (!snap) return false;
    if (snap.viewMode !== 'plan' && global.HashinState.setViewMode) {
      global.HashinState.setViewMode('plan');
    }
    onPickedCb = cb || null;
    picking = true;
    downPt = null;
    prevTool = snap.activeTool || 'select';
    document.body.classList.add('zone-picking');
    ensureBanner().hidden = false;
    return true;
  }

  function stopPick() {
    picking = false;
    downPt = null;
    onPickedCb = null;
    document.body.classList.remove('zone-picking');
    if (bannerEl) bannerEl.hidden = true;
  }

  function attachPillDrag(el, zoneId, onClickEdit) {
    let start = null;
    let dragged = false;
    function onMove(ev) {
      if (!start || (ev.pointerId != null && ev.pointerId !== start.id)) return;
      const dist = Math.hypot(ev.clientX - start.x, ev.clientY - start.y);
      if (dist > 6) {
        dragged = true;
        ev.stopPropagation();
        ev.preventDefault();
        el.classList.add('dragging');
        el.style.left = Math.round(ev.clientX) + 'px';
        el.style.top = Math.round(ev.clientY) + 'px';
      }
    }
    function onUp(ev) {
      if (!start || (ev.pointerId != null && ev.pointerId !== start.id)) return;
      document.removeEventListener('pointermove', onMove, true);
      document.removeEventListener('pointerup', onUp, true);
      ev.stopPropagation();
      el.classList.remove('dragging');
      const wasDragged = dragged;
      start = null;
      dragged = false;
      cancelCanvasDrag(ev);
      if (wasDragged) {
        const pt = screenToWorldXY(ev.clientX, ev.clientY);
        if (pt && global.HashinZones && global.HashinZones.upsertZone) {
          const snap = global.HashinState.getSnapshot();
          const z = ((snap.doc && snap.doc.zones) || []).find((item) => item && item.id === zoneId);
          if (z) global.HashinZones.upsertZone(Object.assign({}, z, { xMm: Math.round(pt.x), yMm: Math.round(pt.y) }));
        }
        el.dataset.justDragged = '1';
        global.setTimeout(() => { delete el.dataset.justDragged; }, 80);
      } else if (typeof onClickEdit === 'function') {
        onClickEdit();
      }
    }
    el.addEventListener('pointerdown', (ev) => {
      const world = global.HashinApp && global.HashinApp.world;
      if (!world || world.getViewMode() !== 'plan') return;
      ev.stopPropagation();
      start = { x: ev.clientX, y: ev.clientY, id: ev.pointerId };
      dragged = false;
      cancelCanvasDrag(ev);
      document.addEventListener('pointermove', onMove, true);
      document.addEventListener('pointerup', onUp, true);
    });
    el.addEventListener('click', (ev) => {
      ev.stopPropagation();
      if (el.dataset.justDragged === '1') return;
      const world = global.HashinApp && global.HashinApp.world;
      if (world && world.getViewMode() === 'plan') return;
      if (typeof onClickEdit === 'function') onClickEdit();
    });
  }

  function autoHook() {
    document.addEventListener('pointerdown', onPointerDownCapture, true);
    document.addEventListener('pointerup', onPointerUpCapture, true);
    document.addEventListener('keydown', onKeyDown, true);
    let tries = 0;
    function waitState() {
      if (global.HashinState && global.HashinState.subscribe) {
        global.HashinState.subscribe((snap) => {
          if (!picking) return;
          if (snap.viewMode !== 'plan' || (prevTool && snap.activeTool && snap.activeTool !== prevTool)) {
            stopPick();
          }
        });
        return;
      }
      tries += 1;
      if (tries < 50) global.setTimeout(waitState, 30);
    }
    waitState();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', autoHook, { once: true });
  } else {
    autoHook();
  }

  global.HashinZonePick = {
    detectRoomAt,
    screenToWorldXY,
    startPick,
    stopPick,
    isPicking: () => picking,
    attachPillDrag
  };
})(window);
