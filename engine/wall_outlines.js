(function (global) {
  'use strict';

  function lerpPt(a, b, t) {
    return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
  }

  function buildWallEdges(seg, rawWalls, ops) {
    const c = seg && seg.corners;
    if (!c || !c.p1Left || !c.p2Left || !c.p1Right || !c.p2Right) return [];
    const h = Math.max(100, Number(seg.height) || 2400);
    const verts = [];
    function edge(a, b, z) {
      if (Math.hypot(b.x - a.x, b.y - a.y) < 0.25) return;
      verts.push(a.x, a.y, z, b.x, b.y, z);
    }
    function vert(pt) {
      verts.push(pt.x, pt.y, 0, pt.x, pt.y, h);
    }
    function bottomEdgeWithGaps(p1, p2, gaps) {
      if (!gaps || gaps.length === 0) { edge(p1, p2, 0); return; }
      let cur = 0;
      for (let i = 0; i < gaps.length; i += 1) {
        if (gaps[i][0] > cur + 0.001) edge(lerpPt(p1, p2, cur), lerpPt(p1, p2, gaps[i][0]), 0);
        cur = Math.max(cur, gaps[i][1]);
      }
      if (cur < 0.999) edge(lerpPt(p1, p2, cur), p2, 0);
    }
    const gaps = (global.HashinWallCutout && rawWalls && ops)
      ? global.HashinWallCutout.getBottomGaps(seg, rawWalls, ops)
      : [];
    // Top & bottom horizontal edges on both faces (skip threshold across sill=0 openings)
    bottomEdgeWithGaps(c.p1Left, c.p2Left, gaps);
    edge(c.p1Left, c.p2Left, h);
    bottomEdgeWithGaps(c.p1Right, c.p2Right, gaps);
    edge(c.p1Right, c.p2Right, h);
    // End caps (top/bottom)
    edge(c.p1Left, c.p1Right, 0);
    edge(c.p1Left, c.p1Right, h);
    edge(c.p2Left, c.p2Right, 0);
    edge(c.p2Left, c.p2Right, h);
    // 4 vertical corner edges belonging to this wall
    vert(c.p1Left);
    vert(c.p1Right);
    vert(c.p2Left);
    vert(c.p2Right);
    return verts;
  }

  function syncOutlines(THREE, world, segs, makeOutlineMaterial, rawWalls, ops) {
    if (!THREE || !world || !world.entityGroup) return;
    const outlineGroup = new THREE.Group();
    outlineGroup.name = 'wallOutlinesGroup';
    const mat = makeOutlineMaterial(THREE, false);
    const list = Array.isArray(segs) ? segs : [];
    for (let i = 0; i < list.length; i += 1) {
      const s = list[i];
      const verts = buildWallEdges(s, rawWalls, ops);
      if (verts.length === 0) continue;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
      const ln = new THREE.LineSegments(geo, mat);
      ln.name = 'wallOutline_' + (s.wallId || i);
      ln.renderOrder = 2;
      ln.userData = { type: 'wallOutline', wallId: s.wallId || '' };
      outlineGroup.add(ln);
    }
    world.entityGroup.add(outlineGroup);
    syncVisibility(world);
  }

  function syncVisibility(world) {
    if (!world || !world.entityGroup) return;
    const hiddenSet = new Set();
    const visibleMap = new Map();
    const children = world.entityGroup.children;
    for (let i = 0; i < children.length; i += 1) {
      const ch = children[i];
      if (ch && ch.userData && ch.userData.type === 'wall' && ch.userData.id) {
        visibleMap.set(ch.userData.id, Boolean(ch.visible));
        if (!ch.visible) hiddenSet.add(ch.userData.id);
      }
    }
    const og = world.entityGroup.getObjectByName('wallOutlinesGroup');
    if (!og || !og.children) return;
    let changed = false;
    for (let i = 0; i < og.children.length; i += 1) {
      const ln = og.children[i];
      const wid = ln && ln.userData && ln.userData.wallId;
      if (!wid) continue;
      const nextVis = visibleMap.has(wid) ? visibleMap.get(wid) : !hiddenSet.has(wid);
      if (ln.visible !== nextVis) { ln.visible = nextVis; changed = true; }
    }
    if (changed && typeof world.scheduleRender === 'function') world.scheduleRender();
  }

  function autoHook() {
    let tries = 0;
    function attempt() {
      const world = global.HashinApp && global.HashinApp.world;
      if (world && typeof world.onAfterRender === 'function') {
        world.onAfterRender(() => syncVisibility(world));
        if (global.HashinState && global.HashinState.subscribe) {
          global.HashinState.subscribe(() => syncVisibility(world));
        }
        return;
      }
      tries += 1;
      if (tries < 40) global.setTimeout(attempt, 30);
    }
    attempt();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', autoHook, { once: true });
  } else {
    autoHook();
  }

  global.HashinWallOutlines = {
    syncOutlines,
    syncVisibility
  };
})(window);
