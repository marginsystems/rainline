const manifest = typeof document === 'undefined' ? null : document.getElementById('start-files')?.textContent;
const paths: Readonly<Record<string, string>> = manifest ? JSON.parse(manifest) : {};

export const assetUrl = (file: string): string => paths[file] ?? file;
