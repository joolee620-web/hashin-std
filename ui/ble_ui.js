(function (global) {
  'use strict';

  const MAX_RECENT = 6;
  const recentReadings = [];
  let rxPacketCount = 0;
  let lastHex = '';
  let lastTime = '';
  let lastMm = null;
  let activeWallEditField = 'height';

  function fmtMm(mm) {
    return Math.round(Number(mm) || 0).toLocaleString('en-US') + 'mm';
  }

  function timeNow() {
    return new Date().toTimeString().slice(0, 8);
  }

  function showToast(msg) {
    if (global.HashinShell && typeof global.HashinShell.showToast === 'function') {
      global.HashinShell.showToast(msg);
    }
  }

  function flashInput(el) {
    if (!el) return;
    el.classList.remove('ble-flash');
    void el.offsetWidth;
    el.classList.add('ble-flash');
    global.setTimeout(() => { el.classList.remove('ble-flash'); }, 900);
  }

  function ensureRecentStrip() {
    let strip = document.getElementById('bleRecentStrip');
    if (strip) return strip;
    const root = document.getElementById('app') || document.body;
    strip = document.createElement('div');
    strip.id = 'bleRecentStrip';
    strip.className = 'ble-recent-strip';
    strip.hidden = true;
    strip.setAttribute('aria-label', '보쉬 최근 실측 로그');
    strip.innerHTML =
      '<div class="ble-recent-head">' +
        '<span class="ble-recent-badge">BOSCH</span>' +
        '<span id="bleRecentCount" class="ble-recent-count">0건</span>' +
        '<button type="button" id="bleRecentCloseBtn" class="ble-recent-close" aria-label="닫기">×</button>' +
      '</div>' +
      '<div id="bleRecentList" class="ble-recent-list"></div>';
    root.appendChild(strip);

    const closeBtn = document.getElementById('bleRecentCloseBtn');
    if (closeBtn) {
      closeBtn.addEventListener('click', () => { strip.hidden = true; });
    }
    return strip;
  }

  function renderRecentStrip() {
    const strip = ensureRecentStrip();
    const listEl = document.getElementById('bleRecentList');
    const countEl = document.getElementById('bleRecentCount');
    if (!strip || !listEl) return;
    if (recentReadings.length === 0) {
      strip.hidden = true;
      listEl.innerHTML = '';
      if (countEl) countEl.textContent = '0건';
      return;
    }
    strip.hidden = false;
    if (countEl) countEl.textContent = rxPacketCount + '건';
    listEl.innerHTML = recentReadings.map((item, idx) =>
      '<button type="button" class="ble-recent-chip' + (idx === 0 ? ' is-latest' : '') + '" data-mm="' + item.mm + '" title="' + item.ts + '">' +
        fmtMm(item.mm) +
      '</button>'
    ).join('');
    listEl.querySelectorAll('.ble-recent-chip').forEach((btn) => {
      btn.addEventListener('click', () => {
        const val = Number(btn.dataset.mm);
        if (Number.isFinite(val) && val > 0) routeMeasurement(val, false);
      });
    });
  }

  function ensureDiagBox() {
    let box = document.getElementById('bleDiagBox');
    if (box) return box;
    const btnBle = document.getElementById('btnBleConnect');
    if (!btnBle || !btnBle.parentNode) return null;
    box = document.createElement('div');
    box.id = 'bleDiagBox';
    box.className = 'ble-diag-box';
    box.setAttribute('aria-live', 'polite');
    box.innerHTML =
      '<div class="ble-diag-row"><span>수신 패킷</span><strong id="bleDiagCount">0건</strong></div>' +
      '<div class="ble-diag-row"><span>마지막 측정</span><strong id="bleDiagLast">-</strong></div>' +
      '<div id="bleDiagHex" class="ble-diag-hex">패킷 대기중</div>';
    btnBle.parentNode.insertBefore(box, btnBle.nextSibling);
    return box;
  }

  function renderDiagBox() {
    ensureDiagBox();
    const cnt = document.getElementById('bleDiagCount');
    const last = document.getElementById('bleDiagLast');
    const hex = document.getElementById('bleDiagHex');
    if (cnt) cnt.textContent = rxPacketCount + '건';
    if (last) last.textContent = lastMm !== null ? (fmtMm(lastMm) + ' (' + lastTime + ')') : '-';
    if (hex) hex.textContent = lastHex ? ('RX: ' + lastHex) : '패킷 대기중';
  }

  function recordReading(mm) {
    const val = Math.round(Number(mm));
    if (!Number.isFinite(val) || val < 1 || val > 150000) return false;
    const ts = timeNow();
    rxPacketCount += 1;
    lastMm = val;
    lastTime = ts;
    recentReadings.unshift({ mm: val, ts });
    if (recentReadings.length > MAX_RECENT) recentReadings.pop();
    renderRecentStrip();
    renderDiagBox();
    return true;
  }

  function routeMeasurement(mm, shouldRecord) {
    const val = Math.round(Number(mm));
    if (!Number.isFinite(val) || val < 1 || val > 150000) return false;
    if (shouldRecord) recordReading(val);

    // 1. If #wallDimEditor is open, auto-fill mm without triggering mobile keyboard
    const wdePop = document.getElementById('wallDimEditor');
    const wdeInput = document.getElementById('wdeInput');
    if (wdePop && !wdePop.hidden && wdeInput) {
      wdeInput.value = String(val);
      wdeInput.dispatchEvent(new Event('input', { bubbles: true }));
      flashInput(wdeInput);
      showToast('보쉬 측정: ' + fmtMm(val) + ' (치수 입력됨)');
      return true;
    }

    // 2. If #wallSelHeightPopover is open, fill active height/thickness field
    const hPop = document.getElementById('wallSelHeightPopover');
    if (hPop && !hPop.hidden) {
      const targetId = activeWallEditField === 'thickness' ? 'wallSelThickInput' : 'wallSelHeightInput';
      const targetEl = document.getElementById(targetId);
      if (targetEl) {
        targetEl.value = String(val);
        targetEl.dispatchEvent(new Event('input', { bubbles: true }));
        flashInput(targetEl);
        showToast('보쉬 측정: ' + fmtMm(val) + ' (' + (activeWallEditField === 'thickness' ? '두께' : '높이') + ' 입력됨)');
        return true;
      }
    }

    // 3. Dispatch canonical hashin:measure event for wall_draft.js / beam_draft.js
    const snap = global.HashinState && typeof global.HashinState.getSnapshot === 'function'
      ? global.HashinState.getSnapshot() : null;
    const isWall = Boolean(snap && snap.activeTool === 'wall');
    const modeLabel = isWall
      ? (global.__hashinWallDimMode === 'center' ? ' · 중심선' : ' · 내경')
      : '';
    global.dispatchEvent(new CustomEvent('hashin:measure', {
      detail: { mm: val, distanceMm: val, source: 'bosch' }
    }));
    showToast('보쉬 측정: ' + fmtMm(val) + modeLabel);
    return true;
  }

  function trackWallEditFocus() {
    const hIn = document.getElementById('wallSelHeightInput');
    const tIn = document.getElementById('wallSelThickInput');
    if (hIn) {
      hIn.addEventListener('focus', () => { activeWallEditField = 'height'; });
      hIn.addEventListener('pointerdown', () => { activeWallEditField = 'height'; });
    }
    if (tIn) {
      tIn.addEventListener('focus', () => { activeWallEditField = 'thickness'; });
      tIn.addEventListener('pointerdown', () => { activeWallEditField = 'thickness'; });
    }
  }

  function hookBleGlobals() {
    // Primary bridge invoked at hardware/ble_bosch.js line 123 (before legacy dead DOM checks)
    global.handleCadInlineBleMeasurement = function (mm) {
      return routeMeasurement(mm, true);
    };

    // Sync connection status dot with HashinState
    if (typeof global.setBleState === 'function' && !global.setBleState._hsWrapped) {
      const origSet = global.setBleState;
      const wrapped = function (status, badgeText) {
        origSet(status, badgeText);
        if (global.HashinState && typeof global.HashinState.setBleStatus === 'function') {
          global.HashinState.setBleStatus(status);
        }
      };
      wrapped._hsWrapped = true;
      global.setBleState = wrapped;
    }

    // Capture raw RX hex packets for real-hardware diagnostics inside #appMenu
    if (typeof global.addHexLog === 'function' && !global.addHexLog._hsWrapped) {
      const origLog = global.addHexLog;
      const wrappedLog = function (message, kind) {
        origLog(message, kind);
        if (kind === 'rx' && typeof message === 'string') {
          lastHex = message.replace(/^RX\s*\([^)]*\):\s*/i, '');
          renderDiagBox();
        }
      };
      wrappedLog._hsWrapped = true;
      global.addHexLog = wrappedLog;
    }
  }

  function syncDraftBarOffset() {
    const ids = ['wallDraftBar', 'columnDraftBar', 'openingDraftBar', 'dimDraftBar', 'mepDraftBar'];
    const anyVisible = ids.some((id) => {
      const el = document.getElementById(id);
      return Boolean(el && !el.hidden);
    });
    document.body.classList.toggle('has-draft-bar', anyVisible);
  }

  function observeDraftBars() {
    syncDraftBarOffset();
    if (typeof MutationObserver !== 'function') return;
    const ids = ['wallDraftBar', 'columnDraftBar', 'openingDraftBar', 'dimDraftBar', 'mepDraftBar'];
    const obs = new MutationObserver(syncDraftBarOffset);
    ids.forEach((id) => {
      const el = document.getElementById(id);
      if (el) obs.observe(el, { attributes: true, attributeFilter: ['hidden', 'class', 'style'] });
    });
  }

  function bindWallDimModeToggle() {
    const btn = document.getElementById('wallDimModeBtn');
    if (!btn || btn._hsBound) return;
    btn._hsBound = true;
    function applyBtn(mode) {
      const isInner = mode !== 'center';
      btn.textContent = isInner ? '내경' : '중심선';
      btn.classList.toggle('is-inner', isInner);
      btn.setAttribute('aria-pressed', isInner ? 'true' : 'false');
    }
    global.__hashinWallDimMode = 'inner';
    applyBtn('inner');
    btn.addEventListener('click', () => {
      const cur = btn.classList.contains('is-inner') ? 'inner' : 'center';
      const next = cur === 'inner' ? 'center' : 'inner';
      global.__hashinWallDimMode = next;
      global.dispatchEvent(new CustomEvent('hashin:wall-dim-mode', { detail: { mode: next } }));
      applyBtn(next);
      showToast(next === 'inner' ? '내경 기준 입력' : '중심선 기준 입력');
    });
  }

  function init() {
    ensureDiagBox();
    renderDiagBox();
    trackWallEditFocus();
    hookBleGlobals();
    observeDraftBars();
    bindWallDimModeToggle();
  }

  global.HashinBleUI = {
    init,
    handleMeasurement: (mm) => routeMeasurement(mm, true),
    getRecentReadings: () => recentReadings.slice(),
    getPacketCount: () => rxPacketCount,
    clearRecent: () => {
      recentReadings.length = 0;
      rxPacketCount = 0;
      lastMm = null;
      lastHex = '';
      lastTime = '';
      renderRecentStrip();
      renderDiagBox();
    }
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})(window);
