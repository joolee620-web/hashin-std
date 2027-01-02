(function (global) {
  'use strict';

  function wallLenAndBasis(w) {
    if (!w || !w.p1 || !w.p2) return null;
    const dx = Number(w.p2.x) - Number(w.p1.x);
    const dy = Number(w.p2.y) - Number(w.p1.y);
    const len = Math.hypot(dx, dy);
    if (len < 10) return null;
    return { len, x1: Number(w.p1.x), y1: Number(w.p1.y), x2: Number(w.p2.x), y2: Number(w.p2.y), ux: dx / len, uy: dy / len, nx: -dy / len, ny: dx / len, height: Number(w.heightMm) || 2400, thickness: Number(w.thicknessMm) || 120 };
  }

  function init(ctx) {
    if (global.HashinApp && global.HashinApp.wallTempDims) return global.HashinApp.wallTempDims;
    const world = ctx.world;
    const showToast = ctx.showToast || function () {};
    if (!world || world.isFallback || !global.HashinWallTempDims) return null;

    const pop = document.getElementById('wallDimEditor');
    const titleEl = document.getElementById('wdeTitle');
    const input = document.getElementById('wdeInput');
    const applyBtn = document.getElementById('wdeApplyBtn');
    const closeBtn = document.getElementById('wdeCloseBtn');
    const scopeRow = document.getElementById('wdeScopeRow');
    let activeSeg = null;
    let activeScope = 'room';

    function setScope(nextScope) {
      activeScope = nextScope === 'wall' ? 'wall' : 'room';
      if (!scopeRow) return;
      scopeRow.querySelectorAll('.wde-scope-btn').forEach((b) => {
        b.classList.toggle('is-active', b.dataset.scope === activeScope);
      });
    }

    function closeEditor() {
      activeSeg = null;
      if (pop) pop.hidden = true;
    }

    function openEditor(seg, rect) {
      if (!pop || !seg) return;
      activeSeg = seg;
      if (titleEl) titleEl.textContent = seg.title || '치수 수정';
      if (input) input.value = String(Math.round(seg.value));
      if (scopeRow) {
        scopeRow.hidden = seg.kind !== 'wallLen';
        setScope('room');
      }
      pop.hidden = false;

      const pw = pop.offsetWidth || 216;
      const ph = pop.offsetHeight || 118;
      const pad = 8;
      const cx = rect ? (rect.left + rect.width * 0.5) : global.innerWidth * 0.5;
      const cy = rect ? (rect.bottom + 8) : global.innerHeight * 0.4;
      const left = Math.max(pad, Math.min(global.innerWidth - pw - pad, Math.round(cx - pw * 0.5)));
      const top = Math.max(pad, Math.min(global.innerHeight - ph - pad, Math.round(cy)));
      pop.style.left = left + 'px';
      pop.style.top = top + 'px';
      // No auto-focus on open so touch keyboards don't cover nudge chips
    }

    function applyEdit(rawVal) {
      if (!activeSeg) return false;
      const k = activeSeg.kind;
      const allowNeg = k === 'mepX' || k === 'mepY';
      const val = Math.round(Number(rawVal));
      if (!Number.isFinite(val) || (!allowNeg && val < 0)) {
        showToast(allowNeg ? '유효한 숫자를 입력해' : '0 이상의 숫자를 입력해');
        return false;
      }
      const snap = global.HashinState.getSnapshot();
      const nextDoc = JSON.parse(JSON.stringify(snap.doc));

      // Non-wall object edits (column, beam, free MEP)
      if (k === 'colWidth' || k === 'colDepth' || k === 'colHeight') {
        const c = (nextDoc.columns || []).find((x) => x.id === activeSeg.colId);
        if (!c) { closeEditor(); return false; }
        const clamped = Math.max(50, val);
        if (k === 'colWidth') c.widthMm = clamped;
        else if (k === 'colDepth') c.depthMm = clamped;
        else c.heightMm = clamped;
      } else if (k === 'beamWidth' || k === 'beamBottom') {
        const bm = (nextDoc.beams || []).find((x) => x.id === activeSeg.beamId);
        if (!bm) { closeEditor(); return false; }
        if (k === 'beamWidth') bm.widthMm = Math.max(50, val);
        else {
          const ceil = Math.round(Number(bm.ceilingMm) || 2400);
          bm.bottomMm = Math.max(0, Math.min(ceil - 50, val));
          bm.depthMm = Math.max(50, ceil - bm.bottomMm);
        }
      } else if (k === 'mepX' || k === 'mepY') {
        const m = (nextDoc.mep || []).find((x) => x.id === activeSeg.mepId);
        if (!m) { closeEditor(); return false; }
        if (k === 'mepX') m.x = val;
        else m.y = val;
      } else {
        const wall = (nextDoc.walls || []).find((w) => w.id === activeSeg.wallId);
        const b = wallLenAndBasis(wall);
        if (!wall || !b) { closeEditor(); return false; }

        const computeInsets = global.HashinWallTempDims.computeWallInsets;
        const insets = computeInsets
          ? computeInsets(wall, b, nextDoc.walls)
          : { leftInset: 0, rightInset: 0, clearStart: 0, clearEnd: Math.round(b.len), overallClear: Math.round(b.len) };
        const useCenterRef = activeSeg.isClearLen === false && (k === 'left' || k === 'right');
        const clearStart = useCenterRef ? 0 : insets.clearStart;
        const clearEnd = useCenterRef ? Math.round(b.len) : insets.clearEnd;

        const ops = (nextDoc.openings || []).filter((o) => o && o.wallId === wall.id)
          .sort((a, c) => (Number(a.offsetMm) || b.len * 0.5) - (Number(c.offsetMm) || b.len * 0.5));
        const opWidth = (o) => { const v = Number(o.widthMm); return Number.isFinite(v) && v > 0 ? Math.round(v) : 900; };
        const opCenter = (o) => {
          const half = opWidth(o) * 0.5;
          const raw = Number(o.offsetMm) || (b.len * 0.5);
          return Math.max(half, Math.min(b.len - half, raw));
        };
        const opStart = (o) => opCenter(o) - opWidth(o) * 0.5;
        const opEnd = (o) => opCenter(o) + opWidth(o) * 0.5;

        if (k === 'wallLen') {
          if (!global.HashinWallResize || !global.HashinWallResize.resizeWallLength) { closeEditor(); return false; }
          const res = global.HashinWallResize.resizeWallLength(nextDoc, wall.id, val, Boolean(activeSeg.isClearLen), insets, { scope: activeScope });
          if (!res.ok) { showToast(res.error || '길이를 변경할 수 없어'); return false; }
        } else if (k === 'wallHeight') {
          wall.heightMm = Math.max(500, val);
        } else if (k === 'left') {
          const op = ops.find((o) => o.id === activeSeg.openingId);
          if (!op) { closeEditor(); return false; }
          const wMm = opWidth(op);
          const newStart = clearStart + val;
          const idx = ops.indexOf(op);
          const maxStart = idx < ops.length - 1 ? Math.round(opStart(ops[idx + 1]) - wMm) : Math.round(clearEnd - wMm);
          if (newStart + wMm > clearEnd) { showToast('벽 내경을 초과해'); return false; }
          const divs = global.HashinWallDividers ? global.HashinWallDividers.computeWallDividers(wall, b, nextDoc.walls, insets) : [];
          const nextDiv = divs.find((d) => d.leftFace >= Math.round(opEnd(op)) - 5);
          if (nextDiv && newStart + wMm > nextDiv.leftFace) { showToast('내벽과 겹쳐'); return false; }
          if (newStart > maxStart) { showToast('인접 개구부와 겹쳐'); return false; }
          op.offsetMm = Math.round(clearStart + val + wMm * 0.5);
        } else if (k === 'right') {
          const op = ops.find((o) => o.id === activeSeg.openingId);
          if (!op) { closeEditor(); return false; }
          const wMm = opWidth(op);
          const newStart = Math.round(clearEnd - val - wMm);
          if (newStart < clearStart) { showToast('벽 내경을 초과해'); return false; }
          const idx = ops.indexOf(op);
          if (idx > 0 && newStart < Math.round(opEnd(ops[idx - 1]))) { showToast('인접 개구부와 겹쳐'); return false; }
          op.offsetMm = Math.round(clearEnd - val - wMm * 0.5);
        } else if (k === 'opToDiv') {
          const op = ops.find((o) => o.id === activeSeg.openingId);
          if (!op) { closeEditor(); return false; }
          const wMm = opWidth(op);
          const divLeft = Math.round(Number(activeSeg.dividerPos));
          const newStart = Math.round(divLeft - val - wMm);
          const idx = ops.indexOf(op);
          const prevDivs = (global.HashinWallDividers
            ? global.HashinWallDividers.computeWallDividers(wall, b, nextDoc.walls, insets) : [])
            .filter((d) => d.rightFace <= Math.round(opStart(op)) + 5);
          const minByDiv = prevDivs.length > 0 ? prevDivs[prevDivs.length - 1].rightFace : clearStart;
          const minByOp = idx > 0 ? Math.round(opEnd(ops[idx - 1])) : clearStart;
          const minStart = Math.max(clearStart, minByDiv, minByOp);
          if (newStart < minStart) { showToast('내벽과 겹쳐'); return false; }
          op.offsetMm = Math.round(divLeft - val - wMm * 0.5);
        } else if (k === 'divToOp') {
          const op = ops.find((o) => o.id === activeSeg.openingId);
          if (!op) { closeEditor(); return false; }
          const wMm = opWidth(op);
          const divRight = Math.round(Number(activeSeg.dividerPos));
          const newEnd = Math.round(divRight + val + wMm);
          const idx = ops.indexOf(op);
          const nextDivs = (global.HashinWallDividers
            ? global.HashinWallDividers.computeWallDividers(wall, b, nextDoc.walls, insets) : [])
            .filter((d) => d.leftFace >= Math.round(opEnd(op)) - 5);
          const maxByDiv = nextDivs.length > 0 ? nextDivs[0].leftFace : clearEnd;
          const maxByOp = idx < ops.length - 1 ? Math.round(opStart(ops[idx + 1])) : clearEnd;
          const maxEnd = Math.min(clearEnd, maxByDiv, maxByOp);
          if (newEnd > maxEnd) { showToast('내벽과 겹쳐'); return false; }
          op.offsetMm = Math.round(divRight + val + wMm * 0.5);
        } else if (k === 'gap') {
          const prev = ops.find((o) => o.id === activeSeg.prevOpeningId);
          const nxt = ops.find((o) => o.id === activeSeg.openingId);
          if (!prev || !nxt) { closeEditor(); return false; }
          const prevEnd = Math.round(opEnd(prev));
          const nxtW = opWidth(nxt);
          if (prevEnd + val + nxtW > clearEnd) { showToast('벽 내경을 초과해'); return false; }
          nxt.offsetMm = Math.round(prevEnd + val + nxtW * 0.5);
        } else if (k === 'width') {
          const op = ops.find((o) => o.id === activeSeg.openingId);
          if (!op) { closeEditor(); return false; }
          if (val < 100) { showToast('최소 폭은 100mm야'); return false; }
          const center = opCenter(op);
          const newStart = Math.round(center - val * 0.5);
          const newEnd = Math.round(center + val * 0.5);
          const idx = ops.indexOf(op);
          const minStart = idx > 0 ? Math.round(opEnd(ops[idx - 1])) : clearStart;
          const maxEnd = idx < ops.length - 1 ? Math.round(opStart(ops[idx + 1])) : clearEnd;
          if (newStart < clearStart || newEnd > clearEnd) { showToast('벽 내경을 초과해'); return false; }
          if (newStart < minStart || newEnd > maxEnd) { showToast('인접 개구부와 겹쳐'); return false; }
          op.widthMm = val;
        } else if (k === 'openingSill') {
          const op = ops.find((o) => o.id === activeSeg.openingId);
          if (!op) { closeEditor(); return false; }
          const maxSill = Math.max(0, Math.round(b.height - (Number(op.heightMm) || 1200)));
          op.sillMm = Math.max(0, Math.min(maxSill, val));
        } else if (k === 'mepOffset' || k === 'mepLeft' || k === 'mepRight') {
          const m = (nextDoc.mep || []).find((x) => x.id === activeSeg.mepId);
          if (!m) { closeEditor(); return false; }
          let targetOff = val;
          if (k === 'mepLeft') targetOff = clearStart + val;
          else if (k === 'mepRight') targetOff = clearEnd - val;
          const clamped = Math.max(clearStart, Math.min(clearEnd, Math.round(targetOff)));
          m.wallOffsetMm = clamped;
          const side = ((Number(m.x) - b.x1) * b.nx + (Number(m.y) - b.y1) * b.ny) >= 0 ? 1 : -1;
          const outOff = b.thickness * 0.5 + (Number(m.depthMm) || 40) * 0.5;
          m.x = Math.round(b.x1 + b.ux * clamped + b.nx * side * outOff);
          m.y = Math.round(b.y1 + b.uy * clamped + b.ny * side * outOff);
        } else if (k === 'mepZ') {
          const m = (nextDoc.mep || []).find((x) => x.id === activeSeg.mepId);
          if (!m) { closeEditor(); return false; }
          m.elevZ = Math.max(0, Math.min(Math.round(b.height), val));
        } else {
          closeEditor();
          return false;
        }
      }

      const ok = global.HashinState.setDocument(nextDoc, { reason: 'doc' });
      if (ok) {
        showToast(val.toLocaleString('ko-KR') + 'mm 적용됨');
        closeEditor();
      }
      return ok;
    }

    const tempDims = global.HashinWallTempDims.createWallTempDims(world, {
      onPillClick: openEditor
    });

    if (pop) {
      pop.addEventListener('pointerdown', (e) => e.stopPropagation());
      if (scopeRow) {
        scopeRow.querySelectorAll('.wde-scope-btn').forEach((b) => {
          b.addEventListener('click', () => setScope(b.dataset.scope));
        });
      }
      pop.querySelectorAll('.wde-nudge-btn').forEach((b) => {
        b.addEventListener('click', () => {
          if (!input) return;
          const cur = Number(input.value) || 0;
          const delta = Number(b.dataset.delta) || 0;
          input.value = String(Math.max(0, Math.round(cur + delta)));
        });
      });
    }
    if (applyBtn) applyBtn.addEventListener('click', () => { if (input) applyEdit(input.value); });
    if (closeBtn) closeBtn.addEventListener('click', closeEditor);
    if (input) {
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { e.preventDefault(); applyEdit(input.value); }
        else if (e.key === 'Escape') { e.preventDefault(); closeEditor(); }
      });
    }
    document.addEventListener('pointerdown', (e) => {
      if (pop && !pop.hidden && !pop.contains(e.target) && !e.target.closest('.temp-dim-pill') && !e.target.closest('.dim-badge.is-editable')) {
        closeEditor();
      }
    });
    document.addEventListener('click', (e) => {
      const badge = e.target && e.target.closest ? e.target.closest('.dim-badge.is-editable[data-dim-kind]') : null;
      if (!badge) return;
      if (global.HashinRoomSquareUI && global.HashinRoomSquareUI.isPicking && global.HashinRoomSquareUI.isPicking()) return;
      e.stopPropagation();
      e.preventDefault();
      const d = badge.dataset;
      openEditor({
        kind: d.dimKind,
        wallId: d.dimWallId,
        openingId: d.dimOpeningId || undefined,
        prevOpeningId: d.dimPrevOpeningId || undefined,
        value: Number(d.dimVal) || 0,
        title: d.dimTitle || '치수 수정',
        isClearLen: d.dimClear === '1'
      }, badge.getBoundingClientRect());
    });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeEditor(); });

    global.HashinState.subscribe((snap, reason) => {
      if (reason === 'selection' || reason === 'tool' || reason === 'appMode' || reason === 'view' || reason === 'reset') {
        closeEditor();
      }
      tempDims.sync();
    });

    tempDims.sync();

    const api = { tempDims, openEditor, closeEditor, applyEdit };
    if (global.HashinApp) global.HashinApp.wallTempDims = api;
    global.HashinWallDimEditor = api;
    return api;
  }

  function autoBoot() {
    let tries = 0;
    function attempt() {
      if (global.HashinApp && global.HashinApp.world && global.HashinApp.interact && global.HashinApp.mepUI) {
        init({
          world: global.HashinApp.world,
          showToast: global.HashinShell ? global.HashinShell.showToast : function () {}
        });
        return;
      }
      tries += 1;
      if (tries < 30) global.setTimeout(attempt, 25);
    }
    attempt();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', autoBoot, { once: true });
  } else {
    autoBoot();
  }
})(window);
