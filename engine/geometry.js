(function (global) {
  'use strict';

  const SYMBOL_SLOTS = 24;
  const DEFAULT_WALL_THICKNESS_MM = 120;
  const DEFAULT_WALL_HEIGHT_MM = 2400;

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
    const mat = isPreview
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

    const mesh = new THREE.Mesh(boxGeo, mat);
    mesh.renderOrder = isPreview ? 10 : 1;
    group.add(mesh);

    const edgeGeo = new THREE.EdgesGeometry(boxGeo);
    const edgeMat = new THREE.LineBasicMaterial({
      color: isPreview ? 0xf8fafc : 0xe2e8f0,
      transparent: true,
      opacity: isPreview ? 0.85 : 0.72,
      depthWrite: !isPreview
    });
    const edges = new THREE.LineSegments(edgeGeo, edgeMat);
    edges.renderOrder = isPreview ? 11 : 2;
    group.add(edges);

    if (opts.showCenterline && !isPreview) {
      const cGeo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(-len * 0.5, 0, height * 0.5 + 2),
        new THREE.Vector3(len * 0.5, 0, height * 0.5 + 2)
      ]);
      const cMat = new THREE.LineDashedMaterial({
        color: 0x64748b,
        transparent: true,
        opacity: 0.45,
        dashSize: 180,
        gapSize: 140,
        depthTest: false
      });
      const cLine = new THREE.Line(cGeo, cMat);
      cLine.name = 'wallCenterline';
      cLine.computeLineDistances();
      cLine.renderOrder = 3;
      group.add(cLine);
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
    for (let i = 0; i < walls.length; i += 1) {
      const mesh = createWallMesh(THREE, walls[i], {
        defaultHeightMm: ceilingH,
        isPreview: false,
        showCenterline: showCenter
      });
      if (mesh) world.entityGroup.add(mesh);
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
