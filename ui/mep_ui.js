(function (global) {
  'use strict';

  function fmtMm(v) {
    return Math.round(Number(v) || 0).toLocaleString('ko-KR');
  }

  function init(ctx) {
    if (global.HashinApp && global.HashinApp.mepUI) return global.HashinApp.mepUI;
    const world = ctx.world;
    const interact = ctx.interact;
    const showToast = ctx.showToast || function () {};
    const cat = global.HashinMepCatalog;
    if (!world || world.isFallback || !cat || !global.HashinMepView || !global.HashinMepDraft) return null;

    const mepView = global.HashinMepView.createMepView(world);
    const mepDrafter = global.HashinMepDraft.createMepDrafter(world, interact, { showToast });

    const bar = document.getElementById('mepDraftBar');
    const catTabs = document.getElementById('mepCatTabs');
    const itemChips = document.getElementById('mepItemChips');
    const undoBtn = document.getElementById('mepUndoBtn');
    const closeBtn = document.getElementById('mepCloseBtn');

    const hud = document.getElementById('mepSelectHud');
    const selCode = document.getElementById('mepSelCode');
    const selMeta = document.getElementById('mepSelMeta');
    const statusGroup = document.getElementById('mepStatusGroup');
    const draftStatusGroup = document.getElementById('mepDraftStatusGroup');
    const zBtn = document.getElementById('mepSelZBtn');
    const zPop = document.getElementById('mepSelZPop');
    const zInput = document.getElementById('mepSelZInput');
    const szBtn = document.getElementById('mepSelSizeBtn');
    const szPop = document.getElementById('mepSelSizePop');
    const wInput = document.getElementById('mepSelWInput');
    const dInput = document.getElementById('mepSelDInput');
    const hInput = document.getElementById('mepSelHInput');
    const memoBtn = document.getElementById('mepMemoBtn');
    const memoText = document.getElementById('mepMemoText');
    const delBtn = document.getElementById('mepDeleteBtn');

    let activeCat = 'electrical';
    let activeType = 'outlet';
    mepDrafter.setActiveType(activeType);

    function closePops() {
      if (zPop) zPop.hidden = true;
      if (szPop) szPop.hidden = true;
      if (zBtn) zBtn.setAttribute('aria-expanded', 'false');
      if (szBtn) szBtn.setAttribute('aria-expanded', 'false');
    }

    function renderCatTabs() {
      if (!catTabs) return;
      catTabs.innerHTML = '';
      cat.getCategories().forEach((c) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'mep-cat-btn' + (c.id === activeCat ? ' active' : '');
        b.dataset.cat = c.id;
        b.setAttribute('aria-pressed', c.id === activeCat ? 'true' : 'false');
        b.textContent = c.label;
        b.addEventListener('click', () => {
          activeCat = c.id;
          const items = cat.getItemsByCategory(activeCat);
          if (items.length && !items.some((it) => it.type === activeType)) {
            activeType = items[0].type;
            mepDrafter.setActiveType(activeType);
          }
          renderCatTabs();
          renderItemChips();
        });
        catTabs.appendChild(b);
      });
    }

    function renderItemChips() {
      if (!itemChips) return;
      itemChips.innerHTML = '';
      cat.getItemsByCategory(activeCat).forEach((it) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'mep-item-chip' + (it.type === activeType ? ' active' : '');
        b.dataset.type = it.type;
        b.setAttribute('aria-pressed', it.type === activeType ? 'true' : 'false');
        b.title = it.label + ' · ' + it.widthMm + '×' + it.depthMm + '×' + it.heightMm + ' (' + cat.mountLabel(it.mount) + ' Z' + it.elevZ + ')';
        b.innerHTML =
          '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
          it.svg +
          '</svg><span class="mep-chip-label"></span>';
        const lbl = b.querySelector('.mep-chip-label');
        if (lbl) lbl.textContent = it.label;
        b.addEventListener('click', () => {
          activeType = it.type;
          mepDrafter.setActiveType(activeType);
          renderItemChips();
          showToast(it.label + ' · ' + cat.mountLabel(it.mount) + ' Z' + fmtMm(it.elevZ) + 'mm');
        });
        itemChips.appendChild(b);
      });
    }

    function updateBar(snap) {
      const s = snap || global.HashinState.getSnapshot();
      const show = s.appMode === 'measure' && s.activeTool === 'mep';
      if (bar) bar.hidden = !show;
      if (undoBtn) undoBtn.disabled = !s.canUndo;
      if (!show) {
        mepDrafter.clearPreview();
      } else if (interact) {
        interact.setDraftHandler(mepDrafter);
      }
    }

    function wallCodeById(doc, id) {
      if (!id || !doc || !Array.isArray(doc.walls)) return '';
      const w = doc.walls.find((x) => x.id === id);
      return w ? (w.code || 'W?') : '';
    }

    function updateSelectHud(snap) {
      if (!hud) return;
      const s = snap || global.HashinState.getSnapshot();
      const m = mepView.getSelectedMep();
      const show = Boolean(m);
      hud.hidden = !show;
      if (!show || !m) { closePops(); return; }

      const meta = cat.getItem(m.type);
      if (selCode) selCode.textContent = m.code || 'M?';
      const wCode = m.hostWallId ? wallCodeById(s.doc, m.hostWallId) : '';
      const metaParts = [meta.label];
      if (wCode) metaParts.push(wCode + ' +' + fmtMm(m.wallOffsetMm));
      if (selMeta) selMeta.textContent = metaParts.join(' · ');

      if (statusGroup) {
        statusGroup.querySelectorAll('.mep-status-btn').forEach((b) => {
          const on = b.dataset.status === m.status;
          b.classList.toggle('active', on);
          b.setAttribute('aria-pressed', on ? 'true' : 'false');
        });
      }
      if (zBtn) zBtn.textContent = 'Z ' + fmtMm(m.elevZ);
      if (zInput && document.activeElement !== zInput) zInput.value = String(Math.round(m.elevZ || 0));
      if (szBtn) szBtn.textContent = Math.round(m.widthMm) + '×' + Math.round(m.depthMm) + '×' + Math.round(m.heightMm);
      if (wInput && document.activeElement !== wInput) wInput.value = String(Math.round(m.widthMm || 0));
      if (dInput && document.activeElement !== dInput) dInput.value = String(Math.round(m.depthMm || 0));
      if (hInput && document.activeElement !== hInput) hInput.value = String(Math.round(m.heightMm || 0));
      if (memoText) {
        memoText.textContent = m.memo ? m.memo : '';
        memoText.hidden = !m.memo;
      }
      if (memoBtn) memoBtn.title = m.memo ? ('메모: ' + m.memo) : '메모 추가';
    }

    if (undoBtn) {
      undoBtn.addEventListener('click', () => {
        mepDrafter.clearPreview();
        if (global.HashinState.undo()) showToast('이전 설비 되돌리기');
      });
    }
    if (closeBtn) {
      closeBtn.addEventListener('click', () => {
        closePops();
        mepDrafter.clearPreview();
        global.HashinState.setActiveTool('select');
        showToast('선택 도구 활성');
      });
    }
    if (draftStatusGroup) {
      draftStatusGroup.querySelectorAll('.mep-status-btn').forEach((b) => {
        b.addEventListener('click', () => {
          const st = b.dataset.status;
          if (mepDrafter.setActiveStatus) mepDrafter.setActiveStatus(st);
          draftStatusGroup.querySelectorAll('.mep-status-btn').forEach((x) => {
            const on = x.dataset.status === st;
            x.classList.toggle('active', on);
            x.setAttribute('aria-pressed', on ? 'true' : 'false');
          });
          showToast('배치 설비 상태: ' + cat.getStatusMeta(st).label);
        });
      });
    }
    if (statusGroup) {
      statusGroup.querySelectorAll('.mep-status-btn').forEach((b) => {
        b.addEventListener('click', () => {
          const m = mepView.getSelectedMep();
          if (!m) return;
          const st = b.dataset.status;
          if (mepView.updateMep(m.id, { status: st })) {
            showToast(m.code + ' 상태: ' + cat.getStatusMeta(st).label);
          }
        });
      });
    }

    function bindPop(btn, pop) {
      if (!btn || !pop) return;
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const open = pop.hidden;
        closePops();
        if (open) { pop.hidden = false; btn.setAttribute('aria-expanded', 'true'); }
      });
      pop.addEventListener('click', (e) => e.stopPropagation());
    }
    bindPop(zBtn, zPop);
    bindPop(szBtn, szPop);
    document.addEventListener('click', closePops);
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closePops(); });

    if (global.HashinInputCad) {
      if (zInput) {
        global.HashinInputCad.bindTwoTapMmInput(zInput, {
          min: 0, max: 5000,
          onCommit: (mm) => {
            const m = mepView.getSelectedMep();
            if (m && mepView.updateMep(m.id, { elevZ: mm })) { showToast(m.code + ' Z ' + fmtMm(mm) + 'mm'); closePops(); }
          }
        });
      }
      const bindDim = (inp, key, label) => {
        if (!inp) return;
        global.HashinInputCad.bindTwoTapMmInput(inp, {
          min: 20, max: 6000,
          onCommit: (mm) => {
            const m = mepView.getSelectedMep();
            if (!m) return;
            const patch = {};
            patch[key] = mm;
            if (mepView.updateMep(m.id, patch)) showToast(m.code + ' ' + label + ' ' + fmtMm(mm) + 'mm');
          }
        });
      };
      bindDim(wInput, 'widthMm', '폭');
      bindDim(dInput, 'depthMm', '깊이');
      bindDim(hInput, 'heightMm', '높이');
    }

    if (memoBtn) {
      memoBtn.addEventListener('click', () => {
        const m = mepView.getSelectedMep();
        if (!m) return;
        const next = global.prompt(m.code + ' 메모 (짧은 1줄):', m.memo || '');
        if (next === null) return;
        const clean = String(next).replace(/[\r\n]+/g, ' ').trim().slice(0, 120);
        if (mepView.updateMep(m.id, { memo: clean })) {
          showToast(clean ? (m.code + ' 메모 저장됨') : (m.code + ' 메모 삭제됨'));
        }
      });
    }
    if (delBtn) delBtn.addEventListener('click', () => {
      const m = mepView.getSelectedMep();
      if (m && mepView.deleteSelectedMep()) showToast(m.code + ' 삭제됨');
    });

    global.addEventListener('keydown', (e) => {
      if (e.key !== 'Delete' && e.key !== 'Backspace') return;
      const tag = document.activeElement && document.activeElement.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (mepView.getSelectedMep()) { e.preventDefault(); mepView.deleteSelectedMep(); }
    });

    if (interact) {
      interact.setSelectHandler((x, y) => {
        const s = global.HashinState.getSnapshot();
        if (s.appMode !== 'measure' || s.activeTool !== 'select') return false;
        const mid = mepView.hitTestMep(x, y);
        if (mid) { global.HashinState.setSelectedId(mid); return true; }
        if (global.HashinApp && global.HashinApp.dims && global.HashinApp.dims.manualDim) {
          const did = global.HashinApp.dims.manualDim.hitTestDim(x, y);
          if (did) { global.HashinState.setSelectedId(did); return true; }
        }
        if (global.HashinApp && global.HashinApp.openingView) {
          const oid = global.HashinApp.openingView.hitTestOpening(x, y);
          if (oid) { global.HashinState.setSelectedId(oid); return true; }
        }
        if (global.HashinApp && global.HashinApp.columnView) {
          const cid = global.HashinApp.columnView.hitTestColumn(x, y);
          if (cid) { global.HashinState.setSelectedId(cid); return true; }
        }
        if (global.HashinApp && global.HashinApp.beamView) {
          const bid = global.HashinApp.beamView.hitTestBeam(x, y);
          if (bid) { global.HashinState.setSelectedId(bid); return true; }
        }
        return global.HashinApp && global.HashinApp.wallLabels && global.HashinApp.wallLabels.handleSelectTap
          ? global.HashinApp.wallLabels.handleSelectTap(x, y) : false;
      });
    }

    global.HashinState.subscribe((snap, reason) => {
      if (reason === 'doc' || reason === 'import' || reason === 'reset' || reason === 'undo' || reason === 'redo' || reason === 'restore' || reason === 'view' || reason === 'selection' || reason === 'ghost') {
        if (reason === 'reset') mepDrafter.clearPreview();
        mepView.sync();
        updateBar(snap);
        updateSelectHud(snap);
      }
      if (reason === 'tool' || reason === 'appMode') {
        if (snap.appMode === 'measure' && snap.activeTool === 'mep' && snap.selectedId) {
          global.HashinState.setSelectedId(null);
        }
        updateBar(snap);
        if (interact) interact.syncCursor();
      }
    });

    renderCatTabs();
    renderItemChips();
    mepView.sync();
    updateBar();
    updateSelectHud();

    const api = { mepView, mepDrafter, setCategory: (id) => { activeCat = id; renderCatTabs(); renderItemChips(); } };
    if (global.HashinApp) {
      global.HashinApp.mepView = mepView;
      global.HashinApp.mepDrafter = mepDrafter;
      global.HashinApp.mepUI = api;
    }
    return api;
  }

  function autoBoot() {
    let tries = 0;
    function attempt() {
      if (global.HashinApp && global.HashinApp.world && global.HashinApp.interact) {
        init({
          world: global.HashinApp.world,
          interact: global.HashinApp.interact,
          showToast: global.HashinShell ? global.HashinShell.showToast : function () {}
        });
        return;
      }
      tries += 1;
      if (tries < 20) global.setTimeout(attempt, 25);
    }
    attempt();
  }

  global.HashinMepUI = { init };
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', autoBoot, { once: true });
  } else {
    autoBoot();
  }
})(window);
