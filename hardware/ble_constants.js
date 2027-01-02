// Bosch GLM 50-27 CG protocol constants & runtime globals for hardware/ble_bosch.js
const BLE_SERVICE_UUID = '02a6c0d0-0451-4000-b000-fb3210111989';
const BLE_CHAR_PRIMARY = '02a6c0d1-0451-4000-b000-fb3210111989';
const BLE_CHAR_FALLBACK = '00005301-0000-0041-5253-534f46540000';
const BLE_AUTOSYNC_CMD = new Uint8Array([0xC0, 0x55, 0x02, 0x01, 0x00, 0x1A]);

var bleDevice = null;
var bleStatus = '';
var hexLogs = [];
var state = {
  measureDir: 'R',
  walls: [],
  closed: false
};

function $(id) {
  const el = document.getElementById(id);
  if (el) return el;
  return {
    id: id,
    innerHTML: '',
    textContent: '',
    className: '',
    classList: {
      add: function () {},
      remove: function () {},
      toggle: function () {},
      contains: function () { return false; }
    }
  };
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function showToast(message) {
  if (window.HashinShell && typeof window.HashinShell.showToast === 'function') {
    window.HashinShell.showToast(message);
  }
}

function updateMeasurementReadout(mm, label) {
  window.dispatchEvent(new CustomEvent('hashin:ble-measurement', {
    detail: { mm: mm, label: label || '측정' }
  }));
}
