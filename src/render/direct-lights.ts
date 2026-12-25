const DIRECT_CALL = 'RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );';
const LAMPS = '#if ( NUM_POINT_LIGHTS > 0 ) && defined( RE_Direct )';
const AREA_SUNS = '#if ( NUM_SUN_LIGHTS > 0 ) && defined( RE_Direct )';
const SUNS = '#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )';
const SUN_SET = 'getDirectionalLightInfo( directionalLight, directLight );';
const LAMP_SET = 'directLight.visible = ( directLight.color != vec3( 0.0 ) );';
const BEAMS = { all: '#define BEAMS NUM_SPOT_LIGHTS', none: '#define BEAMS 0' } as const;
const SUN = { joins: '#define SUN_JOINS ( NUM_DIR_LIGHTS == 1 )', apart: '#define SUN_JOINS ( 0 == 1 )' } as const;
const EVERY_WAY = 'vec2( - 3.0, - 2.0 )';

const LIGHT_LOOP = `${BEAMS.all}
${SUN.joins}

#if ( NUM_POINT_LIGHTS + BEAMS > 0 || SUN_JOINS ) && defined( RE_Direct )

	#if SUN_JOINS
	DirectionalLight directionalLight = directionalLights[ 0 ];
	float sunOpen = 1.0;
	#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
	DirectionalLightShadow directionalLightShadow = directionalLightShadows[ 0 ];
	sunOpen = receiveShadow ? getShadow( directionalShadowMap[ 0 ], directionalLightShadow.shadowMapSize, directionalLightShadow.shadowIntensity, directionalLightShadow.shadowBias, directionalLightShadow.shadowRadius, vDirectionalShadowCoord[ 0 ] ) : 1.0;
	#endif
	#endif

	for ( int i = 0; i < NUM_POINT_LIGHTS + BEAMS + int( SUN_JOINS ); i ++ ) {

		#if SUN_JOINS
		if ( i == NUM_POINT_LIGHTS + BEAMS ) {
			${SUN_SET}
			directLight.color *= sunOpen;
		} else
		#endif
		{
			#if NUM_POINT_LIGHTS + BEAMS > 0

			vec3 lampAt, lampColour, lampAxis = vec3( 0.0 );
			vec2 lampReach, lampCone = ${EVERY_WAY};

			#if NUM_POINT_LIGHTS > 0
			if ( i < NUM_POINT_LIGHTS ) {
				PointLight pointLight = pointLights[ i ];
				lampAt = pointLight.position;
				lampColour = pointLight.color;
				lampReach = vec2( pointLight.distance, pointLight.decay );
			}
			#endif
			#if NUM_POINT_LIGHTS > 0 && BEAMS > 0
			else
			#endif
			#if BEAMS > 0
			{
				SpotLight spotLight = spotLights[ i - NUM_POINT_LIGHTS ];
				lampAt = spotLight.position;
				lampColour = spotLight.color;
				lampReach = vec2( spotLight.distance, spotLight.decay );
				lampAxis = spotLight.direction;
				lampCone = vec2( spotLight.coneCos, spotLight.penumbraCos );
			}
			#endif

			if ( lampColour == vec3( 0.0 ) ) continue;

			vec3 lampWay = lampAt - geometryPosition;
			directLight.direction = normalize( lampWay );
			directLight.color = lampColour * smoothstep( lampCone.x, lampCone.y, dot( directLight.direction, lampAxis ) ) * getDistanceAttenuation( length( lampWay ), lampReach.x, lampReach.y );
			${LAMP_SET}

			#endif
		}

		${DIRECT_CALL}

	}

#endif

`;

export function skipUnlitDirectLights(chunk: string): string {
  const from = chunk.indexOf(LAMPS), to = chunk.indexOf(AREA_SUNS);
  if (from < 0 || to < from || !chunk.includes(SUNS)) return chunk;
  return `${chunk.slice(0, from)}${LIGHT_LOOP}${chunk.slice(to)}`.replace(SUNS, '#if ( NUM_DIR_LIGHTS > 0 ) && ! SUN_JOINS && defined( RE_Direct )').replaceAll(`\t${DIRECT_CALL}`, `\tif ( directLight.visible ) ${DIRECT_CALL}`);
}

export interface LightChange {
  readonly sun: string;
  readonly lamp?: string | null;
  readonly sunApart?: boolean;
  readonly beams?: boolean;
}

export function changeDirectLights(chunk: string, { sun, lamp, sunApart = false, beams = true }: LightChange): string {
  let next = skipUnlitDirectLights(chunk);
  for (const line of [BEAMS.all, SUN.joins, SUN_SET, LAMP_SET]) if (!next.includes(line)) throw new Error(`the direct lights have no ${line}`);
  next = next.replaceAll(SUN_SET, `${SUN_SET}\n\t\t\t${sun}`);
  if (lamp) next = next.replace(LAMP_SET, `${LAMP_SET}\n\t\t\t${lamp}`);
  if (sunApart) next = next.replace(SUN.joins, SUN.apart);
  return beams ? next : next.replace(BEAMS.all, BEAMS.none);
}
