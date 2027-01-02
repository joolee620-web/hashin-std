(function (global) {
  'use strict';

  const ENDPOINT_TOL = 20;

  function dist(a, b) {
    return Math.hypot((Number(a.x) || 0) - (Number(b.x) || 0), (Number(a.y) || 0) - (Number(b.y) || 0));
  }

  function wallVec(w) {
    if (!w || !w.p1 || !w.p2) return null;
    const dx = Number(w.p2.x) - Number(w.p1.x);
    const dy = Number(w.p2.y) - Number(w.p1.y);
    const len = Math.hypot(dx, dy);
    return len < 1 ? null : { dx, dy, len, ux: dx / len, uy: dy / len };
  }

  function checkHostedBounds(doc, wall, newLen) {
    const ops = (Array.isArray(doc.openings) ? doc.openings : []).filter((o) => o && o.wallId === wall.id);
    const oldVec = wallVec(wall);
    const oldLen = oldVec ? oldVec.len : newLen;
    for (let i = 0; i < ops.length; i += 1) {
      const o = ops[i];
      const rawW = Number(o.widthMm);
      const oW = Number.isFinite(rawW) && rawW > 0 ? rawW : 900;
      const half = oW * 0.5;
      const rawC = Number(o.offsetMm) || (oldLen * 0.5);
      const c = Math.max(half, Math.min(oldLen - half, rawC));
      if (c + half > newLen + 1 || newLen < 200) return false;
    }
    const meps = (Array.isArray(doc.mep) ? doc.mep : []).filter((m) => m && m.hostWallId === wall.id);
    for (let i = 0; i < meps.length; i += 1) {
      const off = Number(meps[i].wallOffsetMm) || 0;
      if (off > newLen + 1) return false;
    }
    return true;
  }

  function findBridgeWall(walls, refId, targetId, ptA, ptB) {
    for (let i = 0; i < walls.length; i += 1) {
      const w = walls[i];
      if (!w || w.id === refId || w.id === targetId || !w.p1 || !w.p2) continue;
      if ((dist(w.p1, ptA) <= ENDPOINT_TOL && dist(w.p2, ptB) <= ENDPOINT_TOL) ||
          (dist(w.p2, ptA) <= ENDPOINT_TOL && dist(w.p1, ptB) <= ENDPOINT_TOL)) {
        return w;
      }
    }
    return null;
  }

  function previewTwoWallAlign(doc, refWallId, targetWallId, anchorEndOverride) {
    const walls = (doc && Array.isArray(doc.walls)) ? doc.walls : [];
    const ref = walls.find((w) => w && w.id === refWallId);
    const tgt = walls.find((w) => w && w.id === targetWallId);
    if (!ref || !tgt || ref.id === tgt.id) {
      return { ok: false, error: '서로 다른 벽 2개를 선택해줘' };
    }
    const rVec = wallVec(ref);
    const tVec = wallVec(tgt);
    if (!rVec || !tVec) return { ok: false, error: '벽체 길이가 너무 짧아' };

    const dot = rVec.ux * tVec.ux + rVec.uy * tVec.uy;
    if (Math.abs(dot) <= 0.70) {
      return { ok: false, error: '마주보는 벽 2개를 선택해줘' };
    }

    // Align logical endpoints: refP1<->tgtP1Pair, refP2<->tgtP2Pair
    const sameDir = dot >= 0;
    const tgtAtRefP1 = sameDir ? 'p1' : 'p2';
    const tgtAtRefP2 = sameDir ? 'p2' : 'p1';

    const bridge1 = findBridgeWall(walls, ref.id, tgt.id, ref.p1, tgt[tgtAtRefP1]);
    const bridge2 = findBridgeWall(walls, ref.id, tgt.id, ref.p2, tgt[tgtAtRefP2]);

    let anchorEnd;
    let bridgeWall = null;
    if (anchorEndOverride === 'p1' || anchorEndOverride === 'p2') {
      anchorEnd = anchorEndOverride;
      bridgeWall = anchorEnd === tgtAtRefP1 ? bridge1 : bridge2;
    } else if (bridge1 && !bridge2) {
      anchorEnd = tgtAtRefP1;
      bridgeWall = bridge1;
    } else if (bridge2 && !bridge1) {
      anchorEnd = tgtAtRefP2;
      bridgeWall = bridge2;
    } else if (bridge1 && bridge2) {
      const m1y = (Number(ref.p1.y) + Number(tgt[tgtAtRefP1].y)) * 0.5;
      const m2y = (Number(ref.p2.y) + Number(tgt[tgtAtRefP2].y)) * 0.5;
      const m1x = (Number(ref.p1.x) + Number(tgt[tgtAtRefP1].x)) * 0.5;
      const m2x = (Number(ref.p2.x) + Number(tgt[tgtAtRefP2].x)) * 0.5;
      const pick1 = m1y > m2y + 1 || (Math.abs(m1y - m2y) <= 1 && m1x <= m2x);
      anchorEnd = pick1 ? tgtAtRefP1 : tgtAtRefP2;
      bridgeWall = pick1 ? bridge1 : bridge2;
    } else {
      anchorEnd = tgtAtRefP1;
      bridgeWall = bridge1 || null;
    }

    const movingEnd = anchorEnd === 'p1' ? 'p2' : 'p1';
    const refAnchorEnd = anchorEnd === tgtAtRefP1 ? 'p1' : 'p2';
    const refMovingEnd = refAnchorEnd === 'p1' ? 'p2' : 'p1';

    const rAx = Number(ref[refAnchorEnd].x);
    const rAy = Number(ref[refAnchorEnd].y);
    const rMx = Number(ref[refMovingEnd].x);
    const rMy = Number(ref[refMovingEnd].y);
    const rDx = rMx - rAx;
    const rDy = rMy - rAy;
    const refLen = Math.hypot(rDx, rDy);
    const ux = rDx / refLen;
    const uy = rDy / refLen;

    const anchorPt = { x: Number(tgt[anchorEnd].x), y: Number(tgt[anchorEnd].y) };
    const oldMovingPt = { x: Number(tgt[movingEnd].x), y: Number(tgt[movingEnd].y) };
    const newMovingPt = {
      x: Math.round(anchorPt.x + ux * refLen),
      y: Math.round(anchorPt.y + uy * refLen)
    };

    const newLen = Math.round(refLen);
    const oldLen = Math.round(tVec.len);
    const delta = newLen - oldLen;

    if (!checkHostedBounds(doc, tgt, newLen)) {
      return {
        ok: false,
        error: '개구부/설비 범위 초과',
        refCode: ref.code || 'W?',
        targetCode: tgt.code || 'W?',
        oldLen,
        newLen,
        delta,
        anchorEnd,
        movingEnd
      };
    }

    const anchorLabel = bridgeWall
      ? ((bridgeWall.code || '연결벽') + ' 쪽 고정')
      : (anchorEnd === 'p1' ? '시작점(p1) 고정' : '끝점(p2) 고정');

    return {
      ok: true,
      refId: ref.id,
      targetId: tgt.id,
      refCode: ref.code || 'W?',
      targetCode: tgt.code || 'W?',
      refLen: newLen,
      oldLen,
      newLen,
      delta,
      anchorEnd,
      movingEnd,
      anchorPt,
      oldMovingPt,
      newMovingPt,
      anchorLabel,
      bridgeCode: bridgeWall ? (bridgeWall.code || '') : null
    };
  }

  function applyTwoWallAlign(doc, refWallId, targetWallId, anchorEndOverride) {
    const prev = previewTwoWallAlign(doc, refWallId, targetWallId, anchorEndOverride);
    if (!prev.ok) return prev;

    const walls = Array.isArray(doc.walls) ? doc.walls : [];
    const oldM = prev.oldMovingPt;
    const newM = prev.newMovingPt;
    let movedCount = 0;

    for (let i = 0; i < walls.length; i += 1) {
      const w = walls[i];
      if (!w || !w.p1 || !w.p2) continue;
      if (w.id === prev.targetId) {
        w[prev.movingEnd].x = newM.x;
        w[prev.movingEnd].y = newM.y;
        movedCount += 1;
        continue;
      }
      if (dist(w.p1, oldM) <= ENDPOINT_TOL) {
        w.p1.x = newM.x;
        w.p1.y = newM.y;
        movedCount += 1;
      } else if (dist(w.p2, oldM) <= ENDPOINT_TOL) {
        w.p2.x = newM.x;
        w.p2.y = newM.y;
        movedCount += 1;
      }
    }

    const sign = prev.delta > 0 ? '+' : '';
    return {
      ok: true,
      refCode: prev.refCode,
      targetCode: prev.targetCode,
      oldLen: prev.oldLen,
      newLen: prev.newLen,
      delta: prev.delta,
      movedCount,
      message: prev.targetCode + ' 정렬됨 (' + prev.newLen.toLocaleString('ko-KR') + 'mm · ' + sign + prev.delta + ')'
    };
  }

  // Legacy auto-loop helpers kept minimal & isolated
  function buildVertexGraph(walls) {
    const nodes = [];
    function getNode(pt) {
      for (let i = 0; i < nodes.length; i += 1) {
        if (dist(nodes[i], pt) <= ENDPOINT_TOL) return i;
      }
      nodes.push({ x: Number(pt.x), y: Number(pt.y), edges: [] });
      return nodes.length - 1;
    }
    const validWalls = [];
    for (let i = 0; i < walls.length; i += 1) {
      const w = walls[i];
      if (!w || !w.p1 || !w.p2 || !wallVec(w)) continue;
      const a = getNode(w.p1);
      const b = getNode(w.p2);
      if (a === b) continue;
      const wi = validWalls.length;
      validWalls.push({ w, a, b });
      nodes[a].edges.push({ to: b, wi });
      nodes[b].edges.push({ to: a, wi });
    }
    return { nodes, validWalls };
  }

  function analyzeRooms(doc, toleranceMm) {
    const tol = Number.isFinite(Number(toleranceMm)) && Number(toleranceMm) > 0 ? Number(toleranceMm) : 50;
    const walls = (doc && Array.isArray(doc.walls)) ? doc.walls : [];
    const { nodes, validWalls } = buildVertexGraph(walls);
    const seen = new Set();
    const eligible = [];
    const skipped = [];
    let alreadySquare = 0;

    for (let s = 0; s < nodes.length; s += 1) {
      for (const e0 of nodes[s].edges) {
        const v1 = e0.to;
        if (v1 === s) continue;
        for (const e1 of nodes[v1].edges) {
          const v2 = e1.to;
          if (e1.wi === e0.wi || v2 === s || v2 === v1) continue;
          for (const e2 of nodes[v2].edges) {
            const v3 = e2.to;
            if (e2.wi === e0.wi || e2.wi === e1.wi || v3 === s || v3 === v1 || v3 === v2) continue;
            for (const e3 of nodes[v3].edges) {
              if (e3.to !== s || e3.wi === e0.wi || e3.wi === e1.wi || e3.wi === e2.wi) continue;
              const sig = [e0.wi, e1.wi, e2.wi, e3.wi].slice().sort((a, b) => a - b).join(',');
              if (seen.has(sig)) continue;
              seen.add(sig);

              let vIdx = [s, v1, v2, v3];
              let wIdx = [e0.wi, e1.wi, e2.wi, e3.wi];
              let best = 0;
              for (let i = 1; i < 4; i += 1) {
                const p = nodes[vIdx[i]];
                const b = nodes[vIdx[best]];
                if (p.y < b.y - 1 || (Math.abs(p.y - b.y) <= 1 && p.x < b.x - 1)) best = i;
              }
              vIdx = [0, 1, 2, 3].map((i) => vIdx[(best + i) % 4]);
              wIdx = [0, 1, 2, 3].map((i) => wIdx[(best + i) % 4]);
              const pts = vIdx.map((idx) => ({ x: nodes[idx].x, y: nodes[idx].y }));
              const ws = wIdx.map((idx) => validWalls[idx].w);
              const ev = [0, 1, 2, 3].map((i) => {
                const dx = pts[(i + 1) % 4].x - pts[i].x;
                const dy = pts[(i + 1) % 4].y - pts[i].y;
                const len = Math.hypot(dx, dy);
                return { len, ux: len > 0 ? dx / len : 0, uy: len > 0 ? dy / len : 0 };
              });
              if (ev.some((e) => e.len < 200)) continue;
              if (Math.abs(ev[0].ux * ev[2].ux + ev[0].uy * ev[2].uy) <= 0.85 ||
                  Math.abs(ev[1].ux * ev[3].ux + ev[1].uy * ev[3].uy) <= 0.85) continue;
              const adj = [
                Math.abs(ev[0].ux * ev[1].ux + ev[0].uy * ev[1].uy),
                Math.abs(ev[1].ux * ev[2].ux + ev[1].uy * ev[2].uy),
                Math.abs(ev[2].ux * ev[3].ux + ev[2].uy * ev[3].uy),
                Math.abs(ev[3].ux * ev[0].ux + ev[3].uy * ev[0].uy)
              ];
              if (adj.some((d) => d >= 0.25)) continue;
              const diffW = Math.abs(ev[0].len - ev[2].len);
              const diffH = Math.abs(ev[1].len - ev[3].len);
              const maxDiff = Math.max(diffW, diffH);
              if (maxDiff < 0.5 && adj.every((d) => d < 1e-3)) { alreadySquare += 1; continue; }
              const targetW = Math.round(Math.min(ev[0].len, ev[2].len));
              const targetH = Math.round(Math.min(ev[1].len, ev[3].len));
              if (maxDiff > tol) { skipped.push({ reason: '기준 초과', maxDiff: Math.round(maxDiff) }); continue; }
              if (!checkHostedBounds(doc, ws[0], targetW) || !checkHostedBounds(doc, ws[2], targetW) ||
                  !checkHostedBounds(doc, ws[1], targetH) || !checkHostedBounds(doc, ws[3], targetH)) {
                skipped.push({ reason: '개구부/설비 범위 초과', maxDiff: Math.round(maxDiff) });
                continue;
              }
              const ux = ev[0].ux, uy = ev[0].uy;
              const sign = ((pts[3].x - pts[0].x) * (-uy) + (pts[3].y - pts[0].y) * ux) >= 0 ? 1 : -1;
              const nx = -uy * sign, ny = ux * sign;
              eligible.push({
                oldCorners: pts,
                newCorners: [
                  { x: Math.round(pts[0].x), y: Math.round(pts[0].y) },
                  { x: Math.round(pts[0].x + ux * targetW), y: Math.round(pts[0].y + uy * targetW) },
                  { x: Math.round(pts[0].x + ux * targetW + nx * targetH), y: Math.round(pts[0].y + uy * targetW + ny * targetH) },
                  { x: Math.round(pts[0].x + nx * targetH), y: Math.round(pts[0].y + ny * targetH) }
                ]
              });
            }
          }
        }
      }
    }
    return { eligible, skipped, alreadySquare, toleranceMm: tol };
  }

  function applySquare(doc, toleranceMm) {
    const analysis = analyzeRooms(doc, toleranceMm);
    if (!analysis.eligible.length) return { ok: false, count: 0, message: '정렬할 비직각 방이 없어' };
    const walls = Array.isArray(doc.walls) ? doc.walls : [];
    const moved = [];
    analysis.eligible.forEach((loop) => {
      for (let v = 0; v < 4; v += 1) {
        if (dist(loop.oldCorners[v], loop.newCorners[v]) > 0.1) moved.push({ o: loop.oldCorners[v], n: loop.newCorners[v] });
      }
    });
    walls.forEach((w) => {
      if (!w || !w.p1 || !w.p2) return;
      for (const mv of moved) { if (dist(w.p1, mv.o) <= ENDPOINT_TOL) { w.p1.x = mv.n.x; w.p1.y = mv.n.y; break; } }
      for (const mv of moved) { if (dist(w.p2, mv.o) <= ENDPOINT_TOL) { w.p2.x = mv.n.x; w.p2.y = mv.n.y; break; } }
    });
    return { ok: true, count: analysis.eligible.length, message: '방 ' + analysis.eligible.length + '개 정렬됨 (최소 치수 · 90°)' };
  }

  global.HashinRoomSquare = {
    previewTwoWallAlign,
    applyTwoWallAlign,
    analyzeRooms,
    applySquare
  };
})(window);
