export type Text = string | readonly string[];

export const KIND = 'uKind';
export const FAMILIES = { leaves: 4, wood: 5, walls: 8, cast: 4, metal: 5, poured: 3, strewn: 2, signs: 3, sheets: 2, slopes: 2, fittings: 3, ropes: 3, painted: 2, horns: 2, marks: 2, strands: 3, fronts: 2, grounds: 2 } as const;

export type Family = keyof typeof FAMILIES;

export const whole = (text: Text): string => (typeof text === 'string' ? text : text.join('\n'));
const LISTED = /^((?:uniform|varying|attribute)\s+(?:(?:highp|mediump|lowp)\s+)?\w+)\s+([^;]+);$/;

export function pieces(text: string): string[] {
  const made: string[] = [];
  let held = '', deep = 0, within = 0;
  const flush = (): void => {
    const piece = held.trim(), last = made.length - 1;
    held = '';
    if (piece === ';' && last >= 0) made[last] = `${made[last] ?? ''};`;
    else if (piece !== '') made.push(...listed(piece));
  };
  for (const line of text.split('\n')) {
    const order = line.trim();
    if (order.startsWith('#')) {
      within += order.startsWith('#if') ? 1 : order.startsWith('#endif') ? -1 : 0;
      held += `${line}\n`;
      if (within === 0 && deep === 0) flush();
      continue;
    }
    for (const letter of line) {
      held += letter;
      deep += '{('.includes(letter) ? 1 : '})'.includes(letter) ? -1 : 0;
      if (deep === 0 && within === 0 && (letter === ';' || letter === '}')) flush();
    }
    held += '\n';
  }
  flush();
  return made;
}

function listed(piece: string): string[] {
  const [, type, names] = LISTED.exec(piece) ?? [];
  return type && names?.includes(',') ? names.split(',').map((name) => `${type} ${name.trim()};`) : [piece];
}

export function nameOf(piece: string): string {
  if (piece.startsWith('#')) return piece;
  const [, struct] = /^struct\s+(\w+)/.exec(piece) ?? [], [, called, given] = /^(?:\w+\s+)+(\w+)\s*\(([^)]*)\)\s*\{/.exec(piece) ?? [];
  if (struct) return struct;
  if (called) return `${called}(${(given ?? '').split(',').map((one) => one.trim().split(/\s+/).slice(0, -1).join(' ')).join(',')})`;
  return /(\w+)\s*(?:\[[^\]]*\])?\s*(?:=|;)/.exec(piece)?.[1] ?? piece;
}

export function gathered(texts: readonly string[]): string {
  const known = new Map<string, string>();
  for (const piece of texts.flatMap(pieces)) {
    const name = nameOf(piece), before = known.get(name);
    if (before !== undefined && before !== piece) throw new Error(`two finishes in one shader mean different things by ${name}`);
    known.set(name, piece);
  }
  return [...known.values()].join('\n');
}

export function oneOf(texts: readonly Text[]): string {
  const [first = ''] = texts;
  if (typeof first !== 'string' && texts.every((text) => typeof text !== 'string' && text.length === first.length)) return first.map((_, i) => chosen(texts.map((text) => text[i] ?? ''))).join('\n');
  return chosen(texts.map(whole));
}

function chosen(texts: readonly string[]): string {
  const [first = ''] = texts;
  if (texts.every((text) => text === first)) return first;
  const sorts = [...new Set(texts)].filter((text) => text.trim() !== '');
  return sorts.map((text) => `if (${texts.flatMap((other, i) => (other === text ? [`${KIND} == ${i}`] : [])).join(' || ')}) {\n${text}\n}`).join(' else ');
}

export function blanks(declared: string): string {
  return pieces(declared).flatMap((piece) => {
    const [, type, name] = /^varying\s+(?:(?:highp|mediump|lowp)\s+)?(\w+)\s+(\w+)\s*;$/.exec(piece) ?? [];
    return type && name ? [`${name} = ${type === 'float' ? '0.0' : `${type}(0.0)`};`] : [];
  }).join('\n');
}
