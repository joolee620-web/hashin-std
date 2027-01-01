(function (global) {
  'use strict';

  const ENDPOINT_TOL = 20;

  function dist(a, b) {
    return Math.hypot((Number(a.x) || 0) - (Number(b.x) || 0), (Number(a.y) || 0) - (Number(b.y) || 0));
  }

  function wallVec(w) {
    const dx = Number(w.p2.x) - Number(w.p1.x);
    const dy = Number(w.p2.y) - Number(w.p1.y);
    const len = Math.hypot(dx, dy);
    return len < 1 ? null : { dx, dy, len, ux: dx / len, uy: dy / len };
  }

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

  function findFourWallLoops(walls) {
    const { nodes, validWalls } = buildVertexGraph(walls);
    const seen = new Set();
    const loops = [];

    for (let s = 0; s < nodes.length; s += 1) {
      const e0s = nodes[s].edges;
      for (let i = 0; i < e0s.length; i += 1) {
        const e0 = e0s[i];
        const v1 = e0.to;
        if (v1 === s) continue;
        const e1s = nodes[v1].edges;
        for (let j = 0; j < e1s.length; j += 1) {
          const e1 = e1s[j];
          const v2 = e1.to;
          if (e1.wi === e0.wi || v2 === s || v2 === v1) continue;
          const e2s = nodes[v2].edges;
          for (let k = 0; k < e2s.length; k += 1) {
            const e2 = e2s[k];
            const v3 = e2.to;
            if (e2.wi === e0.wi || e2.wi === e1.wi || v3 === s || v3 === v1 || v3 === v2) continue;
            const e3s = nodes[v3].edges;
            for (let m = 0; m < e3s.length; m += 1) {
              const e3 = e3s[m];
              if (e3.to !== s) continue;
              if (e3.wi === e0.wi || e3.wi === e1.wi || e3.wi === e2.wi) continue;
              const sig = [e0.wi, e1.wi, e2.wi, e3.wi].slice().sort((a, b) => a - b).join(',');
              if (seen.has(sig)) continue;
              seen.add(sig);
              loops.push({
                vIdx: [s, v1, v2, v3],
                wIdx: [e0.wi, e1.wi, e2.wi, e3.wi]
              });
            }
          }
        }
      }
    }

    return { nodes, validWalls, loops };
  }

  function orientLoop(nodes, vIdx, wIdx) {
    // Rotate so vertex 0 is the smallest (y, x) corner for stable anchoring
    let best = 0;
    for (let i = 1; i < 4; i += 1) {
      const p = nodes[vIdx[i]];
      const b = nodes[vIdx[best]];
      if (p.y < b.y - 1 || (Math.abs(p.y - b.y) <= 1 && p.x < b.x - 1)) best = i;
    }
    const ov = [];
    const ow = [];
    for (let i = 0; i < 4; i += 1) {
      ov.push(vIdx[(best + i) % 4]);
      ow.push(wIdx[(best + i) % 4]);
    }
    return { vIdx: ov, wIdx: ow };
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
      if (c + half > newLen + 1 || newLen < 200) {
        return false;
      }
    }
    const meps = (Array.isArray(doc.mep) ? doc.mep : []).filter((m) => m && m.hostWallId === wall.id);
    for (let i = 0; i < meps.length; i += 1) {
      const off = Number(meps[i].wallOffsetMm) || 0;
      if (off > newLen + 1) return false;
    }
    return true;
  }

  function analyzeRooms(doc, toleranceMm) {
    const tol = Number.isFinite(Number(toleranceMm)) && Number(toleranceMm) > 0 ? Number(toleranceMm) : 50;
    const walls = (doc && Array.isArray(doc.walls)) ? doc.walls : [];
    const { nodes, validWalls, loops } = findFourWallLoops(walls);

    const eligible = [];
    const skipped = [];
    let alreadySquare = 0;

    for (let li = 0; li < loops.length; li += 1) {
      const oriented = orientLoop(nodes, loops[li].vIdx, loops[li].wIdx);
      const pts = oriented.vIdx.map((idx) => ({ x: nodes[idx].x, y: nodes[idx].y }));
      const ws = oriented.wIdx.map((idx) => validWalls[idx].w);

      // Edge vectors along the cycle
      const ev = [0, 1, 2, 3].map((i) => {
        const a = pts[i];
        const b = pts[(i + 1) % 4];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const len = Math.hypot(dx, dy);
        return { dx, dy, len, ux: len > 0 ? dx / len : 0, uy: len > 0 ? dy / len : 0 };
      });
      if (ev.some((e) => e.len < 200)) continue;

      const dotOppW = Math.abs(ev[0].ux * ev[2].ux + ev[0].uy * ev[2].uy);
      const dotOppH = Math.abs(ev[1].ux * ev[3].ux + ev[1].uy * ev[3].uy);
      const dotAdj01 = Math.abs(ev[0].ux * ev[1].ux + ev[0].uy * ev[1].uy);
      const dotAdj12 = Math.abs(ev[1].ux * ev[2].ux + ev[1].uy * ev[2].uy);
      const dotAdj23 = Math.abs(ev[2].ux * ev[3].ux + ev[2].uy * ev[3].uy);
      const dotAdj30 = Math.abs(ev[3].ux * ev[0].ux + ev[3].uy * ev[0].uy);

      // Must be roughly rectangular (opposite parallel, adjacent perpendicular)
      if (dotOppW <= 0.85 || dotOppH <= 0.85) continue;
      if (dotAdj01 >= 0.25 || dotAdj12 >= 0.25 || dotAdj23 >= 0.25 || dotAdj30 >= 0.25) continue;

      const len0 = ev[0].len;
      const len1 = ev[1].len;
      const len2 = ev[2].len;
      const len3 = ev[3].len;
      const diffW = Math.abs(len0 - len2);
      const diffH = Math.abs(len1 - len3);
      const maxDiff = Math.max(diffW, diffH);

      if (maxDiff < 0.5 && dotAdj01 < 1e-3 && dotAdj12 < 1e-3 && dotAdj23 < 1e-3 && dotAdj30 < 1e-3) {
        alreadySquare += 1;
        continue;
      }

      const targetW = Math.round(Math.min(len0, len2));
      const targetH = Math.round(Math.min(len1, len3));
      const codes = ws.map((w) => w.code || 'W?');
      const wMax = Math.round(Math.max(len0, len2));
      const wMin = Math.round(Math.min(len0, len2));
      const hMax = Math.round(Math.max(len1, len3));
      const hMin = Math.round(Math.min(len1, len3));
      const primaryDiff = diffW >= diffH ? Math.round(diffW) : Math.round(diffH);
      const previewText = diffW >= diffH
        ? (wMax.toLocaleString('ko-KR') + '/' + wMin.toLocaleString('ko-KR') + ' → ' + wMin.toLocaleString('ko-KR') + ' · 오차 ' + primaryDiff.toLocaleString('ko-KR') + 'mm')
        : (hMax.toLocaleString('ko-KR') + '/' + hMin.toLocaleString('ko-KR') + ' → ' + hMin.toLocaleString('ko-KR') + ' · 오차 ' + primaryDiff.toLocaleString('ko-KR') + 'mm');

      if (maxDiff > tol) {
        skipped.push({
          wallCodes: codes,
          diffW: Math.round(diffW),
          diffH: Math.round(diffH),
          maxDiff: Math.round(maxDiff),
          reason: '기준 초과: 의도된 사선/단차',
          previewText
        });
        continue;
      }

      const boundsOk = checkHostedBounds(doc, ws[0], targetW) &&
        checkHostedBounds(doc, ws[2], targetW) &&
        checkHostedBounds(doc, ws[1], targetH) &&
        checkHostedBounds(doc, ws[3], targetH);

      if (!boundsOk) {
        skipped.push({
          wallCodes: codes,
          diffW: Math.round(diffW),
          diffH: Math.round(diffH),
          maxDiff: Math.round(maxDiff),
          reason: '개구부/설비 범위 초과',
          previewText
        });
        continue;
      }

      // Build clean 90° orthogonal corners anchored at pts[0] along ev[0] direction
      const ux = ev[0].ux;
      const uy = ev[0].uy;
      const nxRaw = -uy;
      const nyRaw = ux;
      const sideSign = ((pts[3].x - pts[0].x) * nxRaw + (pts[3].y - pts[0].y) * nyRaw) >= 0 ? 1 : -1;
      const nx = nxRaw * sideSign;
      const ny = nyRaw * sideSign;

      const c0 = { x: Math.round(pts[0].x), y: Math.round(pts[0].y) };
      const c1 = { x: Math.round(pts[0].x + ux * targetW), y: Math.round(pts[0].y + uy * targetW) };
      const c2 = { x: Math.round(pts[0].x + ux * targetW + nx * targetH), y: Math.round(pts[0].y + uy * targetW + ny * targetH) };
      const c3 = { x: Math.round(pts[0].x + nx * targetH), y: Math.round(pts[0].y + ny * targetH) };

      eligible.push({
        wallIds: ws.map((w) => w.id),
        wallCodes: codes,
        oldCorners: pts,
        newCorners: [c0, c1, c2, c3],
        wPair: [Math.round(len0), Math.round(len2)],
        hPair: [Math.round(len1), Math.round(len3)],
        targetW,
        targetH,
        diffW: Math.round(diffW),
        diffH: Math.round(diffH),
        maxDiff: Math.round(maxDiff),
        previewText
      });
    }

    return { eligible, skipped, alreadySquare, toleranceMm: tol };
  }

  function applySquare(doc, toleranceMm) {
    const analysis = analyzeRooms(doc, toleranceMm);
    if (!analysis.eligible.length) {
      return {
        ok: false,
        count: 0,
        skippedCount: analysis.skipped.length,
        message: '정렬할 비직각 방이 없어'
      };
    }

    const walls = Array.isArray(doc.walls) ? doc.walls : [];
    const movedVertices = [];

    for (let i = 0; i < analysis.eligible.length; i += 1) {
      const loop = analysis.eligible[i];
      for (let v = 0; v < 4; v += 1) {
        const oldPt = loop.oldCorners[v];
        const newPt = loop.newCorners[v];
        if (dist(oldPt, newPt) > 0.1) {
          movedVertices.push({ oldPt, newPt });
        }
      }
    }

    // Move every wall endpoint that sat on any moved corner (keeps attached external walls connected)
    for (let wi = 0; wi < walls.length; wi += 1) {
      const w = walls[wi];
      if (!w || !w.p1 || !w.p2) continue;
      for (let mv = 0; mv < movedVertices.length; mv += 1) {
        if (dist(w.p1, movedVertices[mv].oldPt) <= ENDPOINT_TOL) {
          w.p1.x = movedVertices[mv].newPt.x;
          w.p1.y = movedVertices[mv].newPt.y;
          break;
        }
      }
      for (let mv = 0; mv < movedVertices.length; mv += 1) {
        if (dist(w.p2, movedVertices[mv].oldPt) <= ENDPOINT_TOL) {
          w.p2.x = movedVertices[mv].newPt.x;
          w.p2.y = movedVertices[mv].newPt.y;
          break;
        }
      }
    }

    const count = analysis.eligible.length;
    return {
      ok: true,
      count,
      skippedCount: analysis.skipped.length,
      message: '방 ' + count + '개 정렬됨 (최소 치수 · 90°)'
    };
  }

  global.HashinRoomSquare = {
    analyzeRooms,
    applySquare
  };
})(window);
