(function (global) {
  'use strict';

  const STORAGE_KEY = 'hashin_std_v1_meeting_snapshots';
  const PEN_COLORS = ['#38bdf8', '#f59e0b', '#f87171'];
  const MAX_SNAPS = 8;

  function loadSnapshots() {
    try {
      const raw = global.localStorage.getItem(STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch (_) {
      return [];
    }
  }

  function saveSnapshots(list) {
    try {
      global.localStorage.setItem(STORAGE_KEY, JSON.stringify(list.slice(0, MAX_SNAPS)));
      return true;
    } catch (_) {
      return false;
    }
  }

  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function init(ctx) {
    const world = ctx && ctx.world;
    const showToast = (ctx && ctx.showToast) || function () {};
    const glb = global.HashinGlbLoader ? global.HashinGlbLoader.createGlbController(world) : null;

    let snapshots = loadSnapshots();
    let activeSnapId = snapshots.length ? snapshots[0].id : null;
    let markupTool = 'pen';
    let penColor = PEN_COLORS[0];
    let drawing = null;
    let baseImg = null;
    let showMeasureOverlay = false;
    let glbOnlyActive = false;
    const savedSceneVis = new Map();
    const glbHide = global.HashinMeetingHide ? global.HashinMeetingHide.init({ world: world, glb: glb, showToast: showToast }) : null;

    // File input
    const fileInput = document.createElement('input');
    fileInput.type = 'file';
    fileInput.accept = '.glb,.gltf';
    fileInput.id = 'meetingGlbFileInput';
    fileInput.hidden = true;
    document.body.appendChild(fileInput);

    // Model badge
    const modelBadge = document.createElement('div');
    modelBadge.id = 'meetingModelBadge';
    modelBadge.className = 'meeting-model-badge';
    modelBadge.hidden = true;
    document.body.appendChild(modelBadge);

    // Empty-state card (shown when meeting mode has neither GLB nor measured walls)
    const emptyCard = document.createElement('div');
    emptyCard.id = 'meetingEmptyCard';
    emptyCard.className = 'meeting-empty-card';
    emptyCard.hidden = true;
    emptyCard.innerHTML =
      '<div class="meeting-empty-title">미팅 리뷰 모드</div>' +
      '<div class="meeting-empty-desc">스케치업에서 내보낸 경량 GLB/GLTF 모델을 불러오거나, 실측 도면을 그대로 회전·스냅샷·마크업할 수 있습니다.</div>' +
      '<button type="button" id="meetingEmptyLoadBtn" class="meeting-btn primary">GLB 불러오기</button>';
    document.body.appendChild(emptyCard);

    // Snapshot gallery strip
    const gallery = document.createElement('div');
    gallery.id = 'meetingGallery';
    gallery.className = 'meeting-gallery';
    gallery.hidden = true;
    document.body.appendChild(gallery);

    // Floating Meeting Bar
    const bar = document.createElement('div');
    bar.id = 'meetingBar';
    bar.className = 'meeting-bar';
    bar.hidden = true;
    bar.innerHTML =
      '<button type="button" id="meetingLoadGlbBtn" class="meeting-btn primary">GLB 불러오기</button>' +
      '<button type="button" id="meetingSnapBtn" class="meeting-btn">스냅샷 저장</button>' +
      '<button type="button" id="meetingOverlayToggleBtn" class="meeting-btn" hidden aria-pressed="false">실측 겹침</button>' +
      '<button type="button" id="meetingMarkupBtn" class="meeting-btn">마크업</button>' +
      '<button type="button" id="meetingClearGlbBtn" class="meeting-btn danger" hidden>GLB 비우기</button>';
    document.body.appendChild(bar);

    // 2D Markup / Pin / Memo Overlay
    const overlay = document.createElement('div');
    overlay.id = 'meetingMarkupOverlay';
    overlay.className = 'meeting-markup-overlay';
    overlay.hidden = true;
    overlay.innerHTML =
      '<div class="meeting-markup-head">' +
        '<span class="meeting-markup-title">스냅샷 마크업</span>' +
        '<div class="meeting-tool-group">' +
          '<button type="button" id="meetingSaveMarkupBtn" class="meeting-btn primary">저장</button>' +
          '<button type="button" id="meetingExportPngBtn" class="meeting-btn">PNG 저장</button>' +
          '<button type="button" id="meetingExportJsonBtn" class="meeting-btn">JSON 저장</button>' +
          '<button type="button" id="meetingCloseMarkupBtn" class="meeting-btn">닫기</button>' +
        '</div>' +
      '</div>' +
      '<div class="meeting-markup-stage"><canvas id="meetingMarkupCanvas"></canvas></div>' +
      '<div class="meeting-markup-toolbar">' +
        '<div class="meeting-tool-group">' +
          '<button type="button" id="meetingToolPenBtn" class="meeting-btn active">펜</button>' +
          '<button type="button" id="meetingToolPinBtn" class="meeting-btn">핀</button>' +
          PEN_COLORS.map((c, i) =>
            '<button type="button" class="meeting-color-dot' + (i === 0 ? ' active' : '') + '" data-color="' + c + '" style="background:' + c + '" aria-label="펜 색상 ' + (i + 1) + '"></button>'
          ).join('') +
        '</div>' +
        '<div class="meeting-tool-group">' +
          '<button type="button" id="meetingUndoMarkupBtn" class="meeting-btn">되돌리기</button>' +
          '<button type="button" id="meetingClearMarkupBtn" class="meeting-btn danger">지우기</button>' +
        '</div>' +
      '</div>' +
      '<div class="meeting-memo-bar">' +
        '<span style="font-size:12px;color:#94a3b8;white-space:nowrap;">메모</span>' +
        '<input type="text" id="meetingMemoInput" placeholder="터치해서 미팅 메모 입력" autocomplete="off">' +
      '</div>';
    document.body.appendChild(overlay);

    const canvas = document.getElementById('meetingMarkupCanvas');
    const cctx = canvas.getContext('2d');
    const memoInput = document.getElementById('meetingMemoInput');
    const clearGlbBtn = document.getElementById('meetingClearGlbBtn');

    function getActiveSnap() {
      return snapshots.find((s) => s.id === activeSnapId) || null;
    }

    function renderGallery() {
      const st = global.HashinState ? global.HashinState.getSnapshot() : { appMode: 'measure' };
      const inMeeting = st.appMode === 'meeting';
      if (!inMeeting || snapshots.length === 0) {
        gallery.hidden = true;
        return;
      }
      gallery.hidden = false;
      gallery.innerHTML = '';
      snapshots.forEach((s) => {
        const wrap = document.createElement('div');
        wrap.className = 'meeting-thumb-wrap' + (s.id === activeSnapId ? ' active' : '');
        const img = document.createElement('img');
        img.src = s.dataUrl;
        img.alt = '스냅샷';
        wrap.appendChild(img);
        const del = document.createElement('button');
        del.type = 'button';
        del.className = 'meeting-thumb-del';
        del.textContent = '×';
        del.setAttribute('aria-label', '스냅샷 삭제');
        del.addEventListener('click', (e) => {
          e.stopPropagation();
          snapshots = snapshots.filter((x) => x.id !== s.id);
          if (activeSnapId === s.id) activeSnapId = snapshots.length ? snapshots[0].id : null;
          saveSnapshots(snapshots);
          renderGallery();
        });
        wrap.appendChild(del);
        wrap.addEventListener('click', () => {
          activeSnapId = s.id;
          renderGallery();
          openMarkup();
        });
        gallery.appendChild(wrap);
      });
    }

    const overlayToggleBtn = document.getElementById('meetingOverlayToggleBtn');
    const KEEP_IN_GLB_ONLY = { floorGrid: true, originAxes: true, originDot: true, meetingGlbRoot: true };

    function setGlbOnlyScene(active) {
      if (!world || !world.scene) return;
      if (active && !glbOnlyActive) {
        savedSceneVis.clear();
        world.scene.children.forEach((obj) => {
          if (obj.isLight || KEEP_IN_GLB_ONLY[obj.name]) return;
          savedSceneVis.set(obj, obj.visible);
          obj.visible = false;
        });
        glbOnlyActive = true;
      } else if (!active && glbOnlyActive) {
        savedSceneVis.forEach((wasVis, obj) => {
          if (obj && obj.parent === world.scene) obj.visible = wasVis;
        });
        savedSceneVis.clear();
        glbOnlyActive = false;
      }
      if (world.render) world.render();
    }

    function syncVisibility() {
      const st = global.HashinState ? global.HashinState.getSnapshot() : { appMode: 'measure', doc: {} };
      const inMeeting = st.appMode === 'meeting';
      document.body.classList.toggle('mode-meeting', inMeeting);
      bar.hidden = !inMeeting;
      if (glb && glb.setVisible) glb.setVisible(inMeeting);
      const hasGlb = !!(glb && glb.hasModel());
      clearGlbBtn.hidden = !hasGlb;
      if (overlayToggleBtn) {
        overlayToggleBtn.hidden = !(inMeeting && hasGlb);
        overlayToggleBtn.classList.toggle('active', showMeasureOverlay);
        overlayToggleBtn.setAttribute('aria-pressed', showMeasureOverlay ? 'true' : 'false');
      }
      const glbOnly = inMeeting && hasGlb && !showMeasureOverlay;
      document.body.classList.toggle('meeting-glb-only', glbOnly);
      setGlbOnlyScene(glbOnly);
      if (glbHide && glbHide.syncBadge) glbHide.syncBadge();
      const hasWalls = !!(st.doc && Array.isArray(st.doc.walls) && st.doc.walls.length > 0);
      emptyCard.hidden = !(inMeeting && !hasGlb && !hasWalls);
      if (inMeeting && hasGlb) {
        const info = glb.getInfo();
        modelBadge.textContent = info.name + ' · ' + info.triangles.toLocaleString('en-US') + ' tris' + (info.textures ? ' · ' + info.textures + ' tex' : '');
        modelBadge.hidden = false;
      } else {
        modelBadge.hidden = true;
      }
      renderGallery();
      if (!inMeeting) overlay.hidden = true;
    }

    function captureSnapshot() {
      try {
        if (world && world.render) world.render();
        const glCanvas = (world && world.renderer && world.renderer.domElement) || document.querySelector('canvas');
        if (!glCanvas) { showToast('캡처할 화면을 찾을 수 없습니다'); return null; }
        const dataUrl = glCanvas.toDataURL('image/png');
        const snap = {
          id: 'snp_' + Date.now(),
          createdAt: new Date().toISOString(),
          dataUrl: dataUrl,
          strokes: [],
          pins: [],
          memo: ''
        };
        snapshots.unshift(snap);
        if (snapshots.length > MAX_SNAPS) snapshots.length = MAX_SNAPS;
        activeSnapId = snap.id;
        saveSnapshots(snapshots);
        renderGallery();
        showToast('스냅샷 저장됨 (' + snapshots.length + '장)');
        return snap;
      } catch (err) {
        showToast('스냅샷 저장 실패');
        return null;
      }
    }

    function drawMarkupCanvas() {
      const s = getActiveSnap();
      if (!s || !baseImg) return;
      cctx.clearRect(0, 0, canvas.width, canvas.height);
      cctx.drawImage(baseImg, 0, 0, canvas.width, canvas.height);
      // Strokes
      (s.strokes || []).forEach((st) => {
        if (!st.pts || st.pts.length < 2) return;
        cctx.beginPath();
        cctx.strokeStyle = st.color || '#38bdf8';
        cctx.lineWidth = Math.max(2, canvas.width * 0.005);
        cctx.lineCap = 'round';
        cctx.lineJoin = 'round';
        st.pts.forEach((pt, idx) => {
          const x = pt.x * canvas.width;
          const y = pt.y * canvas.height;
          if (idx === 0) cctx.moveTo(x, y);
          else cctx.lineTo(x, y);
        });
        cctx.stroke();
      });
      // Pins
      const r = Math.max(11, Math.round(canvas.width * 0.022));
      (s.pins || []).forEach((p, idx) => {
        const x = p.x * canvas.width;
        const y = p.y * canvas.height;
        cctx.beginPath();
        cctx.fillStyle = '#0ea5e9';
        cctx.arc(x, y, r, 0, Math.PI * 2);
        cctx.fill();
        cctx.lineWidth = 2;
        cctx.strokeStyle = '#f8fafc';
        cctx.stroke();
        cctx.fillStyle = '#f8fafc';
        cctx.font = 'bold ' + Math.round(r * 1.1) + 'px sans-serif';
        cctx.textAlign = 'center';
        cctx.textBaseline = 'middle';
        cctx.fillText(String(idx + 1), x, y + 0.5);
      });
    }

    function openMarkup() {
      let s = getActiveSnap();
      if (!s) s = captureSnapshot();
      if (!s) return;
      overlay.hidden = false;
      // NO auto-keyboard popup when opening markup or memo controls!
      if (document.activeElement && document.activeElement.tagName === 'INPUT') {
        document.activeElement.blur();
      }
      memoInput.value = s.memo || '';
      const img = new Image();
      img.onload = () => {
        baseImg = img;
        const maxW = Math.min(1280, img.naturalWidth || 800);
        const ratio = (img.naturalHeight || 600) / (img.naturalWidth || 800);
        canvas.width = maxW;
        canvas.height = Math.round(maxW * ratio);
        drawMarkupCanvas();
      };
      img.src = s.dataUrl;
    }

    function canvasNormPt(e) {
      const r = canvas.getBoundingClientRect();
      return {
        x: Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)),
        y: Math.max(0, Math.min(1, (e.clientY - r.top) / r.height))
      };
    }

    canvas.addEventListener('pointerdown', (e) => {
      const s = getActiveSnap();
      if (!s) return;
      e.preventDefault();
      const pt = canvasNormPt(e);
      if (markupTool === 'pin') {
        if (!Array.isArray(s.pins)) s.pins = [];
        s.pins.push({ x: pt.x, y: pt.y, note: '' });
        drawMarkupCanvas();
        saveSnapshots(snapshots);
        return;
      }
      drawing = { color: penColor, pts: [pt] };
      if (!Array.isArray(s.strokes)) s.strokes = [];
      s.strokes.push(drawing);
      drawMarkupCanvas();
    });
    canvas.addEventListener('pointermove', (e) => {
      if (!drawing) return;
      drawing.pts.push(canvasNormPt(e));
      drawMarkupCanvas();
    });
    const endDraw = () => {
      if (!drawing) return;
      drawing = null;
      saveSnapshots(snapshots);
    };
    canvas.addEventListener('pointerup', endDraw);
    canvas.addEventListener('pointercancel', endDraw);

    // Controls
    const triggerPick = () => fileInput.click();
    document.getElementById('meetingLoadGlbBtn').addEventListener('click', triggerPick);
    document.getElementById('meetingEmptyLoadBtn').addEventListener('click', triggerPick);
    document.getElementById('meetingSnapBtn').addEventListener('click', captureSnapshot);
    document.getElementById('meetingMarkupBtn').addEventListener('click', openMarkup);
    if (overlayToggleBtn) {
      overlayToggleBtn.addEventListener('click', () => {
        showMeasureOverlay = !showMeasureOverlay;
        syncVisibility();
        showToast(showMeasureOverlay ? '실측 도면 겹침 표시' : 'GLB 단독 보기');
      });
    }
    clearGlbBtn.addEventListener('click', () => {
      if (glb) glb.clear();
      if (glbHide && glbHide.clearAll) glbHide.clearAll();
      showMeasureOverlay = false;
      syncVisibility();
      showToast('GLB 모델을 비웠습니다');
    });

    fileInput.addEventListener('change', () => {
      const file = fileInput.files && fileInput.files[0];
      fileInput.value = '';
      if (!file || !glb) return;
      glb.loadFile(file).then((info) => {
        if (glbHide && glbHide.clearAll) glbHide.clearAll();
        showMeasureOverlay = false;
        syncVisibility();
        showToast('GLB 로드 완료: ' + info.name + ' (' + info.triangles + ' tris)');
      }).catch((err) => {
        showToast('GLB 로드 실패: ' + (err && err.message ? err.message : '파일 오류'));
      });
    });

    const penBtn = document.getElementById('meetingToolPenBtn');
    const pinBtn = document.getElementById('meetingToolPinBtn');
    penBtn.addEventListener('click', () => { markupTool = 'pen'; penBtn.classList.add('active'); pinBtn.classList.remove('active'); });
    pinBtn.addEventListener('click', () => { markupTool = 'pin'; pinBtn.classList.add('active'); penBtn.classList.remove('active'); });
    overlay.querySelectorAll('.meeting-color-dot').forEach((d) => {
      d.addEventListener('click', () => {
        penColor = d.dataset.color || PEN_COLORS[0];
        overlay.querySelectorAll('.meeting-color-dot').forEach((x) => x.classList.toggle('active', x === d));
        markupTool = 'pen';
        penBtn.classList.add('active');
        pinBtn.classList.remove('active');
      });
    });
    document.getElementById('meetingUndoMarkupBtn').addEventListener('click', () => {
      const s = getActiveSnap();
      if (!s) return;
      if (markupTool === 'pin' && s.pins && s.pins.length) s.pins.pop();
      else if (s.strokes && s.strokes.length) s.strokes.pop();
      else if (s.pins && s.pins.length) s.pins.pop();
      drawMarkupCanvas();
      saveSnapshots(snapshots);
    });
    document.getElementById('meetingClearMarkupBtn').addEventListener('click', () => {
      const s = getActiveSnap();
      if (!s) return;
      s.strokes = [];
      s.pins = [];
      drawMarkupCanvas();
      saveSnapshots(snapshots);
    });
    document.getElementById('meetingSaveMarkupBtn').addEventListener('click', () => {
      const s = getActiveSnap();
      if (s) s.memo = memoInput.value || '';
      saveSnapshots(snapshots);
      showToast('마크업·메모 저장됨');
    });
    document.getElementById('meetingExportPngBtn').addEventListener('click', () => {
      canvas.toBlob((blob) => { if (blob) downloadBlob(blob, 'hashin_meeting_markup.png'); }, 'image/png');
    });
    document.getElementById('meetingExportJsonBtn').addEventListener('click', () => {
      const s = getActiveSnap();
      if (!s) return;
      s.memo = memoInput.value || '';
      const out = { id: s.id, createdAt: s.createdAt, strokes: s.strokes, pins: s.pins, memo: s.memo };
      downloadBlob(new Blob([JSON.stringify(out, null, 2)], { type: 'application/json' }), 'hashin_meeting_markup.json');
    });
    document.getElementById('meetingCloseMarkupBtn').addEventListener('click', () => {
      const s = getActiveSnap();
      if (s) s.memo = memoInput.value || '';
      saveSnapshots(snapshots);
      overlay.hidden = true;
    });

    if (global.HashinState) global.HashinState.subscribe(syncVisibility);
    syncVisibility();

    const api = {
      glb: glb,
      captureSnapshot: captureSnapshot,
      openMarkup: openMarkup,
      getSnapshots: () => snapshots,
      syncVisibility: syncVisibility,
      glbHide: glbHide,
      setShowMeasureOverlay: (v) => { showMeasureOverlay = !!v; syncVisibility(); },
      getShowMeasureOverlay: () => showMeasureOverlay
    };
    global.HashinMeetingUI = api;
    return api;
  }

  global.HashinMeeting = { init: init };
})(window);
