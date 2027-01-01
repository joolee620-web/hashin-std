(function (global) {
  'use strict';

  function fmtMm(v) {
    return Math.round(Number(v) || 0).toLocaleString('ko-KR');
  }

  function wallBasis(w) {
    if (!w || !w.p1 || !w.p2) return null;
    const dx = Number(w.p2.x) - Number(w.p1.x);
    const dy = Number(w.p2.y) - Number(w.p1.y);
    const len = Math.hypot(dx, dy);
    if (len < 10) return null;
    const ux = dx / len;
    const uy = dy / len;
    return {
      x1: Number(w.p1.x), y1: Number(w.p1.y),
      x2: Number(w.p2.x), y2: Number(w.p2.y),
      ux, uy, nx: -uy, ny: ux,
      len,
      thickness: Math.max(10, Number(w.thicknessMm) || 120),
      height: Math.max(10, Number(w.heightMm) || 2400)
    };
  }

  function createWallTempDims(world, opts) {
    const THREE = global.THREE;
    const onPillClick = (opts && opts.onPillClick) || function () {};
    let layer = document.getElementById('tempDimLayer');
    if (!layer) {
      layer = document.createElement('div');
      layer.id = 'tempDimLayer';
      layer.className = 'temp-dim-layer';
      (document.getElementById('app') || document.body).appendChild(layer);
    }

    const svgNS = 'http://www.w3.org/2000/svg';
    let svgEl = layer.querySelector('svg.temp-dim-svg');
    if (!svgEl) {
      svgEl = document.createElementNS(svgNS, 'svg');
      svgEl.setAttribute('class', 'temp-dim-svg');
      layer.appendChild(svgEl);
    }

    const pillPool = new Map();
    let lastSegments = [];

    function projectPt(x, y, z) {
      const rect = world.domElement.getBoundingClientRect();
      const v = new THREE.Vector3(x, y, z).project(world.getActiveCamera());
      return {
        x: (v.x * 0.5 + 0.5) * rect.width + rect.left,
        y: (-v.y * 0.5 + 0.5) * rect.height + rect.top,
        z: v.z
      };
    }

    function worldAt(b, s, z, outOff) {
      const off = outOff || 0;
      return {
        x: b.x1 + b.ux * s + b.nx * off,
        y: b.y1 + b.uy * s + b.ny * off,
        z
      };
    }

    function clear() {
      lastSegments = [];
      if (svgEl) svgEl.innerHTML = '';
      pillPool.forEach((el) => { el.hidden = true; });
    }

    function isHidden(id) {
      return Boolean(global.HashinHide && global.HashinHide.isHidden && global.HashinHide.isHidden(id));
    }

    function buildSegments(wall, b, doc, viewMode) {
      const segs = [];
      const wCode = wall.code || 'W?';
      const isPlan = viewMode === 'plan';
      const out1 = isPlan ? -(b.thickness * 0.5 + 320) : (b.thickness * 0.5 + 140);
      const out2 = isPlan ? -(b.thickness * 0.5 + 620) : (b.thickness * 0.5 + 140);
      const zChain = isPlan ? b.height + 10 : Math.min(b.height + 180, b.height + 180);
      const zTotal = isPlan ? b.height + 10 : (b.height + 460);
      const zRef = isPlan ? b.height : b.height;

      const ops = (Array.isArray(doc.openings) ? doc.openings : [])
        .filter((o) => o && o.wallId === wall.id && !isHidden(o.id))
        .map((o) => {
          const rawW = Number(o.widthMm);
          const width = Number.isFinite(rawW) && rawW > 0 ? Math.max(50, Math.round(rawW)) : 900;
          const half = width * 0.5;
          const rawCenter = Number(o.offsetMm) || (b.len * 0.5);
          const center = Math.max(half, Math.min(b.len - half, rawCenter));
          const start = Math.round(center - half);
          const end = Math.round(center + half);
          return { raw: o, id: o.id, code: o.code || 'D?', start, end, width, center };
        })
        .sort((a, c) => a.start - c.start);

      // Total wall length line
      segs.push({
        key: 'total_' + wall.id,
        kind: 'total',
        editable: false,
        label: '전체 ' + fmtMm(b.len),
        value: Math.round(b.len),
        p1: worldAt(b, 0, zTotal, out2),
        p2: worldAt(b, b.len, zTotal, out2),
        e1: worldAt(b, 0, zRef, isPlan ? -(b.thickness * 0.5) : 0),
        e2: worldAt(b, b.len, zRef, isPlan ? -(b.thickness * 0.5) : 0)
      });

      if (ops.length > 0) {
        const first = ops[0];
        // Left gap before first opening
        segs.push({
          key: 'left_' + first.id,
          kind: 'left',
          editable: true,
          wallId: wall.id,
          wallCode: wCode,
          openingId: first.id,
          openingCode: first.code,
          title: wCode + ' · 좌여유 (' + first.code + ')',
          label: fmtMm(first.start),
          value: Math.round(first.start),
          p1: worldAt(b, 0, zChain, out1),
          p2: worldAt(b, first.start, zChain, out1),
          e1: worldAt(b, 0, zRef, isPlan ? -(b.thickness * 0.5) : 0),
          e2: worldAt(b, first.start, zRef, isPlan ? -(b.thickness * 0.5) : 0)
        });

        for (let i = 0; i < ops.length; i += 1) {
          const op = ops[i];
          segs.push({
            key: 'width_' + op.id,
            kind: 'width',
            editable: true,
            wallId: wall.id,
            wallCode: wCode,
            openingId: op.id,
            openingCode: op.code,
            title: wCode + ' · ' + op.code + ' 폭',
            label: fmtMm(op.width),
            value: Math.round(op.width),
            p1: worldAt(b, op.start, zChain, out1),
            p2: worldAt(b, op.end, zChain, out1),
            e1: worldAt(b, op.start, zRef, isPlan ? -(b.thickness * 0.5) : 0),
            e2: worldAt(b, op.end, zRef, isPlan ? -(b.thickness * 0.5) : 0)
          });

          if (i < ops.length - 1) {
            const nxt = ops[i + 1];
            const gap = Math.max(0, Math.round(nxt.start - op.end));
            segs.push({
              key: 'gap_' + op.id + '_' + nxt.id,
              kind: 'gap',
              editable: true,
              wallId: wall.id,
              wallCode: wCode,
              prevOpeningId: op.id,
              openingId: nxt.id,
              openingCode: nxt.code,
              title: wCode + ' · 사이간격 (' + op.code + '→' + nxt.code + ')',
              label: fmtMm(gap),
              value: gap,
              p1: worldAt(b, op.end, zChain, out1),
              p2: worldAt(b, nxt.start, zChain, out1),
              e1: worldAt(b, op.end, zRef, isPlan ? -(b.thickness * 0.5) : 0),
              e2: worldAt(b, nxt.start, zRef, isPlan ? -(b.thickness * 0.5) : 0)
            });
          }
        }

        const last = ops[ops.length - 1];
        const rightGap = Math.max(0, Math.round(b.len - last.end));
        segs.push({
          key: 'right_' + last.id,
          kind: 'right',
          editable: true,
          wallId: wall.id,
          wallCode: wCode,
          openingId: last.id,
          openingCode: last.code,
          title: wCode + ' · 우여유 (' + last.code + ')',
          label: fmtMm(rightGap),
          value: rightGap,
          p1: worldAt(b, last.end, zChain, out1),
          p2: worldAt(b, b.len, zChain, out1),
          e1: worldAt(b, last.end, zRef, isPlan ? -(b.thickness * 0.5) : 0),
          e2: worldAt(b, b.len, zRef, isPlan ? -(b.thickness * 0.5) : 0)
        });
      }

      // Wall-hosted MEP markers
      const meps = (Array.isArray(doc.mep) ? doc.mep : [])
        .filter((m) => m && m.hostWallId === wall.id && !isHidden(m.id));
      for (let i = 0; i < meps.length; i += 1) {
        const m = meps[i];
        const off = Math.max(0, Math.min(b.len, Math.round(Number(m.wallOffsetMm) || 0)));
        const ez = Math.max(0, Math.round(Number(m.elevZ) || 0));
        const zMep = isPlan ? b.height + 10 : Math.min(b.height, ez + (Number(m.heightMm) || 120) * 0.5);
        const outMep = isPlan ? (b.thickness * 0.5 + 360 + i * 240) : (b.thickness * 0.5 + 140);
        segs.push({
          key: 'mepoff_' + m.id,
          kind: 'mepOffset',
          editable: true,
          wallId: wall.id,
          wallCode: wCode,
          mepId: m.id,
          mepCode: m.code || 'M?',
          title: (m.code || 'M?') + ' · 벽 끝 거리',
          label: '+' + fmtMm(off),
          value: off,
          p1: worldAt(b, 0, zMep, outMep),
          p2: worldAt(b, off, zMep, outMep),
          e1: worldAt(b, 0, zMep, 0),
          e2: worldAt(b, off, zMep, 0)
        });
        if (!isPlan) {
          segs.push({
            key: 'mepz_' + m.id,
            kind: 'mepZ',
            editable: true,
            wallId: wall.id,
            wallCode: wCode,
            mepId: m.id,
            mepCode: m.code || 'M?',
            title: (m.code || 'M?') + ' · 높이 Z',
            label: 'Z ' + fmtMm(ez),
            value: ez,
            p1: worldAt(b, off, 0, outMep),
            p2: worldAt(b, off, ez, outMep),
            e1: null,
            e2: null
          });
        }
      }

      return segs;
    }

    function makeSvgLine(x1, y1, x2, y2, cls) {
      const ln = document.createElementNS(svgNS, 'line');
      ln.setAttribute('x1', String(Math.round(x1)));
      ln.setAttribute('y1', String(Math.round(y1)));
      ln.setAttribute('x2', String(Math.round(x2)));
      ln.setAttribute('y2', String(Math.round(y2)));
      ln.setAttribute('class', cls);
      return ln;
    }

    function sync() {
      const snap = global.HashinState.getSnapshot();
      const selId = snap.selectedId;
      if (!selId || snap.appMode !== 'measure' || snap.activeTool !== 'select' || isHidden(selId)) {
        clear();
        return;
      }
      const doc = snap.doc || {};
      const walls = Array.isArray(doc.walls) ? doc.walls : [];
      const wall = walls.find((w) => w.id === selId);
      if (!wall) {
        clear();
        return;
      }
      const b = wallBasis(wall);
      if (!b) {
        clear();
        return;
      }

      const segs = buildSegments(wall, b, doc, snap.viewMode);
      lastSegments = segs;
      svgEl.innerHTML = '';
      const activeKeys = new Set();

      for (let i = 0; i < segs.length; i += 1) {
        const s = segs[i];
        activeKeys.add(s.key);
        const a = projectPt(s.p1.x, s.p1.y, s.p1.z);
        const c = projectPt(s.p2.x, s.p2.y, s.p2.z);
        const valid = a.z >= -1 && a.z <= 1 && c.z >= -1 && c.z <= 1;
        if (!valid) continue;

        const isMep = s.kind === 'mepOffset' || s.kind === 'mepZ';
        const lineCls = s.kind === 'total' ? 'temp-dim-line total' : (isMep ? 'temp-dim-line mep' : 'temp-dim-line');
        svgEl.appendChild(makeSvgLine(a.x, a.y, c.x, c.y, lineCls));

        // Extension ticks
        if (s.e1 && s.e2) {
          const ea = projectPt(s.e1.x, s.e1.y, s.e1.z);
          const ec = projectPt(s.e2.x, s.e2.y, s.e2.z);
          svgEl.appendChild(makeSvgLine(ea.x, ea.y, a.x, a.y, 'temp-dim-ext'));
          svgEl.appendChild(makeSvgLine(ec.x, ec.y, c.x, c.y, 'temp-dim-ext'));
        }
        // Small perpendicular end ticks
        const dx = c.x - a.x;
        const dy = c.y - a.y;
        const dlen = Math.hypot(dx, dy);
        if (dlen > 4) {
          const nx = (-dy / dlen) * 5;
          const ny = (dx / dlen) * 5;
          svgEl.appendChild(makeSvgLine(a.x - nx, a.y - ny, a.x + nx, a.y + ny, 'temp-dim-tick'));
          svgEl.appendChild(makeSvgLine(c.x - nx, c.y - ny, c.x + nx, c.y + ny, 'temp-dim-tick'));
        }

        const mx = (a.x + c.x) * 0.5;
        const my = (a.y + c.y) * 0.5;
        let el = pillPool.get(s.key);
        if (!el) {
          el = document.createElement(s.editable ? 'button' : 'span');
          if (s.editable) {
            el.type = 'button';
            el.addEventListener('pointerdown', (e) => e.stopPropagation());
            el.addEventListener('click', (e) => {
              e.stopPropagation();
              const seg = el._segData;
              if (seg && seg.editable) onPillClick(seg, el.getBoundingClientRect());
            });
          }
          layer.appendChild(el);
          pillPool.set(s.key, el);
        }
        el._segData = s;
        el.dataset.tempKind = s.kind;
        el.dataset.tempKey = s.key;
        el.dataset.tempValue = String(s.value);
        el.className = 'temp-dim-pill' + (s.editable ? ' editable' : ' total') + (isMep ? ' mep' : '');
        el.textContent = s.label;
        el.style.left = Math.round(mx) + 'px';
        el.style.top = Math.round(my) + 'px';
        el.hidden = false;
      }

      pillPool.forEach((el, k) => {
        if (!activeKeys.has(k)) {
          el.remove();
          pillPool.delete(k);
        }
      });
    }

    if (typeof world.onAfterRender === 'function') {
      world.onAfterRender(sync);
    }

    return { sync, clear, getSegments: () => lastSegments.slice() };
  }

  global.HashinWallTempDims = { createWallTempDims };
})(window);
