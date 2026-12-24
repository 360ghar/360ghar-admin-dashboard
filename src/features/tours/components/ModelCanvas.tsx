import type { SparkRenderer, SplatMesh } from '@sparkjsdev/spark';
import type { components } from '@/lib/api/schema.gen';
import { useEffect, useRef, useState } from 'react';
import {
  type Box3,
  type BufferGeometry,
  type Material,
  HemisphereLight,
  Line,
  LoadingManager,
  Matrix4,
  Mesh,
  Object3D,
  PerspectiveCamera,
  Points,
  Scene,
  Texture,
  Vector3,
  WebGLRenderer,
} from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { visibleBounds } from './ModelVisibility';
type World = components['schemas']['PublicTourWorld'];
function disposeModel(model: Object3D) {
  model.traverse(child => {
    if (!(child instanceof Mesh || child instanceof Points || child instanceof Line)) return;
    const mesh = child as Mesh<BufferGeometry, Material | Material[]>;
    mesh.geometry.dispose();
    for (const material of [mesh.material].flat()) {
      for (const value of Object.values(material)) if (value instanceof Texture) value.dispose();
      material.dispose();
    }
  });
}
interface LoadedModel {
  box: Box3;
  dispose: () => void;
  splats?: SplatMesh;
  spark?: SparkRenderer;
}
async function openModel(world: World, renderer: WebGLRenderer | undefined, scene: Scene, signal: AbortSignal): Promise<LoadedModel> {
  if (!world.url?.startsWith('blob:')) throw Error('Only protected previews are supported');
  const response = await fetch(world.url, { signal });
  if (!response.ok) throw Error('Model unavailable');
  const bytes = await response.arrayBuffer();
  signal.throwIfAborted();
  const values = world.transform_4x4;
  if (values && (values.length !== 16 || !values.every(Number.isFinite)))
    throw Error('Invalid transform');
  const transform = values ? new Matrix4().fromArray(values).transpose() : new Matrix4();
  if (world.format === 'glb') {
    const [{ GLTFLoader }, { DRACOLoader }] = await Promise.all([
      import('three/addons/loaders/GLTFLoader.js'),
      import('three/addons/loaders/DRACOLoader.js'),
    ]);
    signal.throwIfAborted();
    const draco = new DRACOLoader();
    try {
      // The release grants access to one self-contained GLB. Never fetch arbitrary sidecars.
      const manager = new LoadingManager().setURLModifier(url => {
        if (!url.startsWith('blob:') && !url.startsWith('data:')) throw Error('External resource');
        return url;
      });
      const result = await new GLTFLoader(manager).setDRACOLoader(draco).parseAsync(bytes, '');
      const object = result.scene;
      object.applyMatrix4(transform);
      scene.add(object);
      try {
        return { box: visibleBounds(object, !renderer), dispose: () => disposeModel(object) };
      } catch (error) {
        disposeModel(object);
        throw error;
      }
    } finally {
      draco.dispose();
    }
  }
  const { SparkRenderer, SplatMesh, SplatFileType } = await import('@sparkjsdev/spark');
  signal.throwIfAborted();
  const fileType = { sog: SplatFileType.PCSOGSZIP, spz: SplatFileType.SPZ, rad: SplatFileType.RAD }[
    world.format
  ];
  const splats = new SplatMesh({ fileBytes: bytes, fileType });
  try {
    await splats.initialized;
    signal.throwIfAborted();
    const box = splats.getBoundingBox(true).applyMatrix4(transform);
    splats.applyMatrix4(transform);
    if (!renderer) return { box, splats, dispose: () => splats.dispose() };
    const spark = new SparkRenderer({ renderer });
    scene.add(spark, splats);
    return {
      box,
      spark,
      dispose: () => {
        splats.dispose();
        spark.dispose();
      },
    };
  } catch (error) {
    splats.dispose();
    throw error;
  }
}
export default function ModelCanvas({ world, onReady }: { world: World; onReady: (ready: boolean, reason?: 'limit') => void }) {
  const container = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'projected'>('loading');
  useEffect(() => {
    const root = container.current!;
    const cancel = new AbortController();
    const scene = new Scene();
    const camera = new PerspectiveCamera(55, 1, 0.01, 10000);
    let renderer: WebGLRenderer | undefined,
      controls: OrbitControls | undefined,
      observer: ResizeObserver | undefined;
    let release: (() => void) | undefined;
    let element: HTMLCanvasElement | SVGElement | undefined;
    function dispose() {
      if (cancel.signal.aborted) return;
      cancel.abort();
      observer?.disconnect();
      renderer?.setAnimationLoop(null);
      controls?.dispose();
      release?.();
      release = undefined;
      renderer?.dispose();
      element?.remove();
    }
    function fail(error?: unknown) {
      // The parent invalidates any previous review and owns the retry action.
      if (cancel.signal.aborted) return;
      try {
        dispose();
      } finally {
        if (error instanceof Error && error.name === 'ProjectionLimitError') onReady(false, 'limit');
        else onReady(false);
      }
    }
    async function load() {
      const canvas = document.createElement('canvas');
      const gl = canvas.getContext('webgl2', { antialias: world.format === 'glb', alpha: true });
      if (gl) {
        renderer = new WebGLRenderer({ canvas, context: gl, alpha: true });
        renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
        canvas.addEventListener('webglcontextlost', fail, { signal: cancel.signal });
      }
      scene.add(new HemisphereLight(0xffffff, 0xb9bec6, 2.4));
      const model = await openModel(world, renderer, scene, cancel.signal);
      if (cancel.signal.aborted) {
        model.dispose();
        return;
      }
      release = model.dispose;
      const radius = model.box.getSize(new Vector3()).length() / 2;
      if (!Number.isFinite(radius) || !radius) throw Error('Empty model');
      const center = model.box.getCenter(new Vector3());
      camera.position.copy(center).add(new Vector3(1, 1, 1.7).multiplyScalar(radius));
      const fallback = renderer ? undefined : await import('./ModelProjection');
      if (cancel.signal.aborted) return;
      const projection = fallback?.projectModel(scene, camera, model.splats);
      element = renderer?.domElement ?? projection?.element;
      if (!element) throw Error('Model display unavailable');
      root.append(element);
      controls = new OrbitControls(camera, element);
      controls.target.copy(center);
      controls.maxDistance = radius * 10;
      controls.update();
      const draw = () => {
        if (cancel.signal.aborted) return;
        try {
          if (renderer) renderer.render(scene, camera);
          else projection?.draw();
        } catch (error) {
          fail(error);
        }
      };
      const resize = () => {
        if (cancel.signal.aborted) return;
        try {
          const width = Math.max(root.clientWidth, 1),
            height = Math.max(root.clientHeight, 1);
          renderer?.setSize(width, height);
          projection?.resize(width, height);
          camera.aspect = width / height;
          camera.updateProjectionMatrix();
          if (projection) draw();
        } catch (error) {
          fail(error);
        }
      };
      observer = new ResizeObserver(resize);
      observer.observe(root);
      resize();
      if (cancel.signal.aborted) return;
      if (renderer) {
        // Spark decodes the file before asynchronously sorting its first
        // visible frame. Don't allow approval while the canvas is blank.
        if (model.spark) {
          scene.updateMatrixWorld();
          await model.spark.update({ scene, camera });
          if (cancel.signal.aborted) return;
          if (!model.spark.activeSplats) throw Error('No visible splats');
        }
        renderer.setAnimationLoop(draw);
        draw();
      } else if (projection) {
        controls.addEventListener('change', draw);
      }
      if (cancel.signal.aborted) return;
      onReady(true);
      setState(projection ? 'projected' : 'ready');
    }
    void load().catch(fail);
    return dispose;
  }, [world, onReady]);
  return (
    <>
      <div className="size-full" ref={container} />
      {state === 'projected' && (
        <p className="pointer-events-none absolute inset-x-0 bottom-0 bg-background/90 px-2 text-xs">
          Geometry preview without WebGL. Drag to rotate. Use a WebGL device to check full surface detail.
        </p>
      )}
      {state === 'loading' && (
        <div role="status" className="absolute inset-0 grid place-content-center">
          Loading model…
        </div>
      )}
    </>
  );
}
