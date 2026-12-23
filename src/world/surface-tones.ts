export const PLAIN = { normal: 0x8080ff, other: 0x808080 } as const;

export const SURFACE_TONES: Readonly<Record<string, number>> = {
  'textures/asphalt_diff.jpg': 0x868380,
  'textures/asphalt_nor_gl.jpg': 0x7f80f8,
  'textures/asphalt_rough.jpg': 0x66eeed,
  'textures/concrete_diff.jpg': 0x8a857a,
  'textures/concrete_nor_gl.jpg': 0x8081f4,
  'textures/concrete_rough.jpg': 0xdcdcdc,
  'textures/sidewalk_diff.jpg': 0x867e77,
  'textures/sidewalk_nor_gl.jpg': 0x8080f7,
  'textures/sidewalk_rough.jpg': 0xababab,
  'textures/guardrail_diff.jpg': 0x554a3e,
  'textures/guardrail_nor_gl.jpg': 0x8080fe,
  'textures/guardrail_rough.jpg': 0xa8a8a8,
  'textures/stucco_diff.jpg': 0x897d72,
  'textures/stucco_nor_gl.jpg': 0x807ffe,
  'textures/stucco_rough.jpg': 0xe8e8e8,
  'textures/gravel_diff.jpg': 0x413c37,
  'textures/gravel_nor_gl.jpg': 0x7f80f9,
  'textures/gravel_rough.jpg': 0xdbdbdb,
  'textures/brick_diff.jpg': 0x8f6852,
  'mirage/city/blocks-colour.webp': 0xa38766,
  'mirage/city/blocks-normal.webp': 0x9693f2,
  'mirage/city/rooms.webp': 0x918778,
  'mirage/roadside/front-colour.webp': 0xa99c86,
  'mirage/roadside/front-normal.webp': 0x8e8ff5,
  'mirage/roadside/wall-colour.webp': 0x8f877d,
  'mirage/roadside/wall-normal.webp': 0xb5b7f0,
};

export const toneOf = (url: string): number => SURFACE_TONES[url] ?? (/nor(mal|_gl)/.test(url) ? PLAIN.normal : PLAIN.other);
