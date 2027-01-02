(function (global) {
  'use strict';

  const SCHEMA_VERSION = 'hashin-std/1.0';
  const APP_VERSION = 'v0.7.0';

  const OPENING_TYPES = ['door', 'sliding', 'middle_door', 'window', 'open'];
  const REF_FACES = ['inner', 'center'];
  const PROJECT_MODES = ['full', 'partial'];
  const DIM_SOURCES = ['bosch', 'manual'];
  const MARKUP_STATUSES = ['open', 'done'];
  const MEP_CATEGORIES = ['plumbing', 'electrical', 'hvac'];
  const MEP_MOUNTS = ['floor', 'wall', 'ceiling'];
  const MEP_STATUSES = ['keep', 'demo', 'new'];
  const MEP_PREFIXES = ['P', 'E', 'A'];

  function nowIso() { return new Date().toISOString(); }

  function generateId(prefix) {
    const p = typeof prefix === 'string' && prefix.trim() ? prefix.trim() : 'id';
    if (global.crypto && typeof global.crypto.randomUUID === 'function') {
      return p + '_' + global.crypto.randomUUID().slice(0, 8);
    }
    const rnd = Math.random().toString(36).slice(2, 10);
    return p + '_' + Date.now().toString(36).slice(-4) + rnd.slice(0, 4);
  }

  function toNum(v, fb) { const n = Number(v); return Number.isFinite(n) ? n : fb; }
  function toPosNum(v, fb) { const n = Number(v); return Number.isFinite(n) && n > 0 ? n : fb; }
  function toStr(v, fb) { return typeof v === 'string' ? v : (fb || ''); }

  function parseCodeNum(c, pfx) {
    if (typeof c !== 'string') return 0;
    const m = new RegExp('^' + pfx + '(\\d+)$', 'i').exec(c.trim());
    return m ? Number(m[1]) : 0;
  }
  function parseWallCodeNumber(c) { return parseCodeNum(c, 'W'); }
  function parseColumnCodeNumber(c) { return parseCodeNum(c, 'C'); }
  function parseBeamCodeNumber(c) { return parseCodeNum(c, 'B'); }
  function parseDimensionCodeNumber(c) { return parseCodeNum(c, 'DM'); }
  function parseMepCodeNumber(c, prefix) {
    const p = MEP_PREFIXES.indexOf(String(prefix || '').toUpperCase()) >= 0 ? String(prefix).toUpperCase() : 'A';
    return parseCodeNum(c, p);
  }

  function nextCodeByPrefix(list, prefix, parseFn) {
    let maxN = 0;
    (Array.isArray(list) ? list : []).forEach((it) => {
      const n = parseFn(it && it.code, prefix);
      if (n > maxN) maxN = n;
    });
    return prefix + (maxN + 1);
  }
  function nextWallCode(walls) { return nextCodeByPrefix(walls, 'W', parseWallCodeNumber); }
  function nextColumnCode(cols) { return nextCodeByPrefix(cols, 'C', parseColumnCodeNumber); }
  function nextBeamCode(beams) { return nextCodeByPrefix(beams, 'B', parseBeamCodeNumber); }
  function nextDimensionCode(dims) { return nextCodeByPrefix(dims, 'DM', parseDimensionCodeNumber); }

  function normMepPrefix(prefix, category) {
    const p = String(prefix || '').trim().toUpperCase();
    if (MEP_PREFIXES.indexOf(p) >= 0) return p;
    if (category === 'plumbing') return 'P';
    if (category === 'electrical') return 'E';
    return 'A';
  }

  function nextMepCode(mep, prefix) {
    const p = normMepPrefix(prefix, '');
    let maxN = 0;
    (Array.isArray(mep) ? mep : []).forEach((m) => {
      if (!m) return;
      const n = parseCodeNum(m.code, p);
      if (n > maxN) maxN = n;
    });
    return p + (maxN + 1);
  }

  function assignSequentialCodes(items, prefix, parseFn) {
    const used = new Set();
    let maxN = 0;
    for (let i = 0; i < items.length; i += 1) {
      const n = parseFn(items[i].code, prefix);
      if (n > 0 && !used.has(prefix + n)) {
        items[i].code = prefix + n;
        used.add(items[i].code);
        if (n > maxN) maxN = n;
      } else {
        items[i].code = '';
      }
    }
    for (let i = 0; i < items.length; i += 1) {
      if (!items[i].code) {
        maxN += 1;
        items[i].code = prefix + maxN;
        used.add(items[i].code);
      }
    }
  }

  function normOpeningKind(v) {
    if (v === 'window') return 'window';
    if (v === 'open') return 'open';
    return 'door';
  }

  function parseOpeningCodeNumber(code, kind) {
    const k = normOpeningKind(kind);
    return parseCodeNum(code, k === 'window' ? 'WN' : (k === 'open' ? 'OP' : 'D'));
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
      const id = (typeof item.id === 'string' && item.id.trim()) ? item.id.trim() : generateId(prefix);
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
      mep: [],
      objects: [],
      dimensions: [],
      markups: []
    };
  }

  function normalizeZone(z) {
    if (global.HashinZones && global.HashinZones.normalizeZone) return global.HashinZones.normalizeZone(z);
    return { id: z.id, name: toStr(z.name, '구역'), floorLevelMm: toNum(z.floorLevelMm, 0), ceilingMm: toNum(z.ceilingMm, 2300), wallIds: Array.isArray(z.wallIds) ? z.wallIds.slice() : [], xMm: toNum(z.xMm, 0), yMm: toNum(z.yMm, 0), note: toStr(z.note, ''), color: toStr(z.color, '#38bdf8'), visible: z.visible !== false, ghost: Boolean(z.ghost) };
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
    const rawCode = toStr(c.code, '').trim();
    const snapType = (c.snapType === 'corner' || c.snapType === 'wall' || c.snapType === 'free') ? c.snapType : 'free';
    return {
      id: c.id,
      code: /^C\d+$/i.test(rawCode) ? ('C' + Number(rawCode.slice(1))) : '',
      x: Number.isFinite(Number(c.x)) ? Number(c.x) : toNum(pos.x, 0),
      y: Number.isFinite(Number(c.y)) ? Number(c.y) : toNum(pos.y, 0),
      widthMm: toPosNum(c.widthMm != null ? c.widthMm : c.w, 400),
      depthMm: toPosNum(c.depthMm != null ? c.depthMm : c.d, 400),
      heightMm: toPosNum(c.heightMm, 2400),
      rotationDeg: Number.isFinite(Number(c.rotationDeg)) ? Number(c.rotationDeg) : toNum(c.rotZ, 0),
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

  function normalizeMep(m) {
    const category = MEP_CATEGORIES.indexOf(m.category) >= 0 ? m.category : 'hvac';
    const rawCode = toStr(m.code, '').trim().toUpperCase();
    const codeMatch = /^([PEA])(\d+)$/.exec(rawCode);
    const prefix = codeMatch ? codeMatch[1] : normMepPrefix(m.prefix, category);
    const mount = MEP_MOUNTS.indexOf(m.mount) >= 0 ? m.mount : 'floor';
    const status = MEP_STATUSES.indexOf(m.status) >= 0 ? m.status : 'keep';
    const defaultTag = category === 'plumbing' ? 'MEP_배관' : (category === 'electrical' ? 'MEP_전기' : (m.type === 'free_box' ? 'EX_기존' : 'MEP_공조'));
    const out = {
      id: m.id,
      code: codeMatch ? (prefix + Number(codeMatch[2])) : '',
      category: category,
      type: toStr(m.type, 'free_box'),
      tag: toStr(m.tag, defaultTag),
      mount: mount,
      hostWallId: toStr(m.hostWallId, '').trim(),
      wallOffsetMm: Math.round(toNum(m.wallOffsetMm, 0)),
      x: Math.round(toNum(m.x, 0)),
      y: Math.round(toNum(m.y, 0)),
      elevZ: Math.max(0, Math.round(toNum(m.elevZ, 0))),
      widthMm: toPosNum(m.widthMm, 200),
      depthMm: toPosNum(m.depthMm, 120),
      heightMm: toPosNum(m.heightMm, 200),
      rotDeg: toNum(m.rotDeg, 0),
      status: status,
      memo: toStr(m.memo, '').trim().slice(0, 120)
    };
    if (!out.hostWallId) delete out.hostWallId;
    return out;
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
    if (typeof obj.wallId === 'string' && obj.wallId.trim()) out.wallId = obj.wallId.trim();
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
    if (typeof dim.offsetMm === 'number' && Number.isFinite(dim.offsetMm)) out.offsetMm = Math.round(dim.offsetMm);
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

  function assignMepCodes(items) {
    const used = new Set();
    const maxByPfx = { P: 0, E: 0, A: 0 };
    for (let i = 0; i < items.length; i += 1) {
      const m = items[i];
      const pfx = normMepPrefix(m.code ? m.code.charAt(0) : '', m.category);
      const n = parseCodeNum(m.code, pfx);
      if (n > 0 && !used.has(pfx + n)) {
        m.code = pfx + n;
        used.add(m.code);
        if (n > maxByPfx[pfx]) maxByPfx[pfx] = n;
      } else {
        m.code = '';
      }
    }
    for (let i = 0; i < items.length; i += 1) {
      const m = items[i];
      if (!m.code) {
        const pfx = normMepPrefix('', m.category);
        maxByPfx[pfx] += 1;
        m.code = pfx + maxByPfx[pfx];
        used.add(m.code);
      }
    }
  }

  function validateDocument(input) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) {
      return { valid: false, errors: ['문서 형식이 올바르지 않습니다.'], document: null };
    }
    const incomingSchema = input.schemaVersion || input.schema;
    if (incomingSchema !== SCHEMA_VERSION) {
      return { valid: false, errors: ['지원하지 않는 스키마 버전입니다: ' + String(incomingSchema || '(없음)')], document: null };
    }
    if (!input.project || typeof input.project !== 'object') {
      return { valid: false, errors: ['project 항목이 누락되었습니다.'], document: null };
    }

    const doc = createEmptyDocument(input);
    doc.zones = dedupeById(input.zones, 'zon').map(normalizeZone);
    doc.walls = dedupeById(input.walls, 'wal').map(normalizeWall);
    assignSequentialCodes(doc.walls, 'W', parseWallCodeNumber);
    doc.columns = dedupeById(input.columns, 'col').map(normalizeColumn);
    assignSequentialCodes(doc.columns, 'C', parseColumnCodeNumber);
    doc.beams = dedupeById(input.beams, 'bm').map(normalizeBeam);
    assignSequentialCodes(doc.beams, 'B', parseBeamCodeNumber);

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

    doc.mep = dedupeById(input.mep, 'mep').map(normalizeMep);
    assignMepCodes(doc.mep);
    doc.objects = dedupeById(input.objects, 'obj').map(normalizeObject);
    doc.dimensions = dedupeById(input.dimensions, 'dim').map(normalizeDimension);
    assignSequentialCodes(doc.dimensions, 'DM', parseDimensionCodeNumber);
    doc.markups = dedupeById(input.markups, 'mkp').map(normalizeMarkup);
    doc.project.updatedAt = nowIso();

    return { valid: true, errors: [], document: doc };
  }

  global.HashinSchema = {
    SCHEMA_VERSION,
    SCHEMA_ID: SCHEMA_VERSION,
    APP_VERSION,
    MEP_CATEGORIES,
    MEP_MOUNTS,
    MEP_STATUSES,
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
    parseMepCodeNumber,
    nextMepCode,
    createEmptyDocument,
    validateDocument
  };
})(window);
