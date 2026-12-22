import { computed, useAttrs, type Ref } from 'vue';
import { useFieldValidation } from './useFieldValidation';
import type { RcFieldProps } from './types';

/**
 * Shown in view mode when a field has no value.
 */
export const FIELD_EMPTY_VALUE = '—';

/**
 * The props of a control built on RcField: RcField's own (it works out
 * `resettable` itself), plus `name` for vee-validate and `resetValue` for the
 * Reset link.
 */
export type FieldControlProps<T> = Omit<RcFieldProps, 'resettable'> & {
  name?: string;
  resetValue?: T;
};

/**
 * Shared behavior for a control built on RcField, such as RcInput or a select:
 * the props to bind to RcField, the attributes to bind to the control,
 * validation, and Clear and Reset. Call it from the component's setup, with
 * `inheritAttrs: false`.
 *
 * Example:
 *
 * const field = useFieldControl({
 *   props,
 *   model,
 *   clearValue: () => '',
 *   focus:      () => input.value?.focus(),
 *   onClear:    () => emit('clear'),
 *   onReset:    () => emit('reset'),
 * });
 *
 * <rc-field v-bind="field.fieldProps.value" :class="['rc-input', field.attrs.class]" @reset="field.reset">
 *   <template #default="{ id, describedby }">
 *     <input :id="id" v-bind="field.controlAttrs.value" :aria-describedby="field.describedby(describedby)" @blur="field.validation.onBlur">
 *   </template>
 * </rc-field>
 *
 * @param options.props - The component's props.
 * @param options.model - The component's `v-model`.
 * @param options.clearValue - Returns the value Clear sets.
 * @param options.focus - Moves focus to the control. Clear and Reset call it,
 * since the button the user pressed goes away.
 * @param options.matchesReset - Whether a value equals `resetValue`, for values
 * that can't be compared with `===`, such as arrays. Defaults to `===`.
 * @param options.toResetValue - Returns the value Reset sets, such as a copy of
 * an array. Defaults to `resetValue`.
 * @param options.onClear - Called after Clear sets the value, to emit `clear`.
 * @param options.onReset - Called after Reset sets the value, to emit `reset`.
 * @returns The props for RcField, the attributes for the control (and `attrs`
 * for its `class`), validation, and the Clear and Reset actions.
 */
export const useFieldControl = <T>(options: {
  props: FieldControlProps<T>;
  model: Ref<T | undefined>;
  clearValue: () => T;
  focus: () => void;
  matchesReset?: (value: T | undefined, resetValue: T) => boolean;
  toResetValue?: (resetValue: T) => T;
  onClear?: () => void;
  onReset?: () => void;
}) => {
  const { props, model } = options;
  const attrs = useAttrs();

  // `class` and `style` go to the field; `aria-describedby` is merged with the field's ids
  const controlAttrs = computed(() => {
    const {
      class: _class, style: _style, 'aria-describedby': _describedby, ...rest
    } = attrs;

    return rest;
  });

  /**
   * Joins the field's description ids with any `aria-describedby` the caller set.
   */
  const describedby = (fieldDescribedby: string | undefined) => {
    const ids = [fieldDescribedby, attrs['aria-describedby'] as string | undefined].filter(Boolean);

    return ids.length ? ids.join(' ') : undefined;
  };

  const validation = useFieldValidation({
    name:              () => props.name,
    value:             model,
    validationMessage: () => props.validationMessage,
    validationStatus:  () => props.validationStatus ?? 'error',
  });

  const resettable = computed(() => {
    if (props.resetValue === undefined) {
      return false;
    }

    return options.matchesReset ? !options.matchesReset(model.value, props.resetValue) : model.value !== props.resetValue;
  });

  const fieldProps = computed(() => ({
    id:                props.id,
    style:             attrs.style,
    mode:              props.mode,
    disabled:          props.disabled,
    size:              props.size,
    label:             props.label,
    required:          props.required,
    tooltip:           props.tooltip,
    helperText:        props.helperText,
    validationMessage: validation.message.value,
    validationStatus:  validation.status.value,
    resettable:        resettable.value,
  }));

  // Setting the value outright commits it, so its error shows now rather than on blur
  const clear = () => {
    model.value = options.clearValue();
    validation.touch();
    options.onClear?.();
    // The Clear button goes away once the value is empty
    options.focus();
  };

  const reset = () => {
    const resetValue = props.resetValue as T;

    model.value = options.toResetValue ? options.toResetValue(resetValue) : resetValue;
    validation.touch();
    options.onReset?.();
    // The Reset link goes away once the value matches
    options.focus();
  };

  return {
    attrs, controlAttrs, describedby, validation, fieldProps, clear, reset
  };
};
