(function (global) {
  'use strict';

  const STORAGE_KEY = 'hashin_layer_filters_v1';
  const LAYERS = [
    { key: 'walls', label: '벽' },
    { key: 'structure', label: '기둥·보' },
    { key: 'openings', label: '개구부' },
    { key: 'mep', label: '설비' },
    { key: 'dims', label: '치수' },
    { key: 'zones', label: '구역' },
    { key: 'codes', label: '부재 번호' }
  ];

  let state = { walls: true, structure: true, openings: true, mep: true, dims: true, zones: true, codes: true };
  let popEl = null;
  let triggerBtn = null;

  function loadState() {
    try {
      const raw = global.localStorage && global.localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        LAYERS.forEach((l) => {
          if (typeof parsed[l.key] === 'boolean') state[l.key] = parsed[l.key];
        });
      }
    } catch (_) {}
  }

  function saveState() {
    try {
      if (global.localStorage) global.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (_) {}
  }

  function setObjVis(scene, name, vis) {
    if (!scene) return;
    const obj = scene.getObjectByName(name);
    if (obj) obj.visible = vis;
  }

  function applyLayers() {
    const body = document.body;
    LAYERS.forEach((l) => {
      if (body) body.classList.toggle('layer-off-' + l.key, !state[l.key]);
    });

    const hiddenCount = LAYERS.filter((l) => !state[l.key]).length;
    if (triggerBtn) {
      triggerBtn.classList.toggle('has-hidden', hiddenCount > 0);
      triggerBtn.textContent = hiddenCount > 0 ? ('레이어 ' + (LAYERS.length - hiddenCount) + '/' + LAYERS.length) : '레이어';
    }

    const world = global.HashinApp && global.HashinApp.world;
    if (!world || !world.scene) return;

    // Never touch per-object .visible flags (preserves 숨김 N state intact!)
    if (document.body.classList.contains('meeting-glb-only')) return;
    if (world.entityGroup) world.entityGroup.visible = state.walls;
    setObjVis(world.scene, 'wallSelectionOverlay', state.walls);
    setObjVis(world.scene, 'columns', state.structure);
    setObjVis(world.scene, 'columnSelectionOverlay', state.structure);
    setObjVis(world.scene, 'beams', state.structure);
    setObjVis(world.scene, 'openings', state.openings);
    setObjVis(world.scene, 'mepMarkers', state.mep);
    setObjVis(world.scene, 'autoDimensions', state.dims);
    setObjVis(world.scene, 'manualDimensions', state.dims);

    if (typeof world.scheduleRender === 'function') world.scheduleRender();
  }

  function renderPopover() {
    if (!popEl) return;
    popEl.innerHTML = '';

    const head = document.createElement('div');
    head.className = 'zf-head';
    const title = document.createElement('span');
    title.className = 'zf-title';
    title.textContent = '레이어 표시';
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'zf-close';
    closeBtn.textContent = '×';
    closeBtn.setAttribute('aria-label', '닫기');
    closeBtn.addEventListener('click', closePopover);
    head.appendChild(title);
    head.appendChild(closeBtn);
    popEl.appendChild(head);

    LAYERS.forEach((l) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'layer-row' + (state[l.key] ? '' : ' off');
      btn.setAttribute('data-layer', l.key);
      btn.setAttribute('aria-pressed', state[l.key] ? 'true' : 'false');
      const nameSpan = document.createElement('span');
      nameSpan.textContent = l.label;
      const badge = document.createElement('span');
      badge.className = 'layer-state';
      badge.textContent = state[l.key] ? 'ON' : 'OFF';
      btn.appendChild(nameSpan);
      btn.appendChild(badge);
      btn.addEventListener('click', () => {
        setLayer(l.key, !state[l.key]);
      });
      popEl.appendChild(btn);
    });

    const acts = document.createElement('div');
    acts.className = 'zf-actions';
    const allOn = document.createElement('button');
    allOn.type = 'button';
    allOn.className = 'zf-btn primary';
    allOn.textContent = '모두 표시';
    allOn.addEventListener('click', () => {
      LAYERS.forEach((l) => { state[l.key] = true; });
      saveState();
      applyLayers();
      renderPopover();
    });
    acts.appendChild(allOn);
    popEl.appendChild(acts);
  }

  function setLayer(key, visible) {
    if (!Object.prototype.hasOwnProperty.call(state, key)) return;
    state[key] = Boolean(visible);
    saveState();
    applyLayers();
    renderPopover();
  }

  function openPopover() {
    if (!popEl) return;
    if (global.HashinZonesUI && global.HashinZonesUI.close) global.HashinZonesUI.close();
    renderPopover();
    popEl.hidden = false;
    if (triggerBtn) triggerBtn.classList.add('active');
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

  function hookWorld() {
    let tries = 0;
    function attempt() {
      const world = global.HashinApp && global.HashinApp.world;
      if (world && typeof world.onAfterRender === 'function') {
        applyLayers();
        world.onAfterRender(() => {
          // Re-enforce group visibility without touching per-object .visible (숨김 N)
          if (document.body.classList.contains('meeting-glb-only')) return;
          if (world.entityGroup && world.entityGroup.visible !== state.walls) world.entityGroup.visible = state.walls;
          setObjVis(world.scene, 'wallSelectionOverlay', state.walls);
          setObjVis(world.scene, 'columns', state.structure);
          setObjVis(world.scene, 'columnSelectionOverlay', state.structure);
          setObjVis(world.scene, 'beams', state.structure);
          setObjVis(world.scene, 'openings', state.openings);
          setObjVis(world.scene, 'mepMarkers', state.mep);
          setObjVis(world.scene, 'autoDimensions', state.dims);
          setObjVis(world.scene, 'manualDimensions', state.dims);
        });
        return;
      }
      tries += 1;
      if (tries < 50) global.setTimeout(attempt, 30);
    }
    attempt();
  }

  function init() {
    loadState();
    const strip = document.getElementById('zoneStrip');
    if (strip && !document.getElementById('layerFilterBtn')) {
      triggerBtn = document.createElement('button');
      triggerBtn.type = 'button';
      triggerBtn.id = 'layerFilterBtn';
      triggerBtn.className = 'zone-pill layer-toggle-pill';
      triggerBtn.textContent = '레이어';
      triggerBtn.setAttribute('aria-label', '레이어 필터');
      triggerBtn.addEventListener('click', togglePopover);
      strip.appendChild(triggerBtn);
    }
    if (!document.getElementById('layerFilterPop')) {
      popEl = document.createElement('div');
      popEl.id = 'layerFilterPop';
      popEl.className = 'zf-popover';
      popEl.hidden = true;
      popEl.setAttribute('role', 'dialog');
      popEl.setAttribute('aria-label', '레이어 필터');
      (document.getElementById('app') || document.body).appendChild(popEl);
    }
    applyLayers();
    hookWorld();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }

  global.HashinLayerFilterUI = {
    open: openPopover,
    close: closePopover,
    toggle: togglePopover,
    setLayer,
    getState: () => Object.assign({}, state),
    applyLayers
  };
})(window);
