import { ActivityIndicator } from 'react-native';
import { useResolveClassNames } from 'uniwind';

/** Equivale a <Loader2 className="animate-spin"> de la web. */
export function Spinner({ className = 'h-4 w-4 text-white' }: { className?: string }) {
  const style = useResolveClassNames(className) as { width?: number; color?: string };
  const size = typeof style.width === 'number' ? style.width : 16;
  return <ActivityIndicator size={size > 24 ? 'large' : 'small'} color={style.color} style={{ width: size, height: size, transform: [{ scale: size / 20 }] }} />;
}
