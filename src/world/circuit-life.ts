import * as THREE from 'three';
import { surfaceHeight } from '../../sim/track-surface.ts';
import type { Track } from '../../sim/track.ts';
import type { CircuitBuildings } from './circuit-buildings.ts';
import { seededRandom } from './random.ts';

function shops(plan: CircuitBuildings) {
  const group = new THREE.Group();
  const businesses = ['MOTEL', 'ESPRESSO', 'NORTH CLUB', 'GARAGE', 'RECORDS', 'MARKET'];
  const rooms = plan.pieces.litRoom;
  businesses.forEach((title, index) => {
    const canvas = document.createElement('canvas');
    canvas.width = 1024;
    canvas.height = 768;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const wash = ctx.createLinearGradient(0,0,0,768);
    wash.addColorStop(0, '#fff1d1');
    wash.addColorStop(1, '#976341');
    ctx.fillStyle = wash;
    ctx.fillRect(0,0,1024,768);
    ctx.fillStyle = ['#572e36','#412a22','#203041','#172e38','#432435','#203a33'][index] ?? '#292020';
    ctx.fillRect(0,72,1024,179);
    ctx.fillRect(0,560,1024,208);
    ctx.fillRect(0,500,1024,13);
    ctx.fillRect(0,390,1024,13);
    const rand = seededRandom(index+15);
    for (let y=390;y<=500;y+=110) {
      for (let x=0;x<1024;x+=46) {
        const height = 31+rand()*60;
        ctx.fillStyle = rand()<0.4 ? '#674b36' : '#352b29';
        ctx.fillRect(x,y-height,22+rand()*19,height);
      }
    }
    ctx.fillStyle = '#fff9ce';
    ctx.fillRect(0,573,1024,8);
    ctx.textAlign = 'center';
    ctx.font = 'bold 122px sans-serif';
    ctx.fillText(title,512,204,925);
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 16;
    const material = new THREE.MeshStandardMaterial({ map, emissiveMap: map, emissive: 0xffe0bf, emissiveIntensity: 0.65 });
    const row = rooms.filter((_,i) => i%businesses.length===index);
    const signs = new THREE.InstancedMesh(new THREE.PlaneGeometry(), material, row.length);
    const obj = new THREE.Object3D();
    row.forEach(({x,y,z,yaw,size},i) => {
      const inset = size[2]/2+0.012;
      obj.position.set(x+Math.sin(yaw)*inset,y,z+Math.cos(yaw)*inset);
      obj.rotation.y = yaw;
      obj.scale.set(size[0],size[1],1);
      obj.updateMatrix();
      signs.setMatrixAt(i,obj.matrix);
    });
    group.add(signs);
  });
  return group;
}

export function circuitLife(track: Track, buildings: CircuitBuildings) {
  const group = shops(buildings);
  const random = seededRandom(1847);
  const vertices = [], colours = [];
  for (let i=0;i<13;i++) {
    const x = random()*.37, z = random()*.33, height = .09+random()*.13;
    const angle = i*2.4, dx = .017*Math.cos(angle), dz = .017*Math.sin(angle);
    vertices.push(x-dx,-.012,z-dz,x+dx,-.012,z+dz,x+dz*3,height,z-dx*3);
    colours.push(.07,.13,.023,.07,.13,.023,.31,.5,.075);
  }
  const blades = new THREE.BufferGeometry();
  blades.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
  blades.setAttribute('color',new THREE.Float32BufferAttribute(colours,3));
  const normals = new Float32Array(vertices.length);
  for (let i=1;i<normals.length;i+=3) normals[i] = 1;
  blades.setAttribute('normal',new THREE.BufferAttribute(normals,3));
  const grass = new THREE.MeshStandardMaterial({ vertexColors:true, side: THREE.DoubleSide, roughness:.86 });
  const wind = { value:0 };
  grass.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>', `
      #include <normal_fragment_begin>
      normal *= faceDirection;
    `);
    shader.uniforms['uWind'] = wind;
    shader.vertexShader = 'uniform float uWind;\n'+shader.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      transformed.x += position.y * 0.22 * sin(uWind + instanceMatrix[3].z * 0.73 + instanceMatrix[3].x);
    `);
  };
  const tuft = new THREE.Object3D();
  const batches = 48, perSide = 9;
  for (let start=0;start<track.samples.length;start+=batches) {
    const strip = track.samples.slice(start,start+batches);
    const verge = new THREE.InstancedMesh(blades,grass,strip.length*perSide*2);
    let i = 0;
    for (const p of strip) for (const side of [-1,1]) for (let j=0;j<perSide;j++) {
      const l = side*(track.halfWidth+track.kerbWidth+.52+random()*(track.wallOffset-track.halfWidth-track.kerbWidth-1));
      const along = random()-.5;
      tuft.position.set(p.x+l*p.nx+p.tx*along,surfaceHeight(track,l),p.z+l*p.nz+p.tz*along);
      tuft.rotation.y = random()*Math.PI*2;
      tuft.scale.y = .5+random()*.65;
      tuft.updateMatrix();
      verge.setMatrixAt(i++,tuft.matrix);
    }
    verge.receiveShadow = true;
    group.add(verge);
  }
  return {
    group,
    update(seconds:number) { wind.value = seconds*2.4; },
    dispose() {
      for (const item of group.children) {
        if (!(item instanceof THREE.InstancedMesh)) continue;
        item.dispose();
        if (item.geometry !== blades) item.geometry.dispose();
        if (item.material instanceof THREE.MeshStandardMaterial && item.material !== grass) {
          item.material.map?.dispose();
          item.material.dispose();
        }
      }
      grass.dispose();
      blades.dispose();
      group.clear();
    },
  };
}
