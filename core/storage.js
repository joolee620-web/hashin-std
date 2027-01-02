(function (global) {
  'use strict';

  const STORAGE_PREFIX = 'hashin_std_v1_';
  const KEY_DOC = STORAGE_PREFIX + 'document';
  const KEY_VIEW = STORAGE_PREFIX + 'view_mode';
  const KEY_APP_MODE = STORAGE_PREFIX + 'app_mode';
  const KEY_GRID = STORAGE_PREFIX + 'grid';
  const KEY_FULLSCREEN = STORAGE_PREFIX + 'fullscreen';
  const KEY_WALL_THICKNESS = STORAGE_PREFIX + 'wall_thickness';
  const KEY_CENTERLINE = STORAGE_PREFIX + 'centerline';
  const KEY_DIMS = STORAGE_PREFIX + 'dims';
  const KEY_WALL_HEIGHT = STORAGE_PREFIX + 'wall_height';
  const KEY_COLUMN_HEIGHT = STORAGE_PREFIX + 'column_height';

  function readRaw(key) {
    try { return global.localStorage.getItem(key); } catch (err) { return null; }
  }
  function writeRaw(key, value) {
    try { global.localStorage.setItem(key, value); return true; } catch (err) { return false; }
  }
  function removeRaw(key) {
    try { global.localStorage.removeItem(key); } catch (err) {}
  }

  function saveDocument(doc) {
    const res = global.HashinSchema.validateDocument(doc);
    if (!res.valid) return false;
    return writeRaw(KEY_DOC, JSON.stringify(res.document));
  }
  function loadDocument() {
    const raw = readRaw(KEY_DOC);
    if (!raw) return null;
    try {
      const res = global.HashinSchema.validateDocument(JSON.parse(raw));
      return res.valid ? res.document : null;
    } catch (err) { return null; }
  }

  function saveViewMode(mode) {
    if (mode === 'plan' || mode === 'elevation' || mode === '3d') writeRaw(KEY_VIEW, mode);
  }
  function loadViewMode() {
    const v = readRaw(KEY_VIEW);
    return (v === 'plan' || v === 'elevation' || v === '3d') ? v : '3d';
  }

  function saveAppMode(mode) {
    if (mode === 'measure' || mode === 'meeting') writeRaw(KEY_APP_MODE, mode);
  }
  function loadAppMode() {
    return readRaw(KEY_APP_MODE) === 'meeting' ? 'meeting' : 'measure';
  }

  function saveGridVisible(visible) {
    writeRaw(KEY_GRID, visible ? '1' : '0');
  }
  function loadGridVisible() {
    const v = readRaw(KEY_GRID);
    return v === null ? true : v !== '0';
  }

  function saveFullscreenPref(enabled) {
    writeRaw(KEY_FULLSCREEN, enabled ? '1' : '0');
  }
  function loadFullscreenPref() {
    return readRaw(KEY_FULLSCREEN) === '1';
  }

  function saveWallThickness(mm) {
    const n = Math.max(10, Math.min(1000, Math.round(Number(mm) || 120)));
    writeRaw(KEY_WALL_THICKNESS, String(n));
    return n;
  }
  function loadWallThickness() {
    const v = Number(readRaw(KEY_WALL_THICKNESS));
    return Number.isFinite(v) && v >= 10 && v <= 1000 ? Math.round(v) : 120;
  }

  function saveCenterlineVisible(visible) {
    writeRaw(KEY_CENTERLINE, visible ? '1' : '0');
  }
  function loadCenterlineVisible() {
    return readRaw(KEY_CENTERLINE) === '1';
  }

  function saveDimsVisible(visible) {
    writeRaw(KEY_DIMS, visible ? '1' : '0');
  }
  function loadDimsVisible() {
    return readRaw(KEY_DIMS) !== '0';
  }

  function saveWallHeight(mm) {
    const n = Math.max(300, Math.min(10000, Math.round(Number(mm) || 2400)));
    writeRaw(KEY_WALL_HEIGHT, String(n));
    return n;
  }
  function loadWallHeight() {
    const v = Number(readRaw(KEY_WALL_HEIGHT));
    return Number.isFinite(v) && v >= 300 && v <= 10000 ? Math.round(v) : 2400;
  }
  function saveColumnHeight(mm) {
    const n = Math.max(300, Math.min(10000, Math.round(Number(mm) || 2400)));
    writeRaw(KEY_COLUMN_HEIGHT, String(n));
    return n;
  }
  function loadColumnHeight() {
    const v = Number(readRaw(KEY_COLUMN_HEIGHT));
    return Number.isFinite(v) && v >= 300 && v <= 10000 ? Math.round(v) : 2400;
  }

  function clearAll() {
    try {
      const toRemove = [];
      for (let i = 0; i < global.localStorage.length; i += 1) {
        const key = global.localStorage.key(i);
        if (key && key.indexOf(STORAGE_PREFIX) === 0) toRemove.push(key);
      }
      toRemove.forEach(removeRaw);
    } catch (err) {
      removeRaw(KEY_DOC); removeRaw(KEY_VIEW); removeRaw(KEY_APP_MODE);
      removeRaw(KEY_GRID); removeRaw(KEY_FULLSCREEN);
      removeRaw(KEY_WALL_THICKNESS); removeRaw(KEY_CENTERLINE);
      removeRaw(KEY_WALL_HEIGHT); removeRaw(KEY_COLUMN_HEIGHT);
    }
  }

  function exportJsonFile(doc) {
    const res = global.HashinSchema.validateDocument(doc);
    const baseDoc = res.valid ? res.document : doc;
    const outDoc = global.HashinSketchupExport ? global.HashinSketchupExport.buildExportPayload(baseDoc) : baseDoc;
    const payload = JSON.stringify(outDoc, null, 2);
    const blob = new Blob([payload], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const link = document.createElement('a');
    link.href = url;
    link.download = 'hashin_std_' + stamp + '.json';
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function parseJsonText(text) {
    let parsed;
    try { parsed = JSON.parse(text); } catch (err) {
      return { valid: false, errors: ['JSON 구문을 해석할 수 없습니다.'], document: null };
    }
    return global.HashinSchema.validateDocument(parsed);
  }

  global.HashinStorage = {
    STORAGE_PREFIX, KEY_DOC, KEY_VIEW, KEY_APP_MODE, KEY_GRID, KEY_FULLSCREEN,
    KEY_WALL_THICKNESS, KEY_CENTERLINE, KEY_DIMS, KEY_WALL_HEIGHT, KEY_COLUMN_HEIGHT,
    saveDocument, loadDocument, saveViewMode, loadViewMode,
    saveAppMode, loadAppMode, saveGridVisible, loadGridVisible,
    saveFullscreenPref, loadFullscreenPref, saveWallThickness, loadWallThickness,
    saveCenterlineVisible, loadCenterlineVisible, saveDimsVisible, loadDimsVisible, saveWallHeight, loadWallHeight,
    saveColumnHeight, loadColumnHeight, clearAll, exportJsonFile, parseJsonText
  };
})(window);
