import {
  nextTick, onBeforeUnmount, ref, watch, Ref
} from 'vue';
import { recomputeAllPoppers } from 'floating-vue';
import { DropdownSubmenu } from './types';

/** How far a submenu's popper keeps from the edges of the page */
const EDGE_GAP = 16;

/** The part of the window the menu shows in, eg below a fixed header. The body stands for the window */
const visibleArea = (el: Element) => {
  let top = 0;
  let bottom = window.innerHeight;

  for (let node = el.parentElement; node && node !== document.body; node = node.parentElement) {
    if (/auto|scroll|hidden|clip/.test(getComputedStyle(node).overflowY)) {
      const rect = node.getBoundingClientRect();

      top = Math.max(top, rect.top);
      bottom = Math.min(bottom, rect.bottom);
    }
  }

  return { top, bottom };
};

/**
 * Where an RcDropdown's submenu sits: its first item level with the row it opened from, raised to fit
 * the page but never so far its foot is above that row, and worked out again whenever the menu moves.
 * Left to the popper, it would be kept on screen at any cost and stay behind as the menu scrolls away
 */
export const useSubmenuPlacement = (
  menuBox: () => Element | null | undefined,
  shownSubmenu: Ref<DropdownSubmenu | null>,
  submenuTarget: Ref<HTMLElement | null>
) => {
  /** How far the submenu's top is below the menu's top (above, when negative): its popper's skidding */
  const submenuOffset = ref(0);

  const parts = () => {
    const box = menuBox();
    const row = shownSubmenu.value?.row();
    const popper = (submenuTarget.value?.closest('.v-popper__popper') as HTMLElement | null) || submenuTarget.value;

    return box && row && popper ? {
      box, row, popper
    } : null;
  };

  /** No taller than it can show once raised, which stops at its row; not changed by a scroll */
  const size = () => {
    const found = parts();

    if (!found) {
      return;
    }

    const area = visibleArea(found.popper);
    const foot = Math.max(area.bottom - EDGE_GAP, found.row.getBoundingClientRect().bottom);

    found.popper.querySelector<HTMLElement>('.v-popper__inner')?.style.setProperty('max-height', `${ foot - area.top - EDGE_GAP }px`);
  };

  const align = () => {
    const found = parts();

    if (!found) {
      submenuOffset.value = 0;

      return;
    }

    const area = visibleArea(found.popper);
    const { top: menuTop } = found.box.getBoundingClientRect();
    const { top: popperTop, height } = found.popper.getBoundingClientRect();
    const row = found.row.getBoundingClientRect();
    // The submenu's own padding above its first item, so that item rather than the box lines up with the row
    const firstItem = found.popper.querySelector('[dropdown-menu-item]')?.getBoundingClientRect();
    const inset = firstItem ? Math.max(0, firstItem.top - popperTop) : 0;

    const level = row.top - inset;
    const fits = area.bottom - EDGE_GAP - height;
    const highest = row.bottom - height;

    submenuOffset.value = Math.max(highest, Math.min(level, fits)) - menuTop;
  };

  const place = () => {
    size();
    align();
  };

  let resizeFrame = 0;

  // The menu takes its new place a moment after the window changes; the submenu is placed again from there
  const onWindowResize = () => {
    cancelAnimationFrame(resizeFrame);
    resizeFrame = requestAnimationFrame(() => {
      place();
      recomputeAllPoppers();
    });
  };

  const stop = () => {
    cancelAnimationFrame(resizeFrame);
    document.removeEventListener('scroll', align, true);
    window.removeEventListener('resize', onWindowResize);
  };

  const start = () => {
    place();
    stop();
    // A scroll doesn't bubble, but is captured
    document.addEventListener('scroll', align, { capture: true, passive: true });
    window.addEventListener('resize', onWindowResize, { passive: true });
  };

  onBeforeUnmount(stop);

  // Another submenu takes over the open one's popper, at a height of its own
  watch(shownSubmenu, (submenu, was) => {
    if (submenu && was) {
      nextTick(place);
    }
  });

  return {
    submenuOffset, start, stop
  };
};
