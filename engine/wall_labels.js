(function (global) {
  'use strict';

  function wallBasis(wall) {
    if (!wall || !wall.p1 || !wall.p2) return null;
    const dx = Number(wall.p2.x) - Number(wall.p1.x);
    const dy = Number(wall.p2.y) - Number(wall.p1.y);
    const len = Math.hypot(dx, dy);
    if (len < 1) return null;
    const ux = dx / len;
    const uy = dy / len;
    const nx = -uy;
    const ny = ux;
    const thickness = Math.max(10, Number(wall.thicknessMm) || 120);
    const height = Math.max(10, Number(wall.heightMm) || 2400);
    const mx = (Number(wall.p1.x) + Number(wall.p2.x)) * 0.5;
    const my = (Number(wall.p1.y) + Number(wall.p2.y)) * 0.5;
    return { dx, dy, len, ux, uy, nx, ny, thickness, height, mx, my };
  }

  function faceNormal(basis, face) {
    const sign = face === 'back' ? -1 : 1;
    return { x: basis.nx * sign, y: basis.ny * sign };
  }

  function createWallLabels(world, interact) {
    const THREE = global.THREE;
    const overlayGroup = new THREE.Group();
    overlayGroup.name = 'wallSelectionOverlay';
    world.scene.add(overlayGroup);

    let labelLayer = document.getElementById('wallLabelLayer');
    if (!labelLayer) {
      labelLayer = document.createElement('div');
      labelLayer.id = 'wallLabelLayer';
      labelLayer.className = 'wall-label-layer';
      labelLayer.setAttribute('aria-hidden', 'true');
      const app = document.getElementById('app') || document.body;
      app.appendChild(labelLayer);
    }

    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();
    const badgePool = new Map();

    function projectPoint(x, y, z) {
      const rect = world.domElement.getBoundingClientRect();
      const v = new THREE.Vector3(x, y, z).project(world.getActiveCamera());
      return {
        x: (v.x * 0.5 + 0.5) * rect.width + rect.left,
        y: (-v.y * 0.5 + 0.5) * rect.height + rect.top,
        z: v.z,
        w: rect.width,
        h: rect.height
      };
    }

    function clearSelectionOverlay() {
      if (global.HashinGeometry && typeof global.HashinGeometry.clearGroup === 'function') {
        global.HashinGeometry.clearGroup(overlayGroup);
      }
    }

    function buildSelectionOverlay(wall, face) {
      clearSelectionOverlay();
      if (!wall) return;
      const b = wallBasis(wall);
      if (!b) return;
      const ht = b.thickness * 0.5;
      const corners = [
        { x: wall.p1.x - b.nx * ht, y: wall.p1.y - b.ny * ht },
        { x: wall.p2.x - b.nx * ht, y: wall.p2.y - b.ny * ht },
        { x: wall.p2.x + b.nx * ht, y: wall.p2.y + b.ny * ht },
        { x: wall.p1.x + b.nx * ht, y: wall.p1.y + b.ny * ht }
      ];

      const verts = [];
      const zs = [b.height + 6, 3];
      for (let zi = 0; zi < zs.length; zi += 1) {
        const z = zs[zi];
        for (let i = 0; i < 4; i += 1) {
          const a = corners[i];
          const c = corners[(i + 1) % 4];
          verts.push(a.x, a.y, z, c.x, c.y, z);
        }
      }
      for (let i = 0; i < 4; i += 1) {
        const a = corners[i];
        verts.push(a.x, a.y, 3, a.x, a.y, b.height + 6);
      }

      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
      const mat = new THREE.LineBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.96,
        depthTest: false,
        depthWrite: false
      });
      const outline = new THREE.LineSegments(geo, mat);
      outline.name = 'selectedWallOutline';
      outline.renderOrder = 75;
      overlayGroup.add(outline);

      // Viewing-direction arrow on the active side (points toward the wall face)
      if (world.getViewMode() !== 'elevation') {
        const fn = faceNormal(b, face);
        const tipDist = ht + 55;
        const baseDist = ht + 290;
        const headBaseDist = ht + 150;
        const halfHead = 72;
        const tip = { x: b.mx + fn.x * tipDist, y: b.my + fn.y * tipDist };
        const tail = { x: b.mx + fn.x * baseDist, y: b.my + fn.y * baseDist };
        const h1 = { x: b.mx + fn.x * headBaseDist + b.ux * halfHead, y: b.my + fn.y * headBaseDist + b.uy * halfHead };
        const h2 = { x: b.mx + fn.x * headBaseDist - b.ux * halfHead, y: b.my + fn.y * headBaseDist - b.uy * halfHead };
        const az = b.height + 24;

        const arrowVerts = [
          tail.x, tail.y, az, tip.x, tip.y, az
        ];
        const aGeo = new THREE.BufferGeometry();
        aGeo.setAttribute('position', new THREE.Float32BufferAttribute(arrowVerts, 3));
        const aMat = new THREE.LineBasicMaterial({
          color: 0xf8fafc,
          transparent: true,
          opacity: 0.95,
          depthTest: false,
          depthWrite: false
        });
        const shaft = new THREE.LineSegments(aGeo, aMat);
        shaft.name = 'viewDirArrowShaft';
        shaft.renderOrder = 85;
        overlayGroup.add(shaft);

        const shape = new THREE.Shape();
        shape.moveTo(tip.x, tip.y);
        shape.lineTo(h1.x, h1.y);
        shape.lineTo(h2.x, h2.y);
        shape.closePath();
        const triGeo = new THREE.ShapeGeometry(shape);
        const triMat = new THREE.MeshBasicMaterial({
          color: 0x38bdf8,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.96,
          depthTest: false,
          depthWrite: false
        });
        const tri = new THREE.Mesh(triGeo, triMat);
        tri.position.z = az;
        tri.name = 'viewDirArrow';
        tri.renderOrder = 86;
        overlayGroup.add(tri);
      }
    }

    function syncBadges() {
      const snap = global.HashinState.getSnapshot();
      const viewMode = world.getViewMode();
      const showBadges = viewMode === 'plan';
      const walls = (snap.doc && Array.isArray(snap.doc.walls)) ? snap.doc.walls : [];
      const openings = (snap.doc && Array.isArray(snap.doc.openings)) ? snap.doc.openings : [];
      const activeIds = new Set();
      const placedEntries = [];

      if (!showBadges) {
        badgePool.forEach((el) => { el.hidden = true; });
        return;
      }

      for (let i = 0; i < walls.length; i += 1) {
        const w = walls[i];
        const b = wallBasis(w);
        if (!b) continue;
        const id = w.id || ('idx_' + i);
        activeIds.add(id);

        let el = badgePool.get(id);
        if (!el) {
          el = document.createElement('span');
          el.className = 'wall-code-badge';
          labelLayer.appendChild(el);
          badgePool.set(id, el);
        }

        const isSel = snap.selectedId === w.id;
        const label = w.code || ('W' + (i + 1));
        el.textContent = label;
        el.dataset.wallId = id;
        el.dataset.wallCode = label;
        el.classList.toggle('selected', isSel);

        // Place W badges strictly INSIDE the room (opposite outward auto-dimension normal)
        const offsetMm = b.thickness * 0.5 + 170;
        let inNx = -b.nx, inNy = -b.ny;
        if (global.HashinDimAuto && global.HashinDimAuto.getOutwardNormal) {
          const out = global.HashinDimAuto.getOutwardNormal(w, global.HashinDimAuto.computeCentroid(walls));
          inNx = -out.nx; inNy = -out.ny;
        }
        const avoid = global.HashinWallLabelAvoid;
        const wp = avoid ? avoid.pickWallLabelPos(w, b, inNx, inNy, offsetMm, openings) : { x: b.mx + inNx * offsetMm, y: b.my + inNy * offsetMm };
        const sc = projectPoint(wp.x, wp.y, b.height + 10);
        const visible = sc.z >= -1 && sc.z <= 1 && sc.x >= -40 && sc.x <= global.innerWidth + 40 && sc.y >= -40 && sc.y <= global.innerHeight + 40;
        el.hidden = !visible;
        if (visible) {
          el.style.left = Math.round(sc.x) + 'px';
          el.style.top = Math.round(sc.y) + 'px';
          placedEntries.push({ el, x: sc.x, y: sc.y, tx: b.ux, ty: -b.uy });
        }
      }

      if (global.HashinWallLabelAvoid && placedEntries.length > 0) {
        global.HashinWallLabelAvoid.avoidScreenOverlaps(placedEntries);
      }

      badgePool.forEach((el, id) => {
        if (!activeIds.has(id)) {
          el.remove();
          badgePool.delete(id);
        }
      });
    }

    function findWallById(id) {
      if (!id) return null;
      const walls = (global.HashinState.getSnapshot().doc && global.HashinState.getSnapshot().doc.walls) || [];
      for (let i = 0; i < walls.length; i += 1) {
        if (walls[i].id === id) return walls[i];
      }
      return null;
    }

    function applyElevationIfNeeded() {
      const snap = global.HashinState.getSnapshot();
      if (snap.viewMode !== 'elevation') {
        world.setElevationFrame(null);
        return;
      }
      const wall = findWallById(snap.selectedId);
      if (!wall) {
        world.setElevationFrame(null);
        return;
      }
      const b = wallBasis(wall);
      if (!b) {
        world.setElevationFrame(null);
        return;
      }
      const fn = faceNormal(b, snap.selectedWallFace);
      const rect = world.domElement.getBoundingClientRect();
      const aspect = Math.max(rect.width, 1) / Math.max(rect.height, 1);
      const halfByWidth = (b.len * 0.64) / aspect;
      const halfByHeight = b.height * 0.72;
      world.setElevationFrame({
        cx: b.mx,
        cy: b.my,
        cz: b.height * 0.5,
        nx: fn.x,
        ny: fn.y,
        halfExtent: Math.max(halfByWidth, halfByHeight, 900)
      });
    }

    function applyElevationVisibility(selWall, isIsolate, isGhost) {
      if (!world.entityGroup) return;
      const children = world.entityGroup.children;
      for (let i = 0; i < children.length; i += 1) {
        const child = children[i];
        if (child.userData && child.userData.type === 'wall') {
          const mat = child.material;
          if (!isIsolate || child.userData.id === selWall.id) {
            child.visible = true;
            if (mat) {
              const changed = mat.transparent !== false || mat.depthWrite !== true;
              mat.transparent = false;
              mat.opacity = 1;
              mat.depthWrite = true;
              if (changed) mat.needsUpdate = true;
            }
          } else if (isGhost) {
            child.visible = true;
            if (mat) {
              const changed = mat.transparent !== true || mat.depthWrite !== false;
              mat.transparent = true;
              mat.opacity = 0.14;
              mat.depthWrite = false;
              if (changed) mat.needsUpdate = true;
            }
            if (THREE.EdgesGeometry) {
              const gEdgeGeo = new THREE.EdgesGeometry(child.geometry);
              const gEdgeMat = new THREE.LineBasicMaterial({
                color: 0x94a3b8,
                transparent: true,
                opacity: 0.16,
                depthWrite: false
              });
              const gEdges = new THREE.LineSegments(gEdgeGeo, gEdgeMat);
              gEdges.name = 'ghostWallOutline';
              gEdges.renderOrder = 3;
              overlayGroup.add(gEdges);
            }
          } else {
            child.visible = false;
          }
        } else if (child.name === 'wallOutlines' || child.name === 'wallCenterlines') {
          child.visible = !isIsolate;
        }
      }
      if (isIsolate && selWall && global.HashinStorage && global.HashinStorage.loadCenterlineVisible()) {
        const b = wallBasis(selWall);
        if (b) {
          const zs = [b.height + 4, -4];
          for (let zi = 0; zi < zs.length; zi += 1) {
            const cGeo = new THREE.BufferGeometry().setFromPoints([
              new THREE.Vector3(selWall.p1.x, selWall.p1.y, zs[zi]),
              new THREE.Vector3(selWall.p2.x, selWall.p2.y, zs[zi])
            ]);
            const cMat = new THREE.LineDashedMaterial({
              color: 0xf1f5f9,
              transparent: true,
              opacity: 0.9,
              dashSize: 160,
              gapSize: 110,
              depthTest: false,
              depthWrite: false
            });
            const cLine = new THREE.Line(cGeo, cMat);
            cLine.name = 'selectedWallCenterline';
            cLine.computeLineDistances();
            cLine.renderOrder = 60;
            overlayGroup.add(cLine);
          }
        }
      }
    }

    function syncAll() {
      const snap = global.HashinState.getSnapshot();
      const selWall = findWallById(snap.selectedId);
      if (snap.selectedId && !selWall) {
        const cols = (snap.doc && Array.isArray(snap.doc.columns)) ? snap.doc.columns : [];
        const beams = (snap.doc && Array.isArray(snap.doc.beams)) ? snap.doc.beams : [];
        const ops = (snap.doc && Array.isArray(snap.doc.openings)) ? snap.doc.openings : [];
        const dims = (snap.doc && Array.isArray(snap.doc.dimensions)) ? snap.doc.dimensions : [];
        const meps = (snap.doc && Array.isArray(snap.doc.mep)) ? snap.doc.mep : [];
        const isOther = cols.some((c) => c.id === snap.selectedId) || beams.some((b) => b.id === snap.selectedId) || ops.some((o) => o.id === snap.selectedId) || dims.some((d) => d.id === snap.selectedId) || meps.some((m) => m.id === snap.selectedId);
        if (!isOther) {
          global.HashinState.setSelectedId(null);
          return;
        }
      }
      const isIsolate = snap.viewMode === 'elevation' && Boolean(selWall);
      buildSelectionOverlay(selWall, snap.selectedWallFace);
      applyElevationVisibility(selWall, isIsolate, Boolean(snap.ghostMode));
      syncBadges();
      world.scheduleRender();
    }

    function handleSelectTap(clientX, clientY) {
      const snap = global.HashinState.getSnapshot();
      if (snap.appMode !== 'measure' || snap.activeTool !== 'select') return false;
      const rect = world.domElement.getBoundingClientRect();
      if (!rect.width || !rect.height) return false;
      pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointerNdc, world.getActiveCamera());
      const hits = raycaster.intersectObjects(world.entityGroup.children, true);
      let hitWallId = null;
      for (let i = 0; i < hits.length; i += 1) {
        let obj = hits[i].object;
        while (obj) {
          if (obj.userData && obj.userData.type === 'wall' && obj.userData.id) {
            hitWallId = obj.userData.id;
            break;
          }
          obj = obj.parent;
        }
        if (hitWallId) break;
      }
      global.HashinState.setSelectedId(hitWallId);
      return Boolean(hitWallId);
    }

    function deleteWallById(wallId) {
      if (!wallId) return false;
      const snap = global.HashinState.getSnapshot();
      const nextDoc = JSON.parse(JSON.stringify(snap.doc));
      const idx = nextDoc.walls.findIndex((w) => w.id === wallId);
      if (idx < 0) return false;
      const removedCode = nextDoc.walls[idx].code || '벽';
      nextDoc.walls.splice(idx, 1);
      if (Array.isArray(nextDoc.openings)) nextDoc.openings = nextDoc.openings.filter((o) => o.wallId !== wallId);
      const ok = global.HashinState.setDocument(nextDoc, { reason: 'doc' });
      if (!ok) return false;
      global.HashinState.setSelectedId(null);
      if (world.getViewMode() === 'elevation') world.setElevationFrame(null);
      if (global.HashinShell && global.HashinShell.showToast) {
        global.HashinShell.showToast(removedCode + ' 삭제됨');
      }
      return true;
    }

    if (interact && typeof interact.setSelectHandler === 'function') {
      interact.setSelectHandler(handleSelectTap);
    }
    const unsubRender = world.onAfterRender(syncBadges);

    return {
      sync: syncAll,
      applyElevation: applyElevationIfNeeded,
      handleSelectTap: handleSelectTap,
      deleteSelectedWall: () => deleteWallById(global.HashinState.getSnapshot().selectedId),
      deleteWallById: deleteWallById,
      getSelectedWall: () => findWallById(global.HashinState.getSnapshot().selectedId),
      getDebugState: () => {
        const snap = global.HashinState.getSnapshot();
        const sel = findWallById(snap.selectedId);
        return {
          selectedId: snap.selectedId,
          selectedCode: sel ? sel.code : null,
          selectedFace: snap.selectedWallFace,
          hasArrow: Boolean(overlayGroup.getObjectByName('viewDirArrow')),
          hasOutline: Boolean(overlayGroup.getObjectByName('selectedWallOutline')),
          visibleBadges: Array.from(badgePool.values()).filter((el) => !el.hidden).map((el) => el.textContent)
        };
      },
      dispose: function () {
        unsubRender();
        clearSelectionOverlay();
        world.scene.remove(overlayGroup);
        badgePool.forEach((el) => el.remove());
        badgePool.clear();
      }
    };
  }

  global.HashinWallLabels = {
    createWallLabels: createWallLabels,
    wallBasis: wallBasis,
    faceNormal: faceNormal
  };
})(window);
