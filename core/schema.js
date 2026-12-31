(function (global) {
  'use strict';

  const SCHEMA_ID = 'hashin-std/1.0';
  const APP_VERSION = 'v0.1.1';

  function nowIso() {
    return new Date().toISOString();
  }

  function createEmptyDocument(overrides) {
    const src = overrides && typeof overrides === 'object' ? overrides : {};
    const projectSrc = src.project && typeof src.project === 'object' ? src.project : {};
    return {
      schema: SCHEMA_ID,
      version: APP_VERSION,
      project: {
        id: typeof projectSrc.id === 'string' && projectSrc.id.trim()
          ? projectSrc.id.trim()
          : 'proj_default',
        name: typeof projectSrc.name === 'string' ? projectSrc.name : '',
        unit: 'mm',
        ceilingHeightMm: Number.isFinite(Number(projectSrc.ceilingHeightMm)) && Number(projectSrc.ceilingHeightMm) > 0
          ? Number(projectSrc.ceilingHeightMm)
          : 2400,
        createdAt: typeof projectSrc.createdAt === 'string' ? projectSrc.createdAt : nowIso(),
        updatedAt: nowIso()
      },
      zones: [],
      walls: [],
      objects: [],
      dimensions: []
    };
  }

  function dedupeById(items) {
    if (!Array.isArray(items)) return [];
    const seen = new Set();
    const out = [];
    for (let i = 0; i < items.length; i += 1) {
      const item = items[i];
      if (!item || typeof item !== 'object') continue;
      const id = typeof item.id === 'string' && item.id.trim()
        ? item.id.trim()
        : null;
      if (id) {
        if (seen.has(id)) continue;
        seen.add(id);
      }
      out.push(item);
    }
    return out;
  }

  function dedupeStringArray(values) {
    if (!Array.isArray(values)) return [];
    const seen = new Set();
    const out = [];
    for (let i = 0; i < values.length; i += 1) {
      const v = values[i];
      if (typeof v !== 'string') continue;
      const trimmed = v.trim();
      if (!trimmed || seen.has(trimmed)) continue;
      seen.add(trimmed);
      out.push(trimmed);
    }
    return out;
  }

  function normalizeWall(wall, idx) {
    const start = wall.start && typeof wall.start === 'object' ? wall.start : {};
    const end = wall.end && typeof wall.end === 'object' ? wall.end : {};
    return {
      id: typeof wall.id === 'string' && wall.id.trim() ? wall.id.trim() : 'W' + (idx + 1),
      zoneIds: dedupeStringArray(wall.zoneIds),
      start: {
        x: Number.isFinite(Number(start.x)) ? Number(start.x) : 0,
        y: Number.isFinite(Number(start.y)) ? Number(start.y) : 0,
        z: Number.isFinite(Number(start.z)) ? Number(start.z) : 0
      },
      end: {
        x: Number.isFinite(Number(end.x)) ? Number(end.x) : 0,
        y: Number.isFinite(Number(end.y)) ? Number(end.y) : 0,
        z: Number.isFinite(Number(end.z)) ? Number(end.z) : 0
      },
      thicknessMm: Number.isFinite(Number(wall.thicknessMm)) && Number(wall.thicknessMm) > 0
        ? Number(wall.thicknessMm)
        : 100,
      heightMm: Number.isFinite(Number(wall.heightMm)) && Number(wall.heightMm) > 0
        ? Number(wall.heightMm)
        : 2400
    };
  }

  function validateDocument(input) {
    const errors = [];
    if (!input || typeof input !== 'object' || Array.isArray(input)) {
      return { valid: false, errors: ['문서 형식이 올바르지 않습니다.'], document: null };
    }
    if (input.schema !== SCHEMA_ID) {
      errors.push('지원하지 않는 스키마입니다: ' + String(input.schema || '(없음)'));
    }
    if (!input.project || typeof input.project !== 'object') {
      errors.push('project 항목이 누락되었습니다.');
    }
    if (errors.length > 0) {
      return { valid: false, errors, document: null };
    }

    const doc = createEmptyDocument(input);
    doc.zones = dedupeById(input.zones);
    doc.walls = dedupeById(input.walls).map(normalizeWall);
    doc.objects = dedupeById(input.objects);
    doc.dimensions = dedupeById(input.dimensions);
    doc.project.updatedAt = nowIso();

    return { valid: true, errors: [], document: doc };
  }

  global.HashinSchema = {
    SCHEMA_ID,
    APP_VERSION,
    createEmptyDocument,
    dedupeById,
    dedupeStringArray,
    validateDocument
  };
})(window);
