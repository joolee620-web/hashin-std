(function (global) {
  'use strict';

  const SYMBOL_SLOTS = 24;

  function clearGroup(group) {
    if (!group) return;
    while (group.children.length > 0) {
      const child = group.children[0];
      group.remove(child);
      if (child.geometry && typeof child.geometry.dispose === 'function') {
        child.geometry.dispose();
      }
      if (child.material) {
        if (Array.isArray(child.material)) {
          child.material.forEach((m) => m && typeof m.dispose === 'function' && m.dispose());
        } else if (typeof child.material.dispose === 'function') {
          child.material.dispose();
        }
      }
    }
  }

  function syncDocument(world, doc) {
    if (!world || !world.entityGroup) return;
    clearGroup(world.entityGroup);
    if (!doc) {
      world.scheduleRender();
      return;
    }
    // Base hook ready for continuous walls, columns, and 24 CAD symbol builders.
    world.scheduleRender();
  }

  global.HashinGeometry = {
    SYMBOL_SLOTS: SYMBOL_SLOTS,
    clearGroup: clearGroup,
    syncDocument: syncDocument
  };
})(window);
