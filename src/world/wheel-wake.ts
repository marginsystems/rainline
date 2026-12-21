import { Vector4 } from 'three';

export const WAKE = {
  capacity: 16, lifetime: 0.76, interval: 0.075, minSpeed: 1.8, fullSpeed: 17,
  radius: 2.2, width: 0.42, frequency: 24, slope: 0.078, distortion: 0.084,
} as const;

export class WheelWake {
  readonly waves = Array.from({ length: WAKE.capacity }, () => new Vector4(0, 0, WAKE.lifetime, 0));
  private cursor = 0;
  private delay = 0;
  private remaining = 0;

  step(seconds: number): void {
    this.delay -= seconds;
    this.remaining = 0;
    for (const wave of this.waves) {
      if (wave.w === 0) continue;
      wave.z += seconds;
      if (wave.z >= WAKE.lifetime) wave.w = 0;
    }
    if (this.delay <= 0) this.remaining = 2;
  }

  contact(x: number, z: number, speed: number): void {
    if (!this.remaining || speed < WAKE.minSpeed) return;
    const wave = this.waves[this.cursor];
    if (!wave) return;
    wave.set(x, z, 0, Math.min(1, speed / WAKE.fullSpeed));
    this.remaining--;
    this.delay = WAKE.interval;
    this.cursor = (this.cursor + 1) % this.waves.length;
  }
}

export const WAKE_SHADER = `uniform vec4 uWaves[${WAKE.capacity}];
vec2 wakeSlope(vec2 point, float pool, float footprint){
  vec2 slope = vec2(0.0);
  float visible = smoothstep(0.05, 0.8, pool) * (1.0 - smoothstep(0.05, 0.15, footprint));
  if(visible <= 0.0) return slope;
  for(int i = 0; i < ${WAKE.capacity}; i++){
    vec4 wave = uWaves[i];
    if(wave.w <= 0.0) continue;
    vec2 delta = point - wave.xy;
    float r = length(delta);
    if(r > ${WAKE.radius}) continue;
    float age = wave.z / ${WAKE.lifetime};
    float offset = r - 0.09 - wave.z * (2.1 + 0.16 * mod(float(i), 2.0));
    float band = 1.0 - smoothstep(0.0, ${WAKE.width}, abs(offset));
    slope += delta / max(0.01, r) * cos(${WAKE.frequency}.0 * offset) * band * (1.0 - age) * wave.w;
  }
  return slope * visible * ${WAKE.slope};
}`;
