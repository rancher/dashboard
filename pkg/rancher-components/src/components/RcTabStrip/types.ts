export interface RcTabStripTab {
  /** Unique within the strip. Also what `select`, `reorder` and the rename events name the tab by */
  id: string;

  /** The tab button's text */
  label: string;

  /** The tab button's tooltip */
  title?: string;

  /** The tab button's `data-testid` */
  testid?: string;

  /** With `tabMenu`: the menu trigger's `aria-label`, e.g. naming the tab */
  menuLabel?: string;

  /** With `tabMenu`: the menu trigger's `data-testid` */
  menuTestid?: string;
}

/** The keys a tab answers, labelled for the platform, for a tab's menu to show beside the items that do the same */
export interface RcTabStripShortcuts {
  /** Alt+Shift+Left (⌥ on macOS) */
  moveLeft: string;

  /** Alt+Shift+Right (⌥ on macOS) */
  moveRight: string;

  /** Delete (⌫ on macOS) */
  close: string;
}

export interface RcTabStripProps<T extends RcTabStripTab = RcTabStripTab> {
  tabs: T[];

  /**
   * The selected tab. Clicking or arrowing to a tab emits `select`, it doesn't set this: the strip
   * marks whatever this says, so selection can follow asynchronously
   */
  activeId?: string | null;

  /**
   * Names the tablist for assistive technology. Not `ariaLabel`: vue-tsc takes an `aria-label`
   * attribute as the element's own rather than this prop, and then can't type the slots' tab as `T`
   */
  tablistLabel: string;

  /** Tabs can be dragged into a new order, emitted as `reorder` */
  reorderable?: boolean;

  /** How many tabs at the front can't be dragged, nor anything dropped before them */
  lockedCount?: number;

  /** The trailing add button's text. Without it there is no add button */
  addLabel?: string;

  addTestid?: string;

  addAriaLabel?: string;

  /** The tab shown as a name field rather than its button. Its value is the `renameValue` model */
  renamingId?: string | null;

  renameAriaLabel?: string;

  renameTestid?: string;

  /**
   * Each tab has a menu: a chevron beside it, also opened by the down arrow on the tab, holding the `tab-menu` slot's
   * items. Positioned against the whole tab, closed when the strip scrolls or a tab is dragged, and focus goes back to
   * the tab when it closes. Tells assistive technology so
   */
  tabMenu?: boolean;

  /** With `tabMenu`: the chevron's tooltip, e.g. saying the down arrow opens it */
  menuHint?: string;

  /** Delete or Backspace on a tab asks for it to close (`close-key`). Tells assistive technology so */
  closeKey?: boolean;

  /** The element that shows the active tab's content, which the tabs control */
  panelId?: string;
}

export interface RcTabStripFocusOptions {
  /**
   * Run the strip to its end rather than bring the tab into view: a tab just added is there before the
   * strip has laid it out
   */
  toEnd?: boolean;
}

/** What a template ref to the strip can call */
export interface RcTabStripApi {
  /** Focus a tab (after the next render) and bring it into view */
  focusTab: (id: string, options?: RcTabStripFocusOptions) => void;

  /** Scroll the strip back to its start, where a tab moved to the front is, then flash that tab */
  flash: (id: string) => void;

  /** A tab's wrapper: its button (or name field) and trailing content */
  wrapEl: (id: string) => HTMLElement | undefined;

  /** A tab's element id, e.g. to label the content it shows */
  tabElementId: (id: string) => string;

  /** Whether a tab can move one place left (-1) or right (1): not with a locked tab, nor off an end */
  canMoveTab: (id: string, step: -1 | 1) => boolean;

  /**
   * Moves a tab one place left (-1) or right (1), emitted as `reorder`, and focuses it. Alt+Shift+Left / Right on a tab
   * do the same. The way to reorder without dragging, e.g. from a tab's menu
   */
  moveTab: (id: string, step: -1 | 1) => void;
}
