(function (global) {
  'use strict';

  const HEIGHT_MIN = 300;
  const HEIGHT_MAX = 10000;
  const LEN_MIN = 100;
  const LEN_MAX = 50000;
  const THICK_MIN = 30;
  const THICK_MAX = 600;

  function fmtLen(mm) {
    return Math.round(Number(mm) || 0).toLocaleString('en-US');
  }

  function bindHeightChip(opts) {
    const btn = document.getElementById(opts.btnId);
    const pop = document.getElementById(opts.popId);
    const input = document.getElementById(opts.inputId);
    if (!btn || !pop) return { sync: () => {}, close: () => {} };

    function close() {
      pop.hidden = true;
      btn.setAttribute('aria-expanded', 'false');
    }

    function sync(mm) {
      const val = Math.round(Number(mm) || 2400);
      btn.textContent = typeof opts.formatLabel === 'function' ? opts.formatLabel(val) : ((opts.prefix || '높이 ') + val);
      if (input && document.activeElement !== input) input.value = String(val);
      pop.querySelectorAll('.height-preset-btn[data-h]').forEach((b) => {
        b.classList.toggle('active', Number(b.dataset.h) === val);
      });
    }

    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const willOpen = pop.hidden;
      if (typeof opts.onBeforeOpen === 'function') opts.onBeforeOpen();
      pop.hidden = !willOpen;
      btn.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
    });
    pop.addEventListener('click', (e) => e.stopPropagation());
    pop.querySelectorAll('.height-preset-btn[data-h]').forEach((b) => {
      b.addEventListener('click', () => {
        const v = Number(b.dataset.h);
        const applied = opts.onChange(v);
        sync(applied != null ? applied : v);
        close();
      });
    });

    if (input && global.HashinInputCad) {
      global.HashinInputCad.bindTwoTapMmInput(input, {
        min: HEIGHT_MIN,
        max: HEIGHT_MAX,
        onCommit: (mm) => {
          const applied = opts.onChange(mm);
          sync(applied != null ? applied : mm);
          close();
        }
      });
    }

    return { sync, close };
  }

  function updateEntityHeight(listKey, id, mm, label, showToast, after) {
    const val = Math.round(Math.max(HEIGHT_MIN, Math.min(HEIGHT_MAX, Number(mm) || 2400)));
    const snap = global.HashinState.getSnapshot();
    const nextDoc = JSON.parse(JSON.stringify(snap.doc));
    const arr = nextDoc[listKey] || [];
    const idx = arr.findIndex((item) => item.id === id);
    if (idx < 0) return val;
    arr[idx].heightMm = val;
    const ok = global.HashinState.setDocument(nextDoc, { reason: 'doc' });
    if (ok && showToast) showToast(label + ' 높이 ' + val + ' mm');
    if (ok && typeof after === 'function') after(arr[idx]);
    return val;
  }

  function updateWallThickness(id, mm, label, showToast, after) {
    const val = Math.round(Math.max(THICK_MIN, Math.min(THICK_MAX, Number(mm) || 120)));
    const snap = global.HashinState.getSnapshot();
    const nextDoc = JSON.parse(JSON.stringify(snap.doc));
    const arr = nextDoc.walls || [];
    const idx = arr.findIndex((item) => item.id === id);
    if (idx < 0) return val;
    arr[idx].thicknessMm = val;
    const ok = global.HashinState.setDocument(nextDoc, { reason: 'doc' });
    if (ok && showToast) showToast(label + ' 두께 ' + val + ' mm');
    if (ok && typeof after === 'function') after(arr[idx]);
    return val;
  }

  function bindAll(ctx) {
    const wallDrafter = ctx.wallDrafter;
    const columnDrafter = ctx.columnDrafter;
    const beamDrafter = ctx.beamDrafter;
    const wallLabels = ctx.wallLabels;
    const columnView = ctx.columnView;
    const beamView = ctx.beamView;
    const showToast = ctx.showToast || function () {};

    const chips = [];
    function closeAll() {
      chips.forEach((c) => c.close());
      const blPop = document.getElementById('beamSelLenPopover');
      const blBtn = document.getElementById('beamSelLenBtn');
      if (blPop) blPop.hidden = true;
      if (blBtn) blBtn.setAttribute('aria-expanded', 'false');
    }

    // 1. Wall draft height
    const wallDraftH = bindHeightChip({
      btnId: 'wallHeightBtn', popId: 'wallHeightPopover', inputId: 'wallHeightInput',
      onBeforeOpen: closeAll,
      onChange: (mm) => {
        const applied = wallDrafter ? wallDrafter.setHeightMm(mm) : global.HashinStorage.saveWallHeight(mm);
        showToast('벽 높이: ' + applied + ' mm');
        return applied;
      }
    });
    chips.push(wallDraftH);
    wallDraftH.sync(global.HashinStorage.loadWallHeight());

    // 2. Selected wall height & thickness (#wallElevHud / long-press 수정)
    let curWallH = 2400;
    let curWallT = 120;
    const wallSelBtn = document.getElementById('wallSelHeightBtn');
    const wallSelPop = document.getElementById('wallSelHeightPopover');
    const wallThickInput = document.getElementById('wallSelThickInput');

    function formatWallBtn() {
      return curWallH + ' · T' + curWallT;
    }

    function syncWallThick(mm) {
      curWallT = Math.round(Number(mm) || 120);
      if (wallSelBtn) wallSelBtn.textContent = formatWallBtn();
      if (wallThickInput && document.activeElement !== wallThickInput) {
        wallThickInput.value = String(curWallT);
      }
      if (wallSelPop) {
        wallSelPop.querySelectorAll('.thickness-preset-btn[data-t]').forEach((b) => {
          b.classList.toggle('active', Number(b.dataset.t) === curWallT);
        });
      }
    }

    const wallSelH = bindHeightChip({
      btnId: 'wallSelHeightBtn', popId: 'wallSelHeightPopover', inputId: 'wallSelHeightInput',
      formatLabel: (mm) => {
        curWallH = mm;
        return formatWallBtn();
      },
      onBeforeOpen: closeAll,
      onChange: (mm) => {
        const w = wallLabels ? wallLabels.getSelectedWall() : null;
        if (!w) return mm;
        return updateEntityHeight('walls', w.id, mm, w.code || '벽', showToast, () => {
          if (wallLabels && global.HashinState.getSnapshot().viewMode === 'elevation') {
            wallLabels.applyElevation();
          }
        });
      }
    });
    chips.push(wallSelH);

    function commitWallThickness(mm) {
      const w = wallLabels ? wallLabels.getSelectedWall() : null;
      if (!w) return;
      const applied = updateWallThickness(w.id, mm, w.code || '벽', showToast, () => {
        if (wallLabels && global.HashinState.getSnapshot().viewMode === 'elevation') {
          wallLabels.applyElevation();
        }
      });
      syncWallThick(applied != null ? applied : mm);
      wallSelH.close();
    }

    if (wallSelPop) {
      wallSelPop.querySelectorAll('.thickness-preset-btn[data-t]').forEach((b) => {
        b.addEventListener('click', () => commitWallThickness(Number(b.dataset.t)));
      });
    }
    if (wallThickInput && global.HashinInputCad) {
      global.HashinInputCad.bindTwoTapMmInput(wallThickInput, {
        min: THICK_MIN,
        max: THICK_MAX,
        onCommit: (mm) => commitWallThickness(mm)
      });
    }

    // 3. Column draft height
    const colDraftH = bindHeightChip({
      btnId: 'colHeightBtn', popId: 'colHeightPopover', inputId: 'colHeightInput',
      onBeforeOpen: closeAll,
      onChange: (mm) => {
        const applied = columnDrafter ? columnDrafter.setHeightMm(mm) : global.HashinStorage.saveColumnHeight(mm);
        showToast('기둥 높이: ' + applied + ' mm');
        return applied;
      }
    });
    chips.push(colDraftH);
    colDraftH.sync(global.HashinStorage.loadColumnHeight());

    // 4. Selected column height (#colSelectHud)
    const colSelH = bindHeightChip({
      btnId: 'colSelHeightBtn', popId: 'colSelHeightPopover', inputId: 'colSelHeightInput',
      onBeforeOpen: closeAll,
      onChange: (mm) => {
        const c = columnView ? columnView.getSelectedColumn() : null;
        if (!c) return mm;
        return updateEntityHeight('columns', c.id, mm, c.code || '기둥', showToast);
      }
    });
    chips.push(colSelH);

    // 5. Beam draft inline length (Two-Tap)
    const beamLenInput = document.getElementById('beamLengthInput');
    if (beamLenInput && global.HashinInputCad) {
      global.HashinInputCad.bindTwoTapMmInput(beamLenInput, {
        min: LEN_MIN,
        max: LEN_MAX,
        onCommit: (mm) => {
          if (beamDrafter && beamDrafter.hasStartPoint()) {
            beamDrafter.commitLengthMm(mm);
            beamLenInput.value = '';
          } else {
            showToast('먼저 보 시작점을 탭하세요');
          }
        }
      });
    }

    // 6. Selected beam length popover (#beamSelectHud)
    const blBtn = document.getElementById('beamSelLenBtn');
    const blPop = document.getElementById('beamSelLenPopover');
    const blInput = document.getElementById('beamSelLenInput');
    if (blBtn && blPop) {
      blBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const willOpen = blPop.hidden;
        closeAll();
        if (willOpen) {
          const bm = beamView ? beamView.getSelectedBeam() : null;
          if (bm && blInput) {
            const len = Math.round(Math.hypot(bm.end.x - bm.start.x, bm.end.y - bm.start.y));
            blInput.value = String(len);
          }
          blPop.hidden = false;
          blBtn.setAttribute('aria-expanded', 'true');
        }
      });
      blPop.addEventListener('click', (e) => e.stopPropagation());
    }
    if (blInput && global.HashinInputCad) {
      global.HashinInputCad.bindTwoTapMmInput(blInput, {
        min: LEN_MIN,
        max: LEN_MAX,
        onCommit: (mm) => {
          const bm = beamView ? beamView.getSelectedBeam() : null;
          if (!bm) return;
          const dx = bm.end.x - bm.start.x;
          const dy = bm.end.y - bm.start.y;
          const curLen = Math.hypot(dx, dy);
          if (curLen < 1) return;
          const ux = dx / curLen;
          const uy = dy / curLen;
          const snap = global.HashinState.getSnapshot();
          const nextDoc = JSON.parse(JSON.stringify(snap.doc));
          const idx = (nextDoc.beams || []).findIndex((b) => b.id === bm.id);
          if (idx < 0) return;
          nextDoc.beams[idx].end = {
            x: Math.round(bm.start.x + ux * mm),
            y: Math.round(bm.start.y + uy * mm)
          };
          if (global.HashinState.setDocument(nextDoc, { reason: 'doc' })) {
            showToast((bm.code || '보') + ' 길이 ' + fmtLen(mm) + ' mm');
            closeAll();
          }
        }
      });
    }

    document.addEventListener('click', closeAll);
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') closeAll();
    });

    function syncSelectedHUDs() {
      const w = wallLabels ? wallLabels.getSelectedWall() : null;
      if (w) { curWallT = Math.round(Number(w.thicknessMm) || 120); wallSelH.sync(w.heightMm || 2400); syncWallThick(curWallT); }
      const c = columnView ? columnView.getSelectedColumn() : null;
      if (c) colSelH.sync(c.heightMm || 2400);
      const bm = beamView ? beamView.getSelectedBeam() : null;
      if (bm && blBtn) {
        const len = Math.round(Math.hypot(bm.end.x - bm.start.x, bm.end.y - bm.start.y));
        blBtn.textContent = '길이 ' + fmtLen(len);
        if (blInput && document.activeElement !== blInput) blInput.value = String(len);
      }
    }

    function syncReset() {
      const wh = global.HashinStorage.loadWallHeight();
      const ch = global.HashinStorage.loadColumnHeight();
      wallDraftH.sync(wh);
      colDraftH.sync(ch);
      if (wallDrafter && wallDrafter.setHeightMm) wallDrafter.setHeightMm(wh);
      if (columnDrafter && columnDrafter.setHeightMm) columnDrafter.setHeightMm(ch);
    }

    return { syncSelectedHUDs, syncReset, closeAll };
  }

  global.HashinHeightChip = { bindAll };
})(window);
