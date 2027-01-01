(function (global) {
  'use strict';

  function near(a, b, tol) {
    return a && b && Math.hypot((Number(a.x) || 0) - (Number(b.x) || 0), (Number(a.y) || 0) - (Number(b.y) || 0)) <= tol;
  }

  function wallDir(w) {
    const dx = Number(w.p2.x) - Number(w.p1.x);
    const dy = Number(w.p2.y) - Number(w.p1.y);
    const len = Math.hypot(dx, dy);
    return len < 1 ? null : { ux: dx / len, uy: dy / len, len };
  }

  function resizeWallLength(doc, wallId, targetVal, isClear, insets, opts) {
    const scope = (opts && opts.scope === 'wall') ? 'wall' : 'room';
    const walls = (doc && Array.isArray(doc.walls)) ? doc.walls : [];
    const w = walls.find((x) => x && x.id === wallId);
    if (!w || !w.p1 || !w.p2) return { ok: false, error: '벽체를 찾을 수 없어' };

    const wd = wallDir(w);
    if (!wd) return { ok: false, error: '벽체 길이가 너무 짧아' };

    const leftInset = insets ? (Number(insets.leftInset) || 0) : 0;
    const rightInset = insets ? (Number(insets.rightInset) || 0) : 0;
    const targetLen = Math.round(isClear ? (targetVal + leftInset + rightInset) : targetVal);
    if (!Number.isFinite(targetLen) || targetLen < 200) {
      return { ok: false, error: '개구부/설비보다 작아' };
    }

    // Hosted openings & MEP bounds guard
    const maxClearEnd = targetLen - rightInset;
    const ops = (Array.isArray(doc.openings) ? doc.openings : []).filter((o) => o && o.wallId === w.id);
    for (let i = 0; i < ops.length; i += 1) {
      const o = ops[i];
      const rawW = Number(o.widthMm);
      const oW = Number.isFinite(rawW) && rawW > 0 ? rawW : 900;
      const half = oW * 0.5;
      const rawC = Number(o.offsetMm) || (wd.len * 0.5);
      const c = Math.max(half, Math.min(wd.len - half, rawC));
      if (c + half > maxClearEnd + 1) {
        return { ok: false, error: '개구부/설비보다 작아' };
      }
    }
    const meps = (Array.isArray(doc.mep) ? doc.mep : []).filter((m) => m && m.hostWallId === w.id);
    for (let i = 0; i < meps.length; i += 1) {
      const off = Number(meps[i].wallOffsetMm) || 0;
      if (off > maxClearEnd + 1) {
        return { ok: false, error: '개구부/설비보다 작아' };
      }
    }

    const delta = targetLen - wd.len;
    if (Math.abs(delta) < 0.5) return { ok: true, wallCode: w.code || 'W?', oldLen: Math.round(wd.len), newLen: targetLen };

    const dX = wd.ux * delta;
    const dY = wd.uy * delta;
    const tol = 20;
    const oldP2 = { x: Number(w.p2.x), y: Number(w.p2.y) };

    // Move target wall p2 (p1 anchored)
    w.p2.x = Math.round(oldP2.x + dX);
    w.p2.y = Math.round(oldP2.y + dY);

    // Collect endpoints to shift (for closed orthogonal bay stretching)
    const movedPoints = [oldP2];
    const shiftedWholeWallIds = new Set([w.id]);

    for (let i = 0; i < walls.length; i += 1) {
      const n = walls[i];
      if (!n || shiftedWholeWallIds.has(n.id) || !n.p1 || !n.p2) continue;
      const p1AtOld = near(n.p1, oldP2, tol);
      const p2AtOld = near(n.p2, oldP2, tol);
      if (!p1AtOld && !p2AtOld) continue;

      const nd = wallDir(n);
      const isOrtho = scope === 'room' && nd && Math.abs(wd.ux * nd.ux + wd.uy * nd.uy) < 0.25;
      if (isOrtho) {
        const otherPt = p1AtOld ? { x: Number(n.p2.x), y: Number(n.p2.y) } : { x: Number(n.p1.x), y: Number(n.p1.y) };
        const hasParallelMate = walls.some((p) => {
          if (!p || p.id === w.id || p.id === n.id || !p.p1 || !p.p2) return false;
          const pd = wallDir(p);
          if (!pd || Math.abs(wd.ux * pd.ux + wd.uy * pd.uy) <= 0.85) return false;
          return near(p.p1, otherPt, tol) || near(p.p2, otherPt, tol);
        });
        if (hasParallelMate) {
          // Shift entire orthogonal wall parallel so room stays 90° rectangular
          n.p1.x = Math.round(Number(n.p1.x) + dX);
          n.p1.y = Math.round(Number(n.p1.y) + dY);
          n.p2.x = Math.round(Number(n.p2.x) + dX);
          n.p2.y = Math.round(Number(n.p2.y) + dY);
          shiftedWholeWallIds.add(n.id);
          movedPoints.push(otherPt);
          continue;
        }
      }

      // Open L-corner: move only the shared corner endpoint
      if (p1AtOld) {
        n.p1.x = Math.round(Number(n.p1.x) + dX);
        n.p1.y = Math.round(Number(n.p1.y) + dY);
      } else {
        n.p2.x = Math.round(Number(n.p2.x) + dX);
        n.p2.y = Math.round(Number(n.p2.y) + dY);
      }
      shiftedWholeWallIds.add(n.id);
    }

    // Propagate any secondary moved corner (e.g. opposite corner of stretched rectangle)
    if (movedPoints.length > 1) {
      for (let i = 0; i < walls.length; i += 1) {
        const p = walls[i];
        if (!p || shiftedWholeWallIds.has(p.id) || !p.p1 || !p.p2) continue;
        for (let mi = 1; mi < movedPoints.length; mi += 1) {
          const mp = movedPoints[mi];
          if (near(p.p1, mp, tol)) {
            p.p1.x = Math.round(Number(p.p1.x) + dX);
            p.p1.y = Math.round(Number(p.p1.y) + dY);
            break;
          }
          if (near(p.p2, mp, tol)) {
            p.p2.x = Math.round(Number(p.p2.x) + dX);
            p.p2.y = Math.round(Number(p.p2.y) + dY);
            break;
          }
        }
      }
    }

    return { ok: true, wallCode: w.code || 'W?', oldLen: Math.round(wd.len), newLen: targetLen };
  }

  global.HashinWallResize = { resizeWallLength };
})(window);
