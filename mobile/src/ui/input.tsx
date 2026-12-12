import { TextInput, type TextInputProps } from 'react-native';
import { cx } from './cx';

/** Equivale a <input>/<textarea> de la web, con sus mismos colores. */
export function Input({ className, multiline, ...props }: TextInputProps & { className?: string }) {
  return (
    <TextInput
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
