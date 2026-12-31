(function (global) {
  'use strict';

  function attachInteractions(world) {
    const THREE = global.THREE;
    const dom = world.domElement;
    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();
    const floorPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);

    const activePointers = new Map();
    let mode = null;
    let lastX = 0;
    let lastY = 0;
    let lastPinchDist = 0;

    function getPinchDistance() {
      const pts = Array.from(activePointers.values());
      if (pts.length < 2) return 0;
      const dx = pts[0].x - pts[1].x;
      const dy = pts[0].y - pts[1].y;
      return Math.hypot(dx, dy);
    }

    function raycastFloorMm(clientX, clientY) {
      const rect = dom.getBoundingClientRect();
      if (!rect.width || !rect.height) return null;
      pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointerNdc, world.getActiveCamera());
      const hit = new THREE.Vector3();
      return raycaster.ray.intersectPlane(floorPlane, hit) ? hit : null;
    }

    function onPointerDown(e) {
      dom.setPointerCapture(e.pointerId);
      activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (activePointers.size === 1) {
        lastX = e.clientX;
        lastY = e.clientY;
        const isPan = e.button === 1 || e.button === 2 || e.shiftKey || world.getViewMode() !== '3d';
        mode = isPan ? 'pan' : 'orbit';
      } else if (activePointers.size === 2) {
        mode = 'pinch';
        lastPinchDist = getPinchDistance();
      }
    }

    function onPointerMove(e) {
      if (!activePointers.has(e.pointerId)) return;
      activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

      if (mode === 'pinch' && activePointers.size === 2) {
        const dist = getPinchDistance();
        if (lastPinchDist > 4 && dist > 4) {
          world.zoomBy(lastPinchDist / dist);
        }
        lastPinchDist = dist;
        return;
      }

      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;

      if (mode === 'orbit') {
        world.orbitBy(dx * 0.0065, dy * 0.0065);
      } else if (mode === 'pan') {
        world.panByScreenDelta(dx, dy);
      }
    }

    function onPointerUp(e) {
      activePointers.delete(e.pointerId);
      if (activePointers.size === 0) {
        mode = null;
      } else if (activePointers.size === 1) {
        const remaining = Array.from(activePointers.values())[0];
        lastX = remaining.x;
        lastY = remaining.y;
        mode = 'pan';
      }
    }

    function onWheel(e) {
      e.preventDefault();
      const factor = e.deltaY > 0 ? 1.1 : 0.9;
      world.zoomBy(factor);
    }

    function onContextMenu(e) {
      e.preventDefault();
    }

    dom.addEventListener('pointerdown', onPointerDown);
    dom.addEventListener('pointermove', onPointerMove);
    dom.addEventListener('pointerup', onPointerUp);
    dom.addEventListener('pointercancel', onPointerUp);
    dom.addEventListener('wheel', onWheel, { passive: false });
    dom.addEventListener('contextmenu', onContextMenu);

    return {
      raycastFloorMm: raycastFloorMm,
      dispose: function () {
        dom.removeEventListener('pointerdown', onPointerDown);
        dom.removeEventListener('pointermove', onPointerMove);
        dom.removeEventListener('pointerup', onPointerUp);
        dom.removeEventListener('pointercancel', onPointerUp);
        dom.removeEventListener('wheel', onWheel);
        dom.removeEventListener('contextmenu', onContextMenu);
      }
    };
  }

  global.HashinInteract = {
    attachInteractions: attachInteractions
  };
})(window);
