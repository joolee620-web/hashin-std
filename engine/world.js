(function (global) {
  'use strict';

  const DEG2RAD = Math.PI / 180;
  const MIN_POLAR = 1 * DEG2RAD;
  const MAX_POLAR = 179 * DEG2RAD;
  const GRID_MAJOR = 1000;
  const GRID_MINOR = 500;
  const GRID_SPAN = 48000;
  const GRID_CHUNK = 8000;

  const DEFAULT_3D = {
    theta: 42 * DEG2RAD,
    phi: 58 * DEG2RAD,
    radius: 11500,
    target: { x: 0, y: 0, z: 0 }
  };

  function createWorld(container) {
    if (!container || typeof global.THREE === 'undefined') {
      throw new Error('Three.js or viewport container is unavailable.');
    }

    const THREE = global.THREE;
    const width = Math.max(container.clientWidth || global.innerWidth, 1);
    const height = Math.max(container.clientHeight || global.innerHeight, 1);

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance'
    });
    renderer.setPixelRatio(Math.min(global.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.setClearColor(0x0b0f17, 1);
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0b0f17);
    const depthFog = new THREE.Fog(0x0b0f17, 18000, 44000);
    scene.fog = depthFog;

    const perspCamera = new THREE.PerspectiveCamera(42, width / height, 50, 140000);
    perspCamera.up.set(0, 0, 1);

    const orthoHalf = 5600;
    const orthoCamera = new THREE.OrthographicCamera(
      -orthoHalf * (width / height), orthoHalf * (width / height),
      orthoHalf, -orthoHalf, 10, 140000
    );

    const worldState = {
      viewMode: '3d',
      activeCamera: perspCamera,
      theta: DEFAULT_3D.theta,
      phi: DEFAULT_3D.phi,
      radius: DEFAULT_3D.radius,
      orthoHalf: orthoHalf,
      target: new THREE.Vector3(0, 0, 0),
      gridVisible: true,
      elevationFrame: null,
      animId: 0
    };
    const renderCallbacks = new Set();

    const gridGroup = buildInfiniteFloorGrid(THREE, GRID_SPAN, GRID_MAJOR, GRID_MINOR);
    const axesGroup = buildOriginAxes(THREE, 9000, 6000);
    const entityGroup = new THREE.Group();
    entityGroup.name = 'entities';
    scene.add(gridGroup);
    scene.add(axesGroup);
    scene.add(entityGroup);

    scene.add(new THREE.AmbientLight(0xdbeafe, 0.72));
    const sun = new THREE.DirectionalLight(0xf8fafc, 0.8);
    sun.position.set(8000, -7000, 14000);
    scene.add(sun);

    let rafId = 0;
    let disposed = false;

    function syncGridPosition() {
      const gx = Math.floor(worldState.target.x / GRID_MAJOR) * GRID_MAJOR;
      const gy = Math.floor(worldState.target.y / GRID_MAJOR) * GRID_MAJOR;
      gridGroup.position.set(gx, gy, 0);
      gridGroup.visible = worldState.gridVisible;
    }

    function updateOrthoFrustum(w, h) {
      const aspect = Math.max(w, 1) / Math.max(h, 1);
      const half = worldState.orthoHalf;
      orthoCamera.left = -half * aspect;
      orthoCamera.right = half * aspect;
      orthoCamera.top = half;
      orthoCamera.bottom = -half;
      orthoCamera.updateProjectionMatrix();
    }

    function applyCameraImmediate() {
      const t = worldState.target;
      if (worldState.viewMode === 'plan') {
        orthoCamera.up.set(0, 1, 0);
        orthoCamera.position.set(t.x, t.y, 26000);
        orthoCamera.lookAt(t.x, t.y, 0);
        orthoCamera.updateProjectionMatrix();
        worldState.activeCamera = orthoCamera;
      } else if (worldState.viewMode === 'elevation') {
        orthoCamera.up.set(0, 0, 1);
        const ef = worldState.elevationFrame;
        if (ef) {
          orthoCamera.position.set(ef.cx + ef.nx * 26000, ef.cy + ef.ny * 26000, ef.cz);
          orthoCamera.lookAt(ef.cx, ef.cy, ef.cz);
        } else {
          orthoCamera.position.set(t.x, t.y - 26000, t.z + 1200);
          orthoCamera.lookAt(t.x, t.y, t.z + 1200);
        }
        orthoCamera.updateProjectionMatrix();
        worldState.activeCamera = orthoCamera;
      } else {
        worldState.phi = Math.min(MAX_POLAR, Math.max(MIN_POLAR, worldState.phi));
        const sinP = Math.sin(worldState.phi);
        const x = t.x + worldState.radius * sinP * Math.cos(worldState.theta);
        const y = t.y - worldState.radius * sinP * Math.sin(worldState.theta);
        const z = t.z + worldState.radius * Math.cos(worldState.phi);
        perspCamera.up.set(0, 0, 1);
        perspCamera.position.set(x, y, z);
        perspCamera.lookAt(t);
        perspCamera.updateProjectionMatrix();
        worldState.activeCamera = perspCamera;
      }
      scene.fog = worldState.viewMode === '3d' ? depthFog : null;
      syncGridPosition();
    }

    function render() {
      if (disposed) return;
      renderer.render(scene, worldState.activeCamera);
      renderCallbacks.forEach((fn) => {
        try { fn(); } catch (err) { /* ignore */ }
      });
    }

    function setElevationFrame(frame) {
      if (!frame) {
        worldState.elevationFrame = null;
        applyCameraImmediate();
        render();
        return;
      }
      const rawCx = Number(frame.cx);
      const rawCy = Number(frame.cy);
      const rawCz = Number(frame.cz);
      const rawNx = Number(frame.nx);
      const rawNy = Number(frame.ny);
      worldState.elevationFrame = {
        cx: Number.isFinite(rawCx) ? rawCx : 0,
        cy: Number.isFinite(rawCy) ? rawCy : 0,
        cz: Number.isFinite(rawCz) ? rawCz : 1200,
        nx: Number.isFinite(rawNx) ? rawNx : 0,
        ny: Number.isFinite(rawNy) ? rawNy : -1
      };
      if (Number.isFinite(frame.halfExtent) && frame.halfExtent > 0) {
        worldState.orthoHalf = Math.max(600, Math.min(32000, frame.halfExtent));
        updateOrthoFrustum(container.clientWidth, container.clientHeight);
      }
      applyCameraImmediate();
      render();
    }

    function onAfterRender(fn) {
      if (typeof fn !== 'function') return function () {};
      renderCallbacks.add(fn);
      return function () { renderCallbacks.delete(fn); };
    }

    function scheduleRender() {
      if (disposed || rafId) return;
      rafId = global.requestAnimationFrame(() => { rafId = 0; render(); });
    }

    function animateTo(mode) {
      worldState.viewMode = (mode === 'plan' || mode === 'elevation') ? mode : '3d';
      applyCameraImmediate();
      render();
    }

    function orbitBy(dTheta, dPhi) {
      if (worldState.viewMode !== '3d') return;
      worldState.theta -= dTheta;
      worldState.phi = Math.min(MAX_POLAR, Math.max(MIN_POLAR, worldState.phi - dPhi));
      applyCameraImmediate();
      scheduleRender();
    }

    function setPolarDeg(deg) {
      worldState.phi = Math.min(MAX_POLAR, Math.max(MIN_POLAR, Number(deg) * DEG2RAD));
      applyCameraImmediate();
      render();
    }

    function setGridVisible(visible) {
      worldState.gridVisible = Boolean(visible);
      gridGroup.visible = worldState.gridVisible;
      render();
    }

    function zoomBy(factor) {
      const clamped = Math.max(0.5, Math.min(2.0, factor));
      if (worldState.viewMode === '3d') {
        worldState.radius = Math.max(1200, Math.min(48000, worldState.radius * clamped));
      } else {
        worldState.orthoHalf = Math.max(600, Math.min(32000, worldState.orthoHalf * clamped));
        updateOrthoFrustum(container.clientWidth, container.clientHeight);
      }
      applyCameraImmediate();
      scheduleRender();
    }

    function panByScreenDelta(dx, dy) {
      const cam = worldState.activeCamera;
      const h = Math.max(container.clientHeight, 1);
      const scale = worldState.viewMode === '3d'
        ? (2 * worldState.radius * Math.tan(perspCamera.fov * 0.5 * DEG2RAD)) / h
        : (2 * worldState.orthoHalf) / h;
      const right = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 0).normalize();
      const up = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 1).normalize();
      worldState.target.addScaledVector(right, -dx * scale);
      worldState.target.addScaledVector(up, dy * scale);
      if (worldState.viewMode === 'elevation' && worldState.elevationFrame) {
        worldState.elevationFrame.cx += (-right.x * dx + up.x * dy) * scale;
        worldState.elevationFrame.cy += (-right.y * dx + up.y * dy) * scale;
        worldState.elevationFrame.cz += (-right.z * dx + up.z * dy) * scale;
      }
      applyCameraImmediate();
      scheduleRender();
    }

    function setTarget(x, y, z) {
      worldState.target.set(Number(x) || 0, Number(y) || 0, Number(z) || 0);
      applyCameraImmediate();
      render();
    }

    function resetCamera() {
      worldState.target.set(DEFAULT_3D.target.x, DEFAULT_3D.target.y, DEFAULT_3D.target.z);
      worldState.theta = DEFAULT_3D.theta;
      worldState.phi = DEFAULT_3D.phi;
      worldState.radius = DEFAULT_3D.radius;
      worldState.orthoHalf = orthoHalf;
      updateOrthoFrustum(container.clientWidth, container.clientHeight);
      applyCameraImmediate();
      render();
    }

    function getCameraPose() {
      const p = worldState.activeCamera.position;
      const t = worldState.target;
      return {
        mode: worldState.viewMode,
        pos: { x: p.x, y: p.y, z: p.z },
        target: { x: t.x, y: t.y, z: t.z },
        orthoHalf: worldState.orthoHalf
      };
    }

    function resize() {
      const w = Math.max(container.clientWidth || global.innerWidth, 1);
      const h = Math.max(container.clientHeight || global.innerHeight, 1);
      perspCamera.aspect = w / h;
      perspCamera.updateProjectionMatrix();
      updateOrthoFrustum(w, h);
      renderer.setSize(w, h);
      applyCameraImmediate();
      render();
    }

    function dispose() {
      disposed = true;
      if (rafId) global.cancelAnimationFrame(rafId);
      renderer.dispose();
    }

    applyCameraImmediate();
    render();

    return {
      scene, entityGroup, gridGroup, renderer,
      domElement: renderer.domElement,
      getActiveCamera: () => worldState.activeCamera,
      getViewMode: () => worldState.viewMode,
      setViewMode: animateTo,
      orbitBy, setPolarDeg,
      getPolarDeg: () => worldState.phi / DEG2RAD,
      setGridVisible,
      isGridVisible: () => worldState.gridVisible,
      zoomBy, panByScreenDelta, setTarget, setElevationFrame, onAfterRender, resetCamera, getCameraPose,
      resize, render, scheduleRender, dispose,
      constants: { MIN_POLAR_DEG: 1, MAX_POLAR_DEG: 179, GRID_MAJOR_MM: GRID_MAJOR, GRID_MINOR_MM: GRID_MINOR, UNIT: 'mm' }
    };
  }

  function buildInfiniteFloorGrid(THREE, size, majorStep, minorStep) {
    const group = new THREE.Group();
    group.name = 'floorGrid';
    const half = size * 0.5;
    const minorPts = [];
    const majorPts = [];
    for (let v = -half; v <= half; v += minorStep) {
      const target = Math.abs(v % majorStep) < 0.001 ? majorPts : minorPts;
      for (let s = -half; s < half; s += GRID_CHUNK) {
        const e = Math.min(s + GRID_CHUNK, half);
        target.push(v, s, 0, v, e, 0, s, v, 0, e, v, 0);
      }
    }
    const minorGeo = new THREE.BufferGeometry();
    minorGeo.setAttribute('position', new THREE.Float32BufferAttribute(minorPts, 3));
    const minorLines = new THREE.LineSegments(
      minorGeo,
      new THREE.LineBasicMaterial({ color: 0x243247, transparent: true, opacity: 0.46, depthWrite: false })
    );
    minorLines.frustumCulled = false;
    minorLines.renderOrder = -2;
    group.add(minorLines);

    const majorGeo = new THREE.BufferGeometry();
    majorGeo.setAttribute('position', new THREE.Float32BufferAttribute(majorPts, 3));
    const majorLines = new THREE.LineSegments(
      majorGeo,
      new THREE.LineBasicMaterial({ color: 0x3b4d68, transparent: true, opacity: 0.78, depthWrite: false })
    );
    majorLines.frustumCulled = false;
    majorLines.renderOrder = -1;
    group.add(majorLines);
    return group;
  }

  function buildOriginAxes(THREE, posLen, negLen) {
    const group = new THREE.Group();
    group.name = 'originAxes';
    function makeAxis(dir, colorHex, isDashed, length) {
      const geo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(dir[0] * length, dir[1] * length, dir[2] * length)
      ]);
      const mat = isDashed
        ? new THREE.LineDashedMaterial({ color: colorHex, transparent: true, opacity: 0.48, dashSize: 220, gapSize: 180 })
        : new THREE.LineBasicMaterial({ color: colorHex });
      const line = new THREE.Line(geo, mat);
      if (isDashed) line.computeLineDistances();
      return line;
    }
    group.add(makeAxis([1, 0, 0], 0xef4444, false, posLen));
    group.add(makeAxis([0, 1, 0], 0x22c55e, false, posLen));
    group.add(makeAxis([0, 0, 1], 0x3b82f6, false, posLen * 0.6));
    group.add(makeAxis([-1, 0, 0], 0xef4444, true, negLen));
    group.add(makeAxis([0, -1, 0], 0x22c55e, true, negLen));
    group.add(makeAxis([0, 0, -1], 0x3b82f6, true, negLen * 0.45));

    const dotCanvas = document.createElement('canvas');
    dotCanvas.width = 64; dotCanvas.height = 64;
    const ctx = dotCanvas.getContext('2d');
    if (ctx) {
      ctx.beginPath(); ctx.arc(32, 32, 22, 0, Math.PI * 2);
      ctx.fillStyle = '#f8fafc'; ctx.fill();
      ctx.lineWidth = 6; ctx.strokeStyle = 'rgba(15, 23, 42, 0.9)'; ctx.stroke();
    }
    const dotGeo = new THREE.BufferGeometry();
    dotGeo.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0], 3));
    const dot = new THREE.Points(dotGeo, new THREE.PointsMaterial({
      map: new THREE.CanvasTexture(dotCanvas),
      size: 13, sizeAttenuation: false, transparent: true, depthTest: false, depthWrite: false
    }));
    dot.name = 'originDot';
    dot.renderOrder = 999;
    group.add(dot);
    return group;
  }

  global.HashinWorld = { createWorld: createWorld };
})(window);
