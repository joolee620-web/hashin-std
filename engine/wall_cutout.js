(function (global) {
  'use strict';

  function getOpeningKind(op) {
    if (!op) return 'door';
    if (op.kind === 'window' || op.type === 'window') return 'window';
    if (op.kind === 'open' || op.type === 'open') return 'open';
    return 'door';
  }

  function findWallById(walls, id) {
    if (!Array.isArray(walls) || !id) return null;
    for (let i = 0; i < walls.length; i += 1) {
      if (walls[i] && walls[i].id === id) return walls[i];
    }
    return null;
  }

  function collectSegOpenings(seg, rawWalls, openings) {
    if (!seg || !seg.wallId || !Array.isArray(openings) || openings.length === 0) return [];
    const wall = findWallById(rawWalls, seg.wallId);
    if (!wall || !wall.p1 || !wall.p2) return [];

    const wdx = (Number(wall.p2.x) || 0) - (Number(wall.p1.x) || 0);
    const wdy = (Number(wall.p2.y) || 0) - (Number(wall.p1.y) || 0);
    const wallLen = Math.hypot(wdx, wdy);
    if (wallLen < 1) return [];
    const ux = wdx / wallLen;
    const uy = wdy / wallLen;

    const sA = (seg.p1.x - wall.p1.x) * ux + (seg.p1.y - wall.p1.y) * uy;
    const sB = (seg.p2.x - wall.p1.x) * ux + (seg.p2.y - wall.p1.y) * uy;
    const segStart = Math.min(sA, sB);
    const segEnd = Math.max(sA, sB);
    const segLen = Math.hypot(seg.p2.x - seg.p1.x, seg.p2.y - seg.p1.y);
    const reversed = sB < sA;
    const segH = Math.max(10, Number(seg.height) || 2400);

    const out = [];
    for (let i = 0; i < openings.length; i += 1) {
      const op = openings[i];
      if (!op || op.wallId !== seg.wallId) continue;
      const kind = getOpeningKind(op);
      const isDoor = kind === 'door';
      const w = Math.max(200, Math.min(wallLen, Number(op.widthMm) || (isDoor ? 900 : 1200)));
      const h = Math.max(200, Number(op.heightMm) || (isDoor ? 2100 : 1200));
      const sill = isDoor
        ? Math.max(0, Number(op.sillMm) || 0)
        : Math.max(0, op.sillMm != null ? Number(op.sillMm) : 900);
      const off = Math.max(w * 0.5, Math.min(wallLen - w * 0.5, Number(op.offsetMm) || wallLen * 0.5));

      const oStart = Math.max(segStart, off - w * 0.5);
      const oEnd = Math.min(segEnd, off + w * 0.5);
      if (oEnd - oStart < 10) continue;

      const uA = reversed ? (segEnd - oEnd) : (oStart - segStart);
      const uB = reversed ? (segEnd - oStart) : (oEnd - segStart);
      const u0 = Math.max(0, Math.min(segLen, Math.min(uA, uB)));
      const u1 = Math.max(0, Math.min(segLen, Math.max(uA, uB)));
      const z0 = Math.max(0, Math.min(segH, sill));
      const z1 = Math.max(0, Math.min(segH, sill + h));
      if (u1 - u0 < 10 || z1 - z0 < 10) continue;
      out.push({ id: op.id, kind, u0, u1, z0, z1 });
    }
    out.sort((a, b) => a.u0 - b.u0);
    return out;
  }

  function mergeIntervals(items) {
    if (items.length <= 1) return items;
    const sorted = items.slice().sort((a, b) => a.u0 - b.u0);
    const merged = [Object.assign({}, sorted[0])];
    for (let i = 1; i < sorted.length; i += 1) {
      const cur = sorted[i];
      const prev = merged[merged.length - 1];
      if (cur.u0 <= prev.u1 + 0.5) {
        prev.u1 = Math.max(prev.u1, cur.u1);
        prev.z1 = Math.max(prev.z1, cur.z1);
        prev.z0 = Math.min(prev.z0, cur.z0);
      } else {
        merged.push(Object.assign({}, cur));
      }
    }
    return merged;
  }

  function buildSpanGeometry(THREE, spanStart, spanEnd, segH, ops) {
    const eps = 1.0;
    const localOps = [];
    for (let i = 0; i < ops.length; i += 1) {
      const o = ops[i];
      const u0 = Math.max(spanStart, o.u0);
      const u1 = Math.min(spanEnd, o.u1);
      if (u1 - u0 < 10) continue;
      localOps.push({ u0, u1, z0: o.z0, z1: o.z1 });
    }
    if (spanEnd - spanStart < 1) return null;

    const botNotches = mergeIntervals(localOps.filter((o) => o.z0 <= eps && o.z1 < segH - eps));
    const topNotches = mergeIntervals(localOps.filter((o) => o.z1 >= segH - eps && o.z0 > eps));
    const holes = localOps.filter((o) => o.z0 > eps && o.z1 < segH - eps);

    const outline = [];
    const pushPt = (u, z) => {
      const last = outline[outline.length - 1];
      if (!last || Math.hypot(u - last.u, z - last.z) > 0.25) {
        outline.push({ u, z });
      }
    };

    // Walk bottom edge left -> right, stepping up around sill=0 notches
    let curU = spanStart;
    for (let i = 0; i < botNotches.length; i += 1) {
      const n = botNotches[i];
      if (n.u0 > curU + eps) {
        pushPt(curU, 0);
        pushPt(n.u0, 0);
        pushPt(n.u0, n.z1);
      } else {
        pushPt(n.u0, n.z1);
      }
      pushPt(n.u1, n.z1);
      if (n.u1 < spanEnd - eps) {
        pushPt(n.u1, 0);
      }
      curU = n.u1;
    }
    if (curU < spanEnd - eps) {
      pushPt(curU, 0);
      pushPt(spanEnd, 0);
    }

    // Walk top edge right -> left, stepping down around top-touching notches
    curU = spanEnd;
    for (let i = topNotches.length - 1; i >= 0; i -= 1) {
      const n = topNotches[i];
      if (n.u1 < curU - eps) {
        pushPt(curU, segH);
        pushPt(n.u1, segH);
        pushPt(n.u1, n.z0);
      } else {
        pushPt(n.u1, n.z0);
      }
      pushPt(n.u0, n.z0);
      if (n.u0 > spanStart + eps) {
        pushPt(n.u0, segH);
      }
      curU = n.u0;
    }
    if (curU > spanStart + eps) {
      pushPt(curU, segH);
      pushPt(spanStart, segH);
    }

    if (outline.length < 3) return null;
    const first = outline[0];
    const last = outline[outline.length - 1];
    if (Math.hypot(first.u - last.u, first.z - last.z) <= 0.25) outline.pop();
    if (outline.length < 3) return null;

    const shape = new THREE.Shape();
    shape.moveTo(outline[0].u, outline[0].z);
    for (let i = 1; i < outline.length; i += 1) {
      shape.lineTo(outline[i].u, outline[i].z);
    }
    shape.closePath();

    // Add strictly interior openings as true polygon holes
    for (let i = 0; i < holes.length; i += 1) {
      const h = holes[i];
      const hu0 = Math.max(spanStart + 2, h.u0);
      const hu1 = Math.min(spanEnd - 2, h.u1);
      if (hu1 - hu0 < 8) continue;
      const hole = new THREE.Path();
      hole.moveTo(hu0, h.z0);
      hole.lineTo(hu1, h.z0);
      hole.lineTo(hu1, h.z1);
      hole.lineTo(hu0, h.z1);
      hole.closePath();
      shape.holes.push(hole);
    }

    return new THREE.ExtrudeGeometry(shape, { depth: 1, bevelEnabled: false });
  }

  function mapToWorldCorners(geo, seg, segLen) {
    const c = seg.corners;
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i += 1) {
      const u = pos.getX(i);
      const z = pos.getY(i);
      const t = pos.getZ(i);
      const uNorm = segLen > 1e-4 ? Math.max(0, Math.min(1, u / segLen)) : 0;
      const side = Math.max(0, Math.min(1, t));
      const rx = c.p1Right.x + (c.p2Right.x - c.p1Right.x) * uNorm;
      const ry = c.p1Right.y + (c.p2Right.y - c.p1Right.y) * uNorm;
      const lx = c.p1Left.x + (c.p2Left.x - c.p1Left.x) * uNorm;
      const ly = c.p1Left.y + (c.p2Left.y - c.p1Left.y) * uNorm;
      pos.setXYZ(i, rx + (lx - rx) * side, ry + (ly - ry) * side, z);
    }
    pos.needsUpdate = true;
    geo.computeVertexNormals();
  }

  function buildWallWithCutouts(THREE, seg, rawWalls, openings, mat) {
    const ops = collectSegOpenings(seg, rawWalls, openings);
    if (ops.length === 0) return null;

    const segLen = Math.hypot(seg.p2.x - seg.p1.x, seg.p2.y - seg.p1.y);
    const segH = Math.max(10, Number(seg.height) || 2400);
    const fullCuts = mergeIntervals(ops.filter((o) => o.z0 <= 1 && o.z1 >= segH - 1));

    const spans = [];
    let cur = 0;
    for (let i = 0; i < fullCuts.length; i += 1) {
      if (fullCuts[i].u0 > cur + 1) spans.push([cur, fullCuts[i].u0]);
      cur = Math.max(cur, fullCuts[i].u1);
    }
    if (segLen > cur + 1) spans.push([cur, segLen]);
    if (spans.length === 0) return null;

    const meshes = [];
    for (let i = 0; i < spans.length; i += 1) {
      const geo = buildSpanGeometry(THREE, spans[i][0], spans[i][1], segH, ops);
      if (!geo) continue;
      mapToWorldCorners(geo, seg, segLen);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.name = 'wall_' + seg.wallId;
      mesh.renderOrder = 1;
      if (seg.wallId) mesh.userData = { type: 'wall', id: seg.wallId };
      meshes.push(mesh);
    }

    if (meshes.length === 0) return null;
    if (meshes.length === 1) return meshes[0];

    const group = new THREE.Group();
    group.name = 'wall_' + seg.wallId;
    if (seg.wallId) group.userData = { type: 'wall', id: seg.wallId };
    for (let i = 0; i < meshes.length; i += 1) group.add(meshes[i]);
    return group;
  }

  function getBottomGaps(seg, rawWalls, openings) {
    const ops = collectSegOpenings(seg, rawWalls, openings);
    const segLen = Math.hypot(seg.p2.x - seg.p1.x, seg.p2.y - seg.p1.y);
    if (!ops.length || segLen < 1) return [];
    return mergeIntervals(ops.filter((o) => o.z0 <= 1)).map((o) => [o.u0 / segLen, o.u1 / segLen]);
  }

  global.HashinWallCutout = {
    collectSegOpenings,
    buildWallWithCutouts,
    getBottomGaps
  };
})(window);
