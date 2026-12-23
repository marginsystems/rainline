export const glsl = (value: number): string => (Number.isInteger(value) ? value.toFixed(1) : Number(value.toFixed(6)).toString());

export const vector = (values: readonly number[]): string => `vec${values.length}(${values.map(glsl).join(', ')})`;

export const pair = (values: readonly number[]): string => values.map(glsl).join(', ');

export function swap(source: string, target: string, next: string): string {
  if (!source.includes(target)) throw new Error(`the cabin shader has no ${target}`);
  return source.replace(target, () => next);
}
