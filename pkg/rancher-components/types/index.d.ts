import { ComputedRef, DefineComponent, Ref } from 'vue';

export const BadgeState: DefineComponent;
export const Banner: DefineComponent;
export const Card: DefineComponent;
export const Checkbox: DefineComponent;
export const LabeledInput: DefineComponent;
export const LabeledTooltip: DefineComponent;
export const RadioButton: DefineComponent;
export const RadioGroup: DefineComponent;
export const StringList: DefineComponent;
export const TextAreaAutoGrow: DefineComponent;
export const ToggleSwitch: DefineComponent;
export const RcButton: DefineComponent;
export const RcDrawer: DefineComponent;
export const RcDrawerCard: DefineComponent;
export const RcDrawerFooter: DefineComponent;
export const RcDrawerHeader: DefineComponent;
export const RcDropdown: DefineComponent;
export const RcDropdownItem: DefineComponent;
export const RcDropdownSeparator: DefineComponent;
export const RcDropdownTrigger: DefineComponent;
export const RcItemCard: DefineComponent;
export const RcLink: DefineComponent;
export const RcModal: DefineComponent;
export const RcProgressBar: DefineComponent;
export const RcSegmentationBar: DefineComponent;
export const RcSeparator: DefineComponent;

export type RcModalSize = 'small' | 'medium' | 'large';

export type RcLinkType = 'primary' | 'secondary';

export type RcLinkSize = 'small' | 'medium' | 'large' | 'inherit';

export type RcSegmentationBarSize = 'small' | 'medium';

export type RcProgressBarSize = 'small' | 'medium';

export type RcSegmentColor = 'error' | 'warning' | 'unknown' | 'info' | 'success' | 'critical' | 'high' | 'medium' | 'low' | 'none';

export type RcSegment = {
    value: number;
    color: RcSegmentColor;
    label: string;
}

export type RcProgressBarColor = RcSegmentColor | `--${ string }`;

export type UseModalOptions<T> = {
    open?: boolean;
    onClose?: (payload: T | undefined) => boolean | void;
}

export function useModal<T = void>(options?: UseModalOptions<T>): {
    isOpen: Ref<boolean>;
    payload: Ref<T | undefined>;
    open: (value?: T) => void;
    close: () => void;
    modal: ComputedRef<{ show: boolean; onClose: () => void }>;
};

type ArrayListRow = {
    value: string;
}

export type ArrayListData = {
    lastUpdateWasFromValue: boolean;
    rows: Array<ArrayListRow>,
}
