import * as THREE from 'three';

export interface SpanRow {
  readonly station: number;
  readonly matrix: THREE.Matrix4;
  readonly colour?: THREE.Color;
}

export interface SpanLevel {
  readonly reach: readonly [number, number];
  readonly meshes: readonly THREE.InstancedMesh[];
}

export const SPAN = { step: 5, behind: 24 } as const;

export function rowsBetween(rows: readonly { readonly station: number }[], station: number, reach: readonly [number, number]): number[] {
  return rows.flatMap((row, i) => {
    const ahead = row.station - station, away = Math.abs(ahead);
    return ahead > -SPAN.behind && away >= reach[0] && away < reach[1] ? [i] : [];
  });
}

export function createSpan(rows: readonly SpanRow[], levels: readonly SpanLevel[]): (station: number) => void {
  let shown = NaN;
  return (station) => {
    if (Math.abs(station - shown) < SPAN.step) return;
    shown = station;
    for (const { reach, meshes } of levels) {
      const seen = rowsBetween(rows, station, reach);
      for (const mesh of meshes) {
        seen.forEach((row, slot) => {
          const { matrix, colour } = rows[row] ?? {};
          if (matrix) mesh.setMatrixAt(slot, matrix);
          if (colour) mesh.setColorAt(slot, colour);
        });
        mesh.count = seen.length;
        mesh.visible = seen.length > 0;
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      }
    }
  };
}

export function spanMesh(geometry: THREE.BufferGeometry, material: THREE.Material, count: number): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(geometry, material, Math.max(1, count));
  mesh.count = 0;
  mesh.frustumCulled = false;
  return mesh;
}
