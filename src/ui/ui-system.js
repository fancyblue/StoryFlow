// StoryFlow UI interaction contract: keep state, menus, and segmented controls
// semantically consistent without changing the product's underlying data flow.
(function () {
  let generatedDialogTitleId = 0;

  function syncDialogSemantics(root = document) {
    const dialogs = [];
    if (root instanceof Element && root.matches('dialog')) dialogs.push(root);
    root.querySelectorAll?.('dialog').forEach(dialog => dialogs.push(dialog));

    dialogs.forEach(dialog => {
      if (!dialog.hasAttribute('aria-label') && !dialog.hasAttribute('aria-labelledby')) {
        const heading = dialog.querySelector('h1, h2, h3, h4, h5, h6');
        if (heading) {
          if (!heading.id) {
            generatedDialogTitleId += 1;
            heading.id = `storyflowDialogTitle${generatedDialogTitleId}`;
          }
          dialog.setAttribute('aria-labelledby', heading.id);
        }
      }

      dialog.querySelectorAll('.icon-button').forEach(button => {
        if (!button.hasAttribute('aria-label') && button.textContent?.trim() === '×') {
          button.setAttribute('aria-label', '關閉');
        }
      });
    });
  }

  function syncLiveRegions() {
    const saveState = document.getElementById('saveState');
    if (saveState) {
      saveState.setAttribute('role', 'status');
      saveState.setAttribute('aria-live', 'polite');
      saveState.setAttribute('aria-atomic', 'true');
    }
    ['googleStatus', 'folderStatus'].forEach(id => {
      const node = document.getElementById(id);
      if (!node) return;
      node.setAttribute('aria-live', 'polite');
      node.setAttribute('aria-atomic', 'true');
    });
  }

  function syncPublishingFilters() {
    document.querySelectorAll('.publishing-filter').forEach(button => {
      button.setAttribute('aria-pressed', String(button.classList.contains('active')));
    });
  }

  function enhanceQuickSwitch() {
    const button = document.getElementById('quickSwitchProjectBtn');
    const menu = document.getElementById('workspaceProjectQuickSwitch');
    if (!button) return;

    button.setAttribute('aria-haspopup', 'menu');
    button.setAttribute('aria-controls', 'workspaceProjectQuickSwitch');
    if (!menu) return;

    menu.setAttribute('role', 'menu');
    menu.setAttribute('aria-label', '切換作品');
    menu.querySelector('.workspace-project-quick-switch-title')?.setAttribute('role', 'presentation');
    menu.querySelectorAll('.workspace-project-quick-switch-item').forEach(item => {
      item.setAttribute('role', 'menuitemradio');
      item.setAttribute('aria-checked', String(item.classList.contains('active')));
    });
  }

  function visibleMenuItems(menu) {
    return [...menu.querySelectorAll('.workspace-project-quick-switch-item:not([disabled])')]
      .filter(item => !item.hidden && item.offsetParent !== null);
  }

  document.addEventListener('keydown', event => {
    const menu = document.getElementById('workspaceProjectQuickSwitch');
    if (!menu || menu.hidden) return;

    if (event.key === 'Escape') {
      event.preventDefault();
      window.StoryFlowWorkspaceTitle?.closeQuickSwitch?.({ restoreFocus: true });
      return;
    }

    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp' && event.key !== 'Home' && event.key !== 'End') return;
    const items = visibleMenuItems(menu);
    if (!items.length) return;
    event.preventDefault();

    const current = document.activeElement;
    let index = items.indexOf(current);
    if (event.key === 'Home') index = 0;
    else if (event.key === 'End') index = items.length - 1;
    else if (event.key === 'ArrowDown') index = index < 0 ? 0 : (index + 1) % items.length;
    else index = index < 0 ? items.length - 1 : (index - 1 + items.length) % items.length;
    items[index]?.focus();
  });

  // While the switcher is open the rail stops clipping (workspace.css), and a rail that no
  // longer scrolls no longer reserves its scrollbar gutter — so its content widened by a
  // scrollbar's width every time the menu opened. The gutter is measured here, before the
  // button's own handler opens the menu, and held as a variable the open-state rule pads by.
  document.addEventListener('click', event => {
    if (!event.target.closest?.('#quickSwitchProjectBtn')) return;
    const rail = document.querySelector('.workspace-grid.workspace-hierarchy > .source-panel');
    if (!rail || rail.querySelector('.workspace-project-quick-switch:not([hidden])')) return;
    const style = getComputedStyle(rail);
    const gutter = rail.offsetWidth - rail.clientWidth
      - (parseFloat(style.borderLeftWidth) || 0) - (parseFloat(style.borderRightWidth) || 0);
    rail.style.setProperty('--sf-rail-gutter', `${Math.max(0, gutter)}px`);
  }, true);

  // Listened for in the capture phase: the button's own handler (workspace-ux.js) stops the
  // click from bubbling so the outside-click close does not shut the menu it just opened, and
  // a bubbling listener here never ran — opening from the keyboard left focus on the button.
  // The frame below runs after that handler has opened the menu.
  document.addEventListener('click', event => {
    if (!event.target.closest?.('#quickSwitchProjectBtn')) return;
    requestAnimationFrame(() => {
      enhanceQuickSwitch();
      const menu = document.getElementById('workspaceProjectQuickSwitch');
      if (menu && !menu.hidden && event.detail === 0) visibleMenuItems(menu)[0]?.focus();
    });
  }, true);

  document.addEventListener('click', event => {
    if (event.target.closest?.('.publishing-filter')) requestAnimationFrame(syncPublishingFilters);
  });

  window.addEventListener('storyflow:view-changed', () => {
    requestAnimationFrame(() => {
      syncPublishingFilters();
      enhanceQuickSwitch();
    });
  });
  window.addEventListener('storyflow:projects-changed', () => requestAnimationFrame(enhanceQuickSwitch));

  syncLiveRegions();
  syncPublishingFilters();
  enhanceQuickSwitch();
  syncDialogSemantics();

  new MutationObserver(records => {
    records.forEach(record => {
      record.addedNodes.forEach(node => {
        if (node instanceof Element) syncDialogSemantics(node);
      });
    });
  }).observe(document.body, { childList: true, subtree: true });
})();
