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

  function ptToSegDist(px, py, x1, y1, x2, y2) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const l2 = dx * dx + dy * dy;
    if (l2 < 1e-6) return Math.hypot(px - x1, py - y1);
    const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / l2));
    return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
  }

  function computeWallInsets(wall, b, walls) {
    const tol = Math.max(80, b.thickness * 0.65);
    const list = Array.isArray(walls) ? walls : [];
    let leftInset = 0;
    let rightInset = 0;
    for (let i = 0; i < list.length; i += 1) {
      const w = list[i];
      if (!w || w.id === wall.id || !w.p1 || !w.p2) continue;
      const wx = Number(w.p2.x) - Number(w.p1.x);
      const wy = Number(w.p2.y) - Number(w.p1.y);
      const wlen = Math.hypot(wx, wy);
      if (wlen < 10) continue;
      const dot = Math.abs(b.ux * (wx / wlen) + b.uy * (wy / wlen));
      // Skip parallel/colinear continuation walls (e.g. W7 -> W8)
      if (dot > 0.85) continue;
      const sinT = Math.max(0.25, Math.sqrt(Math.max(0, 1 - dot * dot)));
      const wt = Math.max(10, Number(w.thicknessMm) || 120);
      const inset = (wt * 0.5) / sinT;
      const d1 = ptToSegDist(b.x1, b.y1, Number(w.p1.x), Number(w.p1.y), Number(w.p2.x), Number(w.p2.y));
      if (d1 <= tol && inset > leftInset) leftInset = inset;
      const d2 = ptToSegDist(b.x2, b.y2, Number(w.p1.x), Number(w.p1.y), Number(w.p2.x), Number(w.p2.y));
      if (d2 <= tol && inset > rightInset) rightInset = inset;
    }
    leftInset = Math.round(leftInset);
    rightInset = Math.round(rightInset);
    const maxSum = Math.max(0, Math.round(b.len - 100));
    if (leftInset + rightInset > maxSum) {
      const ratio = maxSum / (leftInset + rightInset);
      leftInset = Math.round(leftInset * ratio);
      rightInset = Math.round(rightInset * ratio);
    }
    const clearStart = leftInset;
    const clearEnd = Math.round(b.len - rightInset);
    const overallClear = Math.max(0, clearEnd - clearStart);
    return { leftInset, rightInset, clearStart, clearEnd, overallClear };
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

    function cameraFaceSign(b) {
      const cam = world.getActiveCamera && world.getActiveCamera();
      if (!cam || !cam.position) return 1;
      const midX = (b.x1 + b.x2) * 0.5;
      const midY = (b.y1 + b.y2) * 0.5;
      const dot = b.nx * (cam.position.x - midX) + b.ny * (cam.position.y - midY);
      return dot >= 0 ? 1 : -1;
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
      const insets = computeWallInsets(wall, b, doc.walls);
      const hasInset = insets.leftInset > 0 || insets.rightInset > 0;
      const camSign = isPlan ? -1 : cameraFaceSign(b);
      const faceOff = camSign * (b.thickness * 0.5 + 12);
      const outChain = isPlan ? -(b.thickness * 0.5 + 320) : faceOff;
      const outTotal = isPlan ? -(b.thickness * 0.5 + 620) : faceOff;
      const zChain = isPlan ? b.height + 10 : Math.min(Math.round(b.height * 0.48), 1150);
      const zTotal = isPlan ? b.height + 10 : (b.height + 280);
      const extUp = isPlan ? 0 : 140;
      const extDn = isPlan ? 0 : 140;
      const zRefTotal = isPlan ? b.height : b.height;
      const extRefTotal = isPlan ? -(b.thickness * 0.5) : faceOff;

      const meta = {
        leftInset: insets.leftInset,
        rightInset: insets.rightInset,
        clearStart: insets.clearStart,
        clearEnd: insets.clearEnd,
        overallClear: insets.overallClear,
        camSign,
        faceOff,
        zChain
      };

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

      // Overall clear/total line above wall top (or outer band in Plan)
      segs.push(Object.assign({
        key: 'total_' + wall.id,
        kind: 'total',
        editable: false,
        label: (hasInset ? '내경 ' : '전체 ') + fmtMm(insets.overallClear),
        value: insets.overallClear,
        p1: worldAt(b, insets.clearStart, zTotal, outTotal),
        p2: worldAt(b, insets.clearEnd, zTotal, outTotal),
        e1: worldAt(b, insets.clearStart, zRefTotal, extRefTotal),
        e2: worldAt(b, insets.clearEnd, zRefTotal, extRefTotal)
      }, meta));

      if (ops.length > 0) {
        const first = ops[0];
        const leftClear = Math.max(0, Math.round(first.start - insets.clearStart));
        const chainExt = (s) => isPlan
          ? worldAt(b, s, b.height, -(b.thickness * 0.5))
          : worldAt(b, s, zChain - extDn, outChain);
        const chainExtTop = (s) => isPlan
          ? null
          : worldAt(b, s, zChain + extUp, outChain);

        segs.push(Object.assign({
          key: 'left_' + first.id,
          kind: 'left',
          editable: true,
          wallId: wall.id,
          wallCode: wCode,
          openingId: first.id,
          openingCode: first.code,
          title: wCode + ' · 좌여유 (' + first.code + (hasInset ? ', 내경' : '') + ')',
          label: fmtMm(leftClear),
          value: leftClear,
          p1: worldAt(b, insets.clearStart, zChain, outChain),
          p2: worldAt(b, first.start, zChain, outChain),
          e1: chainExt(insets.clearStart),
          e2: chainExt(first.start),
          et1: chainExtTop(insets.clearStart),
          et2: chainExtTop(first.start)
        }, meta));

        for (let i = 0; i < ops.length; i += 1) {
          const op = ops[i];
          segs.push(Object.assign({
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
            p1: worldAt(b, op.start, zChain, outChain),
            p2: worldAt(b, op.end, zChain, outChain),
            e1: chainExt(op.start),
            e2: chainExt(op.end),
            et1: chainExtTop(op.start),
            et2: chainExtTop(op.end)
          }, meta));

          if (i < ops.length - 1) {
            const nxt = ops[i + 1];
            const gap = Math.max(0, Math.round(nxt.start - op.end));
            segs.push(Object.assign({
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
              p1: worldAt(b, op.end, zChain, outChain),
              p2: worldAt(b, nxt.start, zChain, outChain),
              e1: chainExt(op.end),
              e2: chainExt(nxt.start),
              et1: chainExtTop(op.end),
              et2: chainExtTop(nxt.start)
            }, meta));
          }
        }

        const last = ops[ops.length - 1];
        const rightClear = Math.max(0, Math.round(insets.clearEnd - last.end));
        segs.push(Object.assign({
          key: 'right_' + last.id,
          kind: 'right',
          editable: true,
          wallId: wall.id,
          wallCode: wCode,
          openingId: last.id,
          openingCode: last.code,
          title: wCode + ' · 우여유 (' + last.code + (hasInset ? ', 내경' : '') + ')',
          label: fmtMm(rightClear),
          value: rightClear,
          p1: worldAt(b, last.end, zChain, outChain),
          p2: worldAt(b, insets.clearEnd, zChain, outChain),
          e1: chainExt(last.end),
          e2: chainExt(insets.clearEnd),
          et1: chainExtTop(last.end),
          et2: chainExtTop(insets.clearEnd)
        }, meta));
      }

      // Wall-hosted MEP markers
      const meps = (Array.isArray(doc.mep) ? doc.mep : [])
        .filter((m) => m && m.hostWallId === wall.id && !isHidden(m.id));
      for (let i = 0; i < meps.length; i += 1) {
        const m = meps[i];
        const off = Math.max(0, Math.min(b.len, Math.round(Number(m.wallOffsetMm) || 0)));
        const ez = Math.max(0, Math.round(Number(m.elevZ) || 0));
        const mh = Math.max(40, Number(m.heightMm) || 120);
        const zMep = isPlan ? b.height + 10 : Math.min(b.height - 60, ez + mh + 150);
        const zSide = (b.len - off >= off) ? Math.min(b.len - 40, off + 220) : Math.max(40, off - 220);
        const outMep = isPlan ? (b.thickness * 0.5 + 360 + i * 240) : faceOff;
        segs.push(Object.assign({
          key: 'mepoff_' + m.id, kind: 'mepOffset', editable: true,
          wallId: wall.id, wallCode: wCode, mepId: m.id, mepCode: m.code || 'M?',
          title: (m.code || 'M?') + ' · 벽 끝 거리', label: '+' + fmtMm(off), value: off,
          p1: worldAt(b, 0, zMep, outMep), p2: worldAt(b, off, zMep, outMep),
          e1: worldAt(b, 0, zMep, isPlan ? 0 : faceOff), e2: worldAt(b, off, ez + mh * 0.5, isPlan ? 0 : faceOff)
        }, meta));
        if (!isPlan) {
          segs.push(Object.assign({
            key: 'mepz_' + m.id, kind: 'mepZ', editable: true,
            wallId: wall.id, wallCode: wCode, mepId: m.id, mepCode: m.code || 'M?',
            title: (m.code || 'M?') + ' · 높이 Z', label: 'Z ' + fmtMm(ez), value: ez,
            p1: worldAt(b, zSide, 0, outMep), p2: worldAt(b, zSide, Math.max(ez, 40), outMep),
            e1: worldAt(b, off, ez, outMep), e2: worldAt(b, zSide, ez, outMep)
          }, meta));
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
      let segs = [];
      if (wall) {
        const b = wallBasis(wall);
        if (!b) { clear(); return; }
        segs = buildSegments(wall, b, doc, snap.viewMode);
      } else if (global.HashinObjTempDims && global.HashinObjTempDims.buildSegments) {
        segs = global.HashinObjTempDims.buildSegments(selId, doc, snap.viewMode, {
          computeWallInsets, cameraFaceSign, buildWallChain: buildSegments
        });
      }
      if (!segs || segs.length === 0) { clear(); return; }
      lastSegments = segs;
      svgEl.innerHTML = '';
      const activeKeys = new Set();
      const chainPills = [];

      for (let i = 0; i < segs.length; i += 1) {
        const s = segs[i];
        activeKeys.add(s.key);
        const a = projectPt(s.p1.x, s.p1.y, s.p1.z);
        const c = projectPt(s.p2.x, s.p2.y, s.p2.z);
        const valid = a.z >= -1 && a.z <= 1 && c.z >= -1 && c.z <= 1;
        if (!valid) continue;

        const isMep = s.kind === 'mepOffset' || s.kind === 'mepZ' || s.kind === 'mepLeft' || s.kind === 'mepRight' || s.kind === 'mepX' || s.kind === 'mepY';
        const lineCls = s.kind === 'total' ? 'temp-dim-line total' : (isMep ? 'temp-dim-line mep' : 'temp-dim-line');
        svgEl.appendChild(makeSvgLine(a.x, a.y, c.x, c.y, lineCls));

        // Extension lines along wall face / door jambs
        if (s.e1 && s.e2) {
          const ea = projectPt(s.e1.x, s.e1.y, s.e1.z);
          const ec = projectPt(s.e2.x, s.e2.y, s.e2.z);
          const ea2 = s.et1 ? projectPt(s.et1.x, s.et1.y, s.et1.z) : a;
          const ec2 = s.et2 ? projectPt(s.et2.x, s.et2.y, s.et2.z) : c;
          svgEl.appendChild(makeSvgLine(ea.x, ea.y, ea2.x, ea2.y, 'temp-dim-ext'));
          svgEl.appendChild(makeSvgLine(ec.x, ec.y, ec2.x, ec2.y, 'temp-dim-ext'));
        }
        // Small perpendicular end ticks
        const dx = c.x - a.x;
        const dy = c.y - a.y;
        const dlen = Math.hypot(dx, dy);
        if (dlen > 4) {
          const nx = (-dy / dlen) * 6;
          const ny = (dx / dlen) * 6;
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
        const isNarrow = !isMep && s.kind !== 'total' && dlen < 42;
        el.className = 'temp-dim-pill' + (s.editable ? ' editable' : ' total') + (isMep ? ' mep' : '') + (isNarrow ? ' compact' : '');
        el.textContent = s.label;
        el.style.left = Math.round(mx) + 'px';
        el.style.top = Math.round(my) + 'px';
        el.hidden = false;

        if (s.kind !== 'total') {
          chainPills.push({ el, mx, my, isMep });
        }
      }

      // Unified screen-space repulsion pass over ALL temp-dim pills (chain + MEP)
      const mepObstacles = [];
      const mepLayer = document.getElementById('mepLabelLayer');
      if (mepLayer) {
        mepLayer.querySelectorAll('.mep-badge').forEach((mb) => {
          if (!mb.hidden) {
            const r = mb.getBoundingClientRect();
            if (r.width > 0 && r.height > 0) mepObstacles.push(r);
          }
        });
      }
      const placed = mepObstacles.slice();
      const pad = 4;
      const vw = global.innerWidth || 1440;
      const vh = global.innerHeight || 900;
      const tries = [
        [0, 0], [0, -24], [0, 24], [0, -48], [0, 48],
        [36, -24], [-36, -24], [36, 24], [-36, 24],
        [0, -72], [0, 72], [44, 0], [-44, 0],
        [0, -96], [0, 96], [68, -24], [-68, -24],
        [68, 24], [-68, 24], [0, -120], [0, 120]
      ];
      chainPills.sort((u, v) => (u.mx - v.mx) || (u.my - v.my));
      for (let i = 0; i < chainPills.length; i += 1) {
        const p = chainPills[i];
        const r0 = p.el.getBoundingClientRect();
        const hw = Math.max(18, (r0.width || 40) * 0.5);
        const hh = Math.max(10, (r0.height || 20) * 0.5);
        let best = { x: p.mx, y: p.my, ov: Infinity };
        for (let k = 0; k < tries.length; k += 1) {
          const cx = Math.max(hw + 4, Math.min(vw - hw - 4, p.mx + tries[k][0]));
          const cy = Math.max(hh + 56, Math.min(vh - hh - 40, p.my + tries[k][1]));
          const c = { left: cx - hw, right: cx + hw, top: cy - hh, bottom: cy + hh };
          let ov = 0;
          for (let j = 0; j < placed.length; j += 1) {
            const o = placed[j];
            const ox = Math.max(0, Math.min(c.right + pad, o.right) - Math.max(c.left - pad, o.left));
            const oy = Math.max(0, Math.min(c.bottom + pad, o.bottom) - Math.max(c.top - pad, o.top));
            ov += ox * oy;
          }
          if (ov === 0) { best = { x: cx, y: cy, ov: 0 }; break; }
          if (ov < best.ov) best = { x: cx, y: cy, ov };
        }
        p.el.style.left = Math.round(best.x) + 'px';
        p.el.style.top = Math.round(best.y) + 'px';
        if (best.x !== p.mx || best.y !== p.my) p.el.classList.add('compact');
        placed.push({ left: best.x - hw, right: best.x + hw, top: best.y - hh, bottom: best.y + hh });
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

    return { sync, clear, getSegments: () => lastSegments.slice(), computeWallInsets };
  }

  global.HashinWallTempDims = { createWallTempDims, computeWallInsets };
})(window);
