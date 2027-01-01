(function (global) {
  'use strict';

  function fmtMm(v) {
    return Math.round(Number(v) || 0).toLocaleString('ko-KR');
  }

  function isHidden(id) {
    return Boolean(global.HashinHide && global.HashinHide.isHidden && global.HashinHide.isHidden(id));
  }

  function wallBasis(w) {
    if (!w || !w.p1 || !w.p2) return null;
    const dx = Number(w.p2.x) - Number(w.p1.x);
    const dy = Number(w.p2.y) - Number(w.p1.y);
    const len = Math.hypot(dx, dy);
    if (len < 10) return null;
    return {
      x1: Number(w.p1.x), y1: Number(w.p1.y),
      x2: Number(w.p2.x), y2: Number(w.p2.y),
      ux: dx / len, uy: dy / len, nx: -dy / len, ny: dx / len,
      len,
      thickness: Math.max(10, Number(w.thicknessMm) || 120),
      height: Math.max(10, Number(w.heightMm) || 2400)
    };
  }

  function worldAt(b, s, z, outOff) {
    const off = outOff || 0;
    return { x: b.x1 + b.ux * s + b.nx * off, y: b.y1 + b.uy * s + b.ny * off, z };
  }

  function nearestWallsXY(px, py, walls) {
    let bestX = null;
    let bestY = null;
    const list = Array.isArray(walls) ? walls : [];
    for (let i = 0; i < list.length; i += 1) {
      const w = list[i];
      if (!w || !w.p1 || !w.p2 || isHidden(w.id)) continue;
      const dx = Math.abs(Number(w.p2.x) - Number(w.p1.x));
      const dy = Math.abs(Number(w.p2.y) - Number(w.p1.y));
      const t = (Number(w.thicknessMm) || 120) * 0.5;
      if (dy > dx * 2) {
        const wx = (Number(w.p1.x) + Number(w.p2.x)) * 0.5;
        const yMin = Math.min(Number(w.p1.y), Number(w.p2.y)) - 200;
        const yMax = Math.max(Number(w.p1.y), Number(w.p2.y)) + 200;
        if (py >= yMin && py <= yMax) {
          const faceX = wx + (px >= wx ? t : -t);
          const d = Math.abs(px - faceX);
          if (!bestX || d < bestX.dist) bestX = { dist: Math.round(d), faceX, wallCode: w.code || 'W?' };
        }
      } else if (dx > dy * 2) {
        const wy = (Number(w.p1.y) + Number(w.p2.y)) * 0.5;
        const xMin = Math.min(Number(w.p1.x), Number(w.p2.x)) - 200;
        const xMax = Math.max(Number(w.p1.x), Number(w.p2.x)) + 200;
        if (px >= xMin && px <= xMax) {
          const faceY = wy + (py >= wy ? t : -t);
          const d = Math.abs(py - faceY);
          if (!bestY || d < bestY.dist) bestY = { dist: Math.round(d), faceY, wallCode: w.code || 'W?' };
        }
      }
    }
    return { bestX, bestY };
  }

  function buildWallMepSegments(m, wall, b, doc, viewMode, helpers) {
    const segs = [];
    const isPlan = viewMode === 'plan';
    const insets = helpers.computeWallInsets(wall, b, doc.walls);
    const hasInset = insets.leftInset > 0 || insets.rightInset > 0;
    const camSign = isPlan ? -1 : helpers.cameraFaceSign(b);
    const faceOff = camSign * (b.thickness * 0.5 + 16);
    const outChain = isPlan ? -(b.thickness * 0.5 + 260) : faceOff;

    const rawOff = Number(m.wallOffsetMm);
    const off = Number.isFinite(rawOff) ? Math.max(0, Math.min(b.len, Math.round(rawOff))) : Math.round(b.len * 0.5);
    const ez = Math.max(0, Math.round(Number(m.elevZ) || 0));
    const hMm = Math.max(40, Number(m.heightMm) || 120);
    const leftClear = Math.max(0, Math.round(off - insets.clearStart));
    const rightClear = Math.max(0, Math.round(insets.clearEnd - off));
    const mCode = m.code || 'E?';
    const wCode = wall.code || 'W?';

    // Offset horizontal line cleanly above marker top so pills NEVER cover the marker icon
    const zH = isPlan ? b.height + 10 : Math.min(b.height - 60, ez + hMm + 160);
    // Offset vertical Z line cleanly to the side with more room so Z pill NEVER covers the icon
    const zSide = (rightClear >= leftClear) ? Math.min(insets.clearEnd - 40, off + 220) : Math.max(insets.clearStart + 40, off - 220);

    const meta = {
      leftInset: insets.leftInset,
      rightInset: insets.rightInset,
      clearStart: insets.clearStart,
      clearEnd: insets.clearEnd,
      overallClear: insets.overallClear
    };

    segs.push(Object.assign({
      key: 'mepl_' + m.id,
      kind: 'mepLeft',
      editable: true,
      wallId: wall.id,
      mepId: m.id,
      mepCode: mCode,
      title: mCode + ' · 좌여유 (' + wCode + (hasInset ? ', 내경' : '') + ')',
      label: fmtMm(leftClear),
      value: leftClear,
      p1: worldAt(b, insets.clearStart, zH, outChain),
      p2: worldAt(b, off, zH, outChain),
      e1: isPlan ? worldAt(b, insets.clearStart, b.height, -(b.thickness * 0.5)) : worldAt(b, insets.clearStart, zH - 120, outChain),
      e2: isPlan ? worldAt(b, off, b.height, -(b.thickness * 0.5)) : worldAt(b, off, ez + hMm * 0.5, outChain),
      et1: isPlan ? null : worldAt(b, insets.clearStart, zH + 120, outChain),
      et2: isPlan ? null : worldAt(b, off, zH + 120, outChain)
    }, meta));

    segs.push(Object.assign({
      key: 'mepr_' + m.id,
      kind: 'mepRight',
      editable: true,
      wallId: wall.id,
      mepId: m.id,
      mepCode: mCode,
      title: mCode + ' · 우여유 (' + wCode + (hasInset ? ', 내경' : '') + ')',
      label: fmtMm(rightClear),
      value: rightClear,
      p1: worldAt(b, off, zH, outChain),
      p2: worldAt(b, insets.clearEnd, zH, outChain),
      e1: isPlan ? worldAt(b, off, b.height, -(b.thickness * 0.5)) : worldAt(b, off, ez + hMm * 0.5, outChain),
      e2: isPlan ? worldAt(b, insets.clearEnd, b.height, -(b.thickness * 0.5)) : worldAt(b, insets.clearEnd, zH - 120, outChain),
      et1: isPlan ? null : worldAt(b, off, zH + 120, outChain),
      et2: isPlan ? null : worldAt(b, insets.clearEnd, zH + 120, outChain)
    }, meta));

    if (!isPlan) {
      segs.push(Object.assign({
        key: 'mepz_' + m.id,
        kind: 'mepZ',
        editable: true,
        wallId: wall.id,
        mepId: m.id,
        mepCode: mCode,
        title: mCode + ' · 바닥 높이 Z',
        label: 'Z ' + fmtMm(ez),
        value: ez,
        p1: worldAt(b, zSide, 0, outChain),
        p2: worldAt(b, zSide, Math.max(ez, 40), outChain),
        e1: worldAt(b, off, 0, outChain),
        e2: worldAt(b, off, ez, outChain),
        et1: worldAt(b, zSide, 0, outChain),
        et2: worldAt(b, zSide, ez, outChain)
      }, meta));
    }

    return segs;
  }

  function buildSegments(selId, doc, viewMode, helpers) {
    const walls = Array.isArray(doc.walls) ? doc.walls : [];
    const ops = Array.isArray(doc.openings) ? doc.openings : [];
    const meps = Array.isArray(doc.mep) ? doc.mep : [];
    const cols = Array.isArray(doc.columns) ? doc.columns : [];
    const beams = Array.isArray(doc.beams) ? doc.beams : [];
    const isPlan = viewMode === 'plan';

    // 1. Selected Opening -> host wall inner-face chain + optional window sill
    const op = ops.find((o) => o && o.id === selId && !isHidden(o.id));
    if (op) {
      const host = walls.find((w) => w && w.id === op.wallId);
      const b = wallBasis(host);
      if (!host || !b) return [];
      const segs = helpers.buildWallChain(host, b, doc, viewMode);
      const sill = Math.max(0, Math.round(Number(op.sillMm) || 0));
      if (!isPlan && sill > 0) {
        const rawW = Number(op.widthMm);
        const wMm = Number.isFinite(rawW) && rawW > 0 ? Math.max(50, Math.round(rawW)) : 900;
        const rawC = Number(op.offsetMm) || (b.len * 0.5);
        const center = Math.max(wMm * 0.5, Math.min(b.len - wMm * 0.5, rawC));
        const sX = Math.max(60, center - wMm * 0.5 - 160);
        const camSign = helpers.cameraFaceSign(b);
        const faceOff = camSign * (b.thickness * 0.5 + 14);
        segs.push({
          key: 'sill_' + op.id,
          kind: 'openingSill',
          editable: true,
          wallId: host.id,
          openingId: op.id,
          openingCode: op.code || 'WN?',
          title: (op.code || 'WN?') + ' · 턱 높이 (Z)',
          label: '턱 ' + fmtMm(sill),
          value: sill,
          p1: worldAt(b, sX, 0, faceOff),
          p2: worldAt(b, sX, sill, faceOff),
          e1: worldAt(b, center - wMm * 0.5, sill, faceOff),
          e2: null,
          et1: worldAt(b, sX, sill, faceOff),
          et2: null
        });
      }
      return segs;
    }

    // 2. Selected MEP marker
    const m = meps.find((x) => x && x.id === selId && !isHidden(x.id));
    if (m) {
      if (m.hostWallId) {
        const host = walls.find((w) => w && w.id === m.hostWallId);
        const b = wallBasis(host);
        if (host && b) return buildWallMepSegments(m, host, b, doc, viewMode, helpers);
      }
      // Floor / ceiling free marker
      const mx = Math.round(Number(m.x) || 0);
      const my = Math.round(Number(m.y) || 0);
      const ez = Math.max(0, Math.round(Number(m.elevZ) || 0));
      const zPlane = isPlan ? 2410 : Math.max(120, ez);
      const near = nearestWallsXY(mx, my, walls);
      const segs = [];
      const refX = near.bestX ? near.bestX.faceX : 0;
      const refY = near.bestY ? near.bestY.faceY : 0;
      segs.push({
        key: 'mepx_' + m.id, kind: 'mepX', editable: true, mepId: m.id,
        title: (m.code || 'M?') + ' · X 위치' + (near.bestX ? ' (' + near.bestX.wallCode + ')' : ''),
        label: 'X ' + fmtMm(Math.abs(mx - refX)),
        value: mx,
        p1: { x: refX, y: my, z: zPlane }, p2: { x: mx, y: my, z: zPlane },
        e1: null, e2: null
      });
      segs.push({
        key: 'mepy_' + m.id, kind: 'mepY', editable: true, mepId: m.id,
        title: (m.code || 'M?') + ' · Y 위치' + (near.bestY ? ' (' + near.bestY.wallCode + ')' : ''),
        label: 'Y ' + fmtMm(Math.abs(my - refY)),
        value: my,
        p1: { x: mx, y: refY, z: zPlane }, p2: { x: mx, y: my, z: zPlane },
        e1: null, e2: null
      });
      if (!isPlan && ez > 0) {
        segs.push({
          key: 'mepz_' + m.id, kind: 'mepZ', editable: true, mepId: m.id,
          title: (m.code || 'M?') + ' · 바닥 높이 Z',
          label: 'Z ' + fmtMm(ez),
          value: ez,
          p1: { x: mx + 220, y: my, z: 0 }, p2: { x: mx + 220, y: my, z: ez },
          e1: null, e2: null
        });
      }
      return segs;
    }

    // 3. Selected Column
    const col = cols.find((c) => c && c.id === selId && !isHidden(c.id));
    if (col) {
      const cx = Number(col.x) || 0;
      const cy = Number(col.y) || 0;
      const wMm = Math.round(Number(col.widthMm) || 400);
      const dMm = Math.round(Number(col.depthMm) || 400);
      const hMm = Math.round(Number(col.heightMm) || 2400);
      const zTop = isPlan ? hMm + 20 : hMm + 160;
      const segs = [
        {
          key: 'colw_' + col.id, kind: 'colWidth', editable: true, colId: col.id,
          title: (col.code || 'C?') + ' · 폭 (X)',
          label: '폭 ' + fmtMm(wMm), value: wMm,
          p1: { x: cx - wMm * 0.5, y: cy + dMm * 0.5 + 160, z: zTop },
          p2: { x: cx + wMm * 0.5, y: cy + dMm * 0.5 + 160, z: zTop },
          e1: null, e2: null
        },
        {
          key: 'cold_' + col.id, kind: 'colDepth', editable: true, colId: col.id,
          title: (col.code || 'C?') + ' · 깊이 (Y)',
          label: '깊이 ' + fmtMm(dMm), value: dMm,
          p1: { x: cx + wMm * 0.5 + 160, y: cy - dMm * 0.5, z: zTop },
          p2: { x: cx + wMm * 0.5 + 160, y: cy + dMm * 0.5, z: zTop },
          e1: null, e2: null
        }
      ];
      if (!isPlan) {
        segs.push({
          key: 'colh_' + col.id, kind: 'colHeight', editable: true, colId: col.id,
          title: (col.code || 'C?') + ' · 높이 (Z)',
          label: 'H ' + fmtMm(hMm), value: hMm,
          p1: { x: cx + wMm * 0.5 + 180, y: cy, z: 0 },
          p2: { x: cx + wMm * 0.5 + 180, y: cy, z: hMm },
          e1: null, e2: null
        });
      }
      return segs;
    }

    // 4. Selected Beam
    const bm = beams.find((x) => x && x.id === selId && !isHidden(x.id));
    if (bm && bm.start && bm.end) {
      const mx = (Number(bm.start.x) + Number(bm.end.x)) * 0.5;
      const my = (Number(bm.start.y) + Number(bm.end.y)) * 0.5;
      const len = Math.round(Math.hypot(Number(bm.end.x) - Number(bm.start.x), Number(bm.end.y) - Number(bm.start.y)));
      const wMm = Math.round(Number(bm.widthMm) || 200);
      const dMm = Math.round(Number(bm.depthMm) || 300);
      const ceil = Math.round(Number(bm.ceilingMm) || 2400);
      const bot = Math.round(Number(bm.bottomMm) || (ceil - dMm));
      const zLine = isPlan ? ceil + 30 : ceil + 180;
      const segs = [
        {
          key: 'bmlen_' + bm.id, kind: 'total', editable: false,
          label: '길이 ' + fmtMm(len), value: len,
          p1: { x: Number(bm.start.x), y: Number(bm.start.y), z: zLine },
          p2: { x: Number(bm.end.x), y: Number(bm.end.y), z: zLine },
          e1: null, e2: null
        },
        {
          key: 'bmw_' + bm.id, kind: 'beamWidth', editable: true, beamId: bm.id,
          title: (bm.code || 'B?') + ' · 보 폭',
          label: '폭 ' + fmtMm(wMm), value: wMm,
          p1: { x: mx - 120, y: my - wMm * 0.5, z: zLine - 10 },
          p2: { x: mx - 120, y: my + wMm * 0.5, z: zLine - 10 },
          e1: null, e2: null
        }
      ];
      if (!isPlan) {
        segs.push({
          key: 'bmb_' + bm.id, kind: 'beamBottom', editable: true, beamId: bm.id,
          title: (bm.code || 'B?') + ' · 하단 높이 (Z)',
          label: '하단 Z ' + fmtMm(bot), value: bot,
          p1: { x: mx, y: my, z: 0 },
          p2: { x: mx, y: my, z: bot },
          e1: null, e2: null
        });
      }
      return segs;
    }

    return [];
  }

  global.HashinObjTempDims = { buildSegments };
})(window);
