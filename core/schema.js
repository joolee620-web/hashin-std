(function (global) {
  'use strict';

  const SCHEMA_VERSION = 'hashin-std/1.0';
  const APP_VERSION = 'v0.5.4';

  const OPENING_TYPES = ['door', 'sliding', 'middle_door', 'window', 'open'];
  const REF_FACES = ['inner', 'center'];
  const PROJECT_MODES = ['full', 'partial'];
  const DIM_SOURCES = ['bosch', 'manual'];
  const MARKUP_STATUSES = ['open', 'done'];

  function nowIso() {
    return new Date().toISOString();
  }

  function generateId(prefix) {
    const p = typeof prefix === 'string' && prefix.trim() ? prefix.trim() : 'id';
    if (global.crypto && typeof global.crypto.randomUUID === 'function') {
      return p + '_' + global.crypto.randomUUID().slice(0, 8);
    }
    const rnd = Math.random().toString(36).slice(2, 10);
    return p + '_' + Date.now().toString(36).slice(-4) + rnd.slice(0, 4);
  }

  function toNum(value, fallback) {
    const n = Number(value);
    return Number.isFinite(n) ? n : fallback;
  }

  function toPosNum(value, fallback) {
    const n = Number(value);
    return Number.isFinite(n) && n > 0 ? n : fallback;
  }

  function toStr(value, fallback) {
    return typeof value === 'string' ? value : (fallback || '');
  }

  function parseWallCodeNumber(c) { const m = typeof c === 'string' ? /^W(\d+)$/i.exec(c.trim()) : null; return m ? Number(m[1]) : 0; }
  function parseColumnCodeNumber(c) { const m = typeof c === 'string' ? /^C(\d+)$/i.exec(c.trim()) : null; return m ? Number(m[1]) : 0; }
  function parseBeamCodeNumber(c) { const m = typeof c === 'string' ? /^B(\d+)$/i.exec(c.trim()) : null; return m ? Number(m[1]) : 0; }

  function parseDimensionCodeNumber(code) {
    const m = typeof code === 'string' ? /^DM(\d+)$/i.exec(code.trim()) : null;
    return m ? Number(m[1]) : 0;
  }
  function nextDimensionCode(dims) {
    let maxN = 0;
    (Array.isArray(dims) ? dims : []).forEach((d) => { const n = parseDimensionCodeNumber(d && d.code); if (n > maxN) maxN = n; });
    return 'DM' + (maxN + 1);
  }

  function normOpeningKind(v) {
    if (v === 'window') return 'window';
    if (v === 'open') return 'open';
    return 'door';
  }

  function parseOpeningCodeNumber(code, kind) {
    if (typeof code !== 'string') return 0;
    const k = normOpeningKind(kind);
    const re = k === 'window' ? /^WN(\d+)$/i : (k === 'open' ? /^OP(\d+)$/i : /^D(\d+)$/i);
    const m = re.exec(code.trim());
    return m ? Number(m[1]) : 0;
  }

  function nextOpeningCode(openings, kind) {
    const k = normOpeningKind(kind);
    let maxNum = 0;
    if (Array.isArray(openings)) {
      for (let i = 0; i < openings.length; i += 1) {
        const o = openings[i];
        const okind = o ? normOpeningKind(o.kind || o.type) : 'door';
        if (okind !== k) continue;
        const n = parseOpeningCodeNumber(o && o.code, okind);
        if (n > maxNum) maxNum = n;
      }
    }
    return (k === 'window' ? 'WN' : (k === 'open' ? 'OP' : 'D')) + (maxNum + 1);
  }

  function nextBeamCode(beams) {
    let maxNum = 0;
    if (Array.isArray(beams)) {
      for (let i = 0; i < beams.length; i += 1) {
        const n = parseBeamCodeNumber(beams[i] && beams[i].code);
        if (n > maxNum) maxNum = n;
      }
    }
    return 'B' + (maxNum + 1);
  }

  function nextColumnCode(columns) {
    let maxNum = 0;
    if (Array.isArray(columns)) {
      for (let i = 0; i < columns.length; i += 1) {
        const n = parseColumnCodeNumber(columns[i] && columns[i].code);
        if (n > maxNum) maxNum = n;
      }
    }
    return 'C' + (maxNum + 1);
  }

  function nextWallCode(walls) {
    let maxNum = 0;
    if (Array.isArray(walls)) {
      for (let i = 0; i < walls.length; i += 1) {
        const n = parseWallCodeNumber(walls[i] && walls[i].code);
        if (n > maxNum) maxNum = n;
      }
    }
    return 'W' + (maxNum + 1);
  }

  function dedupeStrings(arr) {
    if (!Array.isArray(arr)) return [];
    const seen = new Set();
    const out = [];
    for (let i = 0; i < arr.length; i += 1) {
      if (typeof arr[i] !== 'string') continue;
      const v = arr[i].trim();
      if (!v || seen.has(v)) continue;
      seen.add(v);
      out.push(v);
    }
    return out;
  }

  function dedupeById(items, prefix) {
    if (!Array.isArray(items)) return [];
    const seen = new Set();
    const out = [];
    for (let i = 0; i < items.length; i += 1) {
      const item = items[i];
      if (!item || typeof item !== 'object') continue;
      const id = (typeof item.id === 'string' && item.id.trim())
        ? item.id.trim()
        : generateId(prefix);
      if (seen.has(id)) continue;
      seen.add(id);
      out.push(Object.assign({}, item, { id: id }));
    }
    return out;
  }

  function createEmptyDocument(overrides) {
    const src = overrides && typeof overrides === 'object' ? overrides : {};
    const proj = src.project && typeof src.project === 'object' ? src.project : {};
    const mode = PROJECT_MODES.indexOf(proj.mode) >= 0 ? proj.mode : 'full';
    return {
      schemaVersion: SCHEMA_VERSION,
      version: APP_VERSION,
      project: {
        id: toStr(proj.id, '').trim() || generateId('prj'),
        name: toStr(proj.name, ''),
        mode: mode,
        ceilingHeightMm: toPosNum(proj.ceilingHeightMm, 2400),
        createdAt: toStr(proj.createdAt, '') || nowIso(),
        updatedAt: nowIso()
      },
      zones: [],
      walls: [],
      columns: [],
      beams: [],
      openings: [],
      objects: [],
      dimensions: [],
      markups: []
    };
  }

  function normalizeZone(z) {
    return {
      id: z.id,
      name: toStr(z.name, '구역'),
      color: toStr(z.color, '#94a3b8'),
      visible: z.visible !== false,
      ghost: Boolean(z.ghost)
    };
  }

  function normalizeWall(w) {
    const p1 = w.p1 && typeof w.p1 === 'object' ? w.p1 : (w.start || {});
    const p2 = w.p2 && typeof w.p2 === 'object' ? w.p2 : (w.end || {});
    const rawCode = toStr(w.code, '').trim();
    return {
      id: w.id,
      code: /^W\d+$/i.test(rawCode) ? ('W' + Number(rawCode.slice(1))) : '',
      frontLabel: toStr(w.frontLabel, '').trim(),
      backLabel: toStr(w.backLabel, '').trim(),
      p1: { x: toNum(p1.x, 0), y: toNum(p1.y, 0) },
      p2: { x: toNum(p2.x, 0), y: toNum(p2.y, 0) },
      thicknessMm: toPosNum(w.thicknessMm, 120),
      heightMm: toPosNum(w.heightMm, 2400),
      referenceFace: REF_FACES.indexOf(w.referenceFace) >= 0 ? w.referenceFace : 'inner',
      zoneIds: dedupeStrings(w.zoneIds),
      dirtySync: Boolean(w.dirtySync)
    };
  }

  function normalizeColumn(c) {
    const pos = c.pos && typeof c.pos === 'object' ? c.pos : {};
    const x = Number.isFinite(Number(c.x)) ? Number(c.x) : toNum(pos.x, 0);
    const y = Number.isFinite(Number(c.y)) ? Number(c.y) : toNum(pos.y, 0);
    const widthMm = toPosNum(c.widthMm != null ? c.widthMm : c.w, 400);
    const depthMm = toPosNum(c.depthMm != null ? c.depthMm : c.d, 400);
    const rotDeg = Number.isFinite(Number(c.rotationDeg)) ? Number(c.rotationDeg) : toNum(c.rotZ, 0);
    const rawCode = toStr(c.code, '').trim();
    const snapType = (c.snapType === 'corner' || c.snapType === 'wall' || c.snapType === 'free') ? c.snapType : 'free';
    return {
      id: c.id,
      code: /^C\d+$/i.test(rawCode) ? ('C' + Number(rawCode.slice(1))) : '',
      x: x,
      y: y,
      widthMm: widthMm,
      depthMm: depthMm,
      heightMm: toPosNum(c.heightMm, 2400),
      rotationDeg: rotDeg,
      snapType: snapType,
      zoneIds: dedupeStrings(c.zoneIds),
      dirtySync: Boolean(c.dirtySync)
    };
  }

  function normalizeBeam(b) {
    const st = b.start && typeof b.start === 'object' ? b.start : (b.p1 || {});
    const en = b.end && typeof b.end === 'object' ? b.end : (b.p2 || {});
    const rawCode = toStr(b.code, '').trim();
    const ceilingMm = toPosNum(b.ceilingMm, 2400);
    const depthMm = toPosNum(b.depthMm, 400);
    return {
      id: b.id,
      code: /^B\d+$/i.test(rawCode) ? ('B' + Number(rawCode.slice(1))) : '',
      start: { x: toNum(st.x, 0), y: toNum(st.y, 0) },
      end: { x: toNum(en.x, 0), y: toNum(en.y, 0) },
      widthMm: toPosNum(b.widthMm, 200),
      depthMm: depthMm,
      ceilingMm: ceilingMm,
      bottomMm: Math.max(0, ceilingMm - depthMm),
      zoneIds: dedupeStrings(b.zoneIds),
      dirtySync: Boolean(b.dirtySync)
    };
  }

  function normalizeOpening(o) {
    const kind = normOpeningKind(o.kind || o.type);
    const rawCode = toStr(o.code, '').trim();
    const validCode = kind === 'window'
      ? (/^WN\d+$/i.test(rawCode) ? ('WN' + Number(rawCode.slice(2))) : '')
      : (kind === 'open'
        ? (/^OP\d+$/i.test(rawCode) ? ('OP' + Number(rawCode.slice(2))) : '')
        : (/^D\d+$/i.test(rawCode) ? ('D' + Number(rawCode.slice(1))) : ''));
    const defW = kind === 'door' ? 900 : 1200;
    const defH = kind === 'window' ? 1200 : 2100;
    const defS = kind === 'window' ? 900 : 0;
    return {
      id: o.id,
      code: validCode,
      kind: kind,
      wallId: toStr(o.wallId, ''),
      type: OPENING_TYPES.indexOf(o.type) >= 0 ? o.type : kind,
      offsetMm: toNum(o.offsetMm, 0),
      widthMm: toPosNum(o.widthMm, defW),
      heightMm: toPosNum(o.heightMm, defH),
      sillMm: Math.max(0, toNum(o.sillMm != null ? o.sillMm : defS, defS)),
      shape: 'rect',
      casingMm: Math.max(0, toNum(o.casingMm, 0)),
      swingSide: o.swingSide === 'back' ? 'back' : 'front',
      hingeSide: o.hingeSide === 'right' ? 'right' : 'left',
      zoneIds: dedupeStrings(o.zoneIds),
      dirtySync: Boolean(o.dirtySync)
    };
  }

  function normalizeObject(obj) {
    const pos = obj.pos && typeof obj.pos === 'object' ? obj.pos : {};
    const size = obj.size && typeof obj.size === 'object' ? obj.size : {};
    const out = {
      id: obj.id,
      trade: toStr(obj.trade, ''),
      type: toStr(obj.type, ''),
      pos: { x: toNum(pos.x, 0), y: toNum(pos.y, 0), z: toNum(pos.z, 0) },
      size: { w: toPosNum(size.w, 600), d: toPosNum(size.d, 600), h: toPosNum(size.h, 850) },
      rotZ: toNum(obj.rotZ, 0),
      materialCode: toStr(obj.materialCode, ''),
      memo: toStr(obj.memo, ''),
      tags: dedupeStrings(obj.tags),
      zoneIds: dedupeStrings(obj.zoneIds),
      dirtySync: Boolean(obj.dirtySync)
    };
    if (typeof obj.wallId === 'string' && obj.wallId.trim()) {
      out.wallId = obj.wallId.trim();
    }
    return out;
  }

  function normalizeDimension(dim) {
    const rawCode = toStr(dim.code, '').trim();
    const validCode = /^DM\d+$/i.test(rawCode) ? ('DM' + Number(rawCode.slice(2))) : '';
    const hasPts = dim.start && typeof dim.start === 'object' && dim.end && typeof dim.end === 'object';
    const out = {
      id: dim.id,
      code: validCode,
      targetId: toStr(dim.targetId, ''),
      valueMm: Math.max(0, toNum(dim.lengthMm != null ? dim.lengthMm : dim.valueMm, 0)),
      lengthMm: Math.max(0, toNum(dim.lengthMm != null ? dim.lengthMm : dim.valueMm, 0)),
      locked: Boolean(dim.locked),
      source: DIM_SOURCES.indexOf(dim.source) >= 0 ? dim.source : 'manual'
    };
    if (hasPts) {
      out.start = { x: toNum(dim.start.x, 0), y: toNum(dim.start.y, 0), z: toNum(dim.start.z, 0) };
      out.end = { x: toNum(dim.end.x, 0), y: toNum(dim.end.y, 0), z: toNum(dim.end.z, 0) };
    }
    if (typeof dim.offsetMm === 'number' && Number.isFinite(dim.offsetMm)) {
      out.offsetMm = Math.round(dim.offsetMm);
    }
    return out;
  }

  function normalizeMarkupPin(pin) {
    return {
      id: pin.id,
      x: toNum(pin.x, 0),
      y: toNum(pin.y, 0),
      note: toStr(pin.note, ''),
      status: MARKUP_STATUSES.indexOf(pin.status) >= 0 ? pin.status : 'open'
    };
  }

  function normalizeMarkup(m) {
    const pose = m.cameraPose && typeof m.cameraPose === 'object' ? m.cameraPose : {};
    const pPos = pose.pos && typeof pose.pos === 'object' ? pose.pos : {};
    const pTgt = pose.target && typeof pose.target === 'object' ? pose.target : {};
    return {
      id: m.id,
      imagePng: toStr(m.imagePng, ''),
      cameraPose: {
        mode: (pose.mode === 'plan' || pose.mode === 'elevation') ? pose.mode : '3d',
        pos: { x: toNum(pPos.x, 0), y: toNum(pPos.y, 0), z: toNum(pPos.z, 0) },
        target: { x: toNum(pTgt.x, 0), y: toNum(pTgt.y, 0), z: toNum(pTgt.z, 0) },
        orthoHalf: toPosNum(pose.orthoHalf, 5600)
      },
      pins: dedupeById(m.pins, 'pin').map(normalizeMarkupPin),
      strokes: Array.isArray(m.strokes) ? m.strokes.slice() : [],
      createdAt: toStr(m.createdAt, '') || nowIso(),
      version: toPosNum(m.version, 1),
      note: toStr(m.note, ''),
      status: MARKUP_STATUSES.indexOf(m.status) >= 0 ? m.status : 'open'
    };
  }

  function validateDocument(input) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) {
      return { valid: false, errors: ['문서 형식이 올바르지 않습니다.'], document: null };
    }
    const incomingSchema = input.schemaVersion || input.schema;
    if (incomingSchema !== SCHEMA_VERSION) {
      return {
        valid: false,
        errors: ['지원하지 않는 스키마 버전입니다: ' + String(incomingSchema || '(없음)')],
        document: null
      };
    }
    if (!input.project || typeof input.project !== 'object') {
      return { valid: false, errors: ['project 항목이 누락되었습니다.'], document: null };
    }

    const doc = createEmptyDocument(input);
    doc.zones = dedupeById(input.zones, 'zon').map(normalizeZone);
    doc.walls = dedupeById(input.walls, 'wal').map(normalizeWall);
    const usedWallCodes = new Set();
    let maxWallNum = 0;
    for (let i = 0; i < doc.walls.length; i += 1) {
      const n = parseWallCodeNumber(doc.walls[i].code);
      if (n > 0 && !usedWallCodes.has('W' + n)) {
        doc.walls[i].code = 'W' + n;
        usedWallCodes.add(doc.walls[i].code);
        if (n > maxWallNum) maxWallNum = n;
      } else {
        doc.walls[i].code = '';
      }
    }
    for (let i = 0; i < doc.walls.length; i += 1) {
      if (!doc.walls[i].code) {
        maxWallNum += 1;
        doc.walls[i].code = 'W' + maxWallNum;
        usedWallCodes.add(doc.walls[i].code);
      }
    }
    doc.columns = dedupeById(input.columns, 'col').map(normalizeColumn);
    const usedColCodes = new Set();
    let maxColNum = 0;
    for (let i = 0; i < doc.columns.length; i += 1) {
      const n = parseColumnCodeNumber(doc.columns[i].code);
      if (n > 0 && !usedColCodes.has('C' + n)) {
        doc.columns[i].code = 'C' + n;
        usedColCodes.add(doc.columns[i].code);
        if (n > maxColNum) maxColNum = n;
      } else {
        doc.columns[i].code = '';
      }
    }
    for (let i = 0; i < doc.columns.length; i += 1) {
      if (!doc.columns[i].code) {
        maxColNum += 1;
        doc.columns[i].code = 'C' + maxColNum;
        usedColCodes.add(doc.columns[i].code);
      }
    }
    doc.beams = dedupeById(input.beams, 'bm').map(normalizeBeam);
    const usedBeamCodes = new Set();
    let maxBeamNum = 0;
    for (let i = 0; i < doc.beams.length; i += 1) {
      const n = parseBeamCodeNumber(doc.beams[i].code);
      if (n > 0 && !usedBeamCodes.has('B' + n)) {
        doc.beams[i].code = 'B' + n;
        usedBeamCodes.add(doc.beams[i].code);
        if (n > maxBeamNum) maxBeamNum = n;
      } else {
        doc.beams[i].code = '';
      }
    }
    for (let i = 0; i < doc.beams.length; i += 1) {
      if (!doc.beams[i].code) {
        maxBeamNum += 1;
        doc.beams[i].code = 'B' + maxBeamNum;
        usedBeamCodes.add(doc.beams[i].code);
      }
    }
    const wallIdSet = new Set(doc.walls.map((w) => w.id));
    doc.openings = dedupeById(input.openings, 'opn').map(normalizeOpening).filter((o) => !o.wallId || wallIdSet.has(o.wallId));
    const usedOp = new Set();
    let maxD = 0, maxWN = 0, maxOP = 0;
    for (let i = 0; i < doc.openings.length; i += 1) {
      const o = doc.openings[i];
      const n = parseOpeningCodeNumber(o.code, o.kind);
      const pfx = o.kind === 'window' ? 'WN' : (o.kind === 'open' ? 'OP' : 'D');
      if (n > 0 && !usedOp.has(pfx + n)) {
        o.code = pfx + n; usedOp.add(o.code);
        if (o.kind === 'window' && n > maxWN) maxWN = n;
        else if (o.kind === 'open' && n > maxOP) maxOP = n;
        else if (o.kind === 'door' && n > maxD) maxD = n;
      } else { o.code = ''; }
    }
    for (let i = 0; i < doc.openings.length; i += 1) {
      const o = doc.openings[i];
      if (!o.code) {
        if (o.kind === 'window') { maxWN += 1; o.code = 'WN' + maxWN; }
        else if (o.kind === 'open') { maxOP += 1; o.code = 'OP' + maxOP; }
        else { maxD += 1; o.code = 'D' + maxD; }
        usedOp.add(o.code);
      }
    }
    doc.objects = dedupeById(input.objects, 'obj').map(normalizeObject);
    doc.dimensions = dedupeById(input.dimensions, 'dim').map(normalizeDimension);
    const usedDm = new Set(); let maxDm = 0;
    doc.dimensions.forEach((dm) => { const n = parseDimensionCodeNumber(dm.code); if (n > 0 && !usedDm.has('DM' + n)) { dm.code = 'DM' + n; usedDm.add(dm.code); if (n > maxDm) maxDm = n; } else dm.code = ''; });
    doc.dimensions.forEach((dm) => { if (!dm.code) { maxDm += 1; dm.code = 'DM' + maxDm; } });
    doc.markups = dedupeById(input.markups, 'mkp').map(normalizeMarkup);
    doc.project.updatedAt = nowIso();

    return { valid: true, errors: [], document: doc };
  }

  global.HashinSchema = {
    SCHEMA_VERSION,
    SCHEMA_ID: SCHEMA_VERSION,
    APP_VERSION,
    generateId,
    dedupeById,
    dedupeStrings,
    parseWallCodeNumber,
    nextWallCode,
    parseColumnCodeNumber,
    nextColumnCode,
    parseBeamCodeNumber,
    nextBeamCode,
    parseOpeningCodeNumber,
    nextOpeningCode,
    parseDimensionCodeNumber,
    nextDimensionCode,
    createEmptyDocument,
    validateDocument
  };
})(window);
