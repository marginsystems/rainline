import * as THREE from 'three';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { fetchParcel } from './parcel.ts';
import { rightSize } from './small-pictures.ts';

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);

export const readModel = (buffer: ArrayBuffer, folder: string): Promise<GLTF> => loader.parseAsync(buffer, folder);

export const loadModel = async (url: string): Promise<GLTF> => readModel(await fetchParcel(rightSize(url)), THREE.LoaderUtils.extractUrlBase(url));
