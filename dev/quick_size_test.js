(function (global) {
  'use strict';

  const QUICK_SIZES = [300, 600, 900, 1200, 1800, 2400, 3600];

  function injectStyles() {
    if (document.getElementById('hsQuickSizeStyles')) return;
    const style = document.createElement('style');
    style.id = 'hsQuickSizeStyles';
    style.textContent =
      '.hs-qs-wrap{position:fixed;z-index:19;right:calc(12px + env(safe-area-inset-right,0px));' +
      'bottom:calc(46px + env(safe-area-inset-bottom,0px));display:flex;align-items:center;' +
      'gap:4px;max-width:calc(100vw - 24px);}' +
      '.hs-qs-toggle,.hs-qs-btn{height:28px;border-radius:8px;background:rgba(15,23,42,.84);' +
      'border:1px solid rgba(148,163,184,.24);color:#cbd5e1;font-size:11px;font-weight:500;' +
      'font-variant-numeric:tabular-nums;padding:0 9px;white-space:nowrap;cursor:pointer;' +
      'backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px);appearance:none;}' +
      '.hs-qs-toggle:hover,.hs-qs-btn:hover{color:#f8fafc;background:rgba(30,41,59,.92);' +
      'border-color:rgba(226,232,240,.38);}' +
      '.hs-qs-toggle[aria-expanded="true"]{color:#f8fafc;border-color:rgba(226,232,240,.38);}' +
      '.hs-qs-list{display:flex;align-items:center;gap:4px;overflow-x:auto;scrollbar-width:none;' +
      'max-width:calc(100vw - 104px);}' +
      '.hs-qs-list::-webkit-scrollbar{display:none;}' +
      '.hs-qs-list[hidden]{display:none;}' +
      '@media(max-width:600px){.hs-qs-wrap{right:calc(10px + env(safe-area-inset-right,0px));' +
      'bottom:calc(42px + env(safe-area-inset-bottom,0px));}' +
      '.hs-qs-toggle,.hs-qs-btn{height:26px;padding:0 7px;font-size:10.5px;}}';
    document.head.appendChild(style);
  }

  function showToast(text) {
    if (global.HashinShell && typeof global.HashinShell.showToast === 'function') {
      global.HashinShell.showToast(text);
    }
  }

  function fireMeasure(mm) {
    global.dispatchEvent(new CustomEvent('hashin:measure', {
      detail: { mm: mm, source: 'quick-test' }
    }));

    const active = document.activeElement;
    if (active && active.tagName === 'INPUT' && active.classList.contains('cad-inline-input')) {
      active.value = String(mm);
      active.dispatchEvent(new Event('input', { bubbles: true }));
    }

    showToast('퀵 치수: ' + mm.toLocaleString('ko-KR') + ' mm');
  }

  function mount() {
    if (document.getElementById('hsQuickSizeBar')) return;
    injectStyles();

    const wrap = document.createElement('div');
    wrap.id = 'hsQuickSizeBar';
    wrap.className = 'hs-qs-wrap';
    wrap.setAttribute('aria-label', '퀵 치수 테스트 바');

    const list = document.createElement('div');
    list.className = 'hs-qs-list';
    list.hidden = true;

    QUICK_SIZES.forEach((mm) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'hs-qs-btn';
      btn.dataset.mm = String(mm);
      btn.textContent = String(mm);
      btn.addEventListener('click', () => fireMeasure(mm));
      list.appendChild(btn);
    });

    const toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.id = 'hsQuickSizeToggle';
    toggle.className = 'hs-qs-toggle';
    toggle.textContent = '퀵 치수';
    toggle.setAttribute('aria-expanded', 'false');
    toggle.addEventListener('click', () => {
      const open = list.hidden;
      list.hidden = !open;
      toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    });

    wrap.appendChild(list);
    wrap.appendChild(toggle);
    document.body.appendChild(wrap);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mount, { once: true });
  } else {
    mount();
  }
})(window);
