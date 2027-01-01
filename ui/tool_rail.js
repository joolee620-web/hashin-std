(function (global) {
  'use strict';

  const ICONS = {
    select: '<path d="M5 3l12 9-5.2 1.1L9.5 19 5 3z"/>',
    wall: '<rect x="3" y="7" width="18" height="10" rx="1"/><path d="M3 12h18M9 7v5M15 12v5"/>',
    column: '<rect x="6" y="4" width="12" height="16" rx="1"/><path d="M6 8h12M6 16h12"/>',
    opening: '<rect x="5" y="4" width="14" height="16" rx="1"/><path d="M12 4v16M9 12h.01"/>',
    mep: '<circle cx="12" cy="12" r="7"/><circle cx="9.5" cy="12" r="1.2"/><circle cx="14.5" cy="12" r="1.2"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>',
    dim: '<path d="M4 12h16M4 8v8M20 8v8M7 9.5L4 12l3 2.5M17 9.5L20 12l-3 2.5"/>',
    orbit: '<circle cx="12" cy="12" r="7"/><ellipse cx="12" cy="12" rx="7" ry="2.8"/><path d="M12 5v14"/>',
    snapshot: '<path d="M4 8h3l2-2.5h6L17 8h3a1.5 1.5 0 011.5 1.5v8A1.5 1.5 0 0120 19H4a1.5 1.5 0 01-1.5-1.5v-8A1.5 1.5 0 014 8z"/><circle cx="12" cy="13.5" r="3.2"/>',
    pencil: '<path d="M4 20l4.2-1L19.5 7.7a1.5 1.5 0 000-2.1l-1.1-1.1a1.5 1.5 0 00-2.1 0L5 15.8 4 20z"/><path d="M14.5 6.3l3.2 3.2"/>',
    pin: '<path d="M12 21s-6-5.2-6-10a6 6 0 1112 0c0 4.8-6 10-6 10z"/><circle cx="12" cy="11" r="2.2"/>',
    memo: '<path d="M5 4h14a1 1 0 011 1v11l-4 4H5a1 1 0 01-1-1V5a1 1 0 011-1z"/><path d="M8 9h8M8 13h5M16 16v4"/>',
    list: '<path d="M8 7h12M8 12h12M8 17h12M4 7h.01M4 12h.01M4 17h.01"/>'
  };

  const TOOL_SETS = {
    measure: [
      { id: 'select', label: '선택', icon: 'select' },
      { id: 'wall', label: '벽', icon: 'wall' },
      { id: 'column', label: '기둥', icon: 'column' },
      { id: 'opening', label: '개구부', icon: 'opening' },
      { id: 'mep', label: '설비', icon: 'mep' },
      { id: 'dim', label: '치수', icon: 'dim' }
    ],
    meeting: [
      { id: 'orbit', label: '회전/선택', icon: 'orbit' },
      { id: 'snapshot', label: '스냅샷', icon: 'snapshot' },
      { id: 'pencil', label: '연필', icon: 'pencil' },
      { id: 'pin', label: '핀', icon: 'pin' },
      { id: 'memo', label: '메모', icon: 'memo' },
      { id: 'list', label: '목록', icon: 'list' }
    ]
  };

  function makeSvg(iconName) {
    return (
      '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" ' +
      'stroke="currentColor" stroke-width="1.5" stroke-linecap="round" ' +
      'stroke-linejoin="round" aria-hidden="true">' +
      (ICONS[iconName] || '') +
      '</svg>'
    );
  }

  function renderToolRail(railEl, appMode, activeTool, onSelect) {
    if (!railEl) return;
    const tools = TOOL_SETS[appMode] || TOOL_SETS.measure;
    railEl.innerHTML = tools.map((tool) => {
      const isActive = tool.id === activeTool;
      return (
        '<button type="button" class="rail-btn' + (isActive ? ' active' : '') + '" ' +
        'data-tool="' + tool.id + '" title="' + tool.label + '" ' +
        'aria-label="' + tool.label + '" aria-pressed="' + (isActive ? 'true' : 'false') + '">' +
        makeSvg(tool.icon) +
        '</button>'
      );
    }).join('');

    railEl.querySelectorAll('.rail-btn[data-tool]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (typeof onSelect === 'function') {
          onSelect(btn.dataset.tool, btn.getAttribute('aria-label') || '');
        }
      });
    });
  }

  global.HashinToolRail = {
    TOOL_SETS: TOOL_SETS,
    renderToolRail: renderToolRail
  };
})(window);
