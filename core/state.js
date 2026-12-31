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
    viewMode: '3d',
    selectedId: null,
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
      viewMode: state.viewMode,
      selectedId: state.selectedId,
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
    if (opts.recordHistory !== false) {
      undoStack.push(clone(state.doc));
      if (undoStack.length > MAX_HISTORY) undoStack.shift();
      redoStack.length = 0;
    }
    state.doc = clone(nextDoc);
    state.doc.project.updatedAt = new Date().toISOString();
    emit(opts.reason || 'doc');
  }

  function resetDocument() {
    const empty = global.HashinSchema.createEmptyDocument();
    undoStack.length = 0;
    redoStack.length = 0;
    state.selectedId = null;
    state.doc = empty;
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
    state.selectedId = id || null;
    emit('selection');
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
    setViewMode,
    setMenuOpen,
    setSelectedId,
    setBleState
  };
})(window);
