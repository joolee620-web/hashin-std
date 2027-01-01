(function (global) {
  'use strict';

  function buildOpenPlanGroup(THREE, group, op, w, thick, isSelected) {
    const hw = w * 0.5;
    const ht = thick * 0.5;
    const hitGeo = new THREE.PlaneGeometry(w, thick);
    const hitMat = new THREE.MeshBasicMaterial({
      color: isSelected ? 0x38bdf8 : 0x0b0f17,
      transparent: true,
      opacity: isSelected ? 0.28 : 0.88,
      depthWrite: false,
      side: THREE.DoubleSide
    });
    const hitMesh = new THREE.Mesh(hitGeo, hitMat);
    hitMesh.position.z = 1;
    hitMesh.userData = { type: 'opening', id: op.id };
    hitMesh.renderOrder = 43;
    group.add(hitMesh);

    const lineColor = isSelected ? 0x38bdf8 : 0xcbd5e1;
    const jambPts = [
      new THREE.Vector3(-hw, -ht, 2), new THREE.Vector3(-hw, ht, 2),
      new THREE.Vector3(hw, -ht, 2), new THREE.Vector3(hw, ht, 2)
    ];
    const jambLines = new THREE.LineSegments(
      new THREE.BufferGeometry().setFromPoints(jambPts),
      new THREE.LineBasicMaterial({ color: lineColor, transparent: true, opacity: 0.96, depthTest: false })
    );
    jambLines.name = 'openJambTicks';
    jambLines.renderOrder = 46;
    group.add(jambLines);

    const dashMat = new THREE.LineDashedMaterial({
      color: lineColor,
      dashSize: 90,
      gapSize: 60,
      transparent: true,
      opacity: isSelected ? 1 : 0.86,
      depthTest: false
    });
    [-ht, ht].forEach((yy) => {
      const seg = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-hw, yy, 2), new THREE.Vector3(hw, yy, 2)]),
        dashMat
      );
      seg.computeLineDistances();
      seg.name = 'openThresholdDash';
      seg.renderOrder = 45;
      group.add(seg);
    });
    return group;
  }

  function buildOpen3DGroup(THREE, group, op, w, h, wallThick, isSelected, isGhost) {
    const frameDepth = wallThick + 14;
    const barT = Math.max(24, Math.min(45, Math.round(Math.min(w, h) * 0.05)));
    const innerW = Math.max(40, w - barT * 2);
    const innerH = Math.max(40, h - barT);

    const frameMat = new THREE.MeshStandardMaterial({
      color: isSelected ? 0x0ea5e9 : 0x64748b,
      emissive: 0x0f172a,
      emissiveIntensity: 0.35,
      roughness: 0.6,
      metalness: 0.2,
      transparent: Boolean(isGhost),
      opacity: isGhost ? 0.14 : 1.0,
      depthWrite: !isGhost,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2
    });

    // Slim perimeter header + left/right jamb frame (no sill bar for open passage)
    const bars = [
      [w, frameDepth, barT, 0, 0, h * 0.5 - barT * 0.5],
      [barT, frameDepth, innerH, -w * 0.5 + barT * 0.5, 0, -barT * 0.5],
      [barT, frameDepth, innerH, w * 0.5 - barT * 0.5, 0, -barT * 0.5]
    ];
    for (let i = 0; i < bars.length; i += 1) {
      const b = bars[i];
      const m = new THREE.Mesh(new THREE.BoxGeometry(b[0], b[1], b[2]), frameMat);
      m.position.set(b[3], b[4], b[5]);
      m.userData = { type: 'opening', id: op.id };
      m.renderOrder = isGhost ? 1 : 6;
      group.add(m);
    }

    // Subtle dark recessed passage void on both wall faces (depth-separated, zero Z-fighting)
    const voidMat = new THREE.MeshBasicMaterial({
      color: 0x06090f,
      transparent: true,
      opacity: isGhost ? 0.10 : 0.78,
      depthWrite: false,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4
    });
    const voidGeo = new THREE.PlaneGeometry(innerW, innerH);
    const voidY = wallThick * 0.5 + 9;
    [-1, 1].forEach((sgn) => {
      const pane = new THREE.Mesh(voidGeo, voidMat);
      pane.rotation.x = Math.PI * 0.5;
      pane.position.set(0, sgn * voidY, -barT * 0.5);
      pane.name = 'openPassageVoid';
      pane.userData = { type: 'opening', id: op.id };
      pane.renderOrder = isGhost ? 2 : 7;
      group.add(pane);
    });

    const edgeColor = isSelected ? 0x38bdf8 : 0xe2e8f0;
    const edgeMat = new THREE.LineBasicMaterial({
      color: edgeColor,
      transparent: true,
      opacity: isGhost ? 0.16 : (isSelected ? 1 : 0.9),
      depthTest: !isSelected,
      depthWrite: !isGhost
    });
    const edges = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(w, frameDepth + 2, h)), edgeMat);
    edges.name = 'openingEdges';
    edges.renderOrder = isSelected ? 79 : (isGhost ? 2 : 8);
    group.add(edges);
    return group;
  }

  global.HashinOpeningOpen = { buildOpenPlanGroup, buildOpen3DGroup };
})(window);
