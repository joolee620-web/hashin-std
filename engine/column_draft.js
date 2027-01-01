(function (global) {
  'use strict';

  const CORNER_SNAP_MM = 420;
  const WALL_SNAP_MARGIN_MM = 340;
  const MIN_SIZE_MM = 50;
  const MAX_SIZE_MM = 3000;

  function createColumnDrafter(world, interact, options) {
    const THREE = global.THREE;
    const opts = options || {};
    const showToast = typeof opts.showToast === 'function' ? opts.showToast : function () {};
    const onStateChange = typeof opts.onStateChange === 'function' ? opts.onStateChange : function () {};

    const previewGroup = new THREE.Group();
    previewGroup.name = 'columnDraftPreview';
    world.scene.add(previewGroup);

    let widthMm = 400;
    let depthMm = 400;
    let heightMm = global.HashinStorage ? global.HashinStorage.loadColumnHeight() : 2400;
    let lastPreview = null;

    function isActive() {
      const s = global.HashinState.getSnapshot();
      return s.appMode === 'measure' && s.activeTool === 'column';
    }

    function clearPreview() {
      if (global.HashinGeometry && typeof global.HashinGeometry.clearGroup === 'function') {
        global.HashinGeometry.clearGroup(previewGroup);
      }
      previewGroup.visible = false;
      lastPreview = null;
      world.scheduleRender();
    }

    function collectCornerNodes(walls) {
      const nodes = [];
      function addEnd(pt, dir, thickness) {
        let node = null;
        for (let i = 0; i < nodes.length; i += 1) {
          if (Math.hypot(nodes[i].x - pt.x, nodes[i].y - pt.y) <= 10) {
            node = nodes[i];
            break;
          }
        }
        if (!node) {
          node = { x: pt.x, y: pt.y, dirs: [] };
          nodes.push(node);
        }
        node.dirs.push({ x: dir.x, y: dir.y, ht: (Number(thickness) || 120) * 0.5 });
      }
      for (let i = 0; i < walls.length; i += 1) {
        const w = walls[i];
        if (!w || !w.p1 || !w.p2) continue;
        const dx = w.p2.x - w.p1.x;
        const dy = w.p2.y - w.p1.y;
        const len = Math.hypot(dx, dy);
        if (len < 1) continue;
        const ux = dx / len;
        const uy = dy / len;
        addEnd(w.p1, { x: ux, y: uy }, w.thicknessMm);
        addEnd(w.p2, { x: -ux, y: -uy }, w.thicknessMm);
      }
      return nodes;
    }

    function computeSnap(rawHit) {
      const snapDoc = global.HashinState.getSnapshot().doc;
      const walls = (snapDoc && Array.isArray(snapDoc.walls)) ? snapDoc.walls : [];
      const hw = widthMm * 0.5;
      const hd = depthMm * 0.5;

      // 1. Corner snap
      const nodes = collectCornerNodes(walls);
      let bestNode = null;
      let bestNodeDist = CORNER_SNAP_MM;
      for (let i = 0; i < nodes.length; i += 1) {
        const n = nodes[i];
        const dist = Math.hypot(rawHit.x - n.x, rawHit.y - n.y);
        if (dist <= bestNodeDist) {
          bestNodeDist = dist;
          bestNode = n;
        }
      }
      if (bestNode) {
        if (bestNode.dirs.length >= 2) {
          // Place flush inside the corner quadrant pointing along the sum of the two wall directions
          const d0 = bestNode.dirs[0];
          const d1 = bestNode.dirs[1];
          const bx = d0.x + d1.x;
          const by = d0.y + d1.y;
          const sx = bx >= 0 ? 1 : -1;
          const sy = by >= 0 ? 1 : -1;
          const offX = sx * (Math.max(d0.ht, d1.ht) + hw);
          const offY = sy * (Math.max(d0.ht, d1.ht) + hd);
          return {
            x: Math.round(bestNode.x + offX),
            y: Math.round(bestNode.y + offY),
            rotationDeg: 0,
            snapType: 'corner'
          };
        }
        const d0 = bestNode.dirs[0];
        const ang = (Math.atan2(d0.y, d0.x) * 180) / Math.PI;
        return {
          x: Math.round(bestNode.x + d0.x * hw),
          y: Math.round(bestNode.y + d0.y * hw),
          rotationDeg: Math.round(ang * 10) / 10,
          snapType: 'corner'
        };
      }

      // 2. Wall face snap
      let bestWall = null;
      let bestPerp = Infinity;
      for (let i = 0; i < walls.length; i += 1) {
        const w = walls[i];
        if (!w || !w.p1 || !w.p2) continue;
        const dx = w.p2.x - w.p1.x;
        const dy = w.p2.y - w.p1.y;
        const len = Math.hypot(dx, dy);
        if (len < 1) continue;
        const ux = dx / len;
        const uy = dy / len;
        const nx = -uy;
        const ny = ux;
        const px = rawHit.x - w.p1.x;
        const py = rawHit.y - w.p1.y;
        const along = px * ux + py * uy;
        if (along < -hw || along > len + hw) continue;
        const signedPerp = px * nx + py * ny;
        const absPerp = Math.abs(signedPerp);
        const ht = (Number(w.thicknessMm) || 120) * 0.5;
        if (absPerp <= ht + WALL_SNAP_MARGIN_MM && absPerp < bestPerp) {
          bestPerp = absPerp;
          const clampedAlong = Math.max(hw, Math.min(len - hw, along));
          const sideSign = signedPerp >= 0 ? 1 : -1;
          const cx = w.p1.x + ux * clampedAlong + nx * sideSign * (ht + hd);
          const cy = w.p1.y + uy * clampedAlong + ny * sideSign * (ht + hd);
          const ang = (Math.atan2(uy, ux) * 180) / Math.PI;
          bestWall = {
            x: Math.round(cx),
            y: Math.round(cy),
            rotationDeg: Math.round(ang * 10) / 10,
            snapType: 'wall'
          };
        }
      }
      if (bestWall) return bestWall;

      // 3. Free floor placement
      return {
        x: Math.round(rawHit.x),
        y: Math.round(rawHit.y),
        rotationDeg: 0,
        snapType: 'free'
      };
    }

    function renderPreview(snapPt) {
      clearPreview();
      if (!isActive() || !snapPt) {
        world.scheduleRender();
        return;
      }
      lastPreview = snapPt;
      const snapDoc = global.HashinState.getSnapshot().doc;
      const ceilingH = (snapDoc && snapDoc.project && Number(snapDoc.project.ceilingHeightMm)) || 2400;
      const color = snapPt.snapType === 'corner' ? 0x22c55e : (snapPt.snapType === 'wall' ? 0x38bdf8 : 0x94a3b8);

      const group = new THREE.Group();
      group.position.set(snapPt.x, snapPt.y, ceilingH * 0.5);
      group.rotation.z = (snapPt.rotationDeg * Math.PI) / 180;

      const geo = new THREE.BoxGeometry(widthMm, depthMm, ceilingH);
      const mat = new THREE.MeshStandardMaterial({
        color: color,
        transparent: true,
        opacity: 0.3,
        depthWrite: false,
        side: THREE.DoubleSide
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.renderOrder = 20;
      group.add(mesh);

      const edgeGeo = new THREE.EdgesGeometry(geo);
      const edgeMat = new THREE.LineBasicMaterial({ color: 0xf8fafc, transparent: true, opacity: 0.85, depthWrite: false });
      const edges = new THREE.LineSegments(edgeGeo, edgeMat);
      edges.renderOrder = 21;
      group.add(edges);

      previewGroup.add(group);
      world.scheduleRender();
    }

    function handleHover(clientX, clientY) {
      if (!isActive()) return;
      const rawHit = interact.raycastFloorMm(clientX, clientY);
      if (!rawHit) return;
      renderPreview(computeSnap(rawHit));
    }

    function commitAtSnap(snapPt) {
      if (!snapPt) return false;
      const snapDoc = global.HashinState.getSnapshot().doc;
      const nextDoc = JSON.parse(JSON.stringify(snapDoc));
      const ceilingH = (nextDoc.project && Number(nextDoc.project.ceilingHeightMm)) || 2400;
      const code = global.HashinSchema.nextColumnCode(nextDoc.columns);

      nextDoc.columns.push({
        id: global.HashinSchema.generateId('col'),
        code: code,
        x: snapPt.x,
        y: snapPt.y,
        widthMm: widthMm,
        depthMm: depthMm,
        heightMm: heightMm,
        rotationDeg: snapPt.rotationDeg,
        snapType: snapPt.snapType,
        zoneIds: [],
        dirtySync: false
      });

      const ok = global.HashinState.setDocument(nextDoc, { reason: 'doc' });
      if (!ok) return false;
      const label = snapPt.snapType === 'corner' ? '코너 스냅' : (snapPt.snapType === 'wall' ? '벽면 스냅' : '자유 배치');
      showToast(code + ' 배치 (' + widthMm + '×' + depthMm + ' · ' + label + ')');
      onStateChange();
      return true;
    }

    function handleTap(clientX, clientY) {
      if (!isActive()) return false;
      const rawHit = interact.raycastFloorMm(clientX, clientY);
      if (!rawHit) return false;
      return commitAtSnap(computeSnap(rawHit));
    }

    function setHeightMm(mm) {
      const n = Math.max(300, Math.min(10000, Math.round(Number(mm) || 2400)));
      heightMm = n;
      if (global.HashinStorage) global.HashinStorage.saveColumnHeight(n);
      if (lastPreview) renderPreview(lastPreview);
      return n;
    }

    function setSizeMm(w, d) {
      const nw = Math.max(MIN_SIZE_MM, Math.min(MAX_SIZE_MM, Math.round(Number(w) || 400)));
      const nd = Math.max(MIN_SIZE_MM, Math.min(MAX_SIZE_MM, Math.round(Number(d) || nw)));
      widthMm = nw;
      depthMm = nd;
      if (lastPreview) renderPreview(lastPreview);
      return { widthMm: widthMm, depthMm: depthMm };
    }

    function onKeyDown(e) {
      if (e.key !== 'Escape' || e.defaultPrevented || !isActive()) return;
      const appMenu = document.getElementById('appMenu');
      const sizePop = document.getElementById('colSizePopover');
      if ((appMenu && !appMenu.hidden) || (sizePop && !sizePop.hidden)) return;
      clearPreview();
      global.HashinState.setActiveTool('select');
      showToast('선택 도구 활성');
    }

    global.addEventListener('keydown', onKeyDown);

    return {
      isActive: isActive,
      handleHover: handleHover,
      handleTap: handleTap,
      setSizeMm: setSizeMm,
      setHeightMm: setHeightMm,
      getHeightMm: () => heightMm,
      getSizeMm: () => ({ widthMm: widthMm, depthMm: depthMm }),
      computeSnap: computeSnap,
      commitAtSnap: commitAtSnap,
      refresh: () => { if (!isActive()) clearPreview(); else if (lastPreview) renderPreview(lastPreview); },
      clearPreview: clearPreview,
      dispose: function () {
        global.removeEventListener('keydown', onKeyDown);
        clearPreview();
        world.scene.remove(previewGroup);
      }
    };
  }

  global.HashinColumnDraft = { createColumnDrafter: createColumnDrafter };
})(window);
