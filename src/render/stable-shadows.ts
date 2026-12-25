import { CLOSE_SHADOW, CLOSE_VIEW, WIDE_SHARE } from './close-shadow.ts';

const PCF_2D = 'float getShadow( sampler2DShadow shadowMap,';
const NEXT_FILTER = '#elif defined( SHADOWMAP_TYPE_VSM )';
const KNOWN = ['float phi = interleavedGradientNoise( gl_FragCoord.xy ) * PI2;', 'vogelDiskSample( 4, 5, phi )', 'return mix( 1.0, shadow, shadowIntensity );'] as const;
const PHI = 0.47;
const TAPS = [0, 1, 2, 3, 4] as const;
const FADE = 0.09;
const DEEP = [0.94, 1] as const;

export const SHADOW_COVER = 'shadowCover';

const glsl = (value: number): string => (Number.isInteger(value) ? value.toFixed(1) : String(value));

const SAMPLED = `uniform vec4 ${CLOSE_VIEW}[ ${CLOSE_SHADOW.views} ];
		float ${SHADOW_COVER}( vec4 shadowCoord ) {
			vec3 at = shadowCoord.xyz / shadowCoord.w;
			vec2 margin = min( at.xy, vec2( 1.0 ) - at.xy );
			return smoothstep( 0.0, ${glsl(FADE)}, min( margin.x, margin.y ) ) * ( 1.0 - smoothstep( ${glsl(DEEP[0])}, ${glsl(DEEP[1])}, at.z ) );
		}

		float shadowTaps( sampler2DShadow shadowMap, vec3 at, vec2 radius ) {
			return ( ${TAPS.map((tap) => `texture( shadowMap, vec3( at.xy + vogelDiskSample( ${tap}, ${TAPS.length}, ${glsl(PHI)} ) * radius, at.z ) )`).join(' + ')} ) * ${glsl(1 / TAPS.length)};
		}

		float getShadow( sampler2DShadow shadowMap, vec2 shadowMapSize, float shadowIntensity, float shadowBias, float shadowRadius, vec4 shadowCoord ) {
			vec3 at = shadowCoord.xyz / shadowCoord.w;
			vec2 texelSize = vec2( 1.0 ) / shadowMapSize;
			float cover = ${SHADOW_COVER}( vec4( at.xy, at.z + shadowBias, 1.0 ) ), open = 1.0;
			if ( cover > 0.0 ) {
				open = mix( 1.0, shadowTaps( shadowMap, vec3( at.x, at.y * ${glsl(WIDE_SHARE)}, at.z + shadowBias ), texelSize * shadowRadius ), cover );
				for ( int i = 0; i < ${CLOSE_SHADOW.views}; i ++ ) {
					vec4 view = ${CLOSE_VIEW}[ i ];
					vec2 inside = ( at.xy - view.xy ) * view.zw;
					if ( view.z > 0.0 && max( abs( inside.x ), abs( inside.y ) ) < ${glsl(CLOSE_SHADOW.edge)} ) open = min( open, mix( 1.0, shadowTaps( shadowMap, vec3( ( float( i ) + inside.x + 0.5 ) * ${glsl(1 / CLOSE_SHADOW.views)}, ${glsl(WIDE_SHARE)} + ( inside.y + 0.5 ) * ${glsl(CLOSE_SHADOW.strip)}, at.z + shadowBias * ${glsl(CLOSE_SHADOW.bias)} ), texelSize * ${glsl(CLOSE_SHADOW.soft)} ), cover ) );
				}
			}
			return mix( 1.0, open, shadowIntensity );
		}

	`;

export function stableShadowReceivers(chunk: string): string {
  if (chunk.includes(SAMPLED)) return chunk;
  const start = chunk.indexOf(PCF_2D);
  const end = chunk.indexOf(NEXT_FILTER, start);
  const pcf = chunk.slice(start, end);
  if (start < 0 || end < 0) {
    throw new Error('the 2D PCF shadow shader no longer has the expected filter');
  }
  if (!KNOWN.every((line) => pcf.includes(line))) {
    throw new Error('the 2D PCF shadow filter no longer has the expected sample rotation and result');
  }
  return chunk.slice(0, start) + SAMPLED + chunk.slice(end);
}
