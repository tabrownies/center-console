export class Vector3 {
  x: number;
  y: number;
  z: number;
  constructor(x?: number, y?: number, z?: number);
  set(x: number, y: number, z: number): this;
}

export class Euler {
  x: number;
  y: number;
  z: number;
  constructor(x?: number, y?: number, z?: number);
  set(x: number, y: number, z: number): this;
}

export class Color {
  constructor(color?: number | string);
}

export class Fog {
  constructor(color: number | string, near?: number, far?: number);
}

export class Object3D {
  position: Vector3;
  rotation: Euler;
  visible: boolean;
  matrixAutoUpdate: boolean;
  userData: Record<string, unknown>;
  add(...objects: Object3D[]): this;
  remove(...objects: Object3D[]): this;
  updateMatrix(): void;
  lookAt(x: number, y: number, z: number): void;
  clone(recursive?: boolean): this;
}

export class Scene extends Object3D {
  background: Color | null;
  fog: Fog | null;
  constructor();
}

export class Light extends Object3D {}

export class HemisphereLight extends Light {
  constructor(skyColor?: number, groundColor?: number, intensity?: number);
}

export class DirectionalLight extends Light {
  constructor(color?: number, intensity?: number);
}

export class Material {}

export interface MeshMaterialParameters {
  color?: number | string;
}

export class MeshLambertMaterial extends Material {
  constructor(parameters?: MeshMaterialParameters);
}

export class MeshBasicMaterial extends Material {
  constructor(parameters?: MeshMaterialParameters);
}

export class BufferGeometry {}

export class PlaneGeometry extends BufferGeometry {
  constructor(width?: number, height?: number);
}

export class BoxGeometry extends BufferGeometry {
  constructor(width?: number, height?: number, depth?: number);
}

export class ConeGeometry extends BufferGeometry {
  constructor(radius?: number, height?: number, radialSegments?: number);
}

export class CylinderGeometry extends BufferGeometry {
  constructor(
    radiusTop?: number,
    radiusBottom?: number,
    height?: number,
    radialSegments?: number
  );
}

export class TorusGeometry extends BufferGeometry {
  constructor(
    radius?: number,
    tube?: number,
    radialSegments?: number,
    tubularSegments?: number
  );
}

export class Mesh extends Object3D {
  geometry: BufferGeometry;
  material: Material;
  constructor(geometry?: BufferGeometry, material?: Material);
}

export class Group extends Object3D {
  constructor();
}

export class Camera extends Object3D {}

export class PerspectiveCamera extends Camera {
  aspect: number;
  constructor(
    fieldOfView?: number,
    aspect?: number,
    near?: number,
    far?: number
  );
  updateProjectionMatrix(): void;
}

export interface WebGLRendererParameters {
  canvas?: HTMLCanvasElement;
  antialias?: boolean;
}

export class WebGLRenderer {
  constructor(parameters?: WebGLRendererParameters);
  setPixelRatio(value: number): void;
  setSize(width: number, height: number, updateStyle?: boolean): void;
  setScissorTest(enable: boolean): void;
  setViewport(x: number, y: number, width: number, height: number): void;
  setScissor(x: number, y: number, width: number, height: number): void;
  render(scene: Scene, camera: Camera): void;
}
