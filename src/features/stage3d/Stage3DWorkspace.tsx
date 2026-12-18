import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import {
  Box,
  Camera,
  Copy,
  Eye,
  EyeOff,
  FileUp,
  Film,
  Grid,
  Move,
  PanelLeft,
  PanelRight,
  Redo2,
  RotateCcw,
  Scaling,
  Sliders,
  Sun,
  Trash2,
  Undo2,
  User,
  UserRound,
} from 'lucide-react';
import {
  CHARACTER_POSE_PRESETS,
  LIGHTING_PRESET_CONFIGS,
  PROP_CATALOG,
  STARTER_FILM_SCENES,
  createCharacterObject,
  createId,
  createPropObject,
  focalLengthToVerticalFov,
  getAspectRatioNumber,
  type Character3DObject,
  type CharacterBodyType,
  type CharacterHairStyle,
  type CharacterJointAngles,
  type CharacterOutfit,
  type CharacterPosePreset,
  type FilmAspectRatio,
  type FocalLengthMm,
  type GlbModel3DObject,
  type LightingPreset,
  type Prop3DObject,
  type Prop3DType,
  type Scene3DObject,
  type Scene3DRecord,
  type Vec3,
} from '@/core/model';
import { loadOrCreateScene3D, persistScene3D } from '@/storage/local/scene3dRepository';
import { getAssetBlob, storeAssetBlob } from '@/storage/local/assetRepository';
import { DEFAULT_WORKSPACE_ID } from '@/storage/local/fileRepository';
import { buildCharacter3DMesh, disposeObject3D } from './characterBuilder';
import { buildProp3DMesh } from './propBuilder';

interface Stage3DWorkspaceProps {
  fileId: string;
  workspaceId?: string;
  onCaptureShotToCanvas: (shotFile: File) => Promise<void>;
}

type GizmoMode = 'translate' | 'rotate' | 'scale';
type PropCategory = 'Indoor' | 'Set Walls' | 'Outdoor' | 'Film Gear';

const CAMERA_ANGLE_PRESETS: Array<{ id: string; label: string; pos: Vec3; target: Vec3 }> = [
  { id: 'eye', label: 'Eye Level', pos: [0, 1.6, 5.2], target: [0, 1.0, 0] },
  { id: 'hero', label: 'Low Hero', pos: [1.6, 0.7, 3.8], target: [0, 1.3, 0] },
  { id: 'high', label: 'High Angle', pos: [3.2, 4.2, 4.8], target: [0, 0.9, 0] },
  { id: 'ots', label: 'Over Shoulder', pos: [-2.1, 1.55, 2.2], target: [0.9, 1.25, -0.2] },
  { id: 'top', label: 'Top-Down Plan', pos: [0, 8.5, 0.01], target: [0, 0, 0] },
];

const QUICK_FASHION_SWATCHES = [
  '#e11d48',
  '#2563eb',
  '#16a34a',
  '#f59e0b',
  '#8b5cf6',
  '#ec4899',
  '#0ea5e9',
  '#1e293b',
  '#f8fafc',
];

function findRootObjectId(obj: THREE.Object3D | null): string | null {
  let cur: THREE.Object3D | null = obj;
  while (cur) {
    if (typeof cur.userData?.objectId === 'string') {
      return cur.userData.objectId as string;
    }
    cur = cur.parent;
  }
  return null;
}

