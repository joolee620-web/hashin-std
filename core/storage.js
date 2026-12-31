(function (global) {
  'use strict';

  const STORAGE_PREFIX = 'hashin_std_v1_';
  const KEY_DOC = STORAGE_PREFIX + 'document';
  const KEY_VIEW = STORAGE_PREFIX + 'view_mode';

  function readRaw(key) {
    try {
      return global.localStorage.getItem(key);
    } catch (err) {
      return null;
    }
  }

  function writeRaw(key, value) {
    try {
      global.localStorage.setItem(key, value);
      return true;
    } catch (err) {
      return false;
    }
  }

  function removeRaw(key) {
    try {
      global.localStorage.removeItem(key);
    } catch (err) {
      // ignore storage errors
    }
  }

  function saveDocument(doc) {
    return writeRaw(KEY_DOC, JSON.stringify(doc));
  }

  function loadDocument() {
    const raw = readRaw(KEY_DOC);
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw);
      const result = global.HashinSchema.validateDocument(parsed);
      return result.valid ? result.document : null;
    } catch (err) {
      return null;
    }
  }

  function saveViewMode(mode) {
    if (mode === 'plan' || mode === 'elevation' || mode === '3d') {
      writeRaw(KEY_VIEW, mode);
    }
  }

  function loadViewMode() {
    const v = readRaw(KEY_VIEW);
    return (v === 'plan' || v === 'elevation' || v === '3d') ? v : '3d';
  }

  function clearAll() {
    try {
      const toRemove = [];
      for (let i = 0; i < global.localStorage.length; i += 1) {
        const key = global.localStorage.key(i);
        if (key && key.indexOf(STORAGE_PREFIX) === 0) {
          toRemove.push(key);
        }
      }
      toRemove.forEach((key) => removeRaw(key));
    } catch (err) {
      removeRaw(KEY_DOC);
      removeRaw(KEY_VIEW);
    }
  }

  function exportJsonFile(doc) {
    const payload = JSON.stringify(doc, null, 2);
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
    try {
      parsed = JSON.parse(text);
    } catch (err) {
      return { valid: false, errors: ['JSON 구문을 해석할 수 없습니다.'], document: null };
    }
    return global.HashinSchema.validateDocument(parsed);
  }

  global.HashinStorage = {
    STORAGE_PREFIX,
    KEY_DOC,
    KEY_VIEW,
    saveDocument,
    loadDocument,
    saveViewMode,
    loadViewMode,
    clearAll,
    exportJsonFile,
    parseJsonText
  };
})(window);
