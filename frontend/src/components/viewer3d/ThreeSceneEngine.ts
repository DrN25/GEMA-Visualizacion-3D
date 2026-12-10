import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { Scene3DPayload, SceneTopography } from '../../types/geomechanics';

export type CameraPreset = 'top' | 'north' | 'east' | 'iso' | 'center';
export type LabelMode = 'auto' | 'active' | 'off';
export type LegendFilter = { type: 'litho' | 'test'; idx: number; code: string } | null;

export interface ViewerDomRefs {
  stage: HTMLElement;
  host: HTMLElement;
  labels: HTMLElement;
  tooltip: HTMLElement | null;
  status: HTMLElement | null;
  compass: HTMLElement | null;
  scaleFill: HTMLElement | null;
  scaleLabel: HTMLElement | null;
}

export interface ViewerCallbacks {
  onSelectHole: (holeId: string) => void;
  onSelectRing: (holeId: string, testCode: string, assayKey: string) => void;
  onPresetChange: (preset: CameraPreset) => void;
}

export interface TopoAppearance {
  meshColor: number;
  meshOpacity: number;
  lineColor: number;
  lineOpacity: number;
}

export function getTopographyThemePalette(dark: boolean): TopoAppearance {
  return dark
    ? {
        meshColor: 0xd9b89a,
        meshOpacity: 0.36,
        lineColor: 0xa67c52,
        lineOpacity: 0.28,
      }
    : {
        meshColor: 0xffffff,
        meshOpacity: 0.44,
        lineColor: 0x7c532e,
        lineOpacity: 0.25,
      };
}

