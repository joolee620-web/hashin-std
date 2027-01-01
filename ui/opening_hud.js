(function (global) {
  'use strict';

  function initHud(ctx) {
    const openingView = ctx.openingView;
    const selHud = document.getElementById('openingSelectHud');
    if (!selHud) return null;

    const selCode = document.getElementById('opSelCode');
    const selDim = document.getElementById('opSelDim');
    const flipHingeBtn = document.getElementById('opFlipHingeBtn');
    const flipSwingBtn = document.getElementById('opFlipSwingBtn');
    const selDelBtn = document.getElementById('opDeleteBtn');

    const wBtn = document.getElementById('opSelWidthBtn');
    const wPop = document.getElementById('opSelWidthPopover');
    const wInp = document.getElementById('opSelWidthInput');
    const hBtn = document.getElementById('opSelHeightBtn');
    const hPop = document.getElementById('opSelHeightPopover');
    const hInp = document.getElementById('opSelHeightInput');
    const sBtn = document.getElementById('opSelSillBtn');
    const sPop = document.getElementById('opSelSillPopover');
    const sInp = document.getElementById('opSelSillInput');

    function closePops() {
      [wPop, hPop, sPop].forEach((p) => { if (p) p.hidden = true; });
      [wBtn, hBtn, sBtn].forEach((b) => { if (b) b.setAttribute('aria-expanded', 'false'); });
    }

    function bindPop(btn, pop, inp, min, max, key) {
      if (btn && pop) {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          const open = pop.hidden;
          closePops();
          if (open) {
            pop.hidden = false;
            btn.setAttribute('aria-expanded', 'true');
            if (inp) { inp.focus(); inp.select(); }
          }
        });
        pop.addEventListener('click', (e) => e.stopPropagation());
      }
      if (inp && global.HashinInputCad) {
        global.HashinInputCad.bindTwoTapMmInput(inp, {
          min,
          max,
          onCommit: (mm) => {
            const op = openingView.getSelectedOpening();
            if (op) {
              const patch = {};
              patch[key] = mm;
              openingView.updateOpeningDimensions(op.id, patch);
            }
            closePops();
            update();
          }
        });
      }
    }

    bindPop(wBtn, wPop, wInp, 200, 5000, 'widthMm');
    bindPop(hBtn, hPop, hInp, 200, 5000, 'heightMm');
    bindPop(sBtn, sPop, sInp, 0, 4000, 'sillMm');

    document.addEventListener('click', closePops);
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closePops(); });

    if (flipHingeBtn) flipHingeBtn.addEventListener('click', () => { const op = openingView.getSelectedOpening(); if (op) openingView.flipHinge(op.id); });
    if (flipSwingBtn) flipSwingBtn.addEventListener('click', () => { const op = openingView.getSelectedOpening(); if (op) openingView.flipSwing(op.id); });
    if (selDelBtn) selDelBtn.addEventListener('click', () => { closePops(); openingView.deleteSelectedOpening(); });

    function update(snap) {
      const s = snap || global.HashinState.getSnapshot();
      const op = openingView.getSelectedOpening();
      const show = Boolean(op) && s.viewMode !== 'elevation';
      selHud.hidden = !show;
      if (!op || !show) {
        closePops();
        return;
      }
      const kind = op.kind === 'window' ? 'window' : (op.kind === 'open' ? 'open' : 'door');
      const isDoor = kind === 'door';
      const wVal = Math.round(op.widthMm);
      const hVal = Math.round(op.heightMm);
      const sVal = Math.round(op.sillMm || 0);
      if (selCode) selCode.textContent = op.code || (kind === 'window' ? 'WN?' : (kind === 'open' ? 'OP?' : 'D?'));
      if (selDim) {
        selDim.textContent = (sVal > 0 || kind === 'window')
          ? (wVal + '×' + hVal + ' (턱 ' + sVal + ')')
          : (wVal + '×' + hVal);
      }
      if (wBtn) wBtn.textContent = '폭 ' + wVal;
      if (hBtn) hBtn.textContent = '높이 ' + hVal;
      if (sBtn) sBtn.textContent = '턱 ' + sVal;
      if (wInp && document.activeElement !== wInp) wInp.value = String(wVal);
      if (hInp && document.activeElement !== hInp) hInp.value = String(hVal);
      if (sInp && document.activeElement !== sInp) sInp.value = String(sVal);
      if (flipHingeBtn) flipHingeBtn.hidden = !isDoor;
      if (flipSwingBtn) flipSwingBtn.hidden = !isDoor;
    }

    return { update, closePops };
  }

  global.HashinOpeningHud = { initHud };
})(window);
