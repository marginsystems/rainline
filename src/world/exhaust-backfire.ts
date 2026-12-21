import * as THREE from 'three';

export const EXHAUST_OUTLET_NAMES = ['ExhaustL', 'ExhaustR'] as const;

const BACKFIRE = {
  duration: 0.14,
  jetLength: 1.68, jetPulse: 0.18, jetRate: 46,
  profile: [[0.026, 0], [0.04, 0.065], [0.044, 0.14], [0.032, 0.25], [0.014, 0.33], [0, 0.39]],
  segments: 12,
  initialReach: 0.54,
  secondaryReach: 0.72,
  spillOffset: 0.29,
  spillColour: 0xff741e,
  spillIntensity: 1.25,
  spillDistance: 3,
  spillDecay: 2,
} as const;

const FLAME_VERTEX = `
varying float vFacing;
varying float vAlong;
void main() {
  vec4 viewPosition = modelViewMatrix * vec4(position, 1.0);
  vFacing = max(dot(normalize(normalMatrix * normal), normalize(-viewPosition.xyz)), 0.0);
  vAlong = uv.y;
  gl_Position = projectionMatrix * viewPosition;
}`;

const FLAME_FRAGMENT = `
uniform float uStrength;
uniform float uJet;
uniform float uClock;
varying float vFacing;
varying float vAlong;
void main() {
  vec3 colour = mix(vec3(2.45, 1.43, 0.72), vec3(1.36, 0.36, 0.05), smoothstep(0.12, 0.85, vAlong));
  float heat = (1.0 - smoothstep(0.23, 1.0, vAlong)) * smoothstep(0.04, 0.9, vFacing);
  float cells = 0.78 + 0.22 * cos(25.0 * vAlong - uClock);
  vec3 ion = mix(vec3(2.8, 4.0, 5.6), vec3(0.12, 0.46, 2.7), smoothstep(0.0, 0.48, vAlong));
  gl_FragColor = vec4(mix(colour, ion * cells, uJet), heat * uStrength);
}`;

export function createExhaustBackfire(outlets: readonly THREE.Object3D[]) {
  const geometry = new THREE.LatheGeometry(BACKFIRE.profile.map(([radius, distance]) => new THREE.Vector2(radius, distance)), BACKFIRE.segments)
    .rotateX(-Math.PI / 2);
  const jet = { value: 0 }, clock = { value: 0 };
  const flameStrength = { value: 0 };
  const material = new THREE.ShaderMaterial({
    uniforms: { uJet: jet, uClock: clock, uStrength: flameStrength },
    vertexShader: FLAME_VERTEX,
    fragmentShader: FLAME_FRAGMENT,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const flames = outlets.map((outlet) => {
    const flame = new THREE.Mesh(geometry, material);
    flame.name = 'BackfireFlame';
    flame.visible = false;
    outlet.add(flame);
    return flame;
  });
  const spill = new THREE.PointLight(BACKFIRE.spillColour, 0, BACKFIRE.spillDistance, BACKFIRE.spillDecay);
  spill.name = 'BackfireSpill';
  spill.position.z = -BACKFIRE.spillOffset;
  outlets[0]?.add(spill);
  let primary = 0, remaining = 0;
  return {
    flames,
    reset() {
      remaining = 0;
      spill.intensity = 0;
      for (const flame of flames) flame.visible = false;
    },
    update(trigger: boolean, dt: number, boost = 0) {
      clock.value += dt * BACKFIRE.jetRate;
      jet.value = boost;
      if (trigger && outlets.length > 0) {
        primary = (primary + 1) % outlets.length;
        outlets[primary]?.add(spill);
        remaining = BACKFIRE.duration;
      } else if (remaining === 0 && boost === 0 && !flames[0]?.visible) return;
      else remaining = Math.max(0, remaining - dt);

      const strength = (remaining / BACKFIRE.duration) ** 2;
      flameStrength.value = Math.max(strength, boost);
      spill.intensity = BACKFIRE.spillIntensity * strength;
      const reach = THREE.MathUtils.lerp(BACKFIRE.initialReach, 1, 1 - strength);
      for (const [index, flame] of flames.entries()) {
        flame.visible = remaining > 0 || boost > 0;
        const jetReach = BACKFIRE.jetLength + BACKFIRE.jetPulse * Math.sin(clock.value + index);
        flame.scale.z = THREE.MathUtils.lerp(reach * (index === primary ? 1 : BACKFIRE.secondaryReach), jetReach, boost);
      }
    },
  };
}
