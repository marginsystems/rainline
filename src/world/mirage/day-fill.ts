export const DAY_FILL = { colour: [0.094, 0.1, 0.114], level: 0.62, up: 0.38 } as const;

const colour = `vec3(${DAY_FILL.colour.join(', ')})`;

export const flatFill = (day: string): string => `totalEmissiveRadiance += diffuseColor.rgb * ${colour} * ${day};`;

export const DAY_FILL_GLSL = `totalEmissiveRadiance += diffuseColor.rgb * ${colour} * (${DAY_FILL.level} + ${DAY_FILL.up} * inverseTransformDirection(normal, viewMatrix).y) * (1.0 - uTurn) * (1.0 - uDusk);`;
