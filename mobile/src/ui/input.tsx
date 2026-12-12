import type { Ref } from 'react';
import { TextInput, type TextInputInstance, type TextInputProps } from 'react-native';
import { cx } from './cx';

/** Equivale a <input>/<textarea> de la web, con sus mismos colores. */
export function Input({
  className,
  multiline,
  ref,
  ...props
}: TextInputProps & { className?: string; ref?: Ref<TextInputInstance> }) {
  return (
    <TextInput
      ref={ref}
      placeholderTextColorClassName="accent-ink-subtle"
      cursorColorClassName="accent-forest-600"
      selectionColorClassName="accent-forest-200"
      multiline={multiline}
      textAlignVertical={multiline ? 'top' : 'center'}
      className={cx('font-sans text-ink', className)}
      {...props}
    />
  );
}
