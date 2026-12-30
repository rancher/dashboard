import type { RouteLocationRaw } from 'vue-router';
import { RcIconType } from '@components/RcIcon/types';

export type NavigationProps = { to?: RouteLocationRaw; href?: string }

// TODO: 13211 Investigate why `InstanceType<typeof RcButton>` fails prod builds
// export type RcButtonType = InstanceType<typeof RcButton>
export type RcButtonType = {
  focus: () => void;
}

export type ButtonVariant = 'solid' | 'outline' | 'ghost';

/**
 * @deprecated `primary` is `variant="solid"` and `secondary` is `variant="outline"`, both
 * with `color="primary"`. Use `RcLink` instead of `link` to take the user somewhere. `link` for
 * an action, `tertiary` and `multiAction` have no replacement yet and still render as they
 * always have.
 */
export type DeprecatedButtonVariant = 'primary' | 'secondary' | 'tertiary' | 'link' | 'multiAction';

export type ButtonColor = 'primary' | 'destructive';

export type ButtonVariantNewProps = {
  variant?: ButtonVariant | DeprecatedButtonVariant;
}

export type ButtonColorProps = {
  color?: ButtonColor;
}

/**
 * @deprecated Use the `variant` property instead. These boolean props will be removed in a future version.
 */
export type ButtonVariantProps = {
  primary?: boolean;
  secondary?: boolean;
  tertiary?: boolean;
  link?: boolean;
  multiAction?: boolean;
  ghost?: boolean;

}

export type ButtonSize = 'small' | 'medium' | 'large';

/**
 * These variants can take their size from surrounding text and aren't required
 * to draw their own box.
 */
export type ButtonInheritVariant = 'ghost' | 'link';

export type ButtonSizeNewProps = {
  size?: ButtonSize | 'inherit';
}

/**
 * @deprecated Use the `size` property instead. The `small` boolean prop will be removed in a future version.
 */
export type ButtonSizeProps = {
  small?: boolean;
}

export type IconProps = {
  leftIcon?: RcIconType;
  rightIcon?: RcIconType;
}
