(function (global) {
  'use strict';

  let popEl = null;
  let triggerBtn = null;
  let editingId = null;
  let draft = { name: '거실', floorLevelMm: 0, ceilingMm: 2300, xMm: 0, yMm: 0, note: '' };

  function makeEl(tag, cls, text) {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text != null) el.textContent = text;
    return el;
  }

  function toast(msg) {
    if (global.HashinShell && global.HashinShell.showToast) global.HashinShell.showToast(msg);
  }

  function getZones() {
    const snap = global.HashinState && global.HashinState.getSnapshot();
    return (snap && snap.doc && Array.isArray(snap.doc.zones)) ? snap.doc.zones : [];
  }

  function resetDraftFromDoc(offsetIdx) {
    const snap = global.HashinState && global.HashinState.getSnapshot();
    const ctr = global.HashinZones.computeDocCenter(snap && snap.doc);
    const step = (offsetIdx || 0) * 600;
    draft = {
      id: 'zon_' + Math.random().toString(36).slice(2, 8),
      name: '거실',
      floorLevelMm: 0,
      ceilingMm: 2300,
      wallIds: [],
      xMm: ctr.x + step,
      yMm: ctr.y,
      note: ''
    };
  }

  function setActiveChip(container, attr, val) {
    container.querySelectorAll('.zf-chip').forEach((b) => {
      b.classList.toggle('active', String(b.getAttribute(attr)) === String(val));
    });
  }

  function renderPopover() {
    if (!popEl) return;
    popEl.innerHTML = '';

    const head = makeEl('div', 'zf-head');
    head.appendChild(makeEl('span', 'zf-title', editingId ? '구역 수정' : '구역 태그'));
    const closeBtn = makeEl('button', 'zf-close', '×');
    closeBtn.type = 'button';
    closeBtn.setAttribute('aria-label', '닫기');
    closeBtn.addEventListener('click', closePopover);
    head.appendChild(closeBtn);
    popEl.appendChild(head);

    const zones = getZones();
    if (zones.length > 0) {
      popEl.appendChild(makeEl('div', 'zf-section-label', '등록된 구역 (' + zones.length + ')'));
      const list = makeEl('div', 'zf-zone-list');
      zones.forEach((z) => {
        const item = makeEl('button', 'zf-zone-item' + (editingId === z.id ? ' active' : ''));
        item.type = 'button';
        item.textContent = global.HashinZones.formatZoneLabel(z);
        item.addEventListener('click', () => openForEdit(z.id));
        list.appendChild(item);
      });
      popEl.appendChild(list);
    }

    popEl.appendChild(makeEl('div', 'zf-section-label', '구역명 빠른 선택'));
    const presetRow = makeEl('div', 'zf-chips');
    const nameInput = makeEl('input', 'zf-input');
    nameInput.type = 'text';
    nameInput.id = 'zoneNameInput';
    nameInput.value = draft.name;
    nameInput.placeholder = '예: 거실, 주방, 욕실';
    nameInput.readOnly = true;
    nameInput.addEventListener('click', () => { nameInput.readOnly = false; });
    nameInput.addEventListener('blur', () => { nameInput.readOnly = true; draft.name = nameInput.value.trim() || '구역'; });
    nameInput.addEventListener('input', () => { draft.name = nameInput.value; });

    global.HashinZones.ZONE_PRESETS.forEach((p) => {
      const b = makeEl('button', 'zf-chip' + (draft.name === p ? ' active' : ''), p);
      b.type = 'button';
      b.setAttribute('data-preset', p);
      b.addEventListener('click', () => {
        draft.name = p;
        nameInput.value = p;
        setActiveChip(presetRow, 'data-preset', p);
      });
      presetRow.appendChild(b);
    });
    popEl.appendChild(presetRow);
    const nameWrap = makeEl('div', 'zf-row');
    nameWrap.style.marginTop = '6px';
    nameWrap.appendChild(nameInput);
    popEl.appendChild(nameWrap);

    // FL 단차
    const flLabel = makeEl('div', 'zf-section-label');
    flLabel.appendChild(makeEl('span', '', 'FL 단차 (mm)'));
    const flValBadge = makeEl('span', '', global.HashinZones.formatFl(draft.floorLevelMm));
    flLabel.appendChild(flValBadge);
    popEl.appendChild(flLabel);

    const flRow = makeEl('div', 'zf-chips');
    global.HashinZones.FL_CHIPS.forEach((v) => {
      const label = v === 0 ? '±0' : (v > 0 ? ('+' + v) : String(v));
      const b = makeEl('button', 'zf-chip' + (Number(draft.floorLevelMm) === v ? ' active' : ''), label);
      b.type = 'button';
      b.setAttribute('data-fl', String(v));
      b.addEventListener('click', () => {
        draft.floorLevelMm = v;
        flValBadge.textContent = global.HashinZones.formatFl(v);
        setActiveChip(flRow, 'data-fl', v);
      });
      flRow.appendChild(b);
    });
    popEl.appendChild(flRow);

    // 천장고 (CH)
    const chLabel = makeEl('div', 'zf-section-label');
    chLabel.appendChild(makeEl('span', '', '천장고 CH (mm)'));
    const chValBadge = makeEl('span', '', 'CH ' + Number(draft.ceilingMm).toLocaleString('en-US'));
    chLabel.appendChild(chValBadge);
    popEl.appendChild(chLabel);

    const chRow = makeEl('div', 'zf-chips');
    global.HashinZones.CH_CHIPS.forEach((v) => {
      const b = makeEl('button', 'zf-chip' + (Number(draft.ceilingMm) === v ? ' active' : ''), String(v));
      b.type = 'button';
      b.setAttribute('data-ch', String(v));
      b.addEventListener('click', () => {
        draft.ceilingMm = v;
        chValBadge.textContent = 'CH ' + v.toLocaleString('en-US');
        setActiveChip(chRow, 'data-ch', v);
      });
      chRow.appendChild(b);
    });
    popEl.appendChild(chRow);

    // Note (readOnly on open to prevent mobile auto-keyboard)
    popEl.appendChild(makeEl('div', 'zf-section-label', '메모 (선택)'));
    const noteInput = makeEl('input', 'zf-input');
    noteInput.type = 'text';
    noteInput.id = 'zoneNoteInput';
    noteInput.value = draft.note || '';
    noteInput.placeholder = '예: 단차 마감 확인';
    noteInput.readOnly = true;
    noteInput.addEventListener('click', () => { noteInput.readOnly = false; });
    noteInput.addEventListener('blur', () => { noteInput.readOnly = true; draft.note = noteInput.value; });
    noteInput.addEventListener('input', () => { draft.note = noteInput.value; });
    popEl.appendChild(noteInput);

    const acts = makeEl('div', 'zf-actions');
    if (editingId) {
      const delBtn = makeEl('button', 'zf-btn danger', '삭제');
      delBtn.type = 'button';
      delBtn.addEventListener('click', () => {
        if (global.HashinZones.deleteZone(editingId)) {
          toast('구역 삭제됨');
          editingId = null;
          resetDraftFromDoc(getZones().length);
          renderPopover();
        }
      });
      acts.appendChild(delBtn);

      const newBtn = makeEl('button', 'zf-btn', '새 구역');
      newBtn.type = 'button';
      newBtn.addEventListener('click', () => {
        editingId = null;
        resetDraftFromDoc(getZones().length);
        renderPopover();
      });
      acts.appendChild(newBtn);
    }

    const saveBtn = makeEl('button', 'zf-btn primary', editingId ? '수정 저장' : '구역 추가');
    saveBtn.type = 'button';
    saveBtn.id = 'zoneSaveBtn';
    saveBtn.addEventListener('click', () => {
      draft.name = (nameInput.value || '').trim() || '구역';
      draft.note = noteInput.value || '';
      const saved = global.HashinZones.upsertZone(draft);
      if (saved) {
        toast(global.HashinZones.formatZoneLabel(saved) + (editingId ? ' 수정됨' : ' 추가됨'));
        editingId = saved.id;
        draft = Object.assign({}, saved);
        renderPopover();
      }
    });
    acts.appendChild(saveBtn);
    popEl.appendChild(acts);
  }

  function openPopover() {
    if (!popEl) return;
    if (global.HashinLayerFilterUI && global.HashinLayerFilterUI.close) global.HashinLayerFilterUI.close();
    if (!editingId) resetDraftFromDoc(getZones().length);
    renderPopover();
    popEl.hidden = false;
    if (triggerBtn) triggerBtn.classList.add('active');
    if (document.activeElement && typeof document.activeElement.blur === 'function') {
      document.activeElement.blur();
    }
  }

  function openForEdit(id) {
    const z = getZones().find((item) => item && item.id === id);
    if (!z) return;
    editingId = z.id;
    draft = Object.assign({}, z);
    openPopover();
  }

  function closePopover() {
    if (popEl) popEl.hidden = true;
    if (triggerBtn) triggerBtn.classList.remove('active');
  }

  function togglePopover() {
    if (!popEl) return;
    if (popEl.hidden) openPopover();
    else closePopover();
  }

  function init() {
    const strip = document.getElementById('zoneStrip');
    if (!strip) return;
    if (!document.getElementById('zonesToggleBtn')) {
      triggerBtn = makeEl('button', 'zone-pill zones-toggle-pill', '구역');
      triggerBtn.type = 'button';
      triggerBtn.id = 'zonesToggleBtn';
      triggerBtn.setAttribute('aria-label', '구역 태그 추가 및 수정');
      triggerBtn.addEventListener('click', togglePopover);
      strip.appendChild(triggerBtn);
    }
    if (!document.getElementById('zoneEditorPop')) {
      popEl = makeEl('div', 'zf-popover');
      popEl.id = 'zoneEditorPop';
      popEl.hidden = true;
      popEl.setAttribute('role', 'dialog');
      popEl.setAttribute('aria-label', '구역 태그 편집');
      (document.getElementById('app') || document.body).appendChild(popEl);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }

  global.HashinZonesUI = {
    open: openPopover,
    openForEdit,
    close: closePopover,
    toggle: togglePopover
  };
})(window);
