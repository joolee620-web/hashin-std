(function (global) {
  'use strict';

  function isHidden(id) {
    return Boolean(global.HashinHide && global.HashinHide.isHidden && global.HashinHide.isHidden(id));
  }

  function openingSpan(op, wallLen) {
    const rawW = Number(op.widthMm);
    const width = Number.isFinite(rawW) && rawW > 0 ? Math.max(50, rawW) : 900;
    const half = width * 0.5;
    const rawCenter = Number(op.offsetMm) || (wallLen * 0.5);
    const center = Math.max(half, Math.min(wallLen - half, rawCenter));
    return { center, start: center - half, end: center + half, width };
  }

  function pickWallLabelPos(wall, b, inNx, inNy, offsetMm, openings) {
    const hosted = (Array.isArray(openings) ? openings : [])
      .filter((o) => o && o.wallId === wall.id && !isHidden(o.id))
      .map((o) => openingSpan(o, b.len))
      .sort((a, c) => a.start - c.start);

    const mid = b.len * 0.5;
    let bestS = mid;

    if (hosted.length > 0) {
      const clearOfAll = hosted.every((o) => Math.abs(mid - o.center) >= o.width * 0.5 + 320);
      if (!clearOfAll) {
        const pad = 140;
        const intervals = [];
        let cursor = 0;
        for (let i = 0; i < hosted.length; i += 1) {
          const s = Math.max(0, hosted[i].start - pad);
          const e = Math.min(b.len, hosted[i].end + pad);
          if (s > cursor) intervals.push([cursor, s]);
          cursor = Math.max(cursor, e);
        }
        if (b.len > cursor) intervals.push([cursor, b.len]);

        let bestSpan = -1;
        for (let i = 0; i < intervals.length; i += 1) {
          const span = intervals[i][1] - intervals[i][0];
          if (span > bestSpan) {
            bestSpan = span;
            bestS = (intervals[i][0] + intervals[i][1]) * 0.5;
          }
        }
        if (bestSpan < 140) {
          const cands = [Math.min(180, b.len * 0.15), Math.max(b.len - 180, b.len * 0.85)];
          let bestDist = -1;
          for (let i = 0; i < cands.length; i += 1) {
            const dMin = Math.min.apply(null, hosted.map((o) => Math.abs(cands[i] - o.center)));
            if (dMin > bestDist) {
              bestDist = dMin;
              bestS = cands[i];
            }
          }
        }
        bestS = Math.max(120, Math.min(b.len - 120, bestS));
      }
    }

    return {
      s: bestS,
      x: Number(wall.p1.x) + b.ux * bestS + inNx * offsetMm,
      y: Number(wall.p1.y) + b.uy * bestS + inNy * offsetMm
    };
  }

  function rectsOverlap(a, b, pad) {
    return !(
      a.right + pad <= b.left ||
      a.left - pad >= b.right ||
      a.bottom + pad <= b.top ||
      a.top - pad >= b.bottom
    );
  }

  function overlapArea(a, b, pad) {
    const ox = Math.max(0, Math.min(a.right + pad, b.right) - Math.max(a.left - pad, b.left));
    const oy = Math.max(0, Math.min(a.bottom + pad, b.bottom) - Math.max(a.top - pad, b.top));
    return ox * oy;
  }

  function avoidScreenOverlaps(badgeEntries) {
    if (!Array.isArray(badgeEntries) || badgeEntries.length === 0) return;
    const opLayer = document.getElementById('openingLabelLayer');
    const obstacleRects = [];
    const pushVisible = (selector) => {
      const els = document.querySelectorAll(selector);
      for (let i = 0; i < els.length; i += 1) {
        const el = els[i];
        if (!el.hidden) {
          const r = el.getBoundingClientRect();
          if (r.width > 0 && r.height > 0) obstacleRects.push(r);
        }
      }
    };
    if (opLayer) pushVisible('#openingLabelLayer .opening-code-badge');
    pushVisible('#mepLabelLayer .mep-badge');
    pushVisible('#mepLabelLayer .mep-symbol');
    if (obstacleRects.length === 0) return;

    const pad = 4;
    const vw = global.innerWidth || 1440;
    const vh = global.innerHeight || 900;

    for (let i = 0; i < badgeEntries.length; i += 1) {
      const entry = badgeEntries[i];
      const el = entry.el;
      if (!el || el.hidden) continue;
      const baseX = entry.x;
      const baseY = entry.y;
      el.style.left = Math.round(baseX) + 'px';
      el.style.top = Math.round(baseY) + 'px';
      const r0 = el.getBoundingClientRect();
      if (r0.width <= 0 || r0.height <= 0) continue;

      const hitsOp = obstacleRects.some((o) => rectsOverlap(r0, o, pad));
      if (!hitsOp) continue;

      const hw = r0.width * 0.5;
      const hh = r0.height * 0.5;
      const tx = entry.tx || 1;
      const ty = entry.ty || 0;
      const nx = -ty;
      const ny = tx;
      const offsets = [
        [tx * 42, ty * 42], [-tx * 42, -ty * 42],
        [tx * 68, ty * 68], [-tx * 68, -ty * 68],
        [nx * 32, ny * 32], [-nx * 32, -ny * 32],
        [nx * 56, ny * 56], [-nx * 56, -ny * 56],
        [tx * 96, ty * 96], [-tx * 96, -ty * 96],
        [0, 34], [0, -34], [48, 0], [-48, 0],
        [48, 34], [-48, 34], [48, -34], [-48, -34]
      ];

      let best = { x: baseX, y: baseY, area: Infinity };
      for (let k = 0; k < offsets.length; k += 1) {
        const cx = Math.max(hw + 4, Math.min(vw - hw - 4, baseX + offsets[k][0]));
        const cy = Math.max(hh + 4, Math.min(vh - hh - 4, baseY + offsets[k][1]));
        const cand = { left: cx - hw, right: cx + hw, top: cy - hh, bottom: cy + hh };
        let area = 0;
        for (let j = 0; j < obstacleRects.length; j += 1) {
          area += overlapArea(cand, obstacleRects[j], pad);
        }
        if (area === 0) {
          best = { x: cx, y: cy, area: 0 };
          break;
        }
        if (area < best.area) {
          best = { x: cx, y: cy, area };
        }
      }

      el.style.left = Math.round(best.x) + 'px';
      el.style.top = Math.round(best.y) + 'px';
    }
  }

  global.HashinWallLabelAvoid = { pickWallLabelPos, avoidScreenOverlaps };
})(window);
