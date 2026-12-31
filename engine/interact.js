(function (global) {
  'use strict';

  function attachInteractions(world) {
    const THREE = global.THREE;
    const dom = world.domElement;
    const container = dom.parentElement;
    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();
    const floorPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);

    const activePointers = new Map();
    let panMode = false;
    let mode = null;
    let lastX = 0;
    let lastY = 0;
    let lastPinchDist = 0;
    let lastMidX = 0;
    let lastMidY = 0;

    function getTouchMetrics() {
      const pts = Array.from(activePointers.values());
      if (pts.length < 2) return null;
      const dx = pts[0].x - pts[1].x;
      const dy = pts[0].y - pts[1].y;
      return {
        dist: Math.hypot(dx, dy),
        midX: (pts[0].x + pts[1].x) * 0.5,
        midY: (pts[0].y + pts[1].y) * 0.5
      };
    }

    function updateCursorState(isPanning) {
      if (!container) return;
      container.classList.toggle('pan-cursor', panMode || world.getViewMode() !== '3d');
      container.classList.toggle('is-panning', Boolean(isPanning));
    }

    function setPanMode(enabled) {
      panMode = Boolean(enabled);
      updateCursorState(mode === 'pan');
      return panMode;
    }

    function isPanMode() {
      return panMode;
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

    function shouldPan(e) {
      return (
        panMode ||
        e.button === 1 ||
        e.button === 2 ||
        (e.button === 0 && e.shiftKey) ||
        world.getViewMode() !== '3d'
      );
    }

    function onPointerDown(e) {
      if (typeof dom.setPointerCapture === 'function') {
        try {
          dom.setPointerCapture(e.pointerId);
        } catch (err) {
          // ignore synthetic pointer capture failure
        }
      }
      activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

      if (activePointers.size === 1) {
        lastX = e.clientX;
        lastY = e.clientY;
        mode = shouldPan(e) ? 'pan' : 'orbit';
        updateCursorState(mode === 'pan');
      } else if (activePointers.size === 2) {
        mode = 'pinch-pan';
        const metrics = getTouchMetrics();
        if (metrics) {
          lastPinchDist = metrics.dist;
          lastMidX = metrics.midX;
          lastMidY = metrics.midY;
        }
        updateCursorState(true);
      }
    }

    function onPointerMove(e) {
      if (!activePointers.has(e.pointerId)) return;
      activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

      if (mode === 'pinch-pan' && activePointers.size >= 2) {
        const metrics = getTouchMetrics();
        if (metrics) {
          const mdx = metrics.midX - lastMidX;
          const mdy = metrics.midY - lastMidY;
          if (Math.abs(mdx) > 0 || Math.abs(mdy) > 0) {
            world.panByScreenDelta(mdx, mdy);
          }
          if (lastPinchDist > 4 && metrics.dist > 4) {
            world.zoomBy(lastPinchDist / metrics.dist);
          }
          lastPinchDist = metrics.dist;
          lastMidX = metrics.midX;
          lastMidY = metrics.midY;
        }
        return;
      }

      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;

      if (mode === 'orbit') {
        if (e.shiftKey) {
          world.panByScreenDelta(dx, dy);
        } else {
          world.orbitBy(dx * 0.0065, dy * 0.0065);
        }
      } else if (mode === 'pan') {
        world.panByScreenDelta(dx, dy);
      }
    }

    function onPointerUp(e) {
      activePointers.delete(e.pointerId);
      if (activePointers.size === 0) {
        mode = null;
        updateCursorState(false);
      } else if (activePointers.size === 1) {
        const remaining = Array.from(activePointers.values())[0];
        lastX = remaining.x;
        lastY = remaining.y;
        mode = 'pan';
        updateCursorState(true);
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
    updateCursorState(false);

    return {
      raycastFloorMm: raycastFloorMm,
      setPanMode: setPanMode,
      isPanMode: isPanMode,
      syncCursor: () => updateCursorState(mode === 'pan'),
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
