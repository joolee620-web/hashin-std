(function (global) {
  'use strict';

  const MAX_HISTORY = 50;

  function clone(value) {
    if (typeof global.structuredClone === 'function') {
      return global.structuredClone(value);
    }
    return JSON.parse(JSON.stringify(value));
  }

  const initialDoc = global.HashinSchema.createEmptyDocument();
  const state = {
    doc: initialDoc,
    appMode: 'measure',
    activeTool: 'select',
    activeZoneId: 'all',
    viewMode: '3d',
    selectedId: null,
    selectedWallFace: 'front',
    ghostMode: false,
    menuOpen: false,
    bleStatus: '',
    bleBadge: '연결'
  };

  const undoStack = [];
  const redoStack = [];
  const listeners = new Set();

  function emit(reason) {
    const snapshot = getSnapshot();
    listeners.forEach((fn) => {
      try {
        fn(snapshot, reason || 'update');
      } catch (err) {
        console.error('[HashinState] listener error:', err);
      }
    });
  }

  function getSnapshot() {
    return {
      doc: state.doc,
      appMode: state.appMode,
      activeTool: state.activeTool,
      activeZoneId: state.activeZoneId,
      viewMode: state.viewMode,
      selectedId: state.selectedId,
      selectedWallFace: state.selectedWallFace,
      ghostMode: state.ghostMode,
      menuOpen: state.menuOpen,
      bleStatus: state.bleStatus,
      bleBadge: state.bleBadge,
      canUndo: undoStack.length > 0,
      canRedo: redoStack.length > 0
    };
  }

  function subscribe(fn) {
    if (typeof fn !== 'function') return function () {};
    listeners.add(fn);
    return function () {
      listeners.delete(fn);
    };
  }

  function setDocument(nextDoc, options) {
    const opts = options || {};
    const validated = global.HashinSchema.validateDocument(nextDoc);
    if (!validated.valid) return false;
    if (opts.recordHistory !== false) {
      undoStack.push(clone(state.doc));
      if (undoStack.length > MAX_HISTORY) undoStack.shift();
      redoStack.length = 0;
    }
    state.doc = clone(validated.document);
    emit(opts.reason || 'doc');
    return true;
  }

  function resetDocument() {
    undoStack.length = 0;
    redoStack.length = 0;
    state.selectedId = null;
    state.selectedWallFace = 'front';
    state.ghostMode = false;
    state.activeZoneId = 'all';
    state.doc = global.HashinSchema.createEmptyDocument();
    emit('reset');
  }

  function undo() {
    if (undoStack.length === 0) return false;
    redoStack.push(clone(state.doc));
    state.doc = undoStack.pop();
    emit('undo');
    return true;
  }

  function redo() {
    if (redoStack.length === 0) return false;
    undoStack.push(clone(state.doc));
    state.doc = redoStack.pop();
    emit('redo');
    return true;
  }

  function setAppMode(mode) {
    const next = mode === 'meeting' ? 'meeting' : 'measure';
    if (state.appMode === next) return;
    state.appMode = next;
    state.activeTool = next === 'meeting' ? 'orbit' : 'select';
    emit('appMode');
  }

  function setActiveTool(tool) {
    const next = typeof tool === 'string' && tool.trim() ? tool.trim() : 'select';
    if (state.activeTool === next) return;
    state.activeTool = next;
    emit('tool');
  }

  function setActiveZoneId(zoneId) {
    const next = typeof zoneId === 'string' && zoneId.trim() ? zoneId.trim() : 'all';
    if (state.activeZoneId === next) return;
    state.activeZoneId = next;
    emit('zone');
  }

  function setViewMode(mode) {
    if (mode !== 'plan' && mode !== 'elevation' && mode !== '3d') return;
    if (state.viewMode === mode) return;
    state.viewMode = mode;
    emit('view');
  }

  function setMenuOpen(open) {
    const next = Boolean(open);
    if (state.menuOpen === next) return;
    state.menuOpen = next;
    emit('menu');
  }

  function setSelectedId(id) {
    const next = id || null;
    if (state.selectedId === next) return;
    state.selectedId = next;
    if (next) state.selectedWallFace = 'front';
    state.ghostMode = false;
    emit('selection');
  }

  function setSelectedWallFace(face) {
    const next = face === 'back' ? 'back' : 'front';
    if (state.selectedWallFace === next) return;
    state.selectedWallFace = next;
    emit('wallFace');
  }

  function setGhostMode(enabled) {
    const next = Boolean(enabled);
    if (state.ghostMode === next) return;
    state.ghostMode = next;
    emit('ghost');
  }

  function setBleState(status, badgeText) {
    state.bleStatus = status || '';
    state.bleBadge = badgeText || '연결';
    emit('ble');
  }

  global.HashinState = {
    getSnapshot,
    subscribe,
    setDocument,
    resetDocument,
    undo,
    redo,
    setAppMode,
    setActiveTool,
    setActiveZoneId,
    setViewMode,
    setMenuOpen,
    setSelectedId,
    setSelectedWallFace,
    setGhostMode,
    setBleState
  };
})(window);
