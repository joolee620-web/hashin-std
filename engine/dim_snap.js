(function (global) {
  'use strict';

  const TOUCH_RADIUS_PX = 26;
  const MOUSE_RADIUS_PX = 18;
  const HYSTERESIS_PX = 6;
  const ORTHO_DEG = 10;

  function lineIntersect2D(p1, d1, p2, d2) {
    const cross = d1.x * d2.y - d1.y * d2.x;
    if (Math.abs(cross) < 0.08) return null;
    const dx = p2.x - p1.x;
    const dy = p2.y - p1.y;
    const t = (dx * d2.y - dy * d2.x) / cross;
    return { x: p1.x + d1.x * t, y: p1.y + d1.y * t };
  }

  function wallInfo(w) {
    const p1 = w.p1 || { x: 0, y: 0 };
    const p2 = w.p2 || { x: 0, y: 0 };
    const x1 = Number(p1.x) || 0, y1 = Number(p1.y) || 0;
    const x2 = Number(p2.x) || 0, y2 = Number(p2.y) || 0;
    const dx = x2 - x1, dy = y2 - y1;
    const len = Math.max(1, Math.hypot(dx, dy));
    const ux = dx / len, uy = dy / len;
    const nx = -uy, ny = ux;
    const ht = Math.max(60, Number(w.thicknessMm) || 120) * 0.5;
    const h = Math.max(300, Number(w.heightMm) || 2400);
    return { id: w.id, x1, y1, x2, y2, ux, uy, nx, ny, ht, h, len };
  }

  function computeMiterCorners(walls) {
    const infos = walls.map(wallInfo);
    const joinedEnds = new Set();
    const miterPts = [];
    const seen = new Set();

    function addMiter(pt) {
      if (!pt) return;
      const rx = Math.round(pt.x), ry = Math.round(pt.y);
      const k = rx + ':' + ry;
      if (seen.has(k)) return;
      seen.add(k);
      miterPts.push({ x: rx, y: ry, z: 0, kind: 'corner', label: '코너', tier: 1 });
    }

    for (let i = 0; i < infos.length; i += 1) {
      for (let j = i + 1; j < infos.length; j += 1) {
        const a = infos[i], b = infos[j];
        const pairs = [
          { ea: 1, eb: 1, pa: { x: a.x1, y: a.y1 }, pb: { x: b.x1, y: b.y1 }, da: { x: a.ux, y: a.uy }, db: { x: b.ux, y: b.uy } },
          { ea: 1, eb: 2, pa: { x: a.x1, y: a.y1 }, pb: { x: b.x2, y: b.y2 }, da: { x: a.ux, y: a.uy }, db: { x: -b.ux, y: -b.uy } },
          { ea: 2, eb: 1, pa: { x: a.x2, y: a.y2 }, pb: { x: b.x1, y: b.y1 }, da: { x: -a.ux, y: -a.uy }, db: { x: b.ux, y: b.uy } },
          { ea: 2, eb: 2, pa: { x: a.x2, y: a.y2 }, pb: { x: b.x2, y: b.y2 }, da: { x: -a.ux, y: -a.uy }, db: { x: -b.ux, y: -b.uy } }
        ];
        for (let k = 0; k < pairs.length; k += 1) {
          const pr = pairs[k];
          if (Math.hypot(pr.pa.x - pr.pb.x, pr.pa.y - pr.pb.y) > 4) continue;
          joinedEnds.add(a.id + ':' + pr.ea);
          joinedEnds.add(b.id + ':' + pr.eb);
          const na = { x: -pr.da.y, y: pr.da.x };
          const nb = { x: pr.db.y, y: -pr.db.x };
          const maxReach = Math.max(a.ht, b.ht) * 4;
          const m1 = lineIntersect2D(
            { x: pr.pa.x + na.x * a.ht, y: pr.pa.y + na.y * a.ht }, pr.da,
            { x: pr.pb.x + nb.x * b.ht, y: pr.pb.y + nb.y * b.ht }, pr.db
          );
          const m2 = lineIntersect2D(
            { x: pr.pa.x - na.x * a.ht, y: pr.pa.y - na.y * a.ht }, pr.da,
            { x: pr.pb.x - nb.x * b.ht, y: pr.pb.y - nb.y * b.ht }, pr.db
          );
          if (m1 && Math.hypot(m1.x - pr.pa.x, m1.y - pr.pa.y) <= maxReach) addMiter(m1);
          if (m2 && Math.hypot(m2.x - pr.pa.x, m2.y - pr.pa.y) <= maxReach) addMiter(m2);
        }
      }
    }
    return { infos, joinedEnds, miterPts };
  }

  function makeKey(p) {
    return p.kind + ':' + Math.round(p.x) + ':' + Math.round(p.y) + ':' + Math.round(p.z || 0);
  }

  function collectSnapPoints(doc, snapMode) {
    const mode = snapMode || 'all';
    const walls = Array.isArray(doc && doc.walls) ? doc.walls : [];
    const { infos, joinedEnds, miterPts } = computeMiterCorners(walls);
    const pts = [];
    const seen = new Set();

    function push(p) {
      const k = makeKey(p);
      if (seen.has(k)) return;
      seen.add(k);
      pts.push(p);
    }

    const allowCenter = mode === 'all' || mode === 'center';
    const allowOuter = mode === 'all' || mode === 'outer';

    if (allowOuter) {
      for (let i = 0; i < miterPts.length; i += 1) push(miterPts[i]);
    }

    for (let i = 0; i < infos.length; i += 1) {
      const w = infos[i];
      if (allowCenter) {
        push({ x: w.x1, y: w.y1, z: 0, kind: 'endpoint', label: '끝점', tier: 1 });
        push({ x: w.x2, y: w.y2, z: 0, kind: 'endpoint', label: '끝점', tier: 1 });
        push({ x: w.x1, y: w.y1, z: w.h, kind: 'endpoint', label: '끝점', tier: 1 });
        push({ x: w.x2, y: w.y2, z: w.h, kind: 'endpoint', label: '끝점', tier: 1 });
        push({ x: (w.x1 + w.x2) * 0.5, y: (w.y1 + w.y2) * 0.5, z: 0, kind: 'mid', label: '중간', tier: 3 });
      }
      if (allowOuter) {
        if (!joinedEnds.has(w.id + ':1')) {
          push({ x: w.x1 + w.nx * w.ht, y: w.y1 + w.ny * w.ht, z: 0, kind: 'corner', label: '코너', tier: 2 });
          push({ x: w.x1 - w.nx * w.ht, y: w.y1 - w.ny * w.ht, z: 0, kind: 'corner', label: '코너', tier: 2 });
        }
        if (!joinedEnds.has(w.id + ':2')) {
          push({ x: w.x2 + w.nx * w.ht, y: w.y2 + w.ny * w.ht, z: 0, kind: 'corner', label: '코너', tier: 2 });
          push({ x: w.x2 - w.nx * w.ht, y: w.y2 - w.ny * w.ht, z: 0, kind: 'corner', label: '코너', tier: 2 });
        }
      }
    }

    ((doc && doc.columns) || []).forEach((c) => {
      const cx = Number(c.x) || 0, cy = Number(c.y) || 0;
      const hw = (Number(c.widthMm) || 400) * 0.5, hd = (Number(c.depthMm) || 400) * 0.5;
      const a = ((Number(c.rotationDeg) || 0) * Math.PI) / 180;
      const ca = Math.cos(a), sa = Math.sin(a);
      if (allowCenter) {
        push({ x: cx, y: cy, z: 0, kind: 'center', label: '기둥', tier: 3 });
      }
      if (allowOuter) {
        [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]].forEach(([lx, ly]) => {
          push({ x: cx + lx * ca - ly * sa, y: cy + lx * sa + ly * ca, z: 0, kind: 'corner', label: '기둥', tier: 1 });
        });
      }
    });

    ((doc && doc.openings) || []).forEach((o) => {
      const w = walls.find((x) => x.id === o.wallId);
      if (!w || !global.HashinOpeningView) return;
      const b = global.HashinOpeningView.getWallBasis(w);
      const ow = Number(o.widthMm) || 900, off = Number(o.offsetMm) || 0;
      const z0 = Math.max(0, Number(o.sillMm) || 0), z1 = z0 + (Number(o.heightMm) || 2100);
      [off - ow * 0.5, off + ow * 0.5].forEach((sOff) => {
        push({ x: b.p1.x + b.ux * sOff, y: b.p1.y + b.uy * sOff, z: z0, kind: 'jamb', label: '문틀', tier: 1 });
        push({ x: b.p1.x + b.ux * sOff, y: b.p1.y + b.uy * sOff, z: z1, kind: 'jamb', label: '문틀', tier: 1 });
      });
    });

    if (allowCenter) {
      ((doc && doc.beams) || []).forEach((b) => {
        const s = b.start || { x: 0, y: 0 }, e = b.end || { x: 0, y: 0 };
        const z = Number(b.ceilingMm) || 2400;
        push({ x: Number(s.x) || 0, y: Number(s.y) || 0, z, kind: 'endpoint', label: '보', tier: 4 });
        push({ x: Number(e.x) || 0, y: Number(e.y) || 0, z, kind: 'endpoint', label: '보', tier: 4 });
      });
    }

    return { pts, infos };
  }

  function tierPenaltyPx(p) {
    if (p.tier === 1) return p.kind === 'endpoint' ? -0.5 : 0;
    if (p.tier === 2) return 9;
    if (p.tier === 3) return 12;
    return 15;
  }

  function applyOrthoLock(startPt, rawPt, wallInfos) {
    const dx = rawPt.x - startPt.x;
    const dy = rawPt.y - startPt.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 20) return null;
    const ux = dx / dist, uy = dy / dist;
    const minCos = Math.cos((ORTHO_DEG * Math.PI) / 180);

    const axes = [
      { ux: 1, uy: 0, label: '수평' },
      { ux: 0, uy: 1, label: '수직' }
    ];
    for (let i = 0; i < wallInfos.length; i += 1) {
      const wi = wallInfos[i];
      if (Math.abs(wi.ux) < 0.995 && Math.abs(wi.uy) < 0.995) {
        axes.push({ ux: wi.ux, uy: wi.uy, label: '평행' });
      }
    }

    let best = null;
    let bestAbsDot = minCos;
    for (let i = 0; i < axes.length; i += 1) {
      const ax = axes[i];
      const dot = ux * ax.ux + uy * ax.uy;
      const ad = Math.abs(dot);
      if (ad > bestAbsDot) {
        bestAbsDot = ad;
        const proj = dx * ax.ux + dy * ax.uy;
        best = {
          x: Math.round(startPt.x + ax.ux * proj),
          y: Math.round(startPt.y + ax.uy * proj),
          z: Math.round(startPt.z || 0),
          snapped: true,
          ortho: true,
          kind: 'ortho',
          tier: 5,
          snapLabel: ax.label,
          orthoLabel: ax.label,
          orthoAxis: { ux: ax.ux, uy: ax.uy }
        };
      }
    }
    return best;
  }

  function resolveSnap(opts) {
    const { doc, clientX, clientY, isTouch, project, raycastFloor, startPt, snapMode, lockedKey } = opts;
    const { pts, infos } = collectSnapPoints(doc, snapMode);
    const radiusPx = isTouch ? TOUCH_RADIUS_PX : MOUSE_RADIUS_PX;

    let best = null;
    let bestScore = Infinity;
    let bestDist = Infinity;
    let bestKey = null;

    for (let i = 0; i < pts.length; i += 1) {
      const p = pts[i];
      const sc = project(p);
      if (sc.z < -1 || sc.z > 1) continue;
      const d = Math.hypot(clientX - sc.x, clientY - sc.y);
      const k = makeKey(p);
      const limit = k === lockedKey ? radiusPx + HYSTERESIS_PX : radiusPx;
      if (d > limit) continue;
      const score = d + tierPenaltyPx(p) - (k === lockedKey ? HYSTERESIS_PX * 0.6 : 0);
      if (score < bestScore) {
        bestScore = score;
        bestDist = d;
        bestKey = k;
        best = {
          x: Math.round(p.x),
          y: Math.round(p.y),
          z: Math.round(p.z || 0),
          snapped: true,
          ortho: false,
          kind: p.kind,
          tier: p.tier,
          snapLabel: p.label,
          distPx: Math.round(d * 10) / 10,
          key: k
        };
      }
    }

    // Tight Tier-1/2 point snap always wins outright
    if (best && (best.tier <= 2 || !startPt || bestDist <= radiusPx * 0.85)) {
      return best;
    }

    const fh = raycastFloor ? raycastFloor(clientX, clientY) : null;
    const rawPt = fh ? { x: Math.round(fh.x), y: Math.round(fh.y), z: 0 } : null;

    if (startPt && rawPt) {
      const ortho = applyOrthoLock(startPt, rawPt, infos);
      if (ortho) return ortho;
    }

    if (best) return best;
    if (!rawPt) return null;
    return { x: rawPt.x, y: rawPt.y, z: 0, snapped: false, ortho: false, kind: 'free', tier: 9, snapLabel: '', key: null };
  }


  function getPerpNormal(p1, p2) {
    const dx = (p2.x || 0) - (p1.x || 0);
    const dy = (p2.y || 0) - (p1.y || 0);
    const len = Math.hypot(dx, dy);
    if (len < 1) return { ux: 1, uy: 0, nx: 0, ny: 1, len: 0 };
    const ux = dx / len, uy = dy / len;
    return { ux, uy, nx: -uy, ny: ux, len };
  }

  function computeAutoOffsetMm(p1, p2, doc, existingLanes) {
    const walls = (doc && Array.isArray(doc.walls)) ? doc.walls : [];
    const { ux, uy, nx, ny, len } = getPerpNormal(p1, p2);
    if (len < 1) return 360;
    const mx = ((p1.x || 0) + (p2.x || 0)) * 0.5;
    const my = ((p1.y || 0) + (p2.y || 0)) * 0.5;

    let outSign = 1;
    if (walls.length > 0 && global.HashinDimAuto && global.HashinDimAuto.computeCentroid) {
      const c = global.HashinDimAuto.computeCentroid(walls);
      const dPlus = Math.hypot(mx + nx * 100 - c.x, my + ny * 100 - c.y);
      const dMinus = Math.hypot(mx - nx * 100 - c.x, my - ny * 100 - c.y);
      outSign = dPlus >= dMinus ? 1 : -1;
    }

    // Check if aligned along an existing wall (Lane 2 outside auto-dim line at thick/2 + 240mm)
    let matchedWallThick = 0;
    for (let i = 0; i < walls.length; i += 1) {
      const w = wallInfo(walls[i]);
      const dot = Math.abs(ux * w.ux + uy * w.uy);
      if (dot < 0.94) continue;
      const distToLine = Math.abs((mx - w.x1) * w.nx + (my - w.y1) * w.ny);
      if (distToLine <= w.ht + 260) {
        matchedWallThick = Math.max(matchedWallThick, w.ht * 2);
      }
    }

    const baseMag = matchedWallThick > 0 ? (matchedWallThick * 0.5 + 700) : 360;
    let offset = outSign * baseMag;

    // Stagger Lane 2 -> Lane 3+ if another manual dim sits on the same side & axis
    if (Array.isArray(existingLanes) && existingLanes.length > 0) {
      let guard = 0;
      while (guard < 6) {
        let hit = false;
        for (let i = 0; i < existingLanes.length; i += 1) {
          const e = existingLanes[i];
          if (Math.abs(ux * e.ux + uy * e.uy) < 0.94) continue;
          const offA = Math.sign(offset) * Math.abs(offset);
          const sameSide = (nx * e.nx + ny * e.ny >= 0) ? (e.offsetMm * offA > 0) : (e.offsetMm * offA < 0);
          if (!sameSide) continue;
          const eOffAligned = (nx * e.nx + ny * e.ny >= 0) ? e.offsetMm : -e.offsetMm;
          if (Math.abs(eOffAligned - offset) < 220) {
            const dMid = Math.hypot(mx - e.mx, my - e.my);
            if (dMid < (len + e.len) * 0.45 + 120) {
              hit = true;
              break;
            }
          }
        }
        if (!hit) break;
        offset += outSign * 260;
        guard += 1;
      }
    }

    return Math.round(offset);
  }

  global.HashinDimSnap = {
    getPerpNormal,
    computeAutoOffsetMm,
    TOUCH_RADIUS_PX,
    MOUSE_RADIUS_PX,
    HYSTERESIS_PX,
    ORTHO_DEG,
    computeMiterCorners,
    collectSnapPoints,
    applyOrthoLock,
    resolveSnap
  };
})(window);
