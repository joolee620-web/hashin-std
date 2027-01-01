(function (global) {
  'use strict';

  function fmtMm(v) {
    return Math.round(Number(v) || 0).toLocaleString('ko-KR');
  }

  function worldAt(b, s, z, outOff) {
    const off = outOff || 0;
    return { x: b.x1 + b.ux * s + b.nx * off, y: b.y1 + b.uy * s + b.ny * off, z };
  }

  function computeWallDividers(wall, b, walls, insets) {
    const list = Array.isArray(walls) ? walls : [];
    const raw = [];
    const lo = (insets ? insets.clearStart : 0) + 20;
    const hi = (insets ? insets.clearEnd : b.len) - 20;

    for (let i = 0; i < list.length; i += 1) {
      const o = list[i];
      if (!o || o.id === wall.id || !o.p1 || !o.p2) continue;
      const x1 = Number(o.p1.x), y1 = Number(o.p1.y);
      const x2 = Number(o.p2.x), y2 = Number(o.p2.y);
      const ox = x2 - x1, oy = y2 - y1;
      const olen = Math.hypot(ox, oy);
      if (olen < 10) continue;

      const dot = Math.abs(b.ux * (ox / olen) + b.uy * (oy / olen));
      if (dot > 0.85) continue;

      const oThick = Math.max(10, Number(o.thicknessMm) || 120);
      const tol = Math.max(b.thickness, oThick) * 0.5 + 60;
      let hitT = null;

      // 1. Check segment-segment intersection against host wall centerline
      const denom = b.ux * oy - b.uy * ox;
      if (Math.abs(denom) > 1e-4) {
        const sHost = ((x1 - b.x1) * oy - (y1 - b.y1) * ox) / denom;
        const uOther = ((x1 - b.x1) * b.uy - (y1 - b.y1) * b.ux) / denom;
        if (sHost > lo && sHost < hi && uOther >= -0.05 && uOther <= 1.05) {
          hitT = sHost;
        }
      }

      // 2. Fallback: check either endpoint of o close to host wall centerline
      if (hitT === null) {
        const pts = [[x1, y1], [x2, y2]];
        for (let pi = 0; pi < pts.length; pi += 1) {
          const px = pts[pi][0] - b.x1;
          const py = pts[pi][1] - b.y1;
          const tProj = px * b.ux + py * b.uy;
          const perp = Math.abs(px * b.nx + py * b.ny);
          if (perp <= tol && tProj > lo && tProj < hi) {
            hitT = tProj;
            break;
          }
        }
      }

      if (hitT !== null) {
        const sinT = Math.max(0.25, Math.sqrt(Math.max(0, 1 - dot * dot)));
        const halfProj = (oThick * 0.5) / sinT;
        raw.push({
          t: Math.round(hitT),
          leftFace: Math.max(insets.clearStart, Math.round(hitT - halfProj)),
          rightFace: Math.min(insets.clearEnd, Math.round(hitT + halfProj)),
          wallId: o.id,
          code: o.code || 'W?',
          thickness: oThick
        });
      }
    }

    raw.sort((a, c) => a.t - c.t);
    const dedup = [];
    for (let i = 0; i < raw.length; i += 1) {
      if (dedup.length === 0 || Math.abs(raw[i].t - dedup[dedup.length - 1].t) >= 20) {
        dedup.push(raw[i]);
      } else if (raw[i].thickness > dedup[dedup.length - 1].thickness) {
        dedup[dedup.length - 1] = raw[i];
      }
    }
    return dedup;
  }

  function buildDividedChain(wall, b, ops, dividers, insets, meta, ctx) {
    const segs = [];
    const wCode = wall.code || 'W?';
    const hasInset = insets.leftInset > 0 || insets.rightInset > 0;
    const isPlan = ctx.isPlan;
    const outChain = ctx.outChain;
    const zChain = ctx.zChain;
    const extUp = ctx.extUp;
    const extDn = ctx.extDn;

    const chainExt = (s) => isPlan
      ? worldAt(b, s, b.height, -(b.thickness * 0.5))
      : worldAt(b, s, zChain - extDn, outChain);
    const chainExtTop = (s) => isPlan
      ? null
      : worldAt(b, s, zChain + extUp, outChain);

    const pushSeg = (props, s1, s2) => {
      segs.push(Object.assign({}, props, {
        wallId: wall.id,
        wallCode: wCode,
        p1: worldAt(b, s1, zChain, outChain),
        p2: worldAt(b, s2, zChain, outChain),
        e1: chainExt(s1),
        e2: chainExt(s2),
        et1: chainExtTop(s1),
        et2: chainExtTop(s2)
      }, meta));
    };

    const features = [];
    for (let i = 0; i < ops.length; i += 1) {
      features.push({ type: 'op', start: ops[i].start, end: ops[i].end, op: ops[i] });
    }
    for (let i = 0; i < dividers.length; i += 1) {
      features.push({ type: 'div', start: dividers[i].leftFace, end: dividers[i].rightFace, div: dividers[i] });
    }
    features.sort((a, c) => (a.start - c.start) || (a.type === 'div' ? -1 : 1));

    let cur = insets.clearStart;
    let curRef = { type: 'start', pos: insets.clearStart };

    for (let i = 0; i < features.length; i += 1) {
      const f = features[i];
      if (f.type === 'op') {
        const op = f.op;
        const gap = Math.max(0, Math.round(op.start - cur));
        if (curRef.type === 'start') {
          pushSeg({
            key: 'left_' + op.id, kind: 'left', editable: true,
            openingId: op.id, openingCode: op.code,
            boundPos: cur,
            title: wCode + ' · 좌여유 (' + op.code + (hasInset ? ', 내경' : '') + ')',
            label: fmtMm(gap), value: gap
          }, cur, op.start);
        } else if (curRef.type === 'op') {
          pushSeg({
            key: 'gap_' + curRef.op.id + '_' + op.id, kind: 'gap', editable: true,
            prevOpeningId: curRef.op.id, openingId: op.id, openingCode: op.code,
            title: wCode + ' · 사이간격 (' + curRef.op.code + '→' + op.code + ')',
            label: fmtMm(gap), value: gap
          }, cur, op.start);
        } else if (curRef.type === 'div' && op.start > cur) {
          pushSeg({
            key: 'divop_' + curRef.div.wallId + '_' + op.id, kind: 'divToOp', editable: true,
            dividerPos: cur, dividerCode: curRef.div.code,
            openingId: op.id, openingCode: op.code,
            title: wCode + ' · ' + curRef.div.code + '→' + op.code,
            label: fmtMm(gap), value: gap
          }, cur, op.start);
        }
        pushSeg({
          key: 'width_' + op.id, kind: 'width', editable: true,
          openingId: op.id, openingCode: op.code,
          title: wCode + ' · ' + op.code + ' 폭',
          label: fmtMm(op.width), value: Math.round(op.width)
        }, op.start, op.end);
        cur = op.end;
        curRef = { type: 'op', pos: op.end, op };
      } else {
        const d = f.div;
        if (d.leftFace > cur) {
          const span = Math.round(d.leftFace - cur);
          if (curRef.type === 'op') {
            pushSeg({
              key: 'opdiv_' + curRef.op.id + '_' + d.wallId, kind: 'opToDiv', editable: true,
              dividerPos: d.leftFace, dividerCode: d.code,
              openingId: curRef.op.id, openingCode: curRef.op.code,
              title: wCode + ' · ' + curRef.op.code + '→' + d.code,
              label: fmtMm(span), value: span
            }, cur, d.leftFace);
          } else {
            pushSeg({
              key: 'span_' + cur + '_' + d.wallId, kind: 'span', editable: false,
              label: fmtMm(span), value: span
            }, cur, d.leftFace);
          }
        }
        cur = Math.max(cur, d.rightFace);
        curRef = { type: 'div', pos: cur, div: d };
      }
    }

    if (insets.clearEnd > cur) {
      const rem = Math.round(insets.clearEnd - cur);
      if (curRef.type === 'op') {
        pushSeg({
          key: 'right_' + curRef.op.id, kind: 'right', editable: true,
          openingId: curRef.op.id, openingCode: curRef.op.code,
          boundPos: insets.clearEnd,
          title: wCode + ' · 우여유 (' + curRef.op.code + (hasInset ? ', 내경' : '') + ')',
          label: fmtMm(rem), value: rem
        }, cur, insets.clearEnd);
      } else if (curRef.type === 'div') {
        pushSeg({
          key: 'span_end_' + curRef.div.wallId, kind: 'span', editable: false,
          label: fmtMm(rem), value: rem
        }, cur, insets.clearEnd);
      }
    }

    return segs;
  }

  global.HashinWallDividers = { computeWallDividers, buildDividedChain };
})(window);
