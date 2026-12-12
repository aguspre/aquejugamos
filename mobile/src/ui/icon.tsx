import type { LucideIcon } from 'lucide-react-native';
import { useCSSVariable, useResolveClassNames } from 'uniwind';

interface IconProps {
  icon: LucideIcon;
  /** Mismas clases que en la web: h-4 w-4 text-forest-600… */
  className?: string;
  strokeWidth?: number;
  /** 'currentColor' rellena con el mismo color del trazo (fill-* de la web). */
  fill?: string;
}

/** Ícono de lucide con tamaño y color tomados de las clases, como en la web. */
export function Icon({ icon: LucideComponent, className = 'h-4 w-4', strokeWidth = 2, fill }: IconProps) {
  const ink = useCSSVariable('--color-ink');
  const style = useResolveClassNames(className) as {
    width?: number;
    height?: number;
    color?: string;
    opacity?: number;
    transform?: unknown;
  };
  const size = typeof style.width === 'number' ? style.width : typeof style.height === 'number' ? style.height : 16;
  const color = style.color ?? (typeof ink === 'string' ? ink : '#1F2421');
  return (
    <LucideComponent
      size={size}
      color={color}
      strokeWidth={strokeWidth}
      fill={fill === 'currentColor' ? color : (fill ?? 'none')}
      style={style.opacity !== undefined || style.transform ? ({ opacity: style.opacity, transform: style.transform } as never) : undefined}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    />
  );
}
