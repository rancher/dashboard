import type { IconProps, NavigationProps } from '@components/RcButton/types';

export const RC_LINK_TYPES = ['primary', 'secondary'] as const;

export type RcLinkType = typeof RC_LINK_TYPES[number];

export const RC_LINK_SIZES = ['small', 'medium', 'large', 'inherit'] as const;

export type RcLinkSize = typeof RC_LINK_SIZES[number];

/**
 * Where the link goes is set by either `to`, a route within the app, or `href`, any other URL.
 * `to` is used when both are given. A link with neither can't be reached with the keyboard.
 */
export interface RcLinkProps extends NavigationProps, IconProps {
  /**
   * `primary` uses the link color, for a link that stands on its own. `secondary` is underlined and
   * takes the color of the text around it, for a link in a line of text.
   */
  type?: RcLinkType;

  /**
   * Font size: `small` is 12px, `medium` is 14px and `large` is 16px. `inherit` takes the size of
   * the surrounding text.
   */
  size?: RcLinkSize;

  /**
   * Where to open the link, as on a native anchor. An `href` opened with `_blank` gets
   * `rel="noopener noreferrer nofollow"` unless a `rel` attribute is given. Icons are hidden from
   * assistive technology, so say in the label that the link opens in a new tab.
   */
  target?: string;
}
