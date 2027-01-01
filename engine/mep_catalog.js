(function (global) {
  'use strict';

  const CATEGORIES = [
    { id: 'plumbing', label: '배관', prefix: 'P', tag: 'MEP_배관' },
    { id: 'electrical', label: '전기', prefix: 'E', tag: 'MEP_전기' },
    { id: 'hvac', label: '공조·기타', prefix: 'A', tag: 'MEP_공조' }
  ];

  const STATUS_META = {
    keep: { id: 'keep', label: '유지', hex: 0xcbd5e1, css: '#cbd5e1', bg: 'rgba(15, 23, 42, 0.9)' },
    demo: { id: 'demo', label: '철거', hex: 0xf87171, css: '#f87171', bg: 'rgba(69, 10, 10, 0.88)' },
    new: { id: 'new', label: '신설', hex: 0x38bdf8, css: '#38bdf8', bg: 'rgba(12, 34, 52, 0.9)' }
  };

  const ITEMS = [
    // 배관 (4, prefix P, tag MEP_배관)
    {
      type: 'toilet_pipe', category: 'plumbing', prefix: 'P', tag: 'MEP_배관',
      label: '오수관', hint: '벽/바닥 이격', mount: 'floor',
      widthMm: 120, depthMm: 120, heightMm: 150, elevZ: 0, shape: 'cylinder',
      svg: '<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="3"/><path d="M5 12h2M17 12h2M12 5v2M12 17v2"/>'
    },
    {
      type: 'water_io', category: 'plumbing', prefix: 'P', tag: 'MEP_배관',
      label: '급배수', hint: '세면/싱크', mount: 'wall',
      widthMm: 250, depthMm: 120, heightMm: 150, elevZ: 500, shape: 'box',
      svg: '<rect x="4" y="7" width="16" height="10" rx="1"/><circle cx="9" cy="12" r="1.8"/><circle cx="15" cy="12" r="1.8"/>'
    },
    {
      type: 'exhaust', category: 'plumbing', prefix: 'P', tag: 'MEP_배관',
      label: '배기구', hint: '덕트/환풍기', mount: 'wall',
      widthMm: 180, depthMm: 180, heightMm: 100, elevZ: 2200, shape: 'cylinder',
      svg: '<rect x="4" y="4" width="16" height="16" rx="1"/><circle cx="12" cy="12" r="5"/><path d="M8.5 8.5l7 7M15.5 8.5l-7 7"/>'
    },
    {
      type: 'boiler', category: 'plumbing', prefix: 'P', tag: 'MEP_배관',
      label: '보일러·분배기', hint: '벽부형', mount: 'wall',
      widthMm: 600, depthMm: 300, heightMm: 800, elevZ: 0, shape: 'box',
      svg: '<rect x="5" y="3" width="14" height="18" rx="1"/><path d="M9 17v4M12 17v4M15 17v4M8 8h8M8 12h5"/>'
    },
    // 전기 (4, prefix E, tag MEP_전기)
    {
      type: 'panel', category: 'electrical', prefix: 'E', tag: 'MEP_전기',
      label: '분전함', hint: '두꺼비집', mount: 'wall',
      widthMm: 400, depthMm: 120, heightMm: 550, elevZ: 1500, shape: 'box',
      svg: '<rect x="5" y="3" width="14" height="18" rx="1"/><path d="M13 6l-4 6h3.5l-1.5 6 4-6h-3.5l1.5-6z"/>'
    },
    {
      type: 'outlet', category: 'electrical', prefix: 'E', tag: 'MEP_전기',
      label: '콘센트', hint: '벽부형', mount: 'wall',
      widthMm: 120, depthMm: 40, heightMm: 120, elevZ: 300, shape: 'box',
      svg: '<circle cx="12" cy="12" r="7"/><circle cx="9.5" cy="12" r="1.2"/><circle cx="14.5" cy="12" r="1.2"/>'
    },
    {
      type: 'switch', category: 'electrical', prefix: 'E', tag: 'MEP_전기',
      label: '스위치', hint: '벽부형', mount: 'wall',
      widthMm: 120, depthMm: 40, heightMm: 120, elevZ: 1200, shape: 'box',
      svg: '<rect x="5" y="5" width="14" height="14" rx="1.5"/><path d="M12 8v8M9 11h6"/>'
    },
    {
      type: 'wallpad', category: 'electrical', prefix: 'E', tag: 'MEP_전기',
      label: '월패드·단자함', hint: '벽부형', mount: 'wall',
      widthMm: 260, depthMm: 40, heightMm: 180, elevZ: 1400, shape: 'box',
      svg: '<rect x="3" y="6" width="18" height="12" rx="1.5"/><rect x="6" y="9" width="8" height="6" rx="0.5"/><path d="M17 10v4"/>'
    },
    // 공조·기타 (4, prefix A, tag MEP_공조 / EX_기존)
    {
      type: 'ac', category: 'hvac', prefix: 'A', tag: 'MEP_공조',
      label: '에어컨', hint: '천장/벽걸이', mount: 'wall',
      widthMm: 900, depthMm: 250, heightMm: 300, elevZ: 2050, shape: 'box',
      svg: '<rect x="3" y="6" width="18" height="8" rx="1.5"/><path d="M6 17l-1 3M12 17v3M18 17l1 3"/>'
    },
    {
      type: 'access_hatch', category: 'hvac', prefix: 'A', tag: 'MEP_공조',
      label: '점검구', hint: '천장', mount: 'ceiling',
      widthMm: 450, depthMm: 450, heightMm: 50, elevZ: 2400, shape: 'box',
      svg: '<rect x="4" y="4" width="16" height="16" rx="1"/><path d="M4 4l16 16M20 4L4 20"/>'
    },
    {
      type: 'curtain_box', category: 'hvac', prefix: 'A', tag: 'MEP_공조',
      label: '커튼박스', hint: '천장', mount: 'ceiling',
      widthMm: 1800, depthMm: 180, heightMm: 150, elevZ: 2400, shape: 'box',
      svg: '<rect x="2" y="8" width="20" height="8" rx="1"/><path d="M5 12h14"/>'
    },
    {
      type: 'free_box', category: 'hvac', prefix: 'A', tag: 'EX_기존',
      label: '자유 박스', hint: '기존 붙박이/싱크', mount: 'floor',
      widthMm: 900, depthMm: 600, heightMm: 850, elevZ: 0, shape: 'box',
      svg: '<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9L12 3z"/><path d="M12 12l8-4.5M12 12v9M12 12L4 7.5"/>'
    }
  ];

  const ITEM_MAP = {};
  ITEMS.forEach((it) => { ITEM_MAP[it.type] = it; });

  function getCategories() { return CATEGORIES.slice(); }
  function getItemsByCategory(catId) { return ITEMS.filter((it) => it.category === catId); }
  function getItem(type) { return ITEM_MAP[type] || ITEM_MAP.free_box; }
  function getStatusMeta(status) { return STATUS_META[status] || STATUS_META.keep; }
  function mountLabel(mount) {
    if (mount === 'wall') return '벽';
    if (mount === 'ceiling') return '천장';
    return '바닥';
  }

  global.HashinMepCatalog = {
    CATEGORIES,
    STATUS_META,
    ITEMS,
    getCategories,
    getItemsByCategory,
    getItem,
    getStatusMeta,
    mountLabel
  };
})(window);
