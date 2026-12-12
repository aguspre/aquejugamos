/** Une clases como en la web (ignora falsy). */
export function cx(...parts: (string | false | null | undefined)[]): string {
  return parts.filter(Boolean).join(' ');
}

const COLOR_CLASS = /(^|\s)text-(ink|forest|terracotta|ochre|teal|white|black|surface|canvas|border|transparent|current|\[)/;
const FAMILY_CLASS = /(^|\s)font-(display|sans|mono)(\s|$)/;

/**
 * Clases base de un texto (familia y color de la web), salvo que el className
 * ya traiga las suyas: en nativo no hay herencia de estilos de texto.
 */
export function withTextDefaults(className: string | undefined): string {
  const c = className ?? '';
  return cx(!FAMILY_CLASS.test(c) && 'font-sans', !COLOR_CLASS.test(c) && 'text-ink', c);
}

/**
 * Separa las clases de texto (text-*, font-*) de las de caja, para combos de la
 * web como "border-x bg-y text-z" que en nativo van a un View y a su Text.
 */
export function splitTextClasses(className: string): { box: string; text: string } {
  const box: string[] = [];
  const text: string[] = [];
  for (const c of className.split(/\s+/).filter(Boolean)) {
    if (/^(text-|font-|italic|underline|line-through|leading-|tracking-)/.test(c)) text.push(c);
    else box.push(c);
  }
  return { box: box.join(' '), text: text.join(' ') };
}