export default function Stage3DWorkspace({
  fileId,
  workspaceId = DEFAULT_WORKSPACE_ID,
  onCaptureShotToCanvas,
}: Stage3DWorkspaceProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const glbInputRef = useRef<HTMLInputElement | null>(null);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [sceneData, setSceneData] = useState<Scene3DRecord | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [gizmoMode, setGizmoMode] = useState<GizmoMode>('translate');
  const [propCategory, setPropCategory] = useState<PropCategory>('Indoor');
  const [showJointSliders, setShowJointSliders] = useState(false);
  const [leftPanelOpen, setLeftPanelOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 900 : true,
  );
  const [rightPanelOpen, setRightPanelOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true,
  );
  const [saveState, setSaveState] = useState<'saved' | 'saving'>('saved');
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [webglUnavailable, setWebglUnavailable] = useState(false);
  const [capturing, setCapturing] = useState(false);
  const [viewportDims, setViewportDims] = useState({ width: 800, height: 500 });

  // Bounded 3D undo/redo stack
  const undoStackRef = useRef<Scene3DRecord[]>([]);
  const redoStackRef = useRef<Scene3DRecord[]>([]);
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);

  // Three.js imperative refs
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const threeSceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const orbitRef = useRef<OrbitControls | null>(null);
  const transformRef = useRef<TransformControls | null>(null);
  const objectsGroupRef = useRef<THREE.Group | null>(null);
  const meshMapRef = useRef<Map<string, THREE.Object3D>>(new Map());
  const gridRef = useRef<THREE.GridHelper | null>(null);
  const floorRef = useRef<THREE.Mesh | null>(null);
  const backdropGroupRef = useRef<THREE.Group | null>(null);
  const keyLightRef = useRef<THREE.DirectionalLight | null>(null);
  const hemiLightRef = useRef<THREE.HemisphereLight | null>(null);
  const sceneDataRef = useRef<Scene3DRecord | null>(null);
  const selectedIdRef = useRef<string | null>(null);

  useEffect(() => {
    sceneDataRef.current = sceneData;
  }, [sceneData]);

  useEffect(() => {
    selectedIdRef.current = selectedId;
  }, [selectedId]);

  const scheduleSave = useCallback((next: Scene3DRecord) => {
    setSaveState('saving');
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(() => {
      void persistScene3D(next).then(() => setSaveState('saved'));
    }, 350);
  }, []);

  const commitSceneUpdate = useCallback(
    (updater: (prev: Scene3DRecord) => Scene3DRecord, recordUndo = true) => {
      setSceneData((prev) => {
        if (!prev) return prev;
        if (recordUndo) {
          undoStackRef.current = [...undoStackRef.current.slice(-49), prev];
          redoStackRef.current = [];
          setCanUndo(true);
          setCanRedo(false);
        }
        const next = { ...updater(prev), updatedAt: Date.now() };
        scheduleSave(next);
        return next;
      });
    },
    [scheduleSave],
  );

  const handleUndo = useCallback(() => {
    const prev = undoStackRef.current.pop();
    if (!prev || !sceneDataRef.current) return;
    redoStackRef.current.push(sceneDataRef.current);
    setCanUndo(undoStackRef.current.length > 0);
    setCanRedo(true);
    setSceneData(prev);
    scheduleSave(prev);
  }, [scheduleSave]);

  const handleRedo = useCallback(() => {
    const next = redoStackRef.current.pop();
    if (!next || !sceneDataRef.current) return;
    undoStackRef.current.push(sceneDataRef.current);
    setCanUndo(true);
    setCanRedo(redoStackRef.current.length > 0);
    setSceneData(next);
    scheduleSave(next);
  }, [scheduleSave]);

  // Load persisted 3D scene for this file
  useEffect(() => {
    let active = true;
    undoStackRef.current = [];
    redoStackRef.current = [];
    setCanUndo(false);
    setCanRedo(false);
    setSelectedId(null);
    void loadOrCreateScene3D(fileId).then((loaded) => {
      if (active) setSceneData(loaded);
    });
    return () => {
      active = false;
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    };
  }, [fileId]);

  // Initialize Three.js WebGL stage once on mount
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        preserveDrawingBuffer: true,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglUnavailable(true);
      return;
    }

    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.touchAction = 'none';

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#1b1d24');

    const width = Math.max(200, container.clientWidth);
    const height = Math.max(200, container.clientHeight);
    renderer.setSize(width, height, false);
    setViewportDims({ width, height });

    const camera = new THREE.PerspectiveCamera(
      focalLengthToVerticalFov(35),
      width / height,
      0.1,
      200,
    );
    camera.position.set(0, 1.8, 5.8);

    // Lighting rig
    const hemi = new THREE.HemisphereLight('#dbeafe', '#1e293b', 0.65);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight('#fff7ed', 1.45);
    keyLight.position.set(6, 9, 6);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.width = 1024;
    keyLight.shadow.mapSize.height = 1024;
    keyLight.shadow.camera.near = 0.5;
    keyLight.shadow.camera.far = 40;
    const d = 10;
    keyLight.shadow.camera.left = -d;
    keyLight.shadow.camera.right = d;
    keyLight.shadow.camera.top = d;
    keyLight.shadow.camera.bottom = -d;
    keyLight.shadow.bias = -0.0005;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight('#93c5fd', 0.35);
    rimLight.position.set(-6, 5, -6);
    scene.add(rimLight);

    // Ground floor & grid
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(40, 40),
      new THREE.MeshStandardMaterial({ color: '#2a2e38', roughness: 0.88, metalness: 0.05 }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    scene.add(floor);

    const grid = new THREE.GridHelper(24, 24, '#64748b', '#334155');
    grid.position.y = 0.003;
    scene.add(grid);

    // Optional studio corner room backdrop
    const backdropGroup = new THREE.Group();
    const wallMat = new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.9 });
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(10, 4, 0.2), wallMat);
    backWall.position.set(0, 2, -4.5);
    backWall.receiveShadow = true;
    backdropGroup.add(backWall);
    const leftWall = new THREE.Mesh(new THREE.BoxGeometry(0.2, 4, 9), wallMat);
    leftWall.position.set(-5, 2, 0);
    leftWall.receiveShadow = true;
    backdropGroup.add(leftWall);
    backdropGroup.visible = false;
    scene.add(backdropGroup);

    const objectsGroup = new THREE.Group();
    scene.add(objectsGroup);

    // OrbitControls (mouse + 1-finger touch orbit, 2-finger pinch zoom)
    const orbit = new OrbitControls(camera, renderer.domElement);
    orbit.enableDamping = true;
    orbit.dampingFactor = 0.08;
    orbit.maxPolarAngle = Math.PI / 2 - 0.02;
    orbit.minDistance = 1.2;
    orbit.maxDistance = 30;
    orbit.target.set(0, 1.0, 0);
    orbit.update();

    // TransformControls 3D Gizmo (Move / Rotate / Scale)
    const transform = new TransformControls(camera, renderer.domElement);
    transform.setSize(0.8);
    scene.add(transform.getHelper());

    const onTransformDraggingChanged = (event: { value: unknown }) => {
      const dragging = Boolean(event.value);
      orbit.enabled = !dragging;
      if (!dragging && transform.object) {
        const objId = transform.object.userData?.objectId as string | undefined;
        if (objId) {
          const p = transform.object.position;
          const r = transform.object.rotation;
          const s = transform.object.scale;
          commitSceneUpdate((prev) => ({
            ...prev,
            objects: prev.objects.map((o) =>
              o.id === objId
                ? {
                    ...o,
                    position: [
                      Math.round(p.x * 100) / 100,
                      Math.max(0, Math.round(p.y * 100) / 100),
                      Math.round(p.z * 100) / 100,
                    ],
                    rotation: [
                      Math.round(r.x * 1000) / 1000,
                      Math.round(r.y * 1000) / 1000,
                      Math.round(r.z * 1000) / 1000,
                    ],
                    scale: [
                      Math.max(0.1, Math.round(s.x * 100) / 100),
                      Math.max(0.1, Math.round(s.y * 100) / 100),
                      Math.max(0.1, Math.round(s.z * 100) / 100),
                    ],
                  }
                : o,
            ),
          }));
        }
      }
    };
    transform.addEventListener('dragging-changed', onTransformDraggingChanged);

    // Persist camera move on orbit end
    const onOrbitEnd = () => {
      const cur = sceneDataRef.current;
      if (!cur) return;
      const next: Scene3DRecord = {
        ...cur,
        camera: {
          ...cur.camera,
          position: [
            Math.round(camera.position.x * 100) / 100,
            Math.round(camera.position.y * 100) / 100,
            Math.round(camera.position.z * 100) / 100,
          ],
          target: [
            Math.round(orbit.target.x * 100) / 100,
            Math.round(orbit.target.y * 100) / 100,
            Math.round(orbit.target.z * 100) / 100,
          ],
        },
        updatedAt: Date.now(),
      };
      sceneDataRef.current = next;
      scheduleSave(next);
    };
    orbit.addEventListener('end', onOrbitEnd);

    // Click/tap raycasting to select objects cleanly (distinguish click vs orbit drag)
    const raycaster = new THREE.Raycaster();
    let downPt: { x: number; y: number } | null = null;
    const onPointerDown = (e: PointerEvent) => {
      downPt = { x: e.clientX, y: e.clientY };
    };
    const onPointerUp = (e: PointerEvent) => {
      if (!downPt || transform.dragging) {
        downPt = null;
        return;
      }
      const moved = Math.hypot(e.clientX - downPt.x, e.clientY - downPt.y);
      downPt = null;
      if (moved > 6) return;

      const rect = renderer.domElement.getBoundingClientRect();
      const ndc = new THREE.Vector2(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        -((e.clientY - rect.top) / rect.height) * 2 + 1,
      );
      raycaster.setFromCamera(ndc, camera);
      const hits = raycaster.intersectObjects(objectsGroup.children, true);
      if (hits.length > 0) {
        const hitId = findRootObjectId(hits[0]!.object);
        if (hitId) {
          setSelectedId(hitId);
          setRightPanelOpen(true);
          return;
        }
      }
      setSelectedId(null);
    };
    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    rendererRef.current = renderer;
    threeSceneRef.current = scene;
    cameraRef.current = camera;
    orbitRef.current = orbit;
    transformRef.current = transform;
    objectsGroupRef.current = objectsGroup;
    gridRef.current = grid;
    floorRef.current = floor;
    backdropGroupRef.current = backdropGroup;
    keyLightRef.current = keyLight;
    hemiLightRef.current = hemi;

    const ro = new ResizeObserver(() => {
      const w = Math.max(200, container.clientWidth);
      const h = Math.max(200, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
      setViewportDims({ width: w, height: h });
    });
    ro.observe(container);

    let rafId = 0;
    const animate = () => {
      rafId = requestAnimationFrame(animate);
      orbit.update();
      renderer.render(scene, camera);
    };
    animate();

    const localMeshMap = meshMapRef.current;

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      transform.removeEventListener('dragging-changed', onTransformDraggingChanged);
      orbit.removeEventListener('end', onOrbitEnd);
      transform.detach();
      transform.dispose();
      orbit.dispose();
      disposeObject3D(objectsGroup);
      disposeObject3D(backdropGroup);
      floor.geometry.dispose();
      (floor.material as THREE.Material).dispose();
      renderer.dispose();
      localMeshMap.clear();
    };
  }, [commitSceneUpdate, scheduleSave]);

  // Sync gizmo mode
  useEffect(() => {
    transformRef.current?.setMode(gizmoMode);
  }, [gizmoMode]);

  // Sync camera & lighting environment from sceneData
  useEffect(() => {
    if (!sceneData) return;
    const scene = threeSceneRef.current;
    const camera = cameraRef.current;
    const orbit = orbitRef.current;
    const keyLight = keyLightRef.current;
    const hemi = hemiLightRef.current;
    const floor = floorRef.current;
    const grid = gridRef.current;
    const backdrop = backdropGroupRef.current;
    if (!scene || !camera || !orbit || !keyLight || !hemi || !floor || !grid || !backdrop) return;

    const { environment: env, camera: cam } = sceneData;
    scene.background = new THREE.Color(env.skyColor);
    (floor.material as THREE.MeshStandardMaterial).color.set(env.floorColor);
    grid.visible = env.showGrid;
    backdrop.visible = env.showRoomBackdrop;

    // Position sun/key directional light from spherical azimuth & elevation
    const az = (env.sunAzimuth * Math.PI) / 180;
    const el = (env.sunElevation * Math.PI) / 180;
    const radius = 12;
    keyLight.position.set(
      Math.cos(el) * Math.sin(az) * radius,
      Math.max(1, Math.sin(el) * radius),
      Math.cos(el) * Math.cos(az) * radius,
    );
    keyLight.intensity = env.keyIntensity;
    keyLight.color.set(
      env.lightingPreset === 'golden'
        ? '#fdba74'
        : env.lightingPreset === 'night'
          ? '#93c5fd'
          : '#fff7ed',
    );
    hemi.intensity = env.ambientIntensity;

    const nextFov = focalLengthToVerticalFov(cam.focalLengthMm);
    if (Math.abs(camera.fov - nextFov) > 0.05) {
      camera.fov = nextFov;
      camera.updateProjectionMatrix();
    }
  }, [sceneData]);

  // Sync camera position when loading a new file or applying a camera angle preset
  const applyCameraPose = useCallback((pos: Vec3, target: Vec3) => {
    const cam = cameraRef.current;
    const orbit = orbitRef.current;
    if (!cam || !orbit) return;
    cam.position.set(pos[0], pos[1], pos[2]);
    orbit.target.set(target[0], target[1], target[2]);
    orbit.update();
  }, []);

  // Sync initial loaded camera pose once per file load
  const lastCameraSyncFileRef = useRef<string | null>(null);
  useEffect(() => {
    if (!sceneData) return;
    if (lastCameraSyncFileRef.current !== `${sceneData.fileId}:${sceneData.camera.position.join(',')}:${sceneData.camera.target.join(',')}`) {
      lastCameraSyncFileRef.current = `${sceneData.fileId}:${sceneData.camera.position.join(',')}:${sceneData.camera.target.join(',')}`;
      applyCameraPose(sceneData.camera.position, sceneData.camera.target);
    }
  }, [applyCameraPose, sceneData]);

  // Rebuild/update Three.js meshes whenever sceneData.objects changes
  useEffect(() => {
    const group = objectsGroupRef.current;
    const transform = transformRef.current;
    if (!sceneData || !group || !transform) return;

    let cancelled = false;
    transform.detach();
    disposeObject3D(group);
    group.clear();
    meshMapRef.current.clear();

    const glbPromises: Promise<void>[] = [];

    for (const obj of sceneData.objects) {
      if (obj.kind === 'character') {
        const mesh = buildCharacter3DMesh(obj);
        group.add(mesh);
        meshMapRef.current.set(obj.id, mesh);
      } else if (obj.kind === 'prop') {
        const mesh = buildProp3DMesh(obj);
        group.add(mesh);
        meshMapRef.current.set(obj.id, mesh);
      } else if (obj.kind === 'glb') {
        const placeholder = new THREE.Group();
        placeholder.name = obj.id;
        placeholder.userData = { objectId: obj.id, kind: 'glb' };
        placeholder.position.set(obj.position[0], obj.position[1], obj.position[2]);
        placeholder.rotation.set(obj.rotation[0], obj.rotation[1], obj.rotation[2]);
        placeholder.scale.set(obj.scale[0], obj.scale[1], obj.scale[2]);
        placeholder.visible = obj.visible;
        group.add(placeholder);
        meshMapRef.current.set(obj.id, placeholder);

        const loadTask = getAssetBlob(obj.assetId).then(async (blob) => {
          if (!blob || cancelled) return;
          const url = URL.createObjectURL(blob);
          try {
            const loader = new GLTFLoader();
            const gltf = await loader.loadAsync(url);
            if (cancelled) return;
            const modelRoot = gltf.scene;
            // Normalize imported model size (~1.6m tall, bottom resting at y = 0)
            const box = new THREE.Box3().setFromObject(modelRoot);
            const size = new THREE.Vector3();
            const center = new THREE.Vector3();
            box.getSize(size);
            box.getCenter(center);
            const maxDim = Math.max(size.x, size.y, size.z, 0.001);
            const normScale = 1.6 / maxDim;
            modelRoot.scale.setScalar(normScale);
            modelRoot.position.set(-center.x * normScale, -box.min.y * normScale, -center.z * normScale);
            modelRoot.traverse((child) => {
              if (child instanceof THREE.Mesh) {
                child.castShadow = true;
                child.receiveShadow = true;
                child.userData.objectId = obj.id;
                if (obj.tintColor && child.material instanceof THREE.MeshStandardMaterial) {
                  child.material = child.material.clone();
                  child.material.color.set(obj.tintColor);
                }
              }
            });
            placeholder.add(modelRoot);
          } catch {
            // Invalid or unsupported GLB asset fallback box
            const errBox = new THREE.Mesh(
              new THREE.BoxGeometry(0.8, 0.8, 0.8),
              new THREE.MeshStandardMaterial({ color: '#ef4444', wireframe: true }),
            );
            errBox.position.y = 0.4;
            errBox.userData.objectId = obj.id;
            placeholder.add(errBox);
          } finally {
            URL.revokeObjectURL(url);
          }
        });
        glbPromises.push(loadTask);
      }
    }

    const attachSelection = () => {
      if (cancelled) return;
      const sel = selectedIdRef.current;
      if (sel) {
        const target = meshMapRef.current.get(sel);
        const rec = sceneData.objects.find((o) => o.id === sel);
        if (target && rec && rec.visible && !rec.locked) {
          transform.attach(target);
        }
      }
    };

    attachSelection();
    void Promise.all(glbPromises).then(attachSelection);

    return () => {
      cancelled = true;
    };
  }, [sceneData]);

  // Attach/detach TransformControls when selection changes
  useEffect(() => {
    const transform = transformRef.current;
    if (!transform || !sceneData) return;
    if (!selectedId) {
      transform.detach();
      return;
    }
    const target = meshMapRef.current.get(selectedId);
    const rec = sceneData.objects.find((o) => o.id === selectedId);
    if (target && rec && rec.visible && !rec.locked) {
      transform.attach(target);
    } else {
      transform.detach();
    }
  }, [selectedId, sceneData]);

  // Keyboard shortcuts inside 3D Stage (W/E/R gizmo, Delete, Ctrl+Z/Y)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement) {
        return;
      }
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        e.preventDefault();
        handleUndo();
        return;
      }
      if ((mod && e.key.toLowerCase() === 'y') || (mod && e.shiftKey && e.key.toLowerCase() === 'z')) {
        e.preventDefault();
        handleRedo();
        return;
      }
      if (e.key.toLowerCase() === 'w') setGizmoMode('translate');
      if (e.key.toLowerCase() === 'e') setGizmoMode('rotate');
      if (e.key.toLowerCase() === 'r') setGizmoMode('scale');
      if ((e.key === 'Delete' || e.key === 'Backspace') && selectedIdRef.current) {
        const delId = selectedIdRef.current;
        setSelectedId(null);
        commitSceneUpdate((prev) => ({
          ...prev,
          objects: prev.objects.filter((o) => o.id !== delId),
        }));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [commitSceneUpdate, handleRedo, handleUndo]);

  const selectedObj = useMemo(
    () => sceneData?.objects.find((o) => o.id === selectedId) ?? null,
    [sceneData, selectedId],
  );

  // Actions
  const addCharacter = (bodyType: CharacterBodyType) => {
    const count = sceneData?.objects.length ?? 0;
    const offset = ((count % 5) - 2) * 0.85;
    const char = createCharacterObject(bodyType, [offset, 0, (count % 3) * 0.4]);
    commitSceneUpdate((prev) => ({ ...prev, objects: [...prev.objects, char] }));
    setSelectedId(char.id);
    setRightPanelOpen(true);
  };

  const addProp = (propType: Prop3DType) => {
    const count = sceneData?.objects.length ?? 0;
    const offset = ((count % 5) - 2) * 0.9;
    const prop = createPropObject(propType, [offset, 0, 0]);
    commitSceneUpdate((prev) => ({ ...prev, objects: [...prev.objects, prop] }));
    setSelectedId(prop.id);
    setRightPanelOpen(true);
  };

  const handleImportGlb = async (file: File) => {
    const lower = file.name.toLowerCase();
    if (!lower.endsWith('.glb') && !lower.endsWith('.gltf')) {
      setStatusNotice('Please select a .glb or .gltf 3D model file.');
      return;
    }
    try {
      const mime = lower.endsWith('.glb') ? 'model/gltf-binary' : 'model/gltf+json';
      const asset = await storeAssetBlob(workspaceId, file, mime);
      const glbObj: GlbModel3DObject = {
        id: createId(),
        kind: 'glb',
        name: file.name.replace(/\.(glb|gltf)$/i, ''),
        assetId: asset.id,
        filename: file.name,
        tintColor: null,
        position: [0, 0, 0],
        rotation: [0, 0, 0],
        scale: [1, 1, 1],
        visible: true,
        locked: false,
      };
      commitSceneUpdate((prev) => ({ ...prev, objects: [...prev.objects, glbObj] }));
      setSelectedId(glbObj.id);
      setStatusNotice(`Imported 3D model "${glbObj.name}" locally (works offline).`);
    } catch (err) {
      setStatusNotice(err instanceof Error ? err.message : 'Failed to import 3D model.');
    }
  };

  const updateSelectedObject = (updater: (obj: Scene3DObject) => Scene3DObject) => {
    if (!selectedId) return;
    commitSceneUpdate((prev) => ({
      ...prev,
      objects: prev.objects.map((o) => (o.id === selectedId ? updater(o) : o)),
    }));
  };

  const duplicateSelectedObject = () => {
    if (!selectedObj) return;
    const clone: Scene3DObject = {
      ...selectedObj,
      id: createId(),
      name: `${selectedObj.name} Copy`,
      position: [selectedObj.position[0] + 0.9, selectedObj.position[1], selectedObj.position[2] + 0.4],
    };
    commitSceneUpdate((prev) => ({ ...prev, objects: [...prev.objects, clone] }));
    setSelectedId(clone.id);
  };

  const deleteObject = (id: string) => {
    if (selectedId === id) setSelectedId(null);
    commitSceneUpdate((prev) => ({
      ...prev,
      objects: prev.objects.filter((o) => o.id !== id),
    }));
  };

  // Capture clean framed 3D cinema shot -> send straight to 2D InkBoard canvas for S-Pen sketching!
  const handleCaptureShot = async () => {
    const renderer = rendererRef.current;
    const scene = threeSceneRef.current;
    const camera = cameraRef.current;
    const transform = transformRef.current;
    const grid = gridRef.current;
    if (!renderer || !scene || !camera || !sceneData) return;

    setCapturing(true);
    try {
      const prevAttached = transform?.object ?? null;
      const prevGridVis = grid?.visible ?? true;
      transform?.detach();
      if (grid) grid.visible = false;

      renderer.render(scene, camera);

      const srcCanvas = renderer.domElement;
      const targetRatio = getAspectRatioNumber(sceneData.camera.aspectRatio);
      const srcRatio = srcCanvas.width / Math.max(1, srcCanvas.height);

      let sx = 0;
      let sy = 0;
      let sw = srcCanvas.width;
      let sh = srcCanvas.height;
      if (srcRatio > targetRatio) {
        sw = Math.round(srcCanvas.height * targetRatio);
        sx = Math.round((srcCanvas.width - sw) / 2);
      } else {
        sh = Math.round(srcCanvas.width / targetRatio);
        sy = Math.round((srcCanvas.height - sh) / 2);
      }

      const outCanvas = document.createElement('canvas');
      outCanvas.width = Math.max(320, sw);
      outCanvas.height = Math.max(200, sh);
      const ctx = outCanvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(srcCanvas, sx, sy, sw, sh, 0, 0, outCanvas.width, outCanvas.height);
      }

      if (grid) grid.visible = prevGridVis;
      if (prevAttached) transform?.attach(prevAttached);
      renderer.render(scene, camera);

      const blob = await new Promise<Blob | null>((resolve) =>
        outCanvas.toBlob((b) => resolve(b), 'image/png'),
      );
      if (blob) {
        const shotFile = new File([blob], `storyboard-shot-${Date.now()}.png`, {
          type: 'image/png',
        });
        await onCaptureShotToCanvas(shotFile);
      }
    } finally {
      setCapturing(false);
    }
  };

  // Compute cinema letterbox viewfinder rectangle inside the viewport
  const frameRect = useMemo(() => {
    const ratio = getAspectRatioNumber(sceneData?.camera.aspectRatio ?? '16:9');
    const pad = 16;
    const availW = Math.max(120, viewportDims.width - pad * 2);
    const availH = Math.max(100, viewportDims.height - pad * 2);
    let w = availW;
    let h = w / ratio;
    if (h > availH) {
      h = availH;
      w = h * ratio;
    }
    return {
      width: Math.round(w),
      height: Math.round(h),
      left: Math.round((viewportDims.width - w) / 2),
      top: Math.round((viewportDims.height - h) / 2),
    };
  }, [sceneData?.camera.aspectRatio, viewportDims.height, viewportDims.width]);

  const filteredProps = useMemo(
    () => PROP_CATALOG.filter((p) => p.category === propCategory),
    [propCategory],
  );

  return (
    <div
      data-testid="stage3d-workspace"
      className="relative flex h-full w-full flex-col overflow-hidden bg-[var(--bg-app)] text-[var(--text-primary)]"
    >
      <input
        ref={glbInputRef}
        type="file"
        accept=".glb,.gltf,model/gltf-binary,model/gltf+json"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) void handleImportGlb(f);
        }}
      />

      {/* Top 3D Film Camera, Gizmo & Capture Bar */}
      <div className="no-scrollbar flex h-11 shrink-0 items-center justify-between gap-2 overflow-x-auto border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 text-xs">
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={() => setLeftPanelOpen((v) => !v)}
            aria-pressed={leftPanelOpen}
            title="Toggle Cast & Props library"
            className={`inline-flex h-8 w-8 items-center justify-center rounded-md hover:bg-[var(--bg-surface-hover)] ${leftPanelOpen ? 'bg-[var(--accent-soft)] text-[var(--accent-primary)]' : ''}`}
          >
            <PanelLeft className="h-4 w-4" />
          </button>

          {/* Gizmo Modes */}
          <div className="flex items-center gap-0.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-app)] p-0.5">
            {(
              [
                { id: 'translate', label: 'Move (W)', icon: Move },
                { id: 'rotate', label: 'Rotate (E)', icon: RotateCcw },
                { id: 'scale', label: 'Scale (R)', icon: Scaling },
              ] as const
            ).map((g) => {
              const Icon = g.icon;
              return (
                <button
                  key={g.id}
                  type="button"
                  title={g.label}
                  aria-label={g.label}
                  aria-pressed={gizmoMode === g.id}
                  onClick={() => setGizmoMode(g.id)}
                  className={`inline-flex h-7 items-center gap-1 rounded px-2 text-[11px] font-medium ${
                    gizmoMode === g.id
                      ? 'bg-[var(--accent-primary)] text-white'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)]'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span className="hidden lg:inline">{g.label.split(' ')[0]}</span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={handleUndo}
            disabled={!canUndo}
            title="Undo 3D edit (Ctrl+Z)"
            aria-label="Undo 3D edit"
            className="inline-flex h-8 w-8 items-center justify-center rounded-md hover:bg-[var(--bg-surface-hover)] disabled:opacity-40"
          >
            <Undo2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={handleRedo}
            disabled={!canRedo}
            title="Redo 3D edit (Ctrl+Y)"
            aria-label="Redo 3D edit"
            className="inline-flex h-8 w-8 items-center justify-center rounded-md hover:bg-[var(--bg-surface-hover)] disabled:opacity-40"
          >
            <Redo2 className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Center: Cinema Lens, Aspect Frame & Camera Angle */}
        {sceneData && (
          <div className="flex shrink-0 items-center gap-1.5">
            <Film className="hidden h-3.5 w-3.5 text-[var(--ink-amber)] sm:inline" />
            <select
              aria-label="Cinema lens focal length"
              value={sceneData.camera.focalLengthMm}
              onChange={(e) =>
                commitSceneUpdate(
                  (prev) => ({
                    ...prev,
                    camera: {
                      ...prev.camera,
                      focalLengthMm: Number(e.target.value) as FocalLengthMm,
                    },
                  }),
                  false,
                )
              }
              className="rounded border border-[var(--border-subtle)] bg-[var(--bg-app)] px-1.5 py-1 text-[11px] text-[var(--text-primary)]"
            >
              <option value={24}>24mm Wide</option>
              <option value={35}>35mm Film</option>
              <option value={50}>50mm Normal</option>
              <option value={85}>85mm Portrait</option>
              <option value={135}>135mm Tele</option>
            </select>

            <select
              aria-label="Cinema aspect ratio"
              value={sceneData.camera.aspectRatio}
              onChange={(e) =>
                commitSceneUpdate(
                  (prev) => ({
                    ...prev,
                    camera: {
                      ...prev.camera,
                      aspectRatio: e.target.value as FilmAspectRatio,
                    },
                  }),
                  false,
                )
              }
              className="rounded border border-[var(--border-subtle)] bg-[var(--bg-app)] px-1.5 py-1 text-[11px] text-[var(--text-primary)]"
            >
              <option value="16:9">16:9 HD</option>
              <option value="2.39:1">2.39:1 Scope</option>
              <option value="4:3">4:3 Classic</option>
              <option value="9:16">9:16 Vertical</option>
            </select>

            <select
              aria-label="Quick camera angle"
              defaultValue=""
              onChange={(e) => {
                const found = CAMERA_ANGLE_PRESETS.find((c) => c.id === e.target.value);
                e.target.value = '';
                if (!found) return;
                applyCameraPose(found.pos, found.target);
                commitSceneUpdate(
                  (prev) => ({
                    ...prev,
                    camera: { ...prev.camera, position: found.pos, target: found.target },
                  }),
                  false,
                );
              }}
              className="rounded border border-[var(--border-subtle)] bg-[var(--bg-app)] px-1.5 py-1 text-[11px] text-[var(--text-primary)]"
            >
              <option value="" disabled>
                Camera Angle...
              </option>
              {CAMERA_ANGLE_PRESETS.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() =>
                commitSceneUpdate(
                  (prev) => ({
                    ...prev,
                    camera: { ...prev.camera, showRuleOfThirds: !prev.camera.showRuleOfThirds },
                  }),
                  false,
                )
              }
              aria-pressed={sceneData.camera.showRuleOfThirds}
              title="Toggle Rule of Thirds viewfinder grid"
              className={`inline-flex h-7 w-7 items-center justify-center rounded border border-[var(--border-subtle)] ${sceneData.camera.showRuleOfThirds ? 'bg-[var(--accent-soft)] text-[var(--accent-primary)]' : 'text-[var(--text-secondary)]'}`}
            >
              <Grid className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Right: Capture Shot to Canvas + Inspector toggle */}
        <div className="flex shrink-0 items-center gap-1.5">
          <span className="hidden text-[10px] text-[var(--text-muted)] xl:inline">
            {saveState === 'saving' ? 'Saving 3D...' : '3D Saved'}
          </span>
          <button
            type="button"
            data-testid="capture-3d-shot-btn"
            disabled={capturing || webglUnavailable}
            onClick={() => void handleCaptureShot()}
            className="inline-flex h-8 items-center gap-1.5 rounded-md bg-[var(--accent-primary)] px-2.5 text-xs font-medium text-white shadow hover:bg-[var(--accent-primary-hover)] disabled:opacity-50"
          >
            <Camera className="h-3.5 w-3.5" />
            <span>{capturing ? 'Capturing...' : 'Capture Shot → Canvas'}</span>
          </button>
          <button
            type="button"
            onClick={() => setRightPanelOpen((v) => !v)}
            aria-pressed={rightPanelOpen}
            title="Toggle Character, Prop & Lighting Inspector"
            className={`inline-flex h-8 w-8 items-center justify-center rounded-md hover:bg-[var(--bg-surface-hover)] ${rightPanelOpen ? 'bg-[var(--accent-soft)] text-[var(--accent-primary)]' : ''}`}
          >
            <PanelRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Main 3D Stage Body */}
      <div className="relative flex flex-1 overflow-hidden">
        {/* Left Drawer: Cast, Film Props, GLB Import, Starter Sets & Scene Outliner */}
        {leftPanelOpen && (
          <>
            <div
              aria-hidden="true"
              onClick={() => setLeftPanelOpen(false)}
              className="fixed inset-0 top-24 z-30 bg-black/45 md:hidden"
            />
            <aside className="fixed inset-y-0 left-0 top-24 z-40 flex w-64 shrink-0 flex-col overflow-y-auto border-r border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 text-xs shadow-2xl md:static md:inset-auto md:z-auto md:shadow-none">
              {/* Cast / Characters */}
              <div className="mb-3 space-y-1.5">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  Add Characters
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    data-testid="add-3d-man-btn"
                    onClick={() => addCharacter('man')}
                    className="flex items-center justify-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] py-2 font-medium text-[var(--text-primary)] hover:border-[var(--accent-primary)]"
                  >
                    <User className="h-3.5 w-3.5 text-sky-400" />
                    + Man
                  </button>
                  <button
                    type="button"
                    data-testid="add-3d-woman-btn"
                    onClick={() => addCharacter('woman')}
                    className="flex items-center justify-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] py-2 font-medium text-[var(--text-primary)] hover:border-[var(--accent-primary)]"
                  >
                    <UserRound className="h-3.5 w-3.5 text-pink-400" />
                    + Woman
                  </button>
                </div>
              </div>

              {/* Film Props Library */}
              <div className="mb-3 space-y-1.5 border-t border-[var(--border-subtle)] pt-3">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                    Film Props (21)
                  </span>
                  <button
                    type="button"
                    onClick={() => glbInputRef.current?.click()}
                    title="Import custom .glb or .gltf 3D model offline"
                    className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium text-[var(--ink-amber)] hover:bg-[var(--bg-surface-hover)]"
                  >
                    <FileUp className="h-3 w-3" />
                    Import .GLB
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-1">
                  {(['Indoor', 'Set Walls', 'Outdoor', 'Film Gear'] as const).map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setPropCategory(cat)}
                      className={`rounded px-2 py-1 text-[10px] font-medium ${
                        propCategory === cat
                          ? 'bg-[var(--accent-primary)] text-white'
                          : 'bg-[var(--bg-app)] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)]'
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-2 gap-1 pt-1">
                  {filteredProps.map((p) => (
                    <button
                      key={p.propType}
                      type="button"
                      onClick={() => addProp(p.propType)}
                      className="flex items-center gap-1.5 rounded border border-[var(--border-subtle)] bg-[var(--bg-app)]/70 px-2 py-1.5 text-left text-[11px] text-[var(--text-primary)] hover:border-[var(--accent-primary)]"
                    >
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-sm"
                        style={{ backgroundColor: p.defaultPrimary }}
                      />
                      <span className="truncate">{p.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Starter Film Scenes */}
              <div className="mb-3 space-y-1.5 border-t border-[var(--border-subtle)] pt-3">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  Starter Film Sets
                </div>
                <div className="space-y-1">
                  {STARTER_FILM_SCENES.map((tpl) => (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() => {
                        const built = tpl.build(fileId);
                        commitSceneUpdate(() => built);
                        applyCameraPose(built.camera.position, built.camera.target);
                        setSelectedId(null);
                      }}
                      className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)]/70 px-2.5 py-1.5 text-left hover:border-[var(--accent-primary)]"
                    >
                      <div className="font-medium text-[var(--text-primary)]">{tpl.name}</div>
                      <div className="text-[10px] text-[var(--text-muted)]">{tpl.description}</div>
                    </button>
                  ))}
                </div>
              </div>

              {/* Scene Outliner */}
              <div className="flex-1 space-y-1 border-t border-[var(--border-subtle)] pt-3">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  Scene Objects ({sceneData?.objects.length ?? 0})
                </div>
                <div className="space-y-1">
                  {sceneData?.objects.map((obj) => (
                    <div
                      key={obj.id}
                      onClick={() => {
                        setSelectedId(obj.id);
                        setRightPanelOpen(true);
                      }}
                      className={`flex cursor-pointer items-center justify-between gap-1 rounded px-2 py-1.5 ${
                        selectedId === obj.id
                          ? 'bg-[var(--accent-soft)] text-[var(--accent-primary)]'
                          : 'hover:bg-[var(--bg-surface-hover)]'
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-1.5">
                        {obj.kind === 'character' ? (
                          <User className="h-3 w-3 shrink-0" />
                        ) : (
                          <Box className="h-3 w-3 shrink-0" />
                        )}
                        <span className="truncate text-[11px] font-medium">{obj.name}</span>
                      </div>
                      <div className="flex shrink-0 items-center gap-0.5">
                        <button
                          type="button"
                          aria-label={`Toggle visibility for ${obj.name}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            commitSceneUpdate((prev) => ({
                              ...prev,
                              objects: prev.objects.map((o) =>
                                o.id === obj.id ? { ...o, visible: !o.visible } : o,
                              ),
                            }));
                          }}
                          className="rounded p-0.5 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                        >
                          {obj.visible ? (
                            <Eye className="h-3 w-3" />
                          ) : (
                            <EyeOff className="h-3 w-3 text-amber-400" />
                          )}
                        </button>
                        <button
                          type="button"
                          aria-label={`Delete ${obj.name}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            deleteObject(obj.id);
                          }}
                          className="rounded p-0.5 text-red-400 hover:bg-red-500/15"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </aside>
          </>
        )}

        {/* Center 3D WebGL Viewport + Cinema Viewfinder Frame */}
        <div className="relative flex-1 overflow-hidden bg-[#121316]">
          <div ref={mountRef} className="h-full w-full" />

          {webglUnavailable && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-[var(--bg-app)] p-6 text-center text-sm text-[var(--text-secondary)]">
              <Film className="h-8 w-8 text-[var(--ink-amber)]" />
              <p className="font-semibold text-[var(--text-primary)]">
                WebGL 3D rendering is unavailable in this browser environment.
              </p>
              <p className="max-w-sm text-xs">
                Open InkBoard Studio in Chrome, Edge, or Safari with hardware acceleration enabled to
                use the interactive 3D Film Stage.
              </p>
            </div>
          )}

          {/* Cinema Aspect Ratio Framing Guides & Rule of Thirds */}
          {sceneData && !webglUnavailable && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute border border-white/40 shadow-[0_0_0_9999px_rgba(0,0,0,0.42)]"
              style={{
                left: frameRect.left,
                top: frameRect.top,
                width: frameRect.width,
                height: frameRect.height,
              }}
            >
              {sceneData.camera.showRuleOfThirds && (
                <>
                  <div className="absolute bottom-0 left-1/3 top-0 w-px bg-white/15" />
                  <div className="absolute bottom-0 left-2/3 top-0 w-px bg-white/15" />
                  <div className="absolute left-0 right-0 top-1/3 h-px bg-white/15" />
                  <div className="absolute left-0 right-0 top-2/3 h-px bg-white/15" />
                </>
              )}
              <div className="absolute bottom-2 left-2 rounded bg-black/55 px-1.5 py-0.5 font-mono text-[10px] text-white/85">
                {sceneData.camera.focalLengthMm}mm · {sceneData.camera.aspectRatio}
              </div>
            </div>
          )}

          {/* Subtle helper notice / toast */}
          {statusNotice && (
            <div className="absolute bottom-3 left-1/2 z-20 -translate-x-1/2 rounded-full border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 py-1.5 text-xs text-[var(--text-primary)] shadow-xl">
              {statusNotice}
              <button
                type="button"
                onClick={() => setStatusNotice(null)}
                className="ml-2 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              >
                ×
              </button>
            </div>
          )}
        </div>

        {/* Right Drawer: Character Wardrobe/Pose Inspector, Prop Inspector, or Lighting Inspector */}
        {rightPanelOpen && sceneData && (
          <>
            <div
              aria-hidden="true"
              onClick={() => setRightPanelOpen(false)}
              className="fixed inset-0 top-24 z-30 bg-black/45 md:hidden"
            />
            <aside className="fixed inset-y-0 right-0 top-24 z-40 flex w-72 shrink-0 flex-col overflow-y-auto border-l border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 text-xs shadow-2xl md:static md:inset-auto md:z-auto md:shadow-none">
              {selectedObj?.kind === 'character' ? (
                <CharacterInspector
                  character={selectedObj}
                  showJointSliders={showJointSliders}
                  onToggleJoints={() => setShowJointSliders((v) => !v)}
                  onUpdate={(patch) =>
                    updateSelectedObject((o) =>
                      o.kind === 'character' ? { ...o, ...patch } : o,
                    )
                  }
                  onDuplicate={duplicateSelectedObject}
                  onDelete={() => deleteObject(selectedObj.id)}
                />
              ) : selectedObj?.kind === 'prop' ? (
                <PropInspector
                  prop={selectedObj}
                  onUpdate={(patch) =>
                    updateSelectedObject((o) => (o.kind === 'prop' ? { ...o, ...patch } : o))
                  }
                  onDuplicate={duplicateSelectedObject}
                  onDelete={() => deleteObject(selectedObj.id)}
                />
              ) : selectedObj?.kind === 'glb' ? (
                <div className="space-y-3">
                  <div className="font-semibold text-[var(--text-primary)]">3D Model (.GLB)</div>
                  <label className="block space-y-1">
                    <span className="text-[11px] text-[var(--text-muted)]">Name</span>
                    <input
                      value={selectedObj.name}
                      onChange={(e) =>
                        updateSelectedObject((o) => ({ ...o, name: e.target.value }))
                      }
                      className="w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-app)] px-2 py-1 text-xs"
                    />
                  </label>
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] text-[var(--text-muted)]">Color Tint</span>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="color"
                        value={selectedObj.tintColor ?? '#ffffff'}
                        onChange={(e) =>
                          updateSelectedObject((o) =>
                            o.kind === 'glb' ? { ...o, tintColor: e.target.value } : o,
                          )
                        }
                        className="h-6 w-8 cursor-pointer rounded border border-[var(--border-subtle)] bg-transparent"
                      />
                      {selectedObj.tintColor && (
                        <button
                          type="button"
                          onClick={() =>
                            updateSelectedObject((o) =>
                              o.kind === 'glb' ? { ...o, tintColor: null } : o,
                            )
                          }
                          className="rounded border border-[var(--border-subtle)] px-1.5 py-0.5 text-[10px]"
                        >
                          Original
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="flex gap-1.5 pt-2">
                    <button
                      type="button"
                      onClick={duplicateSelectedObject}
                      className="flex flex-1 items-center justify-center gap-1 rounded border border-[var(--border-subtle)] py-1.5 hover:bg-[var(--bg-surface-hover)]"
                    >
                      <Copy className="h-3.5 w-3.5" /> Duplicate
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteObject(selectedObj.id)}
                      className="flex flex-1 items-center justify-center gap-1 rounded border border-red-500/30 py-1.5 text-red-400 hover:bg-red-500/15"
                    >
                      <Trash2 className="h-3.5 w-3.5" /> Delete
                    </button>
                  </div>
                </div>
              ) : (
                /* Set & Lighting Controls when no object selected */
                <div className="space-y-3">
                  <div className="flex items-center gap-1.5 font-semibold text-[var(--text-primary)]">
                    <Sun className="h-3.5 w-3.5 text-[var(--ink-amber)]" />
                    Set Lighting &amp; Mood
                  </div>
                  <div className="grid grid-cols-2 gap-1">
                    {(
                      [
                        { id: 'day', label: 'Daylight' },
                        { id: 'golden', label: 'Golden Hour' },
                        { id: 'night', label: 'Night' },
                        { id: 'studio', label: 'Studio' },
                      ] as const
                    ).map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() =>
                          commitSceneUpdate((prev) => ({
                            ...prev,
                            environment: {
                              ...prev.environment,
                              lightingPreset: m.id as LightingPreset,
                              ...LIGHTING_PRESET_CONFIGS[m.id],
                            },
                          }))
                        }
                        className={`rounded border px-2 py-1.5 text-[11px] font-medium ${
                          sceneData.environment.lightingPreset === m.id
                            ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--accent-primary)]'
                            : 'border-[var(--border-subtle)] bg-[var(--bg-app)] text-[var(--text-secondary)]'
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>

                  <label className="block space-y-1">
                    <span className="flex justify-between text-[11px] text-[var(--text-muted)]">
                      <span>Sun Direction</span>
                      <span>{Math.round(sceneData.environment.sunAzimuth)}°</span>
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={360}
                      value={sceneData.environment.sunAzimuth}
                      onChange={(e) =>
                        commitSceneUpdate(
                          (prev) => ({
                            ...prev,
                            environment: { ...prev.environment, sunAzimuth: Number(e.target.value) },
                          }),
                          false,
                        )
                      }
                      className="w-full"
                    />
                  </label>

                  <label className="block space-y-1">
                    <span className="flex justify-between text-[11px] text-[var(--text-muted)]">
                      <span>Sun Height</span>
                      <span>{Math.round(sceneData.environment.sunElevation)}°</span>
                    </span>
                    <input
                      type="range"
                      min={5}
                      max={85}
                      value={sceneData.environment.sunElevation}
                      onChange={(e) =>
                        commitSceneUpdate(
                          (prev) => ({
                            ...prev,
                            environment: { ...prev.environment, sunElevation: Number(e.target.value) },
                          }),
                          false,
                        )
                      }
                      className="w-full"
                    />
                  </label>

                  <label className="block space-y-1">
                    <span className="flex justify-between text-[11px] text-[var(--text-muted)]">
                      <span>Key Light Intensity</span>
                      <span>{sceneData.environment.keyIntensity.toFixed(1)}</span>
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={3}
                      step={0.1}
                      value={sceneData.environment.keyIntensity}
                      onChange={(e) =>
                        commitSceneUpdate(
                          (prev) => ({
                            ...prev,
                            environment: { ...prev.environment, keyIntensity: Number(e.target.value) },
                          }),
                          false,
                        )
                      }
                      className="w-full"
                    />
                  </label>

                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <label className="space-y-1">
                      <span className="text-[11px] text-[var(--text-muted)]">Sky Color</span>
                      <input
                        type="color"
                        value={sceneData.environment.skyColor}
                        onChange={(e) =>
                          commitSceneUpdate((prev) => ({
                            ...prev,
                            environment: { ...prev.environment, skyColor: e.target.value },
                          }))
                        }
                        className="h-7 w-full cursor-pointer rounded border border-[var(--border-subtle)] bg-transparent"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-[11px] text-[var(--text-muted)]">Floor Color</span>
                      <input
                        type="color"
                        value={sceneData.environment.floorColor}
                        onChange={(e) =>
                          commitSceneUpdate((prev) => ({
                            ...prev,
                            environment: { ...prev.environment, floorColor: e.target.value },
                          }))
                        }
                        className="h-7 w-full cursor-pointer rounded border border-[var(--border-subtle)] bg-transparent"
                      />
                    </label>
                  </div>

                  <div className="space-y-1.5 border-t border-[var(--border-subtle)] pt-2">
                    <label className="flex items-center justify-between">
                      <span className="text-[11px] text-[var(--text-secondary)]">Floor Grid</span>
                      <input
                        type="checkbox"
                        checked={sceneData.environment.showGrid}
                        onChange={(e) =>
                          commitSceneUpdate((prev) => ({
                            ...prev,
                            environment: { ...prev.environment, showGrid: e.target.checked },
                          }))
                        }
                      />
                    </label>
                    <label className="flex items-center justify-between">
                      <span className="text-[11px] text-[var(--text-secondary)]">
                        Indoor Corner Walls
                      </span>
                      <input
                        type="checkbox"
                        checked={sceneData.environment.showRoomBackdrop}
                        onChange={(e) =>
                          commitSceneUpdate((prev) => ({
                            ...prev,
                            environment: {
                              ...prev.environment,
                              showRoomBackdrop: e.target.checked,
                            },
                          }))
                        }
                      />
                    </label>
                  </div>

                  <p className="border-t border-[var(--border-subtle)] pt-2 text-[11px] text-[var(--text-muted)]">
                    Tap any character or prop on the stage to change outfits, dress colors, poses,
                    or move/rotate them with the 3D gizmo.
                  </p>
                </div>
              )}
            </aside>
          </>
        )}
      </div>
    </div>
  );
}

// --- Sub-Inspectors ---

function CharacterInspector({
  character,
  showJointSliders,
  onToggleJoints,
  onUpdate,
  onDuplicate,
  onDelete,
}: {
  character: Character3DObject;
  showJointSliders: boolean;
  onToggleJoints: () => void;
  onUpdate: (patch: Partial<Character3DObject>) => void;
  onDuplicate: () => void;
  onDelete: () => void;
}) {
  const updateColor = (key: keyof Character3DObject['colors'], val: string) => {
    onUpdate({ colors: { ...character.colors, [key]: val } });
  };
  const updateJoint = (key: keyof CharacterJointAngles, val: number) => {
    onUpdate({ joints: { ...character.joints, [key]: val } });
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <span className="font-semibold text-[var(--text-primary)]">Character Wardrobe &amp; Pose</span>
        <span className="rounded bg-[var(--accent-soft)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--accent-primary)]">
          {character.bodyType === 'woman' ? 'Woman' : 'Man'}
        </span>
      </div>

      <input
        aria-label="Character name"
        value={character.name}
        onChange={(e) => onUpdate({ name: e.target.value })}
        className="w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-app)] px-2 py-1 text-xs"
      />

      {/* Body Type & Hair */}
      <div className="grid grid-cols-2 gap-1.5">
        <label className="space-y-0.5">
          <span className="text-[10px] text-[var(--text-muted)]">Figure</span>
          <select
            aria-label="Character figure"
            value={character.bodyType}
            onChange={(e) => onUpdate({ bodyType: e.target.value as CharacterBodyType })}
            className="w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-app)] px-1.5 py-1 text-[11px]"
          >
            <option value="man">Man</option>
            <option value="woman">Woman</option>
          </select>
        </label>
        <label className="space-y-0.5">
          <span className="text-[10px] text-[var(--text-muted)]">Hair</span>
          <select
            aria-label="Character hair style"
            value={character.hairStyle}
            onChange={(e) => onUpdate({ hairStyle: e.target.value as CharacterHairStyle })}
            className="w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-app)] px-1.5 py-1 text-[11px]"
          >
            <option value="short">Short</option>
            <option value="long">Long</option>
            <option value="bun">Bun</option>
            <option value="bald">Bald</option>
          </select>
        </label>
      </div>

      {/* Outfit Selector */}
      <div className="space-y-1">
        <span className="text-[11px] text-[var(--text-muted)]">Outfit</span>
        <div className="grid grid-cols-4 gap-1">
          {(
            [
              { id: 'casual', label: 'Casual' },
              { id: 'dress', label: 'Dress' },
              { id: 'jacket', label: 'Jacket' },
              { id: 'suit', label: 'Suit' },
            ] as const
          ).map((o) => (
            <button
              key={o.id}
              type="button"
              onClick={() => onUpdate({ outfit: o.id as CharacterOutfit })}
              className={`rounded border py-1 text-[10px] font-medium ${
                character.outfit === o.id
                  ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--accent-primary)]'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-app)] text-[var(--text-secondary)]'
              }`}
            >
              {o.label}
            </button>
          ))}
        </div>
      </div>

      {/* Live Outfit & Skin Color Pickers */}
      <div className="space-y-1.5 border-t border-[var(--border-subtle)] pt-2">
        <span className="text-[11px] text-[var(--text-muted)]">Colors (Live Recolor)</span>
        <div className="grid grid-cols-2 gap-2">
          {character.outfit === 'dress' ? (
            <label className="space-y-0.5">
              <span className="text-[10px] text-[var(--text-muted)]">Dress Color</span>
              <input
                type="color"
                aria-label="Dress color"
                value={character.colors.dress}
                onChange={(e) => updateColor('dress', e.target.value)}
                className="h-7 w-full cursor-pointer rounded border border-[var(--border-subtle)] bg-transparent"
              />
            </label>
          ) : (
            <>
              <label className="space-y-0.5">
                <span className="text-[10px] text-[var(--text-muted)]">Shirt / Top</span>
                <input
                  type="color"
                  aria-label="Top color"
                  value={character.colors.top}
                  onChange={(e) => updateColor('top', e.target.value)}
                  className="h-7 w-full cursor-pointer rounded border border-[var(--border-subtle)] bg-transparent"
                />
              </label>
              <label className="space-y-0.5">
                <span className="text-[10px] text-[var(--text-muted)]">Pants</span>
                <input
                  type="color"
                  aria-label="Pants color"
                  value={character.colors.bottom}
                  onChange={(e) => updateColor('bottom', e.target.value)}
                  className="h-7 w-full cursor-pointer rounded border border-[var(--border-subtle)] bg-transparent"
                />
              </label>
            </>
          )}

          {(character.outfit === 'jacket' || character.outfit === 'suit') && (
            <label className="space-y-0.5">
              <span className="text-[10px] text-[var(--text-muted)]">Jacket / Coat</span>
              <input
                type="color"
                aria-label="Jacket color"
                value={character.colors.jacket}
                onChange={(e) => updateColor('jacket', e.target.value)}
                className="h-7 w-full cursor-pointer rounded border border-[var(--border-subtle)] bg-transparent"
              />
            </label>
          )}

          <label className="space-y-0.5">
            <span className="text-[10px] text-[var(--text-muted)]">Skin Tone</span>
            <input
              type="color"
              aria-label="Skin tone"
              value={character.colors.skin}
              onChange={(e) => updateColor('skin', e.target.value)}
              className="h-7 w-full cursor-pointer rounded border border-[var(--border-subtle)] bg-transparent"
            />
          </label>
          <label className="space-y-0.5">
            <span className="text-[10px] text-[var(--text-muted)]">Hair</span>
            <input
              type="color"
              aria-label="Hair color"
              value={character.colors.hair}
              onChange={(e) => updateColor('hair', e.target.value)}
              className="h-7 w-full cursor-pointer rounded border border-[var(--border-subtle)] bg-transparent"
            />
          </label>
          <label className="space-y-0.5">
            <span className="text-[10px] text-[var(--text-muted)]">Shoes</span>
            <input
              type="color"
              aria-label="Shoes color"
              value={character.colors.shoes}
              onChange={(e) => updateColor('shoes', e.target.value)}
              className="h-7 w-full cursor-pointer rounded border border-[var(--border-subtle)] bg-transparent"
            />
          </label>
        </div>

        {/* One-tap quick costume swatches */}
        <div className="flex flex-wrap items-center gap-1 pt-1">
          {QUICK_FASHION_SWATCHES.map((swatch) => (
            <button
              key={swatch}
              type="button"
              aria-label={`Apply color ${swatch}`}
              onClick={() =>
                updateColor(
                  character.outfit === 'dress'
                    ? 'dress'
                    : character.outfit === 'jacket' || character.outfit === 'suit'
                      ? 'jacket'
                      : 'top',
                  swatch,
                )
              }
              className="h-5 w-5 rounded-full border border-white/25"
              style={{ backgroundColor: swatch }}
            />
          ))}
        </div>
      </div>

      {/* 7 One-Tap Pose Presets */}
      <div className="space-y-1.5 border-t border-[var(--border-subtle)] pt-2">
        <span className="text-[11px] text-[var(--text-muted)]">Pose Presets</span>
        <div className="grid grid-cols-4 gap-1">
          {(Object.keys(CHARACTER_POSE_PRESETS) as CharacterPosePreset[]).map((pose) => (
            <button
              key={pose}
              type="button"
              onClick={() =>
                onUpdate({
                  posePreset: pose,
                  joints: { ...CHARACTER_POSE_PRESETS[pose] },
                })
              }
              className={`rounded border py-1 text-[10px] font-medium capitalize ${
                character.posePreset === pose
                  ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--accent-primary)]'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-app)] text-[var(--text-secondary)]'
              }`}
            >
              {pose}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={onToggleJoints}
          className="inline-flex w-full items-center justify-center gap-1 rounded border border-[var(--border-subtle)] py-1 text-[11px] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)]"
        >
          <Sliders className="h-3 w-3" />
          {showJointSliders ? 'Hide Joint Sliders' : 'Fine-Tune Joints'}
        </button>

        {showJointSliders && (
          <div className="space-y-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)]/70 p-2">
            {(
              [
                { k: 'headYaw', label: 'Head Turn', min: -75, max: 75 },
                { k: 'headPitch', label: 'Head Tilt', min: -40, max: 40 },
                { k: 'torsoBend', label: 'Torso Lean', min: -30, max: 50 },
                { k: 'leftArmPitch', label: 'Left Arm', min: -140, max: 70 },
                { k: 'leftForearm', label: 'Left Elbow', min: -120, max: 0 },
                { k: 'rightArmPitch', label: 'Right Arm', min: -140, max: 70 },
                { k: 'rightForearm', label: 'Right Elbow', min: -120, max: 0 },
                { k: 'leftLegPitch', label: 'Left Leg', min: -100, max: 60 },
                { k: 'leftKnee', label: 'Left Knee', min: 0, max: 120 },
                { k: 'rightLegPitch', label: 'Right Leg', min: -100, max: 60 },
                { k: 'rightKnee', label: 'Right Knee', min: 0, max: 120 },
              ] as const
            ).map((j) => (
              <label key={j.k} className="block">
                <span className="flex justify-between text-[10px] text-[var(--text-muted)]">
                  <span>{j.label}</span>
                  <span>{Math.round(character.joints[j.k])}°</span>
                </span>
                <input
                  type="range"
                  min={j.min}
                  max={j.max}
                  value={character.joints[j.k]}
                  onChange={(e) => updateJoint(j.k, Number(e.target.value))}
                  className="h-1.5 w-full"
                />
              </label>
            ))}
          </div>
        )}
      </div>

      {/* Duplicate / Delete */}
      <div className="flex gap-1.5 border-t border-[var(--border-subtle)] pt-2">
        <button
          type="button"
          onClick={onDuplicate}
          className="flex flex-1 items-center justify-center gap-1 rounded border border-[var(--border-subtle)] py-1.5 hover:bg-[var(--bg-surface-hover)]"
        >
          <Copy className="h-3.5 w-3.5" /> Duplicate
        </button>
        <button
          type="button"
          onClick={onDelete}
          className="flex flex-1 items-center justify-center gap-1 rounded border border-red-500/30 py-1.5 text-red-400 hover:bg-red-500/15"
        >
          <Trash2 className="h-3.5 w-3.5" /> Delete
        </button>
      </div>
    </div>
  );
}

function PropInspector({
  prop,
  onUpdate,
  onDuplicate,
  onDelete,
}: {
  prop: Prop3DObject;
  onUpdate: (patch: Partial<Prop3DObject>) => void;
  onDuplicate: () => void;
  onDelete: () => void;
}) {
  return (
    <div className="space-y-3">
      <div className="font-semibold text-[var(--text-primary)]">Film Prop Settings</div>
      <input
        aria-label="Prop name"
        value={prop.name}
        onChange={(e) => onUpdate({ name: e.target.value })}
        className="w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-app)] px-2 py-1 text-xs"
      />
      <div className="grid grid-cols-2 gap-2">
        <label className="space-y-0.5">
          <span className="text-[10px] text-[var(--text-muted)]">Primary Color</span>
          <input
            type="color"
            value={prop.primaryColor}
            onChange={(e) => onUpdate({ primaryColor: e.target.value })}
            className="h-7 w-full cursor-pointer rounded border border-[var(--border-subtle)] bg-transparent"
          />
        </label>
        <label className="space-y-0.5">
          <span className="text-[10px] text-[var(--text-muted)]">Accent Color</span>
          <input
            type="color"
            value={prop.secondaryColor}
            onChange={(e) => onUpdate({ secondaryColor: e.target.value })}
            className="h-7 w-full cursor-pointer rounded border border-[var(--border-subtle)] bg-transparent"
          />
        </label>
      </div>
      <div className="flex flex-wrap items-center gap-1">
        {QUICK_FASHION_SWATCHES.map((swatch) => (
          <button
            key={swatch}
            type="button"
            onClick={() => onUpdate({ primaryColor: swatch })}
            className="h-5 w-5 rounded-full border border-white/25"
            style={{ backgroundColor: swatch }}
          />
        ))}
      </div>
      <div className="flex gap-1.5 border-t border-[var(--border-subtle)] pt-2">
        <button
          type="button"
          onClick={onDuplicate}
          className="flex flex-1 items-center justify-center gap-1 rounded border border-[var(--border-subtle)] py-1.5 hover:bg-[var(--bg-surface-hover)]"
        >
          <Copy className="h-3.5 w-3.5" /> Duplicate
        </button>
        <button
          type="button"
          onClick={onDelete}
          className="flex flex-1 items-center justify-center gap-1 rounded border border-red-500/30 py-1.5 text-red-400 hover:bg-red-500/15"
        >
          <Trash2 className="h-3.5 w-3.5" /> Delete
        </button>
      </div>
    </div>
  );
}
