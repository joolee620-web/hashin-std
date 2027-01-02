(function (global) {
  'use strict';

  const CUSTOM_PRESETS_KEY = 'hashin_std_v1_zone_presets';
  const MAX_CUSTOM_LEN = 12;

  let popEl = null;
  let triggerBtn = null;
  let editingId = null;
  let showAddPreset = false;
  let draft = { name: '거실', floorLevelMm: 0, ceilingMm: 2300, wallIds: [], xMm: 0, yMm: 0, note: '' };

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

  function loadCustomPresets() {
    try {
      const raw = global.localStorage && global.localStorage.getItem(CUSTOM_PRESETS_KEY);
      if (!raw) return [];
      const arr = JSON.parse(raw);
      if (!Array.isArray(arr)) return [];
      const builtins = new Set(global.HashinZones.ZONE_PRESETS);
      const out = [];
      for (let i = 0; i < arr.length; i += 1) {
        const s = typeof arr[i] === 'string' ? arr[i].trim().slice(0, MAX_CUSTOM_LEN) : '';
        if (s && !builtins.has(s) && out.indexOf(s) < 0) out.push(s);
      }
      return out;
    } catch (_) {
      return [];
    }
  }

  function saveCustomPresets(list) {
    try {
      if (global.localStorage) global.localStorage.setItem(CUSTOM_PRESETS_KEY, JSON.stringify(list));
    } catch (_) {}
  }

  function addCustomPreset(raw) {
    const clean = String(raw || '').trim().slice(0, MAX_CUSTOM_LEN);
    if (!clean) return { ok: false, reason: '이름을 입력해줘' };
    const builtins = global.HashinZones.ZONE_PRESETS;
    const customs = loadCustomPresets();
    if (builtins.indexOf(clean) >= 0 || customs.indexOf(clean) >= 0) {
      return { ok: false, reason: '이미 등록된 이름이야' };
    }
    customs.push(clean);
    saveCustomPresets(customs);
    return { ok: true, name: clean };
  }

  function removeCustomPreset(name) {
    const customs = loadCustomPresets().filter((n) => n !== name);
    saveCustomPresets(customs);
  }

  function resetDraftFromDoc(offsetIdx) {
    const snap = global.HashinState && global.HashinState.getSnapshot();
    const ctr = global.HashinZones.computeDocCenter(snap && snap.doc);
    const step = (offsetIdx || 0) * 550;
    draft = {
      id: 'zon_' + Math.random().toString(36).slice(2, 8),
      name: draft.name || '거실',
      floorLevelMm: Number(draft.floorLevelMm) || 0,
      ceilingMm: Number(draft.ceilingMm) || 2300,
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

    function selectPreset(p) {
      draft.name = p;
      nameInput.value = p;
      setActiveChip(presetRow, 'data-preset', p);
    }

    global.HashinZones.ZONE_PRESETS.forEach((p) => {
      const b = makeEl('button', 'zf-chip' + (draft.name === p ? ' active' : ''), p);
      b.type = 'button';
      b.setAttribute('data-preset', p);
      b.addEventListener('click', () => selectPreset(p));
      presetRow.appendChild(b);
    });

    loadCustomPresets().forEach((p) => {
      const wrap = makeEl('button', 'zf-chip zf-chip-custom' + (draft.name === p ? ' active' : ''));
      wrap.type = 'button';
      wrap.setAttribute('data-preset', p);
      wrap.setAttribute('data-custom-preset', '1');
      const label = makeEl('span', '', p);
      const del = makeEl('span', 'zf-chip-del', '×');
      del.setAttribute('role', 'button');
      del.setAttribute('aria-label', p + ' 삭제');
      del.addEventListener('click', (ev) => {
        ev.stopPropagation();
        removeCustomPreset(p);
        toast(p + ' 프리셋 삭제됨');
        renderPopover();
      });
      wrap.addEventListener('click', () => selectPreset(p));
      wrap.appendChild(label);
      wrap.appendChild(del);
      presetRow.appendChild(wrap);
    });

    const addChip = makeEl('button', 'zf-chip zf-add-preset-btn', '+ 이름 추가');
    addChip.type = 'button';
    addChip.id = 'zoneAddPresetBtn';
    addChip.addEventListener('click', () => {
      showAddPreset = !showAddPreset;
      renderPopover();
      if (showAddPreset) {
        const ci = document.getElementById('zoneCustomPresetInput');
        if (ci) ci.focus();
      }
    });
    presetRow.appendChild(addChip);
    popEl.appendChild(presetRow);

    if (showAddPreset) {
      const customRow = makeEl('div', 'zf-custom-row');
      const ci = makeEl('input', 'zf-input');
      ci.type = 'text';
      ci.id = 'zoneCustomPresetInput';
      ci.maxLength = MAX_CUSTOM_LEN;
      ci.placeholder = '예: 드레스룸, 팬트리';
      const commit = () => {
        const res = addCustomPreset(ci.value);
        if (!res.ok) { toast(res.reason); return; }
        draft.name = res.name;
        showAddPreset = false;
        toast(res.name + ' 프리셋 추가됨');
        renderPopover();
      };
      ci.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') commit(); });
      const okBtn = makeEl('button', 'zf-btn primary', '추가');
      okBtn.type = 'button';
      okBtn.id = 'zoneCustomPresetAddBtn';
      okBtn.addEventListener('click', commit);
      customRow.appendChild(ci);
      customRow.appendChild(okBtn);
      popEl.appendChild(customRow);
    }

    const nameWrap = makeEl('div', 'zf-row');
    nameWrap.style.marginTop = '6px';
    nameWrap.appendChild(nameInput);
    popEl.appendChild(nameWrap);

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

    const pickRow = makeEl('div', 'zf-actions');
    const pickBtn = makeEl('button', 'zf-btn primary', '위치 찍기 (방 안쪽 탭)');
    pickBtn.type = 'button';
    pickBtn.id = 'zonePickStartBtn';
    pickBtn.addEventListener('click', () => {
      draft.name = (nameInput.value || '').trim() || '구역';
      draft.note = noteInput.value || '';
      const targetDraft = Object.assign({}, draft);
      const isEdit = Boolean(editingId);
      if (popEl) popEl.hidden = true;
      if (global.HashinZonePick && global.HashinZonePick.startPick) {
        global.HashinZonePick.startPick((res) => {
          targetDraft.xMm = res.xMm;
          targetDraft.yMm = res.yMm;
          targetDraft.wallIds = res.wallIds || [];
          const saved = global.HashinZones.upsertZone(targetDraft);
          if (saved) {
            const suffix = res.enclosed ? (' (벽 ' + saved.wallIds.length + '개 연결)') : ' (지정 좌표)';
            toast(global.HashinZones.formatZoneLabel(saved) + (isEdit ? ' 이동됨' : ' 배치됨') + suffix);
            editingId = null;
            resetDraftFromDoc(getZones().length);
          }
          if (triggerBtn) triggerBtn.classList.remove('active');
        });
      }
    });
    pickRow.appendChild(pickBtn);
    popEl.appendChild(pickRow);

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

    const saveBtn = makeEl('button', 'zf-btn', editingId ? '수정 저장' : '중앙 추가');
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
    if (global.HashinZonePick && global.HashinZonePick.stopPick) global.HashinZonePick.stopPick();
    showAddPreset = false;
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
    if (global.HashinZonePick && global.HashinZonePick.stopPick) global.HashinZonePick.stopPick();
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
    toggle: togglePopover,
    getCustomPresets: loadCustomPresets
  };
})(window);
