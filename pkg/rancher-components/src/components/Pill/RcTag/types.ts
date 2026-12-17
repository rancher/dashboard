import { Type } from '../types';

export const RC_TAG_SIZES = ['small', 'medium', 'large'] as const;

export type RcTagSize = typeof RC_TAG_SIZES[number];

export interface RcTagProps {
  type: Type;
  disabled?: boolean;
  showClose?: boolean;
  closeAriaLabel?: string;
  highlight?: boolean;
  /**
   * Matches the tag to a field of the same size, as in a multiple select's
   * tokens. Sized tags stay on one line and truncate their label, showing the
   * full label as a tooltip while it's cut off; when unset, the tag keeps its
   * default size and allows content to wrap.
   */
  size?: RcTagSize;
  /**
   * Whether the close button is a Tab stop. Set to `false` when the button
   * serves pointer users only and keyboard users have another way to remove
   * the tag; pressing the button then leaves focus where it was.
   */
  closeFocusable?: boolean;
}
