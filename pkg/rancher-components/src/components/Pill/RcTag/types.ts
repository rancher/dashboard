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
   * Matches the tag to a field of the same size, as the tokens of a multiple
   * select do. A sized tag keeps one line and truncates its label. Unset, the
   * tag keeps its original size and lets its content wrap.
   */
  size?: RcTagSize;
  /**
   * Whether the close button is a Tab stop. Set it to `false` where the close
   * button only helps pointer users and the keyboard has another way to remove
   * the tag; a press on the button then leaves the focus where it was.
   */
  closeFocusable?: boolean;
}