/** Calcula colores cálidos tipo tierra/acuarela según cota Y para que el relieve sea legible sin tapar los sondajes. */
export function buildTopographyElevationColors(positions: number[]): Float32Array {
  const vertexCount = Math.floor(positions.length / 3);
  const colors = new Float32Array(vertexCount * 3);
  if (vertexCount === 0) return colors;

  let minY = Infinity;
  let maxY = -Infinity;
  for (let i = 1; i < positions.length; i += 3) {
    const y = positions[i];
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  const rangeY = maxY - minY;

  const lowColor = new THREE.Color(0x8c6239);
  const midColor = new THREE.Color(0xb08456);
  const highColor = new THREE.Color(0xd4ae84);
  const work = new THREE.Color();

  for (let v = 0; v < vertexCount; v++) {
    const y = positions[v * 3 + 1];
    const t = rangeY > 1e-4 ? clamp((y - minY) / rangeY, 0, 1) : 0.5;
    if (t <= 0.55) {
      work.lerpColors(lowColor, midColor, t / 0.55);
    } else {
      work.lerpColors(midColor, highColor, (t - 0.55) / 0.45);
    }
    colors[v * 3] = work.r;
    colors[v * 3 + 1] = work.g;
    colors[v * 3 + 2] = work.b;
  }
  return colors;
}

const UP = new THREE.Vector3(0, 1, 0);

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function disposeObject3D(root: THREE.Object3D | null) {
  if (!root) return;
  root.traverse((obj) => {
    const anyObj = obj as unknown as {
      geometry?: THREE.BufferGeometry;
      material?: THREE.Material | THREE.Material[];
    };
    if (anyObj.geometry && typeof anyObj.geometry.dispose === 'function') {
      anyObj.geometry.dispose();
    }
    if (anyObj.material) {
      const mats = Array.isArray(anyObj.material) ? anyObj.material : [anyObj.material];
      for (const m of mats) {
        if (m && typeof m.dispose === 'function') m.dispose();
      }
    }
  });
}

interface LabelNode {
  idx: number;
  id: string;
  collar: [number, number, number];
  eoh: number;
  el: HTMLButtonElement;
}

interface CameraAnimation {
  startTs: number;
  duration: number;
  fromTarget: THREE.Vector3;
  toTarget: THREE.Vector3;
  fromPos: THREE.Vector3;
  toPos: THREE.Vector3;
}

export class ThreeSceneEngine {
  private refs: ViewerDomRefs;
  private callbacks: ViewerCallbacks;

  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private renderer: THREE.WebGLRenderer;
  private controls: OrbitControls;
  private worldGroup: THREE.Group;
  private ambientLight: THREE.AmbientLight;
  private hemiLight: THREE.HemisphereLight;
  private keyLight: THREE.DirectionalLight;
  private fillLight: THREE.DirectionalLight;

  private tubesMesh: THREE.InstancedMesh | null = null;
  private ringsMesh: THREE.InstancedMesh | null = null;
  private collarsMesh: THREE.InstancedMesh | null = null;
  private topoGroup: THREE.Group | null = null;
  private topoMeshMat: THREE.MeshLambertMaterial | null = null;
  private topoLineMat: THREE.LineBasicMaterial | null = null;
  private highlightGroup: THREE.Group | null = null;
  private selectedRingGroup: THREE.Group | null = null;
  private measureGroup: THREE.Group | null = null;
  private gridHelper: THREE.GridHelper | null = null;

  private data: Scene3DPayload | null = null;
  private holeIndexById: Record<string, number> = {};
  private tubesByHole: Record<number, number[]> = {};
  private ringIndexByKey: Record<string, number> = {};
  private labelNodes: LabelNode[] = [];

  private selectedHole = '';
  private selectedAssay: { hole_id: string; assay_key: string; test_code: string } | null = null;
  private hoveredHole = '';
  private darkMode = false;

  private radiusScale = 1.0;
  private ringHeightScale = 0.7;
  private exagY = 1.0;
  private showRings = true;
  private showTopo = true;
  private labelMode: LabelMode = 'auto';
  private isolateActive = false;
  private measureMode = false;
  private isFullscreen = false;
  private legendFilter: LegendFilter = null;
  private measurePoints: THREE.Vector3[] = [];

  private pointerDownPos: { x: number; y: number } | null = null;
  private pointerMoved = false;
  private lastHoverTs = 0;
  private lastLabelTs = 0;
  private lastEmittedHole = '';
  private lastEmittedTs = 0;

  private needsLabelUpdate = true;
  private needsRender = true;
  private transformPending = false;
  private isVisible = true;
  private disposed = false;

  private animId: number | null = null;
  private camAnim: CameraAnimation | null = null;
  private resizeObs: ResizeObserver;

  // Reusable scratch objects (zero GC overhead in render/transform loops)
  private readonly _pos = new THREE.Vector3();
  private readonly _end = new THREE.Vector3();
  private readonly _dir = new THREE.Vector3();
  private readonly _mid = new THREE.Vector3();
  private readonly _quat = new THREE.Quaternion();
  private readonly _idQuat = new THREE.Quaternion();
  private readonly _scl = new THREE.Vector3();
  private readonly _mat = new THREE.Matrix4();
  private readonly _cTmp = new THREE.Color();
  private readonly _dimColor = new THREE.Color(0xe2e8f0);
  private readonly _projVec = new THREE.Vector3();
  private readonly _camDir = new THREE.Vector3();
  private readonly _mouse = new THREE.Vector2();
  private readonly _raycaster = new THREE.Raycaster();
  private readonly _sceneBox = new THREE.Box3();
  private readonly _boxMin = new THREE.Vector3();
  private readonly _boxMax = new THREE.Vector3();
  private readonly _horizPlane = new THREE.Plane(UP, 0);
  private readonly _viewPlane = new THREE.Plane();
  private readonly _zoomPt = new THREE.Vector3();
  private readonly _tmpPt = new THREE.Vector3();

  private boundWheel: (ev: WheelEvent) => void;
  private boundPointerDown: (ev: PointerEvent) => void;
  private boundPointerMove: (ev: PointerEvent) => void;
  private boundPointerLeave: () => void;
  private boundPointerUp: (ev: PointerEvent) => void;
  private boundDblClick: (ev: MouseEvent) => void;

  constructor(refs: ViewerDomRefs, darkMode: boolean, callbacks: ViewerCallbacks) {
    this.refs = refs;
    this.darkMode = darkMode;
    this.callbacks = callbacks;
    this._dimColor.setHex(darkMode ? 0x1e293b : 0xe2e8f0);

    const w = Math.max(refs.host.clientWidth || 640, 200);
    const h = Math.max(refs.host.clientHeight || 500, 200);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(45, w / h, 0.5, 100000);
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    // Preserve exact official lithology colors across Three.js r155+ color pipeline
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    this.renderer.setSize(w, h);
    this.refs.host.innerHTML = '';
    this.refs.host.appendChild(this.renderer.domElement);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.095;
    this.controls.enableZoom = false; // Custom zoom towards cursor
    this.controls.maxPolarAngle = Math.PI * 0.985;
    this.controls.minPolarAngle = 0.015;
    this.controls.screenSpacePanning = true;
    this.controls.addEventListener('change', () => {
      this.needsLabelUpdate = true;
      this.needsRender = true;
    });

    // Calibrated lighting: bright vivid colors in light mode, comfortable glare-free levels in dark mode
    this.ambientLight = new THREE.AmbientLight(0xffffff, 1.25);
    this.scene.add(this.ambientLight);

    this.hemiLight = new THREE.HemisphereLight(0xffffff, 0xe2e8f0, 1.45);
    this.hemiLight.position.set(0, 1, 0);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight(0xffffff, 1.15);
    this.keyLight.position.set(1.2, 2.0, 1.0);
    this.scene.add(this.keyLight);

    this.fillLight = new THREE.DirectionalLight(0xf1f5f9, 0.65);
    this.fillLight.position.set(-1.4, 0.8, -1.1);
    this.scene.add(this.fillLight);

    this.applyThemeLighting(darkMode);

    this.worldGroup = new THREE.Group();
    this.scene.add(this.worldGroup);

    this.resizeObs = new ResizeObserver(() => {
      if (this.disposed) return;
      const cw = this.refs.host.clientWidth;
      const ch = this.refs.host.clientHeight;
      if (cw < 20 || ch < 20) return;
      this.camera.aspect = cw / ch;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(cw, ch);
      this.needsLabelUpdate = true;
      this.needsRender = true;
    });
    this.resizeObs.observe(this.refs.host);

    const dom = this.renderer.domElement;
    this.boundWheel = (ev) => this.handleCursorWheelZoom(ev);
    this.boundPointerDown = (ev) => {
      this.camAnim = null;
      this.pointerDownPos = { x: ev.clientX, y: ev.clientY };
      this.pointerMoved = false;
    };
    this.boundPointerMove = (ev) => this.handlePointerMove(ev);
    this.boundPointerLeave = () => this.hideTooltip();
    this.boundPointerUp = (ev) => this.handlePointerUp(ev);
    this.boundDblClick = (ev) => {
      const hit = this.raycastTargets(ev.clientX, ev.clientY);
      if (!hit) this.setCameraPreset('iso', true);
    };

    dom.addEventListener('wheel', this.boundWheel, { passive: false });
    dom.addEventListener('pointerdown', this.boundPointerDown);
    dom.addEventListener('pointermove', this.boundPointerMove);
    dom.addEventListener('pointerleave', this.boundPointerLeave);
    dom.addEventListener('pointerup', this.boundPointerUp);
    dom.addEventListener('dblclick', this.boundDblClick);

    this.startLoop();
  }

  private applyThemeLighting(dark: boolean) {
    this._dimColor.setHex(dark ? 0x1e293b : 0xe2e8f0);
    this.scene.background = new THREE.Color(dark ? 0x060a14 : 0xf4f7fa);
    this.ambientLight.intensity = dark ? 0.88 : 1.25;
    this.hemiLight.intensity = dark ? 0.98 : 1.45;
    this.keyLight.intensity = dark ? 0.82 : 1.15;
    this.fillLight.intensity = dark ? 0.42 : 0.65;
  }

  private applyTopoTheme() {
    const palette = getTopographyThemePalette(this.darkMode);
    if (this.topoMeshMat) {
      this.topoMeshMat.color.setHex(palette.meshColor);
      this.topoMeshMat.opacity = palette.meshOpacity;
      this.topoMeshMat.needsUpdate = true;
    }
    if (this.topoLineMat) {
      this.topoLineMat.color.setHex(palette.lineColor);
      this.topoLineMat.opacity = palette.lineOpacity;
      this.topoLineMat.needsUpdate = true;
    }
  }

  public setTheme(dark: boolean) {
    this.darkMode = dark;
    this.applyThemeLighting(dark);
    this.applyTopoTheme();
    if (this.data) {
      this.rebuildGrid();
      this.applyInstanceColors();
    }
    this.needsRender = true;
  }

  public setData(data: Scene3DPayload | null, selectedHole: string) {
    if (!data) return;
    this.selectedHole = selectedHole || data.selected_hole || '';
    this.selectedAssay = null;
    this.legendFilter = null;
    this.buildSceneMeshes(data);
  }

  public selectHole(holeId: string, opts: { focus?: boolean } = {}) {
    const nextHole = (holeId || '').trim();
    if (!nextHole) return;
    const recentlyEmitted =
      this.lastEmittedHole === nextHole && performance.now() - this.lastEmittedTs < 900;
    const changedHole = this.selectedHole !== nextHole;
    if (changedHole) {
      this.selectedAssay = null;
    }
    this.selectedHole = nextHole;

    if (this.data) {
      // Fast path when not isolating/filtering: only update collars + highlight + halo (avoids rewriting 13k matrices!)
      if (!this.isolateActive && !this.legendFilter) {
        this.updateCollarsOnly();
        this.rebuildHighlight();
        this.rebuildSelectedRingMarker();
      } else {
        this.applyRadiusTransforms();
      }
      this.emitStatusSummary();
    }
    this.needsLabelUpdate = true;
    this.needsRender = true;
    if (opts.focus !== false && !recentlyEmitted && !this.selectedAssay && this.canRenderVisible()) {
      this.focusHole(nextHole, true);
    }
  }

  public selectAssay(holeId: string, assayKey: string | null, testCode: string) {
    const h = (holeId || this.selectedHole || '').trim();
    if (!h) return;
    if (!assayKey) {
      this.selectedAssay = null;
      this.rebuildSelectedRingMarker();
      this.needsRender = true;
      return;
    }
    const cur = this.selectedAssay;
    if (
      cur &&
      cur.hole_id === h &&
      cur.assay_key === assayKey &&
      cur.test_code === testCode &&
      this.selectedRingGroup
    ) {
      return;
    }
    this.selectedAssay = { hole_id: h, assay_key: assayKey, test_code: testCode };
    if (this.selectedHole !== h) {
      this.selectedHole = h;
      if (!this.isolateActive && !this.legendFilter) {
        this.updateCollarsOnly();
        this.rebuildHighlight();
        this.rebuildSelectedRingMarker();
      } else {
        this.applyRadiusTransforms();
      }
      this.emitStatusSummary();
      this.needsLabelUpdate = true;
    } else {
      this.rebuildSelectedRingMarker();
    }
    const rIdx = this.findRingIdxForAssay(this.selectedAssay);
    if (rIdx >= 0 && this.canRenderVisible()) {
      this.focusRing(rIdx, true);
    }
  }

  public setRadiusScale(v: number) {
    this.radiusScale = v;
    this.scheduleTransformUpdate();
  }

  public setRingHeightScale(v: number) {
    this.ringHeightScale = v;
    this.scheduleTransformUpdate();
  }

  public setExagY(v: number) {
    this.exagY = v;
    this.worldGroup.scale.y = v;
    this.scheduleTransformUpdate();
    this.needsLabelUpdate = true;
  }

  public setLabelMode(mode: LabelMode) {
    this.labelMode = mode;
    this.needsLabelUpdate = true;
  }

  public setShowRings(show: boolean) {
    this.showRings = show;
    if (this.ringsMesh) this.ringsMesh.visible = show;
    this.needsRender = true;
  }

  public setShowTopo(show: boolean) {
    this.showTopo = show;
    if (this.topoGroup) this.topoGroup.visible = show;
    this.needsRender = true;
  }

  public setIsolate(active: boolean) {
    this.isolateActive = active;
    this.applyRadiusTransforms();
    this.emitStatusSummary();
    this.needsLabelUpdate = true;
  }

  public setMeasureMode(active: boolean) {
    this.measureMode = active;
    if (!active) this.clearMeasurements();
    this.emitStatusSummary();
  }

  public setLegendFilter(filter: LegendFilter) {
    this.legendFilter = filter;
    this.applyRadiusTransforms();
    this.emitStatusSummary();
  }

  public setFullscreen(active: boolean) {
    this.isFullscreen = active;
    this.resize();
  }

  public onHidden() {
    this.isVisible = false;
    this.hideTooltip();
  }

  public onVisible() {
    this.isVisible = true;
    requestAnimationFrame(() => {
      if (!this.disposed) this.resize();
    });
  }

  public resize() {
    if (this.disposed) return;
    const cw = this.refs.host.clientWidth;
    const ch = this.refs.host.clientHeight;
    if (cw < 20 || ch < 20) return;
    this.camera.aspect = cw / ch;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(cw, ch);
    this.needsLabelUpdate = true;
    this.needsRender = true;
  }

  public setCameraPreset(mode: CameraPreset, animate = true) {
    const d = this.data;
    if (!d) return;
    const b = d.bounds;
    const cx = (b[0] + b[1]) * 0.5;
    const cy = (b[2] + b[3]) * 0.5 * this.exagY;
    const cz = (b[4] + b[5]) * 0.5;
    const span = Math.max(d.span || 100, 25);

    this.camera.near = Math.max(0.2, span * 0.0012);
    this.camera.far = Math.max(18000, span * 18);
    this.camera.updateProjectionMatrix();
    this.controls.maxDistance = span * 6.5;

    const fovRad = (this.camera.fov * Math.PI) / 180;
    const dist = ((span * 0.58) / Math.sin(fovRad * 0.5)) * 1.05;
    const dur = animate ? 420 : 0;

    if (mode === 'center' && this.selectedHole) {
      this.focusHole(this.selectedHole, animate);
      return;
    }

    const nextTarget = new THREE.Vector3(cx, cy, cz);
    const nextPos = new THREE.Vector3();
    if (mode === 'top') {
      nextPos.set(cx, cy + dist * 1.25, cz + dist * 0.015);
    } else if (mode === 'north') {
      nextPos.set(cx, cy + dist * 0.14, cz + dist * 1.15);
    } else if (mode === 'east') {
      nextPos.set(cx - dist * 1.15, cy + dist * 0.14, cz);
    } else {
      nextPos.set(cx - dist * 0.62, cy + dist * 0.54, cz + dist * 0.72);
    }
    this.animateCameraTo(nextTarget, nextPos, dur);
    this.callbacks.onPresetChange(mode);
  }

  public focusHole(holeId: string, animate = true) {
    const hb = this.computeHoleBounds(holeId);
    if (!hb) return;
    const span = Math.max(this.data?.span || 500, 100);
    const hd = clamp(hb.radius * 2.55, 90, Math.max(span * 0.35, 320));

    const viewDir = new THREE.Vector3().subVectors(this.camera.position, this.controls.target);
    const horizLen = Math.hypot(viewDir.x, viewDir.z);
    let dir: THREE.Vector3;
    if (horizLen > 1e-3 && viewDir.lengthSq() > 1e-3) {
      viewDir.normalize();
      if (Math.abs(viewDir.y) > 0.92) {
        dir = new THREE.Vector3(-0.55, 0.42, 0.72).normalize();
      } else {
        dir = new THREE.Vector3(viewDir.x, clamp(viewDir.y, 0.22, 0.62), viewDir.z).normalize();
      }
    } else {
      dir = new THREE.Vector3(-0.55, 0.42, 0.72).normalize();
    }

    const nextPos = hb.center.clone().addScaledVector(dir, hd);
    this.animateCameraTo(hb.center, nextPos, animate ? 440 : 0);
    this.callbacks.onPresetChange('center');
  }

  public dispose() {
    this.disposed = true;
    this.isVisible = false;
    this.camAnim = null;
    if (this.animId !== null) cancelAnimationFrame(this.animId);
    this.resizeObs.disconnect();

    const dom = this.renderer.domElement;
    dom.removeEventListener('wheel', this.boundWheel);
    dom.removeEventListener('pointerdown', this.boundPointerDown);
    dom.removeEventListener('pointermove', this.boundPointerMove);
    dom.removeEventListener('pointerleave', this.boundPointerLeave);
    dom.removeEventListener('pointerup', this.boundPointerUp);
    dom.removeEventListener('dblclick', this.boundDblClick);

    this.controls.dispose();
    disposeObject3D(this.scene);
    this.renderer.dispose();
    if (dom.parentNode) dom.parentNode.removeChild(dom);
    this.refs.labels.innerHTML = '';
  }

  private canRenderVisible(): boolean {
    if (this.disposed || !this.isVisible) return false;
    return this.refs.host.clientWidth >= 20 && this.refs.host.clientHeight >= 20;
  }

  private getSelectedHoleIdx(): number {
    if (!this.selectedHole) return -1;
    const idx = this.holeIndexById[this.selectedHole];
    return typeof idx === 'number' ? idx : -1;
  }

  private rebuildGrid() {
    if (this.gridHelper) {
      disposeObject3D(this.gridHelper);
      this.worldGroup.remove(this.gridHelper);
      this.gridHelper = null;
    }
    const d = this.data;
    if (!d) return;
    const b = d.bounds || [-50, 50, -50, 50, -50, 50];
    const span = Math.max(d.span || 100, 20);
    const minY = b[2];
    const gridSize = Math.ceil((span * 1.15) / 100) * 100;
    const grid = new THREE.GridHelper(
      gridSize,
      14,
      this.darkMode ? 0x26436e : 0xcbd5e1,
      this.darkMode ? 0x162235 : 0xd8e2ec,
    );
    grid.position.set((b[0] + b[1]) * 0.5, minY - Math.max(span * 0.02, 5), (b[4] + b[5]) * 0.5);
    this.gridHelper = grid;
    this.worldGroup.add(grid);
  }

  private buildSceneMeshes(data: Scene3DPayload) {
    const clearRef = (obj: THREE.Object3D | null) => {
      if (obj) {
        disposeObject3D(obj);
        this.worldGroup.remove(obj);
      }
    };
    clearRef(this.tubesMesh);
    clearRef(this.ringsMesh);
    clearRef(this.collarsMesh);
    clearRef(this.topoGroup);
    clearRef(this.highlightGroup);
    clearRef(this.selectedRingGroup);
    clearRef(this.gridHelper);
    this.tubesMesh = null;
    this.ringsMesh = null;
    this.collarsMesh = null;
    this.topoGroup = null;
    this.topoMeshMat = null;
    this.topoLineMat = null;
    this.highlightGroup = null;
    this.selectedRingGroup = null;
    this.gridHelper = null;
    this.clearMeasurements();

    this.data = data;
    this.holeIndexById = {};
    (data.holes || []).forEach((h, idx) => {
      this.holeIndexById[h.id] = idx;
    });

    this.tubesByHole = {};
    (data.tubes || []).forEach((t, i) => {
      const hid = t[6];
      if (!this.tubesByHole[hid]) this.tubesByHole[hid] = [];
      this.tubesByHole[hid].push(i);
    });

    this.ringIndexByKey = {};
    (data.rings || []).forEach((r, j) => {
      const hObj = data.holes?.[r[6]];
      const tObj = data.test_palette?.[r[7]];
      const hUp = hObj ? String(hObj.id).trim().toUpperCase() : '';
      const aUp = r[10] ? String(r[10]).trim().toUpperCase() : '';
      const tUp = tObj ? String(tObj.code).trim().toUpperCase() : '';
      if (hUp && aUp) {
        this.ringIndexByKey[`${hUp}||${aUp}||${tUp}`] = j;
        if (this.ringIndexByKey[`${hUp}||${aUp}`] === undefined) {
          this.ringIndexByKey[`${hUp}||${aUp}`] = j;
        }
      }
    });

    if (!this.selectedHole && data.selected_hole) {
      this.selectedHole = data.selected_hole;
    }

    this.rebuildGrid();

    // MeshLambertMaterial preserves clean official lithology colors while reducing fragment shader cost vs PBR
    if (data.tubes && data.tubes.length > 0) {
      const tubeGeo = new THREE.CylinderGeometry(1, 1, 1, 8, 1);
      const tubeMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
      this.tubesMesh = new THREE.InstancedMesh(tubeGeo, tubeMat, data.tubes.length);
      this.tubesMesh.frustumCulled = false;
      this.worldGroup.add(this.tubesMesh);
    }

    if (data.rings && data.rings.length > 0) {
      const ringGeo = new THREE.CylinderGeometry(1, 1, 1, 12, 1);
      const ringMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
      this.ringsMesh = new THREE.InstancedMesh(ringGeo, ringMat, data.rings.length);
      this.ringsMesh.frustumCulled = false;
      this.ringsMesh.visible = this.showRings;
      this.worldGroup.add(this.ringsMesh);
    }

    if (data.holes && data.holes.length > 0) {
      const colGeo = new THREE.CylinderGeometry(1, 1, 1, 8, 1);
      const colMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
      this.collarsMesh = new THREE.InstancedMesh(colGeo, colMat, data.holes.length);
      this.collarsMesh.frustumCulled = false;
      this.worldGroup.add(this.collarsMesh);
    }

    this.buildTopography(data.topography);
    this.applyRadiusTransforms();
    this.rebuildLabelsDOM();
    this.emitStatusSummary();
    this.setCameraPreset('iso', false);
    this.needsRender = true;
  }

  private buildTopography(topo: SceneTopography | null) {
    if (!topo || !topo.overlap || !topo.nx || !topo.ny || !topo.xs || !topo.zs || !topo.ys) return;
    const { nx, ny, xs, zs, ys } = topo;
    const positions: number[] = [];
    const gridIdx = new Int32Array(nx * ny).fill(-1);

    for (let r = 0; r < ny; r++) {
      for (let c = 0; c < nx; c++) {
        const idx = r * nx + c;
        const yv = ys[idx];
        if (yv === null || yv === undefined || !Number.isFinite(yv)) continue;
        gridIdx[idx] = positions.length / 3;
        positions.push(xs[c], yv, zs[r]);
      }
    }
    if (positions.length < 9) return;

    const triIndices: number[] = [];
    const linePositions: number[] = [];
    for (let r2 = 0; r2 < ny - 1; r2++) {
      for (let c2 = 0; c2 < nx - 1; c2++) {
        const i00 = gridIdx[r2 * nx + c2];
        const i10 = gridIdx[r2 * nx + (c2 + 1)];
        const i01 = gridIdx[(r2 + 1) * nx + c2];
        const i11 = gridIdx[(r2 + 1) * nx + (c2 + 1)];
        if (i00 >= 0 && i10 >= 0 && i01 >= 0 && i11 >= 0) {
          triIndices.push(i00, i10, i01, i10, i11, i01);
        }
      }
    }

    const stride = 2;
    for (let rg = 0; rg < ny; rg += stride) {
      for (let cg = 0; cg < nx - 1; cg++) {
        const a = gridIdx[rg * nx + cg];
        const b = gridIdx[rg * nx + cg + 1];
        if (a >= 0 && b >= 0) {
          linePositions.push(positions[a * 3], positions[a * 3 + 1], positions[a * 3 + 2]);
          linePositions.push(positions[b * 3], positions[b * 3 + 1], positions[b * 3 + 2]);
        }
      }
    }
    for (let cg2 = 0; cg2 < nx; cg2 += stride) {
      for (let rg2 = 0; rg2 < ny - 1; rg2++) {
        const a2 = gridIdx[rg2 * nx + cg2];
        const b2 = gridIdx[(rg2 + 1) * nx + cg2];
        if (a2 >= 0 && b2 >= 0) {
          linePositions.push(positions[a2 * 3], positions[a2 * 3 + 1], positions[a2 * 3 + 2]);
          linePositions.push(positions[b2 * 3], positions[b2 * 3 + 1], positions[b2 * 3 + 2]);
        }
      }
    }

    const topoGrp = new THREE.Group();
    const palette = getTopographyThemePalette(this.darkMode);
    if (triIndices.length > 0) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geo.setAttribute('color', new THREE.BufferAttribute(buildTopographyElevationColors(positions), 3));
      geo.setIndex(triIndices);
      geo.computeVertexNormals();
      const mat = new THREE.MeshLambertMaterial({
        color: palette.meshColor,
        vertexColors: true,
        transparent: true,
        opacity: palette.meshOpacity,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      this.topoMeshMat = mat;
      const mesh = new THREE.Mesh(geo, mat);
      mesh.renderOrder = 1;
      topoGrp.add(mesh);
    }
    if (linePositions.length > 0) {
      const lineGeo = new THREE.BufferGeometry();
      lineGeo.setAttribute('position', new THREE.Float32BufferAttribute(linePositions, 3));
      const lineMat = new THREE.LineBasicMaterial({
        color: palette.lineColor,
        transparent: true,
        opacity: palette.lineOpacity,
      });
      this.topoLineMat = lineMat;
      const lines = new THREE.LineSegments(lineGeo, lineMat);
      lines.renderOrder = 2;
      topoGrp.add(lines);
    }
    topoGrp.visible = this.showTopo;
    this.topoGroup = topoGrp;
    this.worldGroup.add(topoGrp);
  }

  private applyInstanceColors() {
    const d = this.data;
    if (!d) return;
    const selIdx = this.getSelectedHoleIdx();
    const hasIso = this.isolateActive && selIdx >= 0;
    const lf = this.legendFilter;
    const cTmp = this._cTmp;
    const dimBg = this._dimColor;

    if (this.tubesMesh && d.tubes?.length) {
      for (let i = 0; i < d.tubes.length; i++) {
        const t = d.tubes[i];
        const lInfo = d.litho_palette[t[7]] || { bg: '#94A3B8' };
        cTmp.set(lInfo.bg || '#94A3B8');
        const matchIso = !hasIso || t[6] === selIdx;
        const matchLegend = !lf || (lf.type === 'litho' && t[7] === lf.idx);
        if (!matchIso || !matchLegend) {
          cTmp.lerp(dimBg, hasIso ? 0.84 : 0.8);
        }
        this.tubesMesh.setColorAt(i, cTmp);
      }
      if (this.tubesMesh.instanceColor) this.tubesMesh.instanceColor.needsUpdate = true;
    }

    if (this.ringsMesh && d.rings?.length) {
      for (let j = 0; j < d.rings.length; j++) {
        const r = d.rings[j];
        const tInfo = d.test_palette[r[7]] || { color: '#1D4ED8' };
        cTmp.set(tInfo.color || '#1D4ED8');
        const rMatchIso = !hasIso || r[6] === selIdx;
        const rMatchLegend = !lf || (lf.type === 'test' && r[7] === lf.idx);
        if (!rMatchIso || !rMatchLegend) {
          cTmp.lerp(dimBg, 0.84);
        }
        this.ringsMesh.setColorAt(j, cTmp);
      }
      if (this.ringsMesh.instanceColor) this.ringsMesh.instanceColor.needsUpdate = true;
    }

    if (this.collarsMesh && d.holes?.length) {
      for (let k = 0; k < d.holes.length; k++) {
        cTmp.set(d.holes[k].dominant_color || '#94A3B8');
        if (hasIso && k !== selIdx) cTmp.lerp(dimBg, 0.84);
        this.collarsMesh.setColorAt(k, cTmp);
      }
      if (this.collarsMesh.instanceColor) this.collarsMesh.instanceColor.needsUpdate = true;
    }
  }

  private updateCollarsOnly() {
    const d = this.data;
    if (!d || !this.collarsMesh || !d.holes.length) return;
    const baseR = (d.default_radius || 3.8) * this.radiusScale;
    const selIdx = this.getSelectedHoleIdx();
    const hasIso = this.isolateActive && selIdx >= 0;
    const colH = Math.max(0.4, baseR * 0.22) / Math.max(this.exagY, 1.0);

    for (let k = 0; k < d.holes.length; k++) {
      const c = d.holes[k].collar;
      this._pos.set(c[0], c[1], c[2]);
      const cScale = hasIso && k !== selIdx ? 0.45 : k === selIdx ? 1.45 : 1.12;
      this._scl.set(baseR * cScale, colH, baseR * cScale);
      this._mat.compose(this._pos, this._idQuat, this._scl);
      this.collarsMesh.setMatrixAt(k, this._mat);
    }
    this.collarsMesh.instanceMatrix.needsUpdate = true;
  }

  private applyRadiusTransforms() {
    const d = this.data;
    if (!d) return;
    const baseR = (d.default_radius || 3.8) * this.radiusScale;
    const selIdx = this.getSelectedHoleIdx();
    const hasIso = this.isolateActive && selIdx >= 0;
    const lf = this.legendFilter;

    if (this.tubesMesh && d.tubes.length > 0) {
      for (let i = 0; i < d.tubes.length; i++) {
        const t = d.tubes[i];
        this._pos.set(t[0], t[1], t[2]);
        this._end.set(t[3], t[4], t[5]);
        this._dir.subVectors(this._end, this._pos);
        const len = this._dir.length();
        if (len < 1e-4) {
          this._scl.set(0, 0, 0);
          this._mat.compose(this._pos, this._idQuat, this._scl);
        } else {
          this._mid.addVectors(this._pos, this._end).multiplyScalar(0.5);
          this._dir.divideScalar(len);
          this._quat.setFromUnitVectors(UP, this._dir);
          let rMul = 1.0;
          if (hasIso && t[6] !== selIdx) rMul = 0.42;
          else if (hasIso && t[6] === selIdx) rMul = 1.18;
          else if (lf && lf.type === 'litho' && t[7] !== lf.idx) rMul = 0.48;
          this._scl.set(baseR * rMul, len, baseR * rMul);
          this._mat.compose(this._mid, this._quat, this._scl);
        }
        this.tubesMesh.setMatrixAt(i, this._mat);
      }
      this.tubesMesh.instanceMatrix.needsUpdate = true;
    }

    if (this.ringsMesh && d.rings.length > 0) {
      const ringR = baseR * 1.46;
      const exagComp = Math.pow(Math.max(this.exagY, 1.0), 0.55);
      for (let j = 0; j < d.rings.length; j++) {
        const r = d.rings[j];
        const hideRing = (hasIso && r[6] !== selIdx) || (lf && lf.type === 'test' && r[7] !== lf.idx);
        this._pos.set(r[0], r[1], r[2]);
        if (hideRing) {
          this._scl.set(0, 0, 0);
          this._mat.compose(this._pos, this._idQuat, this._scl);
        } else {
          this._dir.set(r[3], r[4], r[5]).normalize();
          if (this._dir.lengthSq() < 1e-6) this._dir.set(0, -1, 0);
          this._quat.setFromUnitVectors(UP, this._dir);
          const iv = Math.max(Math.abs(r[9] - r[8]), 0.25);
          const ringH = (Math.max(0.28, Math.min(iv * 0.48, baseR * 0.24)) * this.ringHeightScale) / exagComp;
          const rr = hasIso && r[6] === selIdx ? ringR * 1.12 : ringR;
          this._scl.set(rr, ringH, rr);
          this._mat.compose(this._pos, this._quat, this._scl);
        }
        this.ringsMesh.setMatrixAt(j, this._mat);
      }
      this.ringsMesh.instanceMatrix.needsUpdate = true;
    }

    this.updateCollarsOnly();
    this.applyInstanceColors();
    this.rebuildHighlight();
    this.rebuildSelectedRingMarker();
    this.needsRender = true;
  }

  private scheduleTransformUpdate() {
    if (this.transformPending) return;
    this.transformPending = true;
    requestAnimationFrame(() => {
      this.transformPending = false;
      if (!this.disposed) this.applyRadiusTransforms();
    });
  }

  private findRingIdxForAssay(sel: { hole_id: string; assay_key: string; test_code: string } | null): number {
    if (!sel || !this.data) return -1;
    const hUp = sel.hole_id.trim().toUpperCase();
    const aUp = sel.assay_key.trim().toUpperCase();
    const tUp = sel.test_code.trim().toUpperCase();
    const full = `${hUp}||${aUp}||${tUp}`;
    if (typeof this.ringIndexByKey[full] === 'number') return this.ringIndexByKey[full];
    const shortKey = `${hUp}||${aUp}`;
    if (typeof this.ringIndexByKey[shortKey] === 'number') return this.ringIndexByKey[shortKey];
    return -1;
  }

  private rebuildSelectedRingMarker() {
    if (this.selectedRingGroup) {
      disposeObject3D(this.selectedRingGroup);
      this.worldGroup.remove(this.selectedRingGroup);
      this.selectedRingGroup = null;
    }
    const d = this.data;
    const rIdx = this.findRingIdxForAssay(this.selectedAssay);
    if (!d || rIdx < 0 || !d.rings[rIdx]) return;

    const r = d.rings[rIdx];
    const baseR = (d.default_radius || 3.8) * this.radiusScale;
    const ringR = baseR * 1.65;
    const grp = new THREE.Group();

    const dir = this._dir.set(r[3], r[4], r[5]).normalize();
    if (dir.lengthSq() < 1e-6) dir.set(0, -1, 0);
    const quat = this._quat.setFromUnitVectors(UP, dir);

    const haloGeo = new THREE.TorusGeometry(ringR, Math.max(baseR * 0.24, 0.35), 10, 24);
    const haloMat = new THREE.MeshBasicMaterial({ color: 0xfacc15 });
    const haloMesh = new THREE.Mesh(haloGeo, haloMat);
    haloMesh.position.set(r[0], r[1], r[2]);
    haloMesh.quaternion.copy(quat);
    haloMesh.rotateX(Math.PI * 0.5);
    grp.add(haloMesh);

    this.selectedRingGroup = grp;
    this.worldGroup.add(grp);
    this.needsRender = true;
  }

  private rebuildHighlight() {
    if (this.highlightGroup) {
      disposeObject3D(this.highlightGroup);
      this.worldGroup.remove(this.highlightGroup);
      this.highlightGroup = null;
    }
    const d = this.data;
    const hIdx = this.getSelectedHoleIdx();
    if (!d || hIdx < 0) return;

    const grp = new THREE.Group();
    const baseR = (d.default_radius || 3.8) * this.radiusScale;
    const idxList = this.tubesByHole[hIdx] || [];

    if (idxList.length > 0) {
      const hlMat = new THREE.MeshBasicMaterial({
        color: 0x006ae6,
        transparent: true,
        opacity: 0.26,
        depthWrite: false,
      });
      const segGeo = new THREE.CylinderGeometry(baseR * 1.36, baseR * 1.36, 1, 8, 1);
      const hlMesh = new THREE.InstancedMesh(segGeo, hlMat, idxList.length);

      for (let k = 0; k < idxList.length; k++) {
        const t = d.tubes[idxList[k]];
        this._pos.set(t[0], t[1], t[2]);
        this._end.set(t[3], t[4], t[5]);
        this._dir.subVectors(this._end, this._pos);
        const len = this._dir.length();
        if (len < 1e-4) {
          this._scl.set(0, 0, 0);
          this._mat.compose(this._pos, this._idQuat, this._scl);
        } else {
          this._mid.addVectors(this._pos, this._end).multiplyScalar(0.5);
          this._dir.divideScalar(len);
          this._quat.setFromUnitVectors(UP, this._dir);
          this._scl.set(1, len, 1);
          this._mat.compose(this._mid, this._quat, this._scl);
        }
        hlMesh.setMatrixAt(k, this._mat);
      }
      hlMesh.instanceMatrix.needsUpdate = true;
      grp.add(hlMesh);
    }

    const c = d.holes[hIdx].collar;
    const collarGeo = new THREE.TorusGeometry(baseR * 1.85, baseR * 0.22, 8, 20);
    const collarMat = new THREE.MeshBasicMaterial({ color: 0x006ae6 });
    const collarRing = new THREE.Mesh(collarGeo, collarMat);
    collarRing.position.set(c[0], c[1], c[2]);
    collarRing.rotation.x = Math.PI * 0.5;
    collarRing.scale.y = 1 / Math.max(this.exagY, 1.0);
    grp.add(collarRing);

    this.highlightGroup = grp;
    this.worldGroup.add(grp);
    this.needsRender = true;
  }

  private focusRing(ringIdx: number, animate = true) {
    const d = this.data;
    if (!d || !d.rings[ringIdx]) return;
    const r = d.rings[ringIdx];
    const target = new THREE.Vector3(r[0], r[1] * this.exagY, r[2]);
    const span = Math.max(d.span || 400, 80);
    const curDist = this.camera.position.distanceTo(this.controls.target);
    const closeDist = clamp(span * 0.14, 34, Math.min(curDist, 120));

    const viewDir = new THREE.Vector3().subVectors(this.camera.position, this.controls.target);
    if (viewDir.lengthSq() < 1e-4) viewDir.set(-0.55, 0.42, 0.72);
    viewDir.normalize();
    if (Math.abs(viewDir.y) > 0.92) viewDir.set(-0.55, 0.42, 0.72).normalize();
    const nextPos = target.clone().addScaledVector(viewDir, closeDist);
    this.animateCameraTo(target, nextPos, animate ? 380 : 0);
    this.callbacks.onPresetChange('center');
  }

  private computeHoleBounds(holeId: string) {
    const d = this.data;
    if (!d) return null;
    const hIdx = this.holeIndexById[holeId];
    if (typeof hIdx !== 'number') return null;
    const hObj = d.holes[hIdx];
    if (!hObj) return null;

    const box = new THREE.Box3();
    let count = 0;

    for (let i = 0; i < d.tubes.length; i++) {
      const t = d.tubes[i];
      if (t[6] !== hIdx) continue;
      box.expandByPoint(this._tmpPt.set(t[0], t[1] * this.exagY, t[2]));
      box.expandByPoint(this._tmpPt.set(t[3], t[4] * this.exagY, t[5]));
      count++;
    }

    if (count === 0) {
      const c = hObj.collar;
      const eoh = Math.max(hObj.eoh || 120, 40) * this.exagY;
      box.expandByPoint(this._tmpPt.set(c[0], c[1] * this.exagY, c[2]));
      box.expandByPoint(this._tmpPt.set(c[0], c[1] * this.exagY - eoh, c[2]));
    }

    const center = new THREE.Vector3();
    const size = new THREE.Vector3();
    box.getCenter(center);
    box.getSize(size);
    return { center, size, radius: Math.max(size.length() * 0.5, 45) };
  }

  private animateCameraTo(targetVec: THREE.Vector3, posVec: THREE.Vector3, durationMs: number) {
    this.needsRender = true;
    if (!durationMs || durationMs <= 0) {
      this.camAnim = null;
      this.controls.target.copy(targetVec);
      this.camera.position.copy(posVec);
      this.controls.update();
      this.needsLabelUpdate = true;
      this.needsRender = true;
      return;
    }
    this.camAnim = {
      startTs: performance.now(),
      duration: durationMs,
      fromTarget: this.controls.target.clone(),
      toTarget: targetVec.clone(),
      fromPos: this.camera.position.clone(),
      toPos: posVec.clone(),
    };
  }

  private rebuildLabelsDOM() {
    this.refs.labels.innerHTML = '';
    this.labelNodes = [];
    const holes = this.data?.holes || [];
    const frag = document.createDocumentFragment();
    holes.forEach((h, idx) => {
      const el = document.createElement('button');
      el.type = 'button';
      el.className = `v3d-hole-label${h.id === this.selectedHole ? ' active' : ''}`;
      el.textContent = h.id;
      el.style.display = 'none';
      el.addEventListener('click', (ev) => {
        ev.stopPropagation();
        this.emitHoleClick(h.id, true);
      });
      frag.appendChild(el);
      this.labelNodes.push({ idx, id: h.id, collar: h.collar, eoh: h.eoh, el });
    });
    this.refs.labels.appendChild(frag);
    this.needsLabelUpdate = true;
  }

  private updateLabelsAndHUD() {
    const d = this.data;
    if (!d) return;
    const w = this.refs.host.clientWidth;
    const h = this.refs.host.clientHeight;
    if (w < 10 || h < 10) return;

    // Direct DOM mutations (0 React re-renders during OrbitControls frame!)
    if (this.refs.compass) {
      this._camDir.subVectors(this.controls.target, this.camera.position);
      const azRad = Math.atan2(this._camDir.x, -this._camDir.z);
      this.refs.compass.style.transform = `rotate(${((-azRad * 180) / Math.PI).toFixed(1)}deg)`;
    }

    if (this.refs.scaleFill && this.refs.scaleLabel) {
      const dist = this.camera.position.distanceTo(this.controls.target);
      const visH = 2.0 * Math.tan((this.camera.fov * Math.PI) / 360) * dist;
      const mPerPx = visH / h;
      const targetM = mPerPx * 95;
      const ticks = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 5000];
      let snapped = ticks[ticks.length - 1];
      for (const tk of ticks) {
        if (tk >= targetM * 0.72) {
          snapped = tk;
          break;
        }
      }
      const barPx = clamp(snapped / Math.max(mPerPx, 1e-6), 36, 130);
      this.refs.scaleFill.style.width = `${barPx.toFixed(0)}px`;
      this.refs.scaleLabel.textContent = snapped >= 1000 ? `${snapped / 1000} km` : `${snapped} m`;
    }

    if (this.labelMode === 'off') {
      for (const n of this.labelNodes) n.el.style.display = 'none';
      return;
    }

    const v = this._projVec;
    const camPos = this.camera.position;
    const candidates: { node: LabelNode; sx: number; sy: number; dCam: number; isSel: boolean; isHov: boolean }[] = [];
    let minDist = Infinity;
    let maxDist = 1;

    for (const node of this.labelNodes) {
      const isSel = node.id === this.selectedHole;
      const isHov = node.id === this.hoveredHole;
      if (this.labelMode === 'active' && !isSel && !isHov) {
        node.el.style.display = 'none';
        continue;
      }
      if (this.isolateActive && this.selectedHole && !isSel && !isHov) {
        node.el.style.display = 'none';
        continue;
      }
      node.el.className = `v3d-hole-label${isSel ? ' active' : ''}${isHov ? ' hovered' : ''}`;
      node.el.textContent = isSel && node.eoh ? `${node.id} · ${Math.round(node.eoh)}m` : node.id;

      v.set(node.collar[0], node.collar[1] * this.exagY, node.collar[2]);
      const dCam = camPos.distanceTo(v);
      v.project(this.camera);
      if (v.z > 1 || v.z < -1) {
        node.el.style.display = 'none';
        continue;
      }
      const sx = (v.x * 0.5 + 0.5) * w;
      const sy = (-v.y * 0.5 + 0.5) * h;
      if (sx < 24 || sx > w - 24 || sy < 24 || sy > h - 18) {
        node.el.style.display = 'none';
        continue;
      }
      if (dCam < minDist) minDist = dCam;
      if (dCam > maxDist) maxDist = dCam;
      candidates.push({ node, sx, sy, dCam, isSel, isHov });
    }

    candidates.sort((a, b) => {
      if (a.isSel !== b.isSel) return a.isSel ? -1 : 1;
      if (a.isHov !== b.isHov) return a.isHov ? -1 : 1;
      return a.dCam - b.dCam;
    });

    const placed: { x: number; y: number }[] = [];
    let shownCount = 0;
    const maxLabels = this.isFullscreen ? 56 : Math.max(16, Math.min(40, Math.floor((w * h) / 11500)));
    const distSpan = Math.max(maxDist - minDist, 1);

    for (const item of candidates) {
      const el = item.node.el;
      const pinned = item.isSel || item.isHov;
      if (!pinned && shownCount >= maxLabels) {
        el.style.display = 'none';
        continue;
      }
      let overlap = false;
      if (!pinned) {
        const minDx = item.node.id.length * 6.5 + 16;
        for (const p of placed) {
          if (Math.abs(item.sx - p.x) < Math.max(minDx, 74) && Math.abs(item.sy - p.y) < 22) {
            overlap = true;
            break;
          }
        }
      }
      if (overlap) {
        el.style.display = 'none';
        continue;
      }
      placed.push({ x: item.sx, y: item.sy });
      shownCount++;
      el.style.display = 'block';
      const rel = (item.dCam - minDist) / distSpan;
      el.style.opacity = pinned ? '1' : clamp(1.0 - rel * 0.38, 0.58, 1.0).toFixed(2);
      el.style.transform = `translate3d(${item.sx.toFixed(1)}px, ${(item.sy - 8).toFixed(1)}px, 0) translate(-50%, -100%)`;
    }
  }

  private clearMeasurements() {
    this.measurePoints = [];
    if (this.measureGroup) {
      disposeObject3D(this.measureGroup);
      this.worldGroup.remove(this.measureGroup);
      this.measureGroup = null;
    }
  }

  private addMeasurementPoint(worldPt: THREE.Vector3) {
    if (this.measurePoints.length >= 2) this.clearMeasurements();
    const localPt = new THREE.Vector3(worldPt.x, worldPt.y / this.exagY, worldPt.z);
    this.measurePoints.push(localPt);

    if (!this.measureGroup) {
      this.measureGroup = new THREE.Group();
      this.worldGroup.add(this.measureGroup);
    }
    const rPt = Math.max((this.data?.default_radius || 3) * this.radiusScale * 1.1, 1.5);
    const sph = new THREE.Mesh(
      new THREE.SphereGeometry(rPt, 12, 10),
      new THREE.MeshBasicMaterial({ color: 0x006ae6 }),
    );
    sph.position.copy(localPt);
    this.measureGroup.add(sph);

    if (this.measurePoints.length === 2) {
      const [a, b] = this.measurePoints;
      const lineGeo = new THREE.BufferGeometry().setFromPoints([a, b]);
      const lineMat = new THREE.LineBasicMaterial({ color: 0x006ae6 });
      this.measureGroup.add(new THREE.Line(lineGeo, lineMat));

      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dz = b.z - a.z;
      const d3d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      const dh = Math.sqrt(dx * dx + dz * dz);
      this.setStatusText(`Distancia 3D: ${d3d.toFixed(1)} m · ΔH: ${dh.toFixed(1)} m · ΔZ: ${dy.toFixed(1)} m`);
    } else {
      this.emitStatusSummary();
    }
    this.needsRender = true;
  }

  private setStatusText(text: string) {
    if (this.refs.status) {
      this.refs.status.textContent = text;
    }
  }

  private emitStatusSummary() {
    const d = this.data;
    if (!d) return;
    if (this.measureMode) {
      if (this.measurePoints.length === 0) {
        this.setStatusText('Medición 3D: haz clic en el primer punto del modelo');
      } else if (this.measurePoints.length === 1) {
        this.setStatusText('Medición 3D: haz clic en el segundo punto');
      }
      return;
    }
    const hCount = d.holes?.length || 0;
    const rCount = d.rings?.length || 0;
    if (hCount === 0 && !(d.topography && d.topography.overlap)) {
      this.setStatusText('Sin sondajes disponibles en este proyecto / origen');
      return;
    }
    let msg = `${hCount.toLocaleString('es-PE')} sondajes · ${rCount.toLocaleString('es-PE')} ensayos`;
    if (this.isolateActive && this.selectedHole) msg += ` · Aislado: ${this.selectedHole}`;
    if (this.legendFilter) msg += ` · Filtro: ${this.legendFilter.code}`;
    if (d.topography && d.topography.overlap === false) msg += ' · Topografía fuera de UTM';
    this.setStatusText(msg);
  }

  private emitHoleClick(holeId: string, focus: boolean) {
    this.selectedHole = holeId;
    this.selectedAssay = null;
    this.lastEmittedHole = holeId;
    this.lastEmittedTs = performance.now();
    if (!this.isolateActive && !this.legendFilter) {
      this.updateCollarsOnly();
      this.rebuildHighlight();
      this.rebuildSelectedRingMarker();
    } else {
      this.applyRadiusTransforms();
    }
    this.emitStatusSummary();
    this.needsLabelUpdate = true;
    if (focus) this.focusHole(holeId, true);
    this.callbacks.onSelectHole(holeId);
  }

  private handleCursorWheelZoom(ev: WheelEvent) {
    if (!this.data) return;
    ev.preventDefault();
    ev.stopPropagation();
    this.camAnim = null;

    let rawDelta = ev.deltaY || 0;
    if (ev.deltaMode === 1) rawDelta *= 16;
    else if (ev.deltaMode === 2) rawDelta *= 120;
    if (Math.abs(rawDelta) < 0.01) return;

    const clampedDelta = clamp(rawDelta, -140, 140);
    const zoomFactor = Math.exp(clampedDelta * 0.00145);

    const dom = this.renderer.domElement;
    const rect = dom.getBoundingClientRect();
    if (rect.width < 1 || rect.height < 1) return;

    this._mouse.set(
      ((ev.clientX - rect.left) / rect.width) * 2 - 1,
      -((ev.clientY - rect.top) / rect.height) * 2 + 1,
    );
    this._raycaster.setFromCamera(this._mouse, this.camera);

    const hitTargets: THREE.Object3D[] = [];
    if (this.ringsMesh && this.showRings) hitTargets.push(this.ringsMesh);
    if (this.tubesMesh) hitTargets.push(this.tubesMesh);
    if (this.collarsMesh) hitTargets.push(this.collarsMesh);
    if (this.topoGroup && this.showTopo) hitTargets.push(this.topoGroup);

    const span = Math.max(this.data.span || 200, 40);
    const curDist = this.camera.position.distanceTo(this.controls.target);
    const zoomPoint = this._zoomPt;
    let gotPoint = false;

    if (hitTargets.length > 0) {
      const hits = this._raycaster.intersectObjects(hitTargets, true);
      if (hits.length > 0 && hits[0].point) {
        zoomPoint.copy(hits[0].point);
        gotPoint = true;
      }
    }

    if (!gotPoint) {
      this._horizPlane.constant = -this.controls.target.y;
      const maxReach = Math.max(span * 3.2, curDist * 3.5);
      if (
        this._raycaster.ray.intersectPlane(this._horizPlane, this._tmpPt) &&
        this._tmpPt.distanceTo(this.camera.position) <= maxReach
      ) {
        zoomPoint.copy(this._tmpPt);
        gotPoint = true;
      }
    }

    if (!gotPoint) {
      this._camDir.subVectors(this.camera.position, this.controls.target).normalize();
      this._viewPlane.setFromNormalAndCoplanarPoint(this._camDir, this.controls.target);
      if (this._raycaster.ray.intersectPlane(this._viewPlane, this._tmpPt)) {
        zoomPoint.copy(this._tmpPt);
      } else {
        zoomPoint.copy(this.controls.target);
      }
    }

    const b = this.data.bounds || [-span, span, -span, span, -span, span];
    const pad = span * 1.4;
    zoomPoint.x = clamp(zoomPoint.x, b[0] - pad, b[1] + pad);
    zoomPoint.y = clamp(zoomPoint.y, (b[2] - pad) * this.exagY, (b[3] + pad) * this.exagY);
    zoomPoint.z = clamp(zoomPoint.z, b[4] - pad, b[5] + pad);

    const minDist = Math.max(2.5, span * 0.004);
    const maxDist = Math.max(span * 6.5, 3000);
    const nextDist = clamp(curDist * zoomFactor, minDist, maxDist);
    const effectiveScale = nextDist / Math.max(curDist, 1e-4);

    this.camera.position.sub(zoomPoint).multiplyScalar(effectiveScale).add(zoomPoint);
    this.controls.target.sub(zoomPoint).multiplyScalar(effectiveScale).add(zoomPoint);
    this.controls.update();
    this.needsLabelUpdate = true;
    this.needsRender = true;
  }

  private raycastTargets(clientX: number, clientY: number): THREE.Intersection | null {
    const dom = this.renderer.domElement;
    const rect = dom.getBoundingClientRect();
    if (rect.width < 1 || rect.height < 1) return null;
    this._mouse.set(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1,
    );
    this._raycaster.setFromCamera(this._mouse, this.camera);

    if (this.data?.bounds) {
      const b = this.data.bounds;
      const pad = Math.max((this.data.default_radius || 4) * this.radiusScale * 4, 20);
      this._sceneBox.set(
        this._boxMin.set(b[0] - pad, (b[2] - pad) * this.exagY, b[4] - pad),
        this._boxMax.set(b[1] + pad, (b[3] + pad) * this.exagY, b[5] + pad),
      );
      if (!this._raycaster.ray.intersectsBox(this._sceneBox)) return null;
    }

    const targets: THREE.Object3D[] = [];
    if (this.ringsMesh && this.showRings) targets.push(this.ringsMesh);
    if (this.tubesMesh) targets.push(this.tubesMesh);
    if (this.collarsMesh) targets.push(this.collarsMesh);
    if (targets.length === 0) return null;

    const hits = this._raycaster.intersectObjects(targets, false);
    return hits.length > 0 ? hits[0] : null;
  }

  private extractHoleIdFromHit(hit: THREE.Intersection | null): string {
    if (!hit || hit.instanceId === undefined || !this.data) return '';
    let hIdx = -1;
    if (hit.object === this.ringsMesh && this.data.rings[hit.instanceId]) {
      hIdx = this.data.rings[hit.instanceId][6];
    } else if (hit.object === this.tubesMesh && this.data.tubes[hit.instanceId]) {
      hIdx = this.data.tubes[hit.instanceId][6];
    } else if (hit.object === this.collarsMesh) {
      hIdx = hit.instanceId;
    }
    return hIdx >= 0 && this.data.holes[hIdx] ? this.data.holes[hIdx].id : '';
  }

  private hideTooltip() {
    if (this.refs.tooltip) {
      this.refs.tooltip.style.display = 'none';
    }
    if (this.hoveredHole) {
      this.hoveredHole = '';
      this.needsLabelUpdate = true;
    }
  }

  private handlePointerMove(ev: PointerEvent) {
    // Suspend expensive raycast while dragging/orbiting or animating camera!
    if (this.pointerDownPos) {
      const dist = Math.hypot(ev.clientX - this.pointerDownPos.x, ev.clientY - this.pointerDownPos.y);
      if (dist > 5) {
        this.pointerMoved = true;
        this.hideTooltip();
        return;
      }
    }
    if (this.camAnim) return;

    const now = performance.now();
    if (now - this.lastHoverTs < 70) return;
    this.lastHoverTs = now;

    const hit = this.raycastTargets(ev.clientX, ev.clientY);
    if (!hit || hit.instanceId === undefined || !this.data) {
      this.renderer.domElement.style.cursor = this.measureMode ? 'crosshair' : 'grab';
      this.hideTooltip();
      return;
    }
    this.renderer.domElement.style.cursor = this.measureMode ? 'crosshair' : 'pointer';

    const d = this.data;
    const origin = d.origin || [0, 0, 0];
    const p = hit.point;
    const utmE = p.x + origin[0];
    const utmN = -p.z + origin[1];
    const utmZ = p.y / this.exagY + origin[2];

    const nextHovered = this.extractHoleIdFromHit(hit);
    if (nextHovered !== this.hoveredHole) {
      this.hoveredHole = nextHovered;
      this.needsLabelUpdate = true;
    }

    let html = '';
    if (hit.object === this.ringsMesh) {
      const r = d.rings[hit.instanceId];
      if (!r) return;
      const hInfo = d.holes[r[6]] || { id: '-' };
      const tInfo = d.test_palette[r[7]] || { code: 'ENSAYO' };
      const nStages = r[12] || 1;
      const metricTxt = r[11] ? String(r[11]) : '';
      html =
        `<div class="font-extrabold text-[#1D4ED8] dark:text-[#60A5FA] mb-0.5">${escapeHtml(hInfo.id)} · ${escapeHtml(tInfo.code)}</div>` +
        `<div>Prof.: <b>${r[8]} – ${r[9]} m</b></div>` +
        (r[10] ? `<div>Muestra: <b>${escapeHtml(r[10])}</b>${nStages > 1 ? ` (${nStages} etapas)` : ''}</div>` : '') +
        (metricTxt ? `<div>Resultado: <b>${escapeHtml(metricTxt)}</b></div>` : '') +
        `<div class="text-[10px] text-slate-400 mt-0.5 tabular-nums">E ${utmE.toFixed(1)} · N ${utmN.toFixed(1)} · Z ${utmZ.toFixed(1)} · Clic para detalle</div>`;
    } else if (hit.object === this.tubesMesh) {
      const t = d.tubes[hit.instanceId];
      if (!t) return;
      const hInfo2 = d.holes[t[6]] || { id: '-', lito_source: 'none' };
      const lInfo = d.litho_palette[t[7]] || { code: '-', name: '' };
      const srcLabel =
        hInfo2.lito_source === 'logueo'
          ? 'Logueo LGG'
          : hInfo2.lito_source === 'ensayos'
          ? 'Inferido de ensayos'
          : 'Sin registro';
      html =
        `<div class="font-extrabold text-[#1D4ED8] dark:text-[#60A5FA] mb-0.5">${escapeHtml(hInfo2.id)}</div>` +
        `<div>Litología: <b>${escapeHtml(lInfo.code)}</b>${lInfo.name ? ` (${escapeHtml(lInfo.name)})` : ''}</div>` +
        `<div>Tramo: <b>${t[8]} – ${t[9]} m</b> · <span class="opacity-80">${srcLabel}</span></div>` +
        `<div class="text-[10px] text-slate-400 mt-0.5 tabular-nums">E ${utmE.toFixed(1)} · N ${utmN.toFixed(1)} · Z ${utmZ.toFixed(1)}</div>`;
    } else if (hit.object === this.collarsMesh) {
      const hInfo3 = d.holes[hit.instanceId];
      if (!hInfo3) return;
      html =
        `<div class="font-extrabold text-[#1D4ED8] dark:text-[#60A5FA] mb-0.5">${escapeHtml(hInfo3.id)} (Collar)</div>` +
        `<div>Prof. total: <b>${hInfo3.eoh} m</b> · Ensayos: <b>${hInfo3.n_tests}</b></div>` +
        (hInfo3.dominant_lito ? `<div>Lito dom.: <b>${escapeHtml(hInfo3.dominant_lito)}</b></div>` : '') +
        `<div class="text-[10px] text-slate-400 mt-0.5 tabular-nums">E ${utmE.toFixed(1)} · N ${utmN.toFixed(1)} · Z ${utmZ.toFixed(1)}</div>`;
    }

    if (!html || !this.refs.tooltip) {
      this.hideTooltip();
      return;
    }

    const stageRect = this.refs.stage.getBoundingClientRect();
    const tx = clamp(ev.clientX - stageRect.left + 14, 12, Math.max(12, stageRect.width - 265));
    const ty = clamp(ev.clientY - stageRect.top + 14, 12, Math.max(12, stageRect.height - 110));
    this.refs.tooltip.innerHTML = html;
    this.refs.tooltip.style.left = `${tx}px`;
    this.refs.tooltip.style.top = `${ty}px`;
    this.refs.tooltip.style.display = 'block';
  }

  private handlePointerUp(ev: PointerEvent) {
    const wasMoved = this.pointerMoved;
    this.pointerDownPos = null;
    this.pointerMoved = false;
    if (wasMoved || ev.button !== 0) return;

    const hit = this.raycastTargets(ev.clientX, ev.clientY);
    if (!hit || hit.instanceId === undefined || !this.data) return;

    if (this.measureMode) {
      this.addMeasurementPoint(hit.point);
      return;
    }

    if (hit.object === this.ringsMesh && this.data.rings[hit.instanceId]) {
      const r = this.data.rings[hit.instanceId];
      const hInfoR = this.data.holes?.[r[6]];
      const tInfoR = this.data.test_palette?.[r[7]];
      const ringHoleId = hInfoR?.id || '';
      const ringTestCode = tInfoR?.code || '';
      const ringAssayKey = r[10] || '';
      if (ringHoleId && ringAssayKey) {
        this.selectedAssay = { hole_id: ringHoleId, test_code: ringTestCode, assay_key: ringAssayKey };
        this.selectedHole = ringHoleId;
        this.lastEmittedHole = ringHoleId;
        this.lastEmittedTs = performance.now();
        if (!this.isolateActive && !this.legendFilter) {
          this.updateCollarsOnly();
          this.rebuildHighlight();
          this.rebuildSelectedRingMarker();
        } else {
          this.applyRadiusTransforms();
        }
        this.emitStatusSummary();
        this.needsLabelUpdate = true;
        this.focusRing(hit.instanceId, true);
        this.callbacks.onSelectRing(ringHoleId, ringTestCode, ringAssayKey);
        return;
      }
    }

    const holeId = this.extractHoleIdFromHit(hit);
    if (holeId) {
      if (holeId !== this.selectedHole) {
        this.emitHoleClick(holeId, true);
      } else if (this.selectedAssay) {
        this.selectedAssay = null;
        this.rebuildSelectedRingMarker();
        this.callbacks.onSelectHole(holeId);
      } else {
        this.focusHole(holeId, true);
      }
    }
  }

  private startLoop() {
    const frame = (ts: number) => {
      if (this.disposed) return;
      this.animId = requestAnimationFrame(frame);
      if (!this.canRenderVisible()) return;

      let animating = false;
      if (this.camAnim) {
        animating = true;
        const elapsed = ts - this.camAnim.startTs;
        const rawT = clamp(elapsed / this.camAnim.duration, 0, 1);
        const ease = 1 - Math.pow(1 - rawT, 3);
        this.controls.target.lerpVectors(this.camAnim.fromTarget, this.camAnim.toTarget, ease);
        this.camera.position.lerpVectors(this.camAnim.fromPos, this.camAnim.toPos, ease);
        if (rawT >= 1) this.camAnim = null;
        this.needsLabelUpdate = true;
        this.needsRender = true;
      }

      const moved = this.controls.update();
      if (moved || animating || this.needsRender) {
        this.needsRender = false;
        this.renderer.render(this.scene, this.camera);
      }
      if (this.needsLabelUpdate && ts - this.lastLabelTs > 42) {
        this.needsLabelUpdate = false;
        this.lastLabelTs = ts;
        this.updateLabelsAndHUD();
      }
    };
    this.animId = requestAnimationFrame(frame);
  }
}
