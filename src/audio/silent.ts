export function soundLocked(search: string): boolean {
  return new URLSearchParams(search).get('mute') === '1';
}

export function soundAsked(search: string): boolean {
  return !soundLocked(search) && new URLSearchParams(search).get('sound') === '1';
}
