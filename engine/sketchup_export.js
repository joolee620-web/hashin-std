(function (global) {
  'use strict';

  const TAG_MAP = {
    walls: 'HS_WALL',
    openings: 'HS_OPENING',
    structure: 'HS_STRUCT',
    mep_plumbing: 'MEP_배관',
    mep_electrical: 'MEP_전기',
    mep_hvac: 'MEP_공조',
    existing: 'EX_기존',
    zones: 'HS_ZONE'
  };

  function resolveMepTag(m) {
    if (m && m.status === 'keep') return TAG_MAP.existing;
    const cat = String((m && m.category) || '').toLowerCase();
    if (cat === 'plumbing') return TAG_MAP.mep_plumbing;
    if (cat === 'hvac' || cat === 'etc') return TAG_MAP.mep_hvac;
    return TAG_MAP.mep_electrical;
  }

  function roundPt(p) {
    return { x: Math.round(Number(p && p.x) || 0), y: Math.round(Number(p && p.y) || 0) };
  }

  function buildExportPayload(rawDoc) {
    const doc = JSON.parse(JSON.stringify(rawDoc || {}));
    const walls = Array.isArray(doc.walls) ? doc.walls : [];
    const openings = Array.isArray(doc.openings) ? doc.openings : [];
    const columns = Array.isArray(doc.columns) ? doc.columns : [];
    const beams = Array.isArray(doc.beams) ? doc.beams : [];
    const mep = Array.isArray(doc.mep) ? doc.mep : [];
    const zones = Array.isArray(doc.zones) ? doc.zones : [];

    const openingsByWall = new Map();
    openings.forEach((o) => {
      const wid = o.wallId || '';
      if (!openingsByWall.has(wid)) openingsByWall.set(wid, []);
      openingsByWall.get(wid).push({
        id: o.id,
        code: o.code || '',
        kind: o.kind || 'door',
        widthMm: Math.round(Number(o.widthMm) || 0),
        heightMm: Math.round(Number(o.heightMm) || 0),
        sillMm: Math.round(Number(o.sillMm) || 0),
        offsetMm: Math.round(Number(o.offsetMm) || 0),
        tag: TAG_MAP.openings
      });
    });

    const wallsSummary = walls.map((w) => ({
      id: w.id,
      code: w.code || '',
      thicknessMm: Math.round(Number(w.thicknessMm) || 120),
      heightMm: Math.round(Number(w.heightMm) || 2400),
      p1: roundPt(w.p1),
      p2: roundPt(w.p2),
      tag: TAG_MAP.walls,
      openings: openingsByWall.get(w.id) || []
    }));

    const mepSummary = mep.map((m) => ({
      id: m.id,
      code: m.code || '',
      category: m.category || 'electrical',
      type: m.type || '',
      status: m.status || 'keep',
      x: Math.round(Number(m.x) || 0),
      y: Math.round(Number(m.y) || 0),
      elevZ: Math.round(Number(m.elevZ) || 0),
      tag: resolveMepTag(m)
    }));

    const zonesSummary = zones.map((z) => ({
      id: z.id,
      name: String(z.name || ''),
      floorLevelMm: Math.round(Number(z.floorLevelMm) || 0),
      ceilingMm: Math.round(Number(z.ceilingMm) || 2300),
      wallIds: Array.isArray(z.wallIds) ? z.wallIds.slice() : [],
      xMm: Math.round(Number(z.xMm) || 0),
      yMm: Math.round(Number(z.yMm) || 0),
      note: String(z.note || ''),
      tag: TAG_MAP.zones
    }));

    const appVersion = (global.HashinSchema && global.HashinSchema.APP_VERSION) || 'v0.8.0';
    doc.sketchupMeta = {
      format: 'hashin-std/1.0',
      appVersion: appVersion,
      units: 'mm',
      exportedAt: new Date().toISOString(),
      zoneSlabMesh: false,
      tags: Object.assign({}, TAG_MAP),
      counts: {
        walls: walls.length,
        openings: openings.length,
        columns: columns.length,
        beams: beams.length,
        mep: mep.length,
        zones: zones.length
      },
      wallsSummary: wallsSummary,
      mepSummary: mepSummary,
      zonesSummary: zonesSummary
    };

    return doc;
  }

  global.HashinSketchupExport = {
    TAG_MAP: TAG_MAP,
    resolveMepTag: resolveMepTag,
    buildExportPayload: buildExportPayload
  };
})(window);
