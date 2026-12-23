export const glslNumber = (value: number): string => (Number.isInteger(value) ? value.toFixed(1) : String(value));
export const glslVector = (value: readonly number[]): string => `vec${value.length}(${value.map(glslNumber).join(', ')})`;
export const glslList = (name: string, values: readonly number[]): string => `const float ${name}[${values.length}] = float[${values.length}](${values.map(glslNumber).join(', ')});`;
export const glslVectors = (name: string, values: readonly (readonly number[])[]): string => `const vec3 ${name}[${values.length}] = vec3[${values.length}](${values.map(glslVector).join(', ')});`;
