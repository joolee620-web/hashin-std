(function (global) {
  'use strict';

  function bindTwoTapMmInput(inputEl, options) {
    if (!inputEl) return null;
    const opts = options || {};
    const onCommit = typeof opts.onCommit === 'function' ? opts.onCommit : null;
    const minVal = Number.isFinite(opts.min) ? opts.min : 0;
    const maxVal = Number.isFinite(opts.max) ? opts.max : 999999;

    function lockInput() {
      inputEl.setAttribute('readonly', 'readonly');
      inputEl.setAttribute('inputmode', 'none');
      inputEl.dataset.cadTap = '0';
    }

    function unlockInput() {
      inputEl.removeAttribute('readonly');
      inputEl.setAttribute('inputmode', 'numeric');
      inputEl.dataset.cadTap = '2';
      inputEl.focus();
      if (typeof inputEl.select === 'function') {
        inputEl.select();
      }
    }

    function commitValue() {
      const cleaned = String(inputEl.value || '').replace(/[^\d.-]/g, '');
      const num = Number(cleaned);
      if (Number.isFinite(num)) {
        const clamped = Math.min(maxVal, Math.max(minVal, Math.round(num)));
        inputEl.value = String(clamped);
        if (onCommit) onCommit(clamped);
      }
      lockInput();
    }

    function onClick() {
      if (inputEl.dataset.cadTap === '2') return;
      if (inputEl.dataset.cadTap === '1') {
        unlockInput();
      } else {
        inputEl.dataset.cadTap = '1';
      }
    }

    function onKeyDown(e) {
      if (e.key === 'Enter') {
        e.preventDefault();
        commitValue();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        lockInput();
        inputEl.blur();
      }
    }

    function onBlur() {
      if (inputEl.dataset.cadTap === '2') {
        commitValue();
      } else {
        lockInput();
      }
    }

    inputEl.classList.add('cad-inline-input');
    lockInput();

    inputEl.addEventListener('click', onClick);
    inputEl.addEventListener('keydown', onKeyDown);
    inputEl.addEventListener('blur', onBlur);

    return {
      lock: lockInput,
      unlock: unlockInput,
      destroy: function () {
        inputEl.removeEventListener('click', onClick);
        inputEl.removeEventListener('keydown', onKeyDown);
        inputEl.removeEventListener('blur', onBlur);
      }
    };
  }

  function createTwoTapMmInput(initialMm, options) {
    const input = document.createElement('input');
    input.type = 'text';
    input.value = Number.isFinite(Number(initialMm)) ? String(Math.round(Number(initialMm))) : '';
    input.setAttribute('aria-label', (options && options.label) || '치수 (mm)');
    bindTwoTapMmInput(input, options);
    return input;
  }

  global.HashinInputCad = {
    bindTwoTapMmInput: bindTwoTapMmInput,
    createTwoTapMmInput: createTwoTapMmInput
  };
})(window);
