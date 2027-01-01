(function (global) {
  'use strict';

  const TAP_SLOP_PX = 8;
  const LONG_PRESS_MS = 500;

  function attachInteractions(world) {
    const THREE = global.THREE;
    const dom = world.domElement;
    const container = dom.parentElement;
    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();
    const floorPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);

    const activePointers = new Map();
    let draftHandler = null;
    let selectHandler = null;
    let longPressHandler = null;
    let lpTimer = 0;
    let panMode = false;
    let mode = null;
    let downX = 0;
    let downY = 0;
    let downButton = 0;
    let downShift = false;
    let movedDist = 0;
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

    function isDraftingActive() {
      return Boolean(draftHandler && draftHandler.isActive && draftHandler.isActive());
    }

    function updateCursorState(isPanning) {
      if (!container) return;
      const drafting = isDraftingActive() && !panMode;
      container.classList.toggle('draft-cursor', drafting);
      container.classList.toggle('pan-cursor', !drafting && (panMode || world.getViewMode() !== '3d'));
      container.classList.toggle('is-panning', Boolean(isPanning));
    }

    function setDraftHandler(handler) {
      draftHandler = handler || null;
      updateCursorState(mode === 'pan');
    }

    function setSelectHandler(handler) {
      selectHandler = typeof handler === 'function' ? handler : null;
    }

    function setLongPressHandler(handler) {
      longPressHandler = typeof handler === 'function' ? handler : null;
    }

    function cancelLongPress() {
      if (lpTimer) { global.clearTimeout(lpTimer); lpTimer = 0; }
    }

    function setPanMode(enabled) {
      panMode = Boolean(enabled);
      updateCursorState(mode === 'pan');
      return panMode;
    }

    function isPanMode() {
      return panMode;
    }

    function raycastPlaneZ(clientX, clientY, zMm) {
      const rect = dom.getBoundingClientRect();
      if (!rect.width || !rect.height) return null;
      pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointerNdc, world.getActiveCamera());
      const zVal = Number(zMm) || 0;
      const plane = zVal === 0 ? floorPlane : new THREE.Plane(new THREE.Vector3(0, 0, 1), -zVal);
      const hit = new THREE.Vector3();
      return raycaster.ray.intersectPlane(plane, hit) ? hit : null;
    }

    function raycastFloorMm(clientX, clientY) {
      return raycastPlaneZ(clientX, clientY, 0);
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
        downX = lastX = e.clientX;
        downY = lastY = e.clientY;
        downButton = e.button;
        downShift = e.shiftKey;
        movedDist = 0;
        cancelLongPress();
        if (isDraftingActive() && !panMode && e.button === 0 && !e.shiftKey) {
          mode = 'draft-candidate';
          updateCursorState(false);
        } else if (selectHandler && !panMode && e.button === 0 && !e.shiftKey) {
          mode = shouldPan(e) ? 'select-or-pan' : 'select-or-orbit';
          updateCursorState(mode === 'select-or-pan');
        } else {
          mode = shouldPan(e) ? 'pan' : 'orbit';
          updateCursorState(mode === 'pan');
        }
        if (longPressHandler && !isDraftingActive() && !panMode && e.button === 0 && !e.shiftKey) {
          const px = e.clientX, py = e.clientY, pType = e.pointerType || 'touch';
          lpTimer = global.setTimeout(() => {
            lpTimer = 0;
            if (activePointers.size === 1 && movedDist < TAP_SLOP_PX && longPressHandler) {
              mode = 'long-press-fired';
              if (global.navigator && typeof global.navigator.vibrate === 'function') { try { global.navigator.vibrate(12); } catch (err) {} }
              longPressHandler(px, py, pType);
            }
          }, LONG_PRESS_MS);
        }
      } else if (activePointers.size === 2) {
        cancelLongPress();
        mode = 'pinch-pan';
        if (draftHandler && typeof draftHandler.clearPreview === 'function') draftHandler.clearPreview();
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
      if (!activePointers.has(e.pointerId)) {
        if (isDraftingActive() && !panMode && draftHandler.handleHover) {
          draftHandler.handleHover(e.clientX, e.clientY, e.pointerType);
        }
        return;
      }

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
          if (isDraftingActive() && draftHandler.refresh) draftHandler.refresh();
        }
        return;
      }

      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;
      movedDist = Math.max(movedDist, Math.hypot(e.clientX - downX, e.clientY - downY));
      if (movedDist >= TAP_SLOP_PX) cancelLongPress();
      if (mode === 'long-press-fired') return;

      if (mode === 'draft-candidate') {
        if (isDraftingActive() && draftHandler.handleHover) {
          draftHandler.handleHover(e.clientX, e.clientY, e.pointerType);
        }
        if (movedDist > TAP_SLOP_PX && e.pointerType === 'mouse' && world.getViewMode() === '3d') {
          mode = 'orbit';
          world.orbitBy(dx * 0.0065, dy * 0.0065);
          if (isDraftingActive() && draftHandler.refresh) draftHandler.refresh();
        }
        return;
      }

      if (mode === 'select-or-orbit' || mode === 'select-or-pan') {
        if (movedDist > TAP_SLOP_PX) {
          mode = mode === 'select-or-pan' ? 'pan' : 'orbit';
          updateCursorState(mode === 'pan');
        } else {
          return;
        }
      }

      if (mode === 'orbit') {
        if (e.shiftKey) {
          world.panByScreenDelta(dx, dy);
        } else {
          world.orbitBy(dx * 0.0065, dy * 0.0065);
        }
        if (isDraftingActive() && draftHandler.refresh) draftHandler.refresh();
      } else if (mode === 'pan') {
        world.panByScreenDelta(dx, dy);
        if (isDraftingActive() && draftHandler.refresh) draftHandler.refresh();
      }
    }

    function onPointerUp(e) {
      cancelLongPress();
      if (mode === 'long-press-fired') {
        activePointers.delete(e.pointerId);
        if (activePointers.size === 0) { mode = null; updateCursorState(false); }
        return;
      }
      const wasDraft = mode === 'draft-candidate' && activePointers.size === 1;
      const wasSelect = (mode === 'select-or-orbit' || mode === 'select-or-pan') && activePointers.size === 1;
      const isTap = movedDist <= TAP_SLOP_PX && downButton === 0 && !downShift;
      activePointers.delete(e.pointerId);

      if (wasDraft && isTap && isDraftingActive() && !panMode && draftHandler.handleTap) {
        draftHandler.handleTap(e.clientX, e.clientY, e.pointerType);
      } else if (wasSelect && isTap && selectHandler && !panMode && !isDraftingActive()) {
        selectHandler(e.clientX, e.clientY);
      }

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
      cancelLongPress();
      e.preventDefault();
      const factor = e.deltaY > 0 ? 1.1 : 0.9;
      world.zoomBy(factor);
      if (isDraftingActive() && draftHandler.refresh) draftHandler.refresh();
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
      raycastPlaneZ: raycastPlaneZ,
      setDraftHandler: setDraftHandler,
      setSelectHandler: setSelectHandler,
      setLongPressHandler: setLongPressHandler,
      setPanMode: setPanMode,
      isPanMode: isPanMode,
      syncCursor: () => updateCursorState(mode === 'pan'),
      dispose: function () {
        cancelLongPress();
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
