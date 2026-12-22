const SVG = 'http://www.w3.org/2000/svg';

export function shape<K extends keyof SVGElementTagNameMap>(tag: K, attributes: Readonly<Record<string, string | number>>): SVGElementTagNameMap[K] {
  const element = document.createElementNS(SVG, tag);
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, String(value));
  return element;
}

export function onCircle(degrees: number, radius: number): readonly [number, number] {
  const angle = degrees * Math.PI / 180;
  return [Math.sin(angle) * radius, -Math.cos(angle) * radius];
}

export function arcPath(from: number, to: number, radius: number): string {
  const [startX, startY] = onCircle(from, radius), [endX, endY] = onCircle(to, radius);
  const large = Math.abs(to - from) > 180 ? 1 : 0, clockwise = to > from ? 1 : 0;
  return `M${startX.toFixed(2)} ${startY.toFixed(2)}A${radius} ${radius} 0 ${large} ${clockwise} ${endX.toFixed(2)} ${endY.toFixed(2)}`;
}
