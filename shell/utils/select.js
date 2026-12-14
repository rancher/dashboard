
/**
 * The default dropdown height (vue-select's 350px). A dropdown sized to the space around its select opens below it
 * when its content fits there, there's at least this much room, or more room than above
 */
export const DROPDOWN_MIN_SPACE_BELOW = 350;

/**
 * Where a dropdown sized to the space around its select should open, and how much room it has there
 *
 * @param {DOMRect} selectRect - the select's bounding rect
 * @param {number} windowHeight - the window's inner height
 * @param {string | null} [placement] - the select's placement. One including `top` always opens above
 * @param {number} [contentHeight] - the height of the dropdown's content, when known. Content that fits below opens below
 * @returns {{ placement: 'top' | 'bottom', space: number }} the side to open on and its space in px, up to the window's edge
 */
export function dropdownSpace(selectRect, windowHeight, placement, contentHeight = Infinity) {
  const below = windowHeight - selectRect.bottom;
  const above = selectRect.top;

  if (!placement?.includes('top') && (below >= Math.min(contentHeight, DROPDOWN_MIN_SPACE_BELOW) || below >= above)) {
    return { placement: 'bottom', space: Math.max(below, 0) };
  }

  return { placement: 'top', space: Math.max(above, 0) };
}

// This is a simpler positionner for the dropdown for a select control
// We used to use popper for these, but it does not suppotr fractional pixel placements which
// means the dropdown does not appear aligned to the control when placed in a column-based layout
// With fitToSpace the dropdown's height is capped to the space between the select and the window's edge
export function calculatePosition(dropdownList, component, width, placement, fitToSpace = false) {
  const selectEl = component.$parent.$el;
  const r = selectEl.getBoundingClientRect();
  const p = placement || 'bottom-start';
  const docHeight = document.body.offsetHeight;
  const bottom = docHeight - window.scrollY - r.y - 1;
  let top;

  if (fitToSpace) {
    // scrollHeight is the content's full height, whatever maxHeight a previous open left
    const fit = dropdownSpace(r, window.innerHeight, p, dropdownList.scrollHeight);

    dropdownList.style.maxHeight = `${ fit.space }px`;

    if (fit.placement === 'bottom') {
      top = r.y + r.height - 1 + window.scrollY;
    }
  } else if (!p.includes('top')) {
    // If placement is not at the top, then position if underneath
    // Position is bottom
    top = r.y + r.height - 1;

    // Check to see if the dropdown would fall off the screen, if so, try putting it above
    const end = top + dropdownList.offsetHeight;

    if (end > window.innerHeight) {
      top = undefined;
    } else {
      top += window.scrollY;
    }
  }

  if (!top) {
    dropdownList.style.bottom = `${ bottom }px`;
    dropdownList.classList.add('vs__dropdown-up');
    selectEl.classList.add('vs__dropdown-up');
  } else {
    dropdownList.style.top = `${ top }px`;
    dropdownList.classList.remove('vs__dropdown-up');
    selectEl.classList.remove('vs__dropdown-up');
  }

  dropdownList.style.left = `${ r.x }px`;
  dropdownList.style.width = 'min-content';
  dropdownList.style.minWidth = `${ r.width }px`;
}
