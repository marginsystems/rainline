export function soundLocked(search: string): boolean {
  return new URLSearchParams(search).get('mute') === '1';
}
