(function (global) {
  'use strict';

  const SYMBOL_SLOTS = 24;
  const DEFAULT_WALL_THICKNESS_MM = 120;
  const DEFAULT_WALL_HEIGHT_MM = 2400;
  const JOIN_TOL_MM = 2.0;
  const MAX_MITER_MULT = 2.5;

  function disposeObject(obj) {
    if (!obj) return;
    if (obj.children && obj.children.length > 0) {
      while (obj.children.length > 0) {
        const child = obj.children[0];
        obj.remove(child);
        disposeObject(child);
      }
    }
    if (obj.geometry && typeof obj.geometry.dispose === 'function') {
      obj.geometry.dispose();
    }
    if (obj.material) {
      if (Array.isArray(obj.material)) {
        obj.material.forEach((m) => m && typeof m.dispose === 'function' && m.dispose());
      } else if (typeof obj.material.dispose === 'function') {
        obj.material.dispose();
      }
    }
  }

  function clearGroup(group) {
    if (!group) return;
    while (group.children.length > 0) {
      const child = group.children[0];
      group.remove(child);
      disposeObject(child);
    }
  }

  function wallLengthMm(wall) {
    if (!wall || !wall.p1 || !wall.p2) return 0;
    return Math.hypot(wall.p2.x - wall.p1.x, wall.p2.y - wall.p1.y);
  }

  function makeWallMaterial(THREE, isPreview) {
    return isPreview
      ? new THREE.MeshStandardMaterial({
          color: 0x64748b,
          roughness: 0.72,
          metalness: 0.08,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.36,
          depthWrite: false
        })
      : new THREE.MeshStandardMaterial({
          color: 0x475569,
          emissive: 0x1e293b,
          emissiveIntensity: 0.38,
          roughness: 0.86,
          metalness: 0.06,
          side: THREE.DoubleSide
        });
  }

  function makeOutlineMaterial(THREE, isPreview) {
    return new THREE.LineBasicMaterial({
      color: isPreview ? 0xf8fafc : 0xe2e8f0,
      transparent: true,
      opacity: isPreview ? 0.85 : 0.78,
      depthWrite: !isPreview
    });
  }

  function addCenterlines(THREE, parent, p1, p2, height, isLocal) {
    const zTop = isLocal ? height * 0.5 + 4 : height + 4;
    const zBot = isLocal ? -height * 0.5 - 4 : -4;
    const x1 = isLocal ? -Math.hypot(p2.x - p1.x, p2.y - p1.y) * 0.5 : p1.x;
    const y1 = isLocal ? 0 : p1.y;
    const x2 = isLocal ? -x1 : p2.x;
    const y2 = isLocal ? 0 : p2.y;

    const zs = [zTop, zBot];
    for (let i = 0; i < zs.length; i += 1) {
      const geo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(x1, y1, zs[i]),
        new THREE.Vector3(x2, y2, zs[i])
      ]);
      const mat = new THREE.LineDashedMaterial({
        color: 0xf1f5f9,
        transparent: true,
        opacity: 0.9,
        dashSize: 160,
        gapSize: 110,
        depthTest: false,
        depthWrite: false
      });
      const line = new THREE.Line(geo, mat);
      line.name = i === 0 ? 'wallCenterline' : 'wallCenterlineBottom';
      line.computeLineDistances();
      line.renderOrder = 60;
      parent.add(line);
    }
  }

  function findOrCreateCluster(clusters, pt) {
    for (let i = 0; i < clusters.length; i += 1) {
      if (Math.hypot(clusters[i].x - pt.x, clusters[i].y - pt.y) <= JOIN_TOL_MM) {
        return clusters[i];
      }
    }
    const node = { x: pt.x, y: pt.y, ends: [] };
    clusters.push(node);
    return node;
  }

  function intersectLines(p1, d1, p2, d2) {
    const denom = d1.x * d2.y - d1.y * d2.x;
    if (Math.abs(denom) < 1e-4) return null;
    const rx = p2.x - p1.x;
    const ry = p2.y - p1.y;
    const t = (rx * d2.y - ry * d2.x) / denom;
    return { x: p1.x + d1.x * t, y: p1.y + d1.y * t };
  }

  function clampMiter(v, pt, maxDist) {
    const dx = pt.x - v.x;
    const dy = pt.y - v.y;
    const dist = Math.hypot(dx, dy);
    if (dist <= maxDist || dist < 1e-6) return pt;
    const scale = maxDist / dist;
    return { x: v.x + dx * scale, y: v.y + dy * scale };
  }

  function splitSegmentsAtTJunctions(rawSegs) {
    const endPts = [];
    for (let i = 0; i < rawSegs.length; i += 1) {
      findOrCreateCluster(endPts, rawSegs[i].p1);
      findOrCreateCluster(endPts, rawSegs[i].p2);
    }

    const out = [];
    for (let i = 0; i < rawSegs.length; i += 1) {
      const seg = rawSegs[i];
      const dx = seg.p2.x - seg.p1.x;
      const dy = seg.p2.y - seg.p1.y;
      const len = Math.hypot(dx, dy);
      if (len < 1) continue;
      const ux = dx / len;
      const uy = dy / len;

      const splits = [];
      for (let j = 0; j < endPts.length; j += 1) {
        const pt = endPts[j];
        const px = pt.x - seg.p1.x;
        const py = pt.y - seg.p1.y;
        const along = px * ux + py * uy;
        if (along <= JOIN_TOL_MM || along >= len - JOIN_TOL_MM) continue;
        const perp = Math.abs(px * (-uy) + py * ux);
        if (perp <= JOIN_TOL_MM) {
          splits.push({ along: along, x: pt.x, y: pt.y });
        }
      }

      if (splits.length === 0) {
        out.push(seg);
        continue;
      }

      splits.sort((a, b) => a.along - b.along);
      let prev = seg.p1;
      for (let k = 0; k < splits.length; k += 1) {
        const cur = { x: splits[k].x, y: splits[k].y };
        if (Math.hypot(cur.x - prev.x, cur.y - prev.y) >= 1) {
          out.push({
            wallId: seg.wallId,
            p1: prev,
            p2: cur,
            thickness: seg.thickness,
            height: seg.height
          });
          prev = cur;
        }
      }
      if (Math.hypot(seg.p2.x - prev.x, seg.p2.y - prev.y) >= 1) {
        out.push({
          wallId: seg.wallId,
          p1: prev,
          p2: seg.p2,
          thickness: seg.thickness,
          height: seg.height
        });
      }
    }
    return out;
  }

  function cleanPolygon(pts) {
    const out = [];
    for (let i = 0; i < pts.length; i += 1) {
      const p = pts[i];
      const prev = out.length > 0 ? out[out.length - 1] : null;
      if (!prev || Math.hypot(p.x - prev.x, p.y - prev.y) > 0.25) {
        out.push(p);
      }
    }
    if (out.length > 1) {
      const first = out[0];
      const last = out[out.length - 1];
      if (Math.hypot(first.x - last.x, first.y - last.y) <= 0.25) {
        out.pop();
      }
    }
    return out;
  }

  function computeWallFootprints(rawWalls, ceilingH) {
    const rawSegs = [];
    for (let i = 0; i < rawWalls.length; i += 1) {
      const w = rawWalls[i];
      if (!w || !w.p1 || !w.p2) continue;
      if (wallLengthMm(w) < 1) continue;
      rawSegs.push({
        wallId: w.id || '',
        p1: { x: Number(w.p1.x) || 0, y: Number(w.p1.y) || 0 },
        p2: { x: Number(w.p2.x) || 0, y: Number(w.p2.y) || 0 },
        thickness: Math.max(10, Number(w.thicknessMm) || DEFAULT_WALL_THICKNESS_MM),
        height: Math.max(10, Number(w.heightMm) || ceilingH)
      });
    }

    const segs = splitSegmentsAtTJunctions(rawSegs);
    const nodes = [];

    for (let i = 0; i < segs.length; i += 1) {
      const s = segs[i];
      const dx = s.p2.x - s.p1.x;
      const dy = s.p2.y - s.p1.y;
      const len = Math.hypot(dx, dy);
      const ux = dx / len;
      const uy = dy / len;
      const ht = s.thickness * 0.5;
      const n1 = findOrCreateCluster(nodes, s.p1);
      const n2 = findOrCreateCluster(nodes, s.p2);
      s.p1Node = n1;
      s.p2Node = n2;
      s.p1Degree = 1;
      s.p2Degree = 1;
      s.corners = { p1Left: null, p1Right: null, p2Left: null, p2Right: null };

      n1.ends.push({
        seg: s,
        endKey: 'p1',
        outDir: { x: ux, y: uy },
        leftOut: { x: -uy, y: ux },
        rightOut: { x: uy, y: -ux },
        angle: Math.atan2(uy, ux),
        ht: ht
      });
      n2.ends.push({
        seg: s,
        endKey: 'p2',
        outDir: { x: -ux, y: -uy },
        leftOut: { x: uy, y: -ux },
        rightOut: { x: -uy, y: ux },
        angle: Math.atan2(-uy, -ux),
        ht: ht
      });
    }

    const outlineVerts = [];
    const verticalSeen = new Set();

    function pushEdge(a, b, z) {
      if (Math.hypot(b.x - a.x, b.y - a.y) < 0.25) return;
      outlineVerts.push(a.x, a.y, z, b.x, b.y, z);
    }

    function pushVertical(pt, height) {
      const key = Math.round(pt.x * 2) + ',' + Math.round(pt.y * 2) + ',' + Math.round(height);
      if (verticalSeen.has(key)) return;
      verticalSeen.add(key);
      outlineVerts.push(pt.x, pt.y, 0, pt.x, pt.y, height);
    }

    function assignEndCorner(end, isLeftOut, pt) {
      if (end.endKey === 'p1') {
        if (isLeftOut) end.seg.corners.p1Left = pt;
        else end.seg.corners.p1Right = pt;
      } else {
        if (isLeftOut) end.seg.corners.p2Right = pt;
        else end.seg.corners.p2Left = pt;
      }
    }

    for (let i = 0; i < nodes.length; i += 1) {
      const node = nodes[i];
      const ends = node.ends;
      const k = ends.length;
      if (k === 0) continue;

      if (k === 1) {
        const e = ends[0];
        const lPt = { x: node.x + e.leftOut.x * e.ht, y: node.y + e.leftOut.y * e.ht };
        const rPt = { x: node.x + e.rightOut.x * e.ht, y: node.y + e.rightOut.y * e.ht };
        assignEndCorner(e, true, lPt);
        assignEndCorner(e, false, rPt);
        pushEdge(lPt, rPt, 0);
        pushEdge(lPt, rPt, e.seg.height);
        pushVertical(lPt, e.seg.height);
        pushVertical(rPt, e.seg.height);
        continue;
      }

      ends.sort((a, b) => a.angle - b.angle);
      for (let j = 0; j < k; j += 1) {
        const a = ends[j];
        const b = ends[(j + 1) % k];
        if (a.endKey === 'p1') a.seg.p1Degree = k;
        else a.seg.p2Degree = k;

        const pa = { x: node.x + a.leftOut.x * a.ht, y: node.y + a.leftOut.y * a.ht };
        const pb = { x: node.x + b.rightOut.x * b.ht, y: node.y + b.rightOut.y * b.ht };
        const cross = a.outDir.x * b.outDir.y - a.outDir.y * b.outDir.x;
        const dot = a.outDir.x * b.outDir.x + a.outDir.y * b.outDir.y;
        const isCollinearOpp = Math.abs(cross) < 1e-3 && dot < 0;
        const sameThickness = Math.abs(a.ht - b.ht) < 0.5;
        const maxH = Math.max(a.seg.height, b.seg.height);

        if (isCollinearOpp) {
          assignEndCorner(a, true, pa);
          assignEndCorner(b, false, pb);
          if (!sameThickness) {
            pushEdge(pa, pb, 0);
            pushEdge(pa, pb, maxH);
            pushVertical(pa, a.seg.height);
            pushVertical(pb, b.seg.height);
          }
          continue;
        }

        const hit = intersectLines(pa, a.outDir, pb, b.outDir);
        if (hit) {
          const maxMiter = MAX_MITER_MULT * Math.max(a.ht * 2, b.ht * 2);
          const clamped = clampMiter(node, hit, maxMiter);
          assignEndCorner(a, true, clamped);
          assignEndCorner(b, false, clamped);
          pushVertical(clamped, maxH);
        } else {
          assignEndCorner(a, true, pa);
          assignEndCorner(b, false, pb);
          pushEdge(pa, pb, 0);
          pushEdge(pa, pb, maxH);
          pushVertical(pa, a.seg.height);
          pushVertical(pb, b.seg.height);
        }
      }
    }

    for (let i = 0; i < segs.length; i += 1) {
      const s = segs[i];
      const c = s.corners;
      pushEdge(c.p1Left, c.p2Left, 0);
      pushEdge(c.p1Left, c.p2Left, s.height);
      pushEdge(c.p1Right, c.p2Right, 0);
      pushEdge(c.p1Right, c.p2Right, s.height);
    }

    return { segs: segs, rawSegs: rawSegs, outlineVerts: outlineVerts };
  }

  function createWallMesh(THREE, wall, options) {
    const opts = options || {};
    const len = wallLengthMm(wall);
    if (len < 1) return null;

    const thickness = Math.max(10, Number(wall.thicknessMm) || DEFAULT_WALL_THICKNESS_MM);
    const height = Math.max(10, Number(wall.heightMm) || opts.defaultHeightMm || DEFAULT_WALL_HEIGHT_MM);
    const isPreview = Boolean(opts.isPreview);

    const dx = wall.p2.x - wall.p1.x;
    const dy = wall.p2.y - wall.p1.y;
    const angle = Math.atan2(dy, dx);
    const midX = (wall.p1.x + wall.p2.x) * 0.5;
    const midY = (wall.p1.y + wall.p2.y) * 0.5;

    const group = new THREE.Group();
    group.name = isPreview ? 'wallPreview' : ('wall_' + (wall.id || ''));
    group.position.set(midX, midY, height * 0.5);
    group.rotation.z = angle;

    const boxGeo = new THREE.BoxGeometry(len, thickness, height);
    const mesh = new THREE.Mesh(boxGeo, makeWallMaterial(THREE, isPreview));
    mesh.renderOrder = isPreview ? 10 : 1;
    group.add(mesh);

    const edgeGeo = new THREE.EdgesGeometry(boxGeo);
    const edges = new THREE.LineSegments(edgeGeo, makeOutlineMaterial(THREE, isPreview));
    edges.renderOrder = isPreview ? 11 : 2;
    group.add(edges);

    if (opts.showCenterline && !isPreview) {
      addCenterlines(THREE, group, wall.p1, wall.p2, height, true);
    }

    if (!isPreview && wall.id) {
      group.userData = { type: 'wall', id: wall.id };
    }
    return group;
  }

  function syncDocument(world, doc) {
    if (!world || !world.entityGroup) return;
    clearGroup(world.entityGroup);
    if (!doc || typeof global.THREE === 'undefined') {
      world.scheduleRender();
      return;
    }

    const THREE = global.THREE;
    const ceilingH = (doc.project && Number(doc.project.ceilingHeightMm)) || DEFAULT_WALL_HEIGHT_MM;
    const showCenter = Boolean(global.HashinStorage && global.HashinStorage.loadCenterlineVisible());
    const walls = Array.isArray(doc.walls) ? doc.walls : [];
    if (walls.length === 0) {
      world.scheduleRender();
      return;
    }

    const built = computeWallFootprints(walls, ceilingH);
    const wallMat = makeWallMaterial(THREE, false);

    for (let i = 0; i < built.segs.length; i += 1) {
      const s = built.segs[i];
      const c = s.corners;
      const pts = [c.p1Right];
      if (s.p2Degree >= 2) {
        pts.push(c.p2Right, { x: s.p2Node.x, y: s.p2Node.y }, c.p2Left);
      } else {
        pts.push(c.p2Right, c.p2Left);
      }
      if (s.p1Degree >= 2) {
        pts.push(c.p1Left, { x: s.p1Node.x, y: s.p1Node.y });
      } else {
        pts.push(c.p1Left);
      }

      const cleaned = cleanPolygon(pts);
      if (cleaned.length < 3) continue;

      const shape = new THREE.Shape();
      shape.moveTo(cleaned[0].x, cleaned[0].y);
      for (let j = 1; j < cleaned.length; j += 1) {
        shape.lineTo(cleaned[j].x, cleaned[j].y);
      }
      shape.closePath();

      const geo = new THREE.ExtrudeGeometry(shape, { depth: s.height, bevelEnabled: false });
      const mesh = new THREE.Mesh(geo, wallMat.clone());
      mesh.name = 'wall_' + s.wallId;
      mesh.renderOrder = 1;
      if (s.wallId) mesh.userData = { type: 'wall', id: s.wallId };
      world.entityGroup.add(mesh);
    }
    wallMat.dispose();

    if (built.outlineVerts.length > 0) {
      const outlineGeo = new THREE.BufferGeometry();
      outlineGeo.setAttribute('position', new THREE.Float32BufferAttribute(built.outlineVerts, 3));
      const outline = new THREE.LineSegments(outlineGeo, makeOutlineMaterial(THREE, false));
      outline.name = 'wallOutlines';
      outline.renderOrder = 2;
      world.entityGroup.add(outline);
    }

    if (showCenter) {
      const centerGroup = new THREE.Group();
      centerGroup.name = 'wallCenterlines';
      for (let i = 0; i < built.rawSegs.length; i += 1) {
        const rs = built.rawSegs[i];
        addCenterlines(THREE, centerGroup, rs.p1, rs.p2, rs.height, false);
      }
      world.entityGroup.add(centerGroup);
    }

    world.scheduleRender();
  }

  global.HashinGeometry = {
    SYMBOL_SLOTS: SYMBOL_SLOTS,
    DEFAULT_WALL_THICKNESS_MM: DEFAULT_WALL_THICKNESS_MM,
    DEFAULT_WALL_HEIGHT_MM: DEFAULT_WALL_HEIGHT_MM,
    clearGroup: clearGroup,
    disposeObject: disposeObject,
    wallLengthMm: wallLengthMm,
    createWallMesh: createWallMesh,
    syncDocument: syncDocument
  };
})(window);
