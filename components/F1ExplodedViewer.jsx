"use client";

import React, { useEffect, useRef, useState, useCallback, useMemo } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/addons/loaders/DRACOLoader.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { buildExplodedVehicle } from "@/utils/explodeGeometry";
import {
  CATEGORY_FILTERS,
  ENGINEERING_GROUPS,
  matchCategoryFilter,
  matchEngineeringGroup,
  getPartTelemetryProfile,
} from "@/utils/f1TelemetryProfiles";
import GrainyMonochromeLight from "@/components/GrainyMonochromeLight";

const CAMERA_PRESETS = [
  { id: "iso", label: "ISO 3/4" },
  { id: "front", label: "FRONTAL" },
  { id: "cockpit", label: "CABINA" },
  { id: "side", label: "PERFIL" },
  { id: "rear", label: "TRASERA" },
  { id: "top", label: "PLANTA" },
];

/**
 * Construye una jaula perimetral de metrología FIA / túnel de viento en la cota del suelo (THREE.LineSegments).
 */
function createFloorDatumCage(carBox, isLightStage) {
  const padX = (carBox.max.x - carBox.min.x) * 0.12;
  const padZ = (carBox.max.z - carBox.min.z) * 0.1;
  const minX = carBox.min.x - padX;
  const maxX = carBox.max.x + padX;
  const minZ = carBox.min.z - padZ;
  const maxZ = carBox.max.z + padZ;
  const cx = (minX + maxX) * 0.5;
  const cz = (minZ + maxZ) * 0.5;
  const y = carBox.min.y + 0.004;

  const tickX = (maxX - minX) * 0.14;
  const tickZ = (maxZ - minZ) * 0.14;

  const pts = [
    // Esquina minX, minZ
    minX, y, minZ, minX + tickX, y, minZ,
    minX, y, minZ, minX, y, minZ + tickZ,
    // Esquina maxX, minZ
    maxX, y, minZ, maxX - tickX, y, minZ,
    maxX, y, minZ, maxX, y, minZ + tickZ,
    // Esquina minX, maxZ
    minX, y, maxZ, minX + tickX, y, maxZ,
    minX, y, maxZ, minX, y, maxZ - tickZ,
    // Esquina maxX, maxZ
    maxX, y, maxZ, maxX - tickX, y, maxZ,
    maxX, y, maxZ, maxX, y, maxZ - tickZ,
    // Ejes centrales de simetría
    cx, y, minZ - padZ * 0.45, cx, y, minZ + tickZ * 0.6,
    cx, y, maxZ - tickZ * 0.6, cx, y, maxZ + padZ * 0.45,
    minX - padX * 0.45, y, cz, minX + tickX * 0.6, y, cz,
    maxX - tickX * 0.6, y, cz, maxX + padX * 0.45, y, cz,
    // Cotas verticales esquineras sutiles
    minX, y, minZ, minX, y + 0.18, minZ,
    maxX, y, minZ, maxX, y + 0.18, minZ,
    minX, y, maxZ, minX, y + 0.18, maxZ,
    maxX, y, maxZ, maxX, y + 0.18, maxZ,
  ];

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
  const mat = new THREE.LineBasicMaterial({
    color: isLightStage ? 0x595959 : 0x6e6e6e,
    transparent: true,
    opacity: 0.75,
  });
  return new THREE.LineSegments(geo, mat);
}

/**
 * Calcula los 6 ángulos de cámara de ingeniería normalizados respecto a la orientación real del vehículo.
 */
function buildCameraPresetMap(carBox, orient) {
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  carBox.getSize(size);
  carBox.getCenter(center);

  const maxDim = Math.max(size.x, size.y, size.z, 1);
  const longAxis = orient?.longAxis || (size.z >= size.x ? "z" : "x");
  const frontSign = orient?.frontSign || 1;

  const frontVec =
    longAxis === "z"
      ? new THREE.Vector3(0, 0, frontSign)
      : new THREE.Vector3(frontSign, 0, 0);
  const rightVec =
    longAxis === "z"
      ? new THREE.Vector3(frontSign, 0, 0)
      : new THREE.Vector3(0, 0, -frontSign);
  const upVec = new THREE.Vector3(0, 1, 0);

  const baseTarget = center.clone().addScaledVector(upVec, size.y * 0.1);

  return {
    iso: {
      pos: center
        .clone()
        .addScaledVector(frontVec, maxDim * 0.84)
        .addScaledVector(rightVec, -maxDim * 0.78)
        .addScaledVector(upVec, maxDim * 0.38),
      target: baseTarget.clone().addScaledVector(frontVec, maxDim * 0.04),
    },
    front: {
      pos: center
        .clone()
        .addScaledVector(frontVec, maxDim * 1.06)
        .addScaledVector(rightVec, -maxDim * 0.16)
        .addScaledVector(upVec, size.y * 0.58),
      target: center
        .clone()
        .addScaledVector(frontVec, maxDim * 0.24)
        .addScaledVector(upVec, size.y * 0.02),
    },
    cockpit: {
      pos: center
        .clone()
        .addScaledVector(frontVec, maxDim * 0.28)
        .addScaledVector(rightVec, -maxDim * 0.44)
        .addScaledVector(upVec, size.y * 1.28),
      target: center
        .clone()
        .addScaledVector(frontVec, maxDim * 0.06)
        .addScaledVector(upVec, size.y * 0.28),
    },
    side: {
      pos: center
        .clone()
        .addScaledVector(rightVec, -maxDim * 1.18)
        .addScaledVector(upVec, size.y * 0.42),
      target: baseTarget.clone(),
    },
    rear: {
      pos: center
        .clone()
        .addScaledVector(frontVec, -maxDim * 1.06)
        .addScaledVector(rightVec, maxDim * 0.34)
        .addScaledVector(upVec, maxDim * 0.34),
      target: center
        .clone()
        .addScaledVector(frontVec, -maxDim * 0.2)
        .addScaledVector(upVec, size.y * 0.16),
    },
    top: {
      pos: center
        .clone()
        .addScaledVector(upVec, maxDim * 1.42)
        .addScaledVector(frontVec, -maxDim * 0.04),
      target: center.clone(),
    },
  };
}

/**
 * Sincroniza de forma limpia y determinista los materiales PBR (Rayos X, Wireframe, Selección y Hover).
 */
function applyMaterialStates(
  parts,
  {
    selectedPartId,
    hoveredPartId,
    isolateSelected,
    activeGroup,
    globalXray,
    wireframeMode,
    hiddenIds,
    stageTheme,
  }
) {
  const hasGroupIsolation = !!activeGroup;
  const hasPartIsolation = isolateSelected && !!selectedPartId;

  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    const isHidden = hiddenIds.has(p.id);
    p.mesh.visible = !isHidden;
    if (isHidden) continue;

    let isGhost = false;
    if (hasGroupIsolation) {
      isGhost = !matchEngineeringGroup(p, activeGroup);
    } else if (hasPartIsolation) {
      isGhost = p.id !== selectedPartId;
    } else if (globalXray) {
      isGhost = p.id !== selectedPartId && p.id !== hoveredPartId;
    }

    const isSelected = p.id === selectedPartId;
    const isHovered = p.id === hoveredPartId;

    const mats = Array.isArray(p.mesh.material) ? p.mesh.material : [p.mesh.material];
    for (const m of mats) {
      if (!m) continue;
      const base = m.userData.baseProps || {
        transparent: false,
        opacity: 1,
        depthWrite: true,
        wireframe: false,
      };

      m.wireframe = wireframeMode ? true : base.wireframe;

      if (isGhost) {
        m.transparent = true;
        m.opacity = globalXray && !hasGroupIsolation && !hasPartIsolation
          ? (stageTheme === "light" ? 0.24 : 0.2)
          : (stageTheme === "light" ? 0.14 : 0.1);
        m.depthWrite = false;
      } else {
        m.transparent = base.transparent;
        m.opacity = base.opacity;
        m.depthWrite = base.depthWrite;
      }

      if (m.emissive && m.userData.baseEmissive) {
        if (isSelected) {
          m.emissive.setHex(0x357f46);
          m.emissiveIntensity = 0.36;
        } else if (isHovered) {
          m.emissive.setHex(0x357f46);
          m.emissiveIntensity = 0.24;
        } else {
          m.emissive.copy(m.userData.baseEmissive);
          m.emissiveIntensity = m.userData.baseEmissiveIntensity ?? 1;
        }
      }
      m.needsUpdate = true;
    }
  }
}

export default function F1ExplodedViewer({
  modelUrl = "/models/2026_redbull_rb22.glb",
  title = "Oracle Red Bull Racing RB22",
}) {
  const mountRef = useRef(null);
  const tooltipRef = useRef(null);
  const fileInputRef = useRef(null);

  const engineRef = useRef({
    renderer: null,
    scene: null,
    camera: null,
    controls: null,
    floorMesh: null,
    gridHelper: null,
    datumCage: null,
    parts: [],
    orient: null,
    carBox: null,
    presets: null,
    vehicleRoot: null,
    guideLines: null,
    hoverBoxHelper: null,
    selectedBoxHelper: null,
    hoveredMesh: null,
    targetProgress: 0,
    currentProgress: 0,
    autoCycle: false,
    cyclePhase: 0,
    autoOrbit: false,
    detachedSet: new Set(),
    hiddenSet: new Set(),
    selectedPartId: null,
    axisMult: { radial: 1, vertical: 1, longitudinal: 1 },
    camAnim: {
      active: false,
      pos: new THREE.Vector3(),
      target: new THREE.Vector3(),
    },
  });

  // Model & loading state
  const [activeUrl, setActiveUrl] = useState(modelUrl);
  const [activeFileName, setActiveFileName] = useState("2026_redbull_rb22.glb");
  const [loading, setLoading] = useState(true);
  const [loadPercent, setLoadPercent] = useState(0);
  const [errorMsg, setErrorMsg] = useState(null);
  const [partsList, setPartsList] = useState([]);
  const [modelStats, setModelStats] = useState({
    partsCount: 0,
    totalTriangles: 0,
    mode: "",
    carDims: { length: 0, width: 0, height: 0 },
  });

  // Workbench UI & 3D state
  const [stageTheme, setStageTheme] = useState("dark"); // "dark" (Stage Black) | "light" (Drafting White)
  const [activeCamera, setActiveCamera] = useState("iso");
  const [sliderValue, setSliderValue] = useState(0);
  const [autoCycle, setAutoCycle] = useState(false);
  const [autoOrbit, setAutoOrbit] = useState(false);

  const [showGuides, setShowGuides] = useState(true);
  const [showDatumCage, setShowDatumCage] = useState(true);
  const [wireframeMode, setWireframeMode] = useState(false);
  const [globalXray, setGlobalXray] = useState(false);
  const [isolateSelected, setIsolateSelected] = useState(false);
  const [activeGroup, setActiveGroup] = useState(null);

  const [selectedPartId, setSelectedPartId] = useState(null);
  const [hoveredPartId, setHoveredPartId] = useState(null);
  const [detachedIds, setDetachedIds] = useState(() => new Set());
  const [hiddenIds, setHiddenIds] = useState(() => new Set());
  const [axisMult, setAxisMult] = useState({
    radial: 1.0,
    vertical: 1.0,
    longitudinal: 1.0,
  });

  // Side rails & filters
  const [leftOpen, setLeftOpen] = useState(true);
  const [rightOpen, setRightOpen] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("ALL");

  const cleanMode = !leftOpen && !rightOpen;

  const selectedPart = useMemo(
    () => partsList.find((p) => p.id === selectedPartId) || null,
    [partsList, selectedPartId]
  );

  const hoveredPart = useMemo(
    () => partsList.find((p) => p.id === hoveredPartId) || null,
    [partsList, hoveredPartId]
  );

  const selectedProfile = useMemo(
    () => getPartTelemetryProfile(selectedPart),
    [selectedPart]
  );

  const filteredParts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return partsList.filter((p) => {
      if (!matchCategoryFilter(p, categoryFilter)) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        p.id.toLowerCase().includes(q)
      );
    });
  }, [partsList, categoryFilter, searchQuery]);

  // Sync mutable refs for 60fps animation loop
  useEffect(() => {
    engineRef.current.autoCycle = autoCycle;
  }, [autoCycle]);

  useEffect(() => {
    engineRef.current.autoOrbit = autoOrbit;
  }, [autoOrbit]);

  useEffect(() => {
    engineRef.current.detachedSet = detachedIds;
  }, [detachedIds]);

  useEffect(() => {
    engineRef.current.hiddenSet = hiddenIds;
  }, [hiddenIds]);

  useEffect(() => {
    engineRef.current.selectedPartId = selectedPartId;
  }, [selectedPartId]);

  useEffect(() => {
    engineRef.current.axisMult = axisMult;
  }, [axisMult]);

  // Sync material states whenever selection, hover, isolation, wireframe, hidden parts or theme change
  useEffect(() => {
    const state = engineRef.current;
    if (!state.parts.length) return;
    applyMaterialStates(state.parts, {
      selectedPartId,
      hoveredPartId,
      isolateSelected,
      activeGroup,
      globalXray,
      wireframeMode,
      hiddenIds,
      stageTheme,
    });

    if (state.selectedBoxHelper) {
      const sel = state.parts.find((p) => p.id === selectedPartId);
      if (sel && !hiddenIds.has(sel.id)) {
        state.selectedBoxHelper.box.setFromObject(sel.mesh);
        state.selectedBoxHelper.visible = true;
      } else {
        state.selectedBoxHelper.visible = false;
      }
    }
  }, [
    partsList,
    selectedPartId,
    hoveredPartId,
    isolateSelected,
    activeGroup,
    globalXray,
    wireframeMode,
    hiddenIds,
    stageTheme,
  ]);

  // Sync Stage Black vs Drafting White 3D environment in 0ms
  useEffect(() => {
    const state = engineRef.current;
    if (!state.scene) return;
    const isLight = stageTheme === "light";

    state.scene.background = new THREE.Color(isLight ? 0xffffff : 0x050505);
    state.scene.fog = new THREE.FogExp2(isLight ? 0xffffff : 0x050505, isLight ? 0.012 : 0.018);

    if (state.floorMesh) {
      state.floorMesh.material.color.setHex(isLight ? 0xf5f5f5 : 0x090909);
      state.floorMesh.material.roughness = isLight ? 0.72 : 0.34;
      state.floorMesh.material.metalness = isLight ? 0.04 : 0.24;
    }

    if (state.gridHelper) {
      state.scene.remove(state.gridHelper);
      state.gridHelper.geometry.dispose();
      if (Array.isArray(state.gridHelper.material)) {
        state.gridHelper.material.forEach((m) => m.dispose());
      } else {
        state.gridHelper.material.dispose();
      }
      const nextGrid = new THREE.GridHelper(
        24,
        48,
        isLight ? 0xc2c2c2 : 0x2d2d2d,
        isLight ? 0xe5e5e5 : 0x161616
      );
      nextGrid.position.y = -0.03;
      nextGrid.material.transparent = true;
      nextGrid.material.opacity = isLight ? 0.72 : 0.65;
      state.scene.add(nextGrid);
      state.gridHelper = nextGrid;
    }

    if (state.datumCage) {
      state.datumCage.material.color.setHex(isLight ? 0x595959 : 0x767676);
    }
  }, [stageTheme]);

  // Sync guide lines & datum cage visibility
  useEffect(() => {
    const gl = engineRef.current.guideLines;
    if (gl) gl.visible = showGuides;
  }, [showGuides]);

  useEffect(() => {
    const dc = engineRef.current.datumCage;
    if (dc) dc.visible = showDatumCage;
  }, [showDatumCage]);

  // Camera fly-to helpers
  const flyToPreset = useCallback((presetId) => {
    const state = engineRef.current;
    const preset = state.presets?.[presetId];
    if (!preset) return;
    setActiveCamera(presetId);
    state.camAnim.pos.copy(preset.pos);
    state.camAnim.target.copy(preset.target);
    state.camAnim.active = true;
  }, []);

  const focusOnPart = useCallback((part) => {
    const state = engineRef.current;
    if (!part || !state.camera || !state.controls) return;

    const worldBox = new THREE.Box3().setFromObject(part.mesh);
    const pCenter = new THREE.Vector3();
    const pSize = new THREE.Vector3();
    worldBox.getCenter(pCenter);
    worldBox.getSize(pSize);

    const partSpan = Math.max(pSize.x, pSize.y, pSize.z, 0.35);
    const carCenter = state.orient?.center || new THREE.Vector3(0, 0.4, 0);

    // Outward vector from car center toward the component for an unobstructed angle
    const outDir = pCenter.clone().sub(carCenter);
    if (outDir.lengthSq() < 0.04) {
      outDir.set(-0.7, 0.55, 0.85);
    }
    outDir.y = Math.max(outDir.y, 0.36);
    outDir.normalize();

    const dist = Math.max(partSpan * 2.35, 1.85);
    state.camAnim.target.copy(pCenter);
    state.camAnim.pos.copy(pCenter).addScaledVector(outDir, dist);
    state.camAnim.active = true;
    setActiveCamera("");
  }, []);

  // Initialize Three.js WebGL stage, studio lighting, controls & raycasting
  useEffect(() => {
    const containerEl = mountRef.current;
    if (!containerEl) return;

    const state = engineRef.current;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x050505);
    scene.fog = new THREE.FogExp2(0x050505, 0.018);

    const width = containerEl.clientWidth || window.innerWidth;
    const height = containerEl.clientHeight || window.innerHeight - 65;

    const camera = new THREE.PerspectiveCamera(38, width / height, 0.05, 160);
    camera.position.set(-4.6, 2.2, 5.2);

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: "high-performance",
    });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    containerEl.appendChild(renderer.domElement);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    pmremGenerator.compileEquirectangularShader();
    const roomEnvironment = new RoomEnvironment();
    const envRT = pmremGenerator.fromScene(roomEnvironment, 0.04);
    scene.environment = envRT.texture;
    scene.environmentIntensity = 0.98;
    roomEnvironment.dispose();

    const keyLight = new THREE.DirectionalLight(0xffffff, 1.85);
    keyLight.position.set(-6.5, 9.5, 7.5);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(2048, 2048);
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 28;
    const d = 7.5;
    keyLight.shadow.camera.left = -d;
    keyLight.shadow.camera.right = d;
    keyLight.shadow.camera.top = d;
    keyLight.shadow.camera.bottom = -d;
    keyLight.shadow.bias = -0.0004;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xeaeaea, 0.8);
    rimLight.position.set(7.5, 4.5, -8.5);
    scene.add(rimLight);

    const floorGeo = new THREE.CircleGeometry(20, 72);
    const floorMat = new THREE.MeshStandardMaterial({
      color: 0x090909,
      roughness: 0.34,
      metalness: 0.24,
    });
    const floorMesh = new THREE.Mesh(floorGeo, floorMat);
    floorMesh.rotation.x = -Math.PI / 2;
    floorMesh.position.y = -0.032;
    floorMesh.receiveShadow = true;
    scene.add(floorMesh);

    const gridHelper = new THREE.GridHelper(24, 48, 0x2d2d2d, 0x161616);
    gridHelper.position.y = -0.03;
    gridHelper.material.transparent = true;
    gridHelper.material.opacity = 0.65;
    scene.add(gridHelper);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.065;
    controls.maxPolarAngle = Math.PI * 0.494;
    controls.minDistance = 1.25;
    controls.maxDistance = 22;
    controls.target.set(0, 0.55, 0.15);
    controls.update();

    const hoverBoxHelper = new THREE.Box3Helper(new THREE.Box3(), 0x848484);
    hoverBoxHelper.visible = false;
    hoverBoxHelper.material.transparent = true;
    hoverBoxHelper.material.opacity = 0.65;
    scene.add(hoverBoxHelper);

    const selectedBoxHelper = new THREE.Box3Helper(new THREE.Box3(), 0x357f46);
    selectedBoxHelper.visible = false;
    selectedBoxHelper.material.transparent = true;
    selectedBoxHelper.material.opacity = 0.95;
    scene.add(selectedBoxHelper);

    state.renderer = renderer;
    state.scene = scene;
    state.camera = camera;
    state.controls = controls;
    state.floorMesh = floorMesh;
    state.gridHelper = gridHelper;
    state.hoverBoxHelper = hoverBoxHelper;
    state.selectedBoxHelper = selectedBoxHelper;

    const raycaster = new THREE.Raycaster();
    const pointerNDC = new THREE.Vector2(-999, -999);
    let pointerInside = false;
    let isOrbitDragging = false;
    let downX = 0;
    let downY = 0;

    const getVisibleHitPart = (clientX, clientY) => {
      const rect = renderer.domElement.getBoundingClientRect();
      const nx = ((clientX - rect.left) / rect.width) * 2 - 1;
      const ny = -((clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera({ x: nx, y: ny }, camera);
      const visibleMeshes = state.parts
        .filter((p) => p.mesh.visible)
        .map((p) => p.mesh);
      const hits = raycaster.intersectObjects(visibleMeshes, false);
      return hits.length > 0 ? hits[0].object?.userData?.partInfo || null : null;
    };

    const onPointerDown = (e) => {
      downX = e.clientX;
      downY = e.clientY;
      isOrbitDragging = false;
      // Release automated camera glide on manual interaction
      state.camAnim.active = false;
    };

    const onWheel = () => {
      state.camAnim.active = false;
    };

    const onPointerMove = (e) => {
      if (e.buttons > 0 && Math.hypot(e.clientX - downX, e.clientY - downY) > 4) {
        isOrbitDragging = true;
        setActiveCamera("");
      }
      const rect = renderer.domElement.getBoundingClientRect();
      pointerNDC.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointerNDC.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      pointerInside = true;

      if (tooltipRef.current) {
        const tx = Math.min(e.clientX - rect.left + 18, Math.max(12, rect.width - 300));
        const ty = Math.max(e.clientY - rect.top - 22, 54);
        tooltipRef.current.style.transform = `translate3d(${tx}px, ${ty}px, 0)`;
      }
    };

    const onPointerUp = (e) => {
      const dist = Math.hypot(e.clientX - downX, e.clientY - downY);
      if (dist < 6 && e.button === 0) {
        const hitInfo = getVisibleHitPart(e.clientX, e.clientY);
        if (hitInfo) {
          setSelectedPartId(hitInfo.id);
          setRightOpen(true);
        } else {
          setSelectedPartId(null);
          setIsolateSelected(false);
        }
      }
      isOrbitDragging = false;
    };

    const onDoubleClick = (e) => {
      const hitInfo = getVisibleHitPart(e.clientX, e.clientY);
      if (hitInfo) {
        setSelectedPartId(hitInfo.id);
        setRightOpen(true);
        focusOnPart(hitInfo);
      }
    };

    const onPointerLeave = () => {
      pointerInside = false;
      state.hoveredMesh = null;
      hoverBoxHelper.visible = false;
      renderer.domElement.style.cursor = "grab";
      setHoveredPartId(null);
    };

    renderer.domElement.addEventListener("pointerdown", onPointerDown);
    renderer.domElement.addEventListener("pointermove", onPointerMove);
    renderer.domElement.addEventListener("pointerup", onPointerUp);
    renderer.domElement.addEventListener("dblclick", onDoubleClick);
    renderer.domElement.addEventListener("pointerleave", onPointerLeave);
    renderer.domElement.addEventListener("wheel", onWheel, { passive: true });

    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = entry.contentRect.width;
        const h = entry.contentRect.height;
        if (w > 0 && h > 0) {
          camera.aspect = w / h;
          camera.updateProjectionMatrix();
          renderer.setSize(w, h);
        }
      }
    });
    resizeObserver.observe(containerEl);

    let animFrameId = 0;
    let lastSliderSync = 0;
    const tempWorldPos = new THREE.Vector3();

    const animate = (now) => {
      animFrameId = requestAnimationFrame(animate);

      // Automatic sinusoidal assembly/disassembly cycle when toggled ON
      if (state.autoCycle) {
        state.cyclePhase += 0.011;
        const wave = (1 - Math.cos(state.cyclePhase)) * 0.5;
        state.targetProgress = wave;
        if (now - lastSliderSync > 60) {
          lastSliderSync = now;
          setSliderValue(Math.round(wave * 100));
        }
      }

      // Smooth master progress interpolation
      const diff = Math.abs(state.targetProgress - state.currentProgress);
      state.currentProgress =
        diff > 0.0002
          ? THREE.MathUtils.lerp(state.currentProgress, state.targetProgress, 0.085)
          : state.targetProgress;

      // Smooth cinematic camera fly-to interpolation
      if (state.camAnim.active) {
        camera.position.lerp(state.camAnim.pos, 0.095);
        controls.target.lerp(state.camAnim.target, 0.095);
        if (
          camera.position.distanceTo(state.camAnim.pos) < 0.008 &&
          controls.target.distanceTo(state.camAnim.target) < 0.008
        ) {
          camera.position.copy(state.camAnim.pos);
          controls.target.copy(state.camAnim.target);
          state.camAnim.active = false;
        }
      }

      const parts = state.parts;
      if (parts.length > 0) {
        const guideAttr = state.guideLines?.geometry?.attributes?.position;
        const longAxis = state.orient?.longAxis || "z";
        const minFloorY = (state.orient?.minY ?? 0) + 0.05;
        const { radial, vertical, longitudinal } = state.axisMult;
        let maxLocalT = state.currentProgress;

        for (let i = 0; i < parts.length; i++) {
          const p = parts[i];
          const targetPartT = state.detachedSet.has(p.id) ? 1 : state.currentProgress;
          const curPartT = p.currentT ?? 0;
          const nextPartT =
            Math.abs(targetPartT - curPartT) > 0.0002
              ? THREE.MathUtils.lerp(curPartT, targetPartT, 0.095)
              : targetPartT;
          p.currentT = nextPartT;
          if (nextPartT > maxLocalT) maxLocalT = nextPartT;

          const dx = p.explodedPos.x - p.originalPos.x;
          const dy = p.explodedPos.y - p.originalPos.y;
          const dz = p.explodedPos.z - p.originalPos.z;

          const multX = longAxis === "z" ? radial : longitudinal;
          const multZ = longAxis === "z" ? longitudinal : radial;

          let ny = p.originalPos.y + dy * nextPartT * vertical;
          if (nextPartT > 0.01) {
            const bottomY = ny - p.dimensions.y * 0.5;
            if (bottomY < minFloorY) {
              ny += minFloorY - bottomY;
            }
          }

          p.mesh.position.set(
            p.originalPos.x + dx * nextPartT * multX,
            ny,
            p.originalPos.z + dz * nextPartT * multZ
          );

          if (guideAttr) {
            p.mesh.getWorldPosition(tempWorldPos);
            guideAttr.setXYZ(i * 2, p.worldOrigin.x, p.worldOrigin.y, p.worldOrigin.z);
            guideAttr.setXYZ(i * 2 + 1, tempWorldPos.x, tempWorldPos.y, tempWorldPos.z);
          }
        }

        if (guideAttr) {
          guideAttr.needsUpdate = true;
          state.guideLines.material.opacity = Math.min(0.68, maxLocalT * 0.62);
        }

        if (state.selectedBoxHelper?.visible && state.selectedPartId) {
          const sel = parts.find((p) => p.id === state.selectedPartId);
          if (sel && sel.mesh.visible) {
            state.selectedBoxHelper.box.setFromObject(sel.mesh);
          }
        }
      }

      // Interactive pointer raycasting
      if (pointerInside && !isOrbitDragging && parts.length > 0) {
        raycaster.setFromCamera(pointerNDC, camera);
        const visibleMeshes = parts.filter((p) => p.mesh.visible).map((p) => p.mesh);
        const hits = raycaster.intersectObjects(visibleMeshes, false);
        const hitMesh = hits.length > 0 ? hits[0].object : null;

        if (hitMesh !== state.hoveredMesh) {
          state.hoveredMesh = hitMesh;
          const info = hitMesh?.userData?.partInfo || null;
          if (hitMesh && info) {
            hoverBoxHelper.box.setFromObject(hitMesh);
            hoverBoxHelper.visible = info.id !== state.selectedPartId;
            renderer.domElement.style.cursor = "pointer";
            setHoveredPartId(info.id);
          } else {
            hoverBoxHelper.visible = false;
            renderer.domElement.style.cursor = "grab";
            setHoveredPartId(null);
          }
        } else if (hitMesh) {
          hoverBoxHelper.box.setFromObject(hitMesh);
        }
      }

      controls.autoRotate = state.autoOrbit && !state.hoveredMesh && !state.camAnim.active;
      controls.autoRotateSpeed = 0.65;
      controls.update();
      renderer.render(scene, camera);
    };

    animFrameId = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(animFrameId);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener("pointerdown", onPointerDown);
      renderer.domElement.removeEventListener("pointermove", onPointerMove);
      renderer.domElement.removeEventListener("pointerup", onPointerUp);
      renderer.domElement.removeEventListener("dblclick", onDoubleClick);
      renderer.domElement.removeEventListener("pointerleave", onPointerLeave);
      renderer.domElement.removeEventListener("wheel", onWheel);
      controls.dispose();
      envRT.dispose();
      pmremGenerator.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === containerEl) {
        containerEl.removeChild(renderer.domElement);
      }
    };
  }, [focusOnPart]);

  // Load .glb model and construct segmented vehicle
  useEffect(() => {
    const state = engineRef.current;
    if (!state.scene || !state.renderer) return;

    let cancelled = false;
    setLoading(true);
    setLoadPercent(0);
    setErrorMsg(null);
    setSelectedPartId(null);
    setHoveredPartId(null);
    setIsolateSelected(false);
    setActiveGroup(null);
    setDetachedIds(new Set());
    setHiddenIds(new Set());

    if (state.vehicleRoot) {
      state.scene.remove(state.vehicleRoot);
      state.vehicleRoot = null;
    }
    if (state.guideLines) {
      state.scene.remove(state.guideLines);
      state.guideLines.geometry.dispose();
      state.guideLines.material.dispose();
      state.guideLines = null;
    }
    if (state.datumCage) {
      state.scene.remove(state.datumCage);
      state.datumCage.geometry.dispose();
      state.datumCage.material.dispose();
      state.datumCage = null;
    }

    state.parts = [];
    state.hoveredMesh = null;
    if (state.hoverBoxHelper) state.hoverBoxHelper.visible = false;
    if (state.selectedBoxHelper) state.selectedBoxHelper.visible = false;

    const loader = new GLTFLoader();
    const dracoLoader = new DRACOLoader();
    dracoLoader.setDecoderPath("https://www.gstatic.com/draco/versioned/decoders/1.5.7/");
    loader.setDRACOLoader(dracoLoader);

    const maxAnisotropy = state.renderer.capabilities.getMaxAnisotropy();

    loader.load(
      activeUrl,
      (gltf) => {
        if (cancelled) return;
        try {
          const result = buildExplodedVehicle(gltf.scene, {
            maxAnisotropy,
            forceMode: "auto",
          });

          for (const p of result.parts) {
            p.currentT = 0;
          }

          state.vehicleRoot = result.container;
          state.parts = result.parts;
          state.carBox = result.carBox;
          state.orient = result.orient;
          state.scene.add(result.container);

          // Operational green (#357f46) vector leader lines
          const linePositions = new Float32Array(result.parts.length * 6);
          const lineGeo = new THREE.BufferGeometry();
          lineGeo.setAttribute("position", new THREE.BufferAttribute(linePositions, 3));
          const lineMat = new THREE.LineBasicMaterial({
            color: 0x357f46,
            transparent: true,
            opacity: 0,
            depthWrite: false,
          });
          const guideLines = new THREE.LineSegments(lineGeo, lineMat);
          guideLines.frustumCulled = false;
          guideLines.visible = showGuides;
          state.scene.add(guideLines);
          state.guideLines = guideLines;

          // Floor metrology datum cage
          const datumCage = createFloorDatumCage(result.carBox, stageTheme === "light");
          datumCage.visible = showDatumCage;
          state.scene.add(datumCage);
          state.datumCage = datumCage;

          // Compute normalized camera rig presets
          const presets = buildCameraPresetMap(result.carBox, result.orient);
          state.presets = presets;

          state.camera.position.copy(presets.iso.pos);
          state.controls.target.copy(presets.iso.target);
          state.controls.update();
          setActiveCamera("iso");

          state.currentProgress = 0;
          state.targetProgress = 0;
          setSliderValue(0);
          setAutoCycle(false);

          const totalTriangles = result.parts.reduce((acc, p) => acc + p.triangles, 0);
          const sortedParts = [...result.parts].sort((a, b) =>
            a.category.localeCompare(b.category) || b.triangles - a.triangles
          );
          setPartsList(sortedParts);

          const rawSize = new THREE.Vector3();
          result.carBox.getSize(rawSize);
          const length = Math.max(rawSize.x, rawSize.z);
          const width = Math.min(rawSize.x, rawSize.z);

          setModelStats({
            partsCount: result.parts.length,
            totalTriangles,
            mode: result.mode,
            carDims: { length, width, height: rawSize.y },
          });
          setLoading(false);
        } catch (err) {
          console.error("Error procesando geometría .glb:", err);
          setErrorMsg("No se pudo procesar la geometría del archivo .glb.");
          setLoading(false);
        } finally {
          dracoLoader.dispose();
        }
      },
      (xhr) => {
        if (xhr.total > 0) {
          setLoadPercent(Math.min(99, Math.round((xhr.loaded / xhr.total) * 100)));
        }
      },
      (err) => {
        if (cancelled) return;
        console.error("Error cargando .glb:", err);
        setErrorMsg(`No se pudo cargar el modelo (${activeUrl}). Verifica /public/models.`);
        setLoading(false);
        dracoLoader.dispose();
      }
    );

    return () => {
      cancelled = true;
    };
  }, [activeUrl]);

  // UI Handlers
  const setMasterExplode = useCallback((percent) => {
    const clamped = Math.max(0, Math.min(100, Math.round(percent)));
    setAutoCycle(false);
    setSliderValue(clamped);
    engineRef.current.targetProgress = clamped / 100;
  }, []);

  const handleToggleMasterExplode = useCallback(() => {
    setMasterExplode(sliderValue >= 50 ? 0 : 100);
  }, [sliderValue, setMasterExplode]);

  const togglePartDetached = useCallback((partId, e) => {
    if (e) e.stopPropagation();
    setDetachedIds((prev) => {
      const next = new Set(prev);
      if (next.has(partId)) next.delete(partId);
      else next.add(partId);
      return next;
    });
  }, []);

  const togglePartHidden = useCallback((partId, e) => {
    if (e) e.stopPropagation();
    setHiddenIds((prev) => {
      const next = new Set(prev);
      if (next.has(partId)) next.delete(partId);
      else next.add(partId);
      return next;
    });
  }, []);

  const handleSelectFromList = useCallback(
    (part) => {
      setSelectedPartId(part.id);
      setRightOpen(true);
      if (hiddenIds.has(part.id)) {
        setHiddenIds((prev) => {
          const next = new Set(prev);
          next.delete(part.id);
          return next;
        });
      }
    },
    [hiddenIds]
  );

  const handleHoverFromList = useCallback((part) => {
    const state = engineRef.current;
    if (!part) {
      setHoveredPartId(null);
      if (state.hoverBoxHelper) state.hoverBoxHelper.visible = false;
      return;
    }
    setHoveredPartId(part.id);
    if (state.hoverBoxHelper && part.mesh.visible && part.id !== state.selectedPartId) {
      state.hoverBoxHelper.box.setFromObject(part.mesh);
      state.hoverBoxHelper.visible = true;
    }
  }, []);

  const handleToggleEngineeringGroup = useCallback((groupId) => {
    setSelectedPartId(null);
    setIsolateSelected(false);
    setActiveGroup((cur) => (cur === groupId ? null : groupId));
  }, []);

  const handleResetAll = useCallback(() => {
    setAutoCycle(false);
    setAutoOrbit(false);
    setSliderValue(0);
    engineRef.current.targetProgress = 0;
    setDetachedIds(new Set());
    setHiddenIds(new Set());
    setSelectedPartId(null);
    setIsolateSelected(false);
    setActiveGroup(null);
    setGlobalXray(false);
    setWireframeMode(false);
    setAxisMult({ radial: 1.0, vertical: 1.0, longitudinal: 1.0 });
    flyToPreset("iso");
  }, [flyToPreset]);

  const handleToggleCleanMode = useCallback(() => {
    if (cleanMode) {
      setLeftOpen(true);
      setRightOpen(true);
    } else {
      setLeftOpen(false);
      setRightOpen(false);
    }
  }, [cleanMode]);

  const handleCustomFile = useCallback((e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const blobUrl = URL.createObjectURL(file);
    setActiveFileName(file.name);
    setActiveUrl(blobUrl);
  }, []);

  // Compute live displacement distance for selected component
  const selectedDisplacement = useMemo(() => {
    if (!selectedPart) return "0.00";
    const isDetached = detachedIds.has(selectedPart.id);
    const t = isDetached ? 1 : sliderValue / 100;
    const fullDist = selectedPart.explodedPos.distanceTo(selectedPart.originalPos);
    return (fullDist * t).toFixed(2);
  }, [selectedPart, detachedIds, sliderValue]);

  const activeModeBadge = activeGroup
    ? `AISLADO: ${ENGINEERING_GROUPS.find((g) => g.id === activeGroup)?.label}`
    : isolateSelected && selectedPart
    ? "RAYOS X: PIEZA AISLADA"
    : globalXray
    ? "RAYOS X: CHASIS"
    : wireframeMode
    ? "MALLA CAD WIREFRAME"
    : "PBR INSTRUMENTADO";

  return (
    <div className={`rb-workbench theme-${stageTheme}`}>
      {/* ==================== FIXED 65PX BLACK NOMINAL TOPBAR ==================== */}
      <header className="rb-header">
        <div className="rb-header-brand">
          <div className="rb-logo-mark" aria-hidden="true">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none">
              <rect x="1" y="1" width="22" height="22" stroke="#ffffff" strokeWidth="1.5" />
              <path d="M5.5 18.5 L12 5.5 L18.5 18.5" stroke="#ffffff" strokeWidth="1.75" />
              <line x1="8" y1="14" x2="16" y2="14" stroke="#ffffff" strokeWidth="1.5" />
              <rect x="17" y="4" width="3" height="3" fill="#357f46" />
            </svg>
          </div>
          <div className="rb-brand-stack">
            <span className="rb-brand-name">ALPHA // RB22</span>
            <span className="rb-brand-file">
              <i className="rb-green-dot" /> {activeFileName}
            </span>
          </div>
        </div>

        {/* Center Camera Rig Selector */}
        <nav className="rb-camera-rig" aria-label="Ángulos de cámara de ingeniería">
          <span className="rb-rig-prefix">CÁMARA</span>
          {CAMERA_PRESETS.map((cam) => (
            <button
              key={cam.id}
              type="button"
              className={`rb-cam-btn ${activeCamera === cam.id ? "is-active" : ""}`}
              onClick={() => flyToPreset(cam.id)}
              disabled={loading}
            >
              {cam.label}
            </button>
          ))}
        </nav>

        {/* Right Stage & Workspace Actions */}
        <div className="rb-header-actions">
          <button
            type="button"
            className="rb-btn-outline-dark"
            onClick={() => setStageTheme((t) => (t === "dark" ? "light" : "dark"))}
            title="Alternar entre Escenario Negro y Mesa de Dibujo Blanca"
          >
            {stageTheme === "dark" ? "MESA BLANCA" : "NEGRO ESTUDIO"}
          </button>
          <button
            type="button"
            className="rb-btn-outline-dark"
            onClick={() => fileInputRef.current?.click()}
          >
            CARGAR .GLB
          </button>
          <button
            type="button"
            className="rb-btn-solid-white"
            onClick={handleToggleCleanMode}
          >
            {cleanMode ? "MOSTRAR PANELES" : "VISTA LIMPIA"}
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".glb,.gltf"
            onChange={handleCustomFile}
            style={{ display: "none" }}
          />
        </div>
      </header>

      {/* ==================== MAIN INSTRUMENTED 3D STAGE ==================== */}
      <div
        className={`rb-stage-body ${leftOpen ? "left-open" : "left-closed"} ${
          rightOpen ? "right-open" : "right-closed"
        }`}
      >
        {/* Signature je.md Atmospheric Layers behind/over canvas edges */}
        {stageTheme === "dark" ? (
          <div className="rb-stage-atmo" aria-hidden="true">
            <GrainyMonochromeLight idPrefix="rb-studio" />
          </div>
        ) : (
          <div className="rb-drafting-overlay" aria-hidden="true">
            <div className="rb-drafting-skew-grid" />
          </div>
        )}

        {/* Full-Bleed Three.js Canvas */}
        <div ref={mountRef} className="rb-canvas-mount" />

        {/* Top-Center Minimal Telemetry Readout Strip */}
        <div className="rb-stage-hud-strip">
          <div className="rb-hud-cell">
            <span>COTAS VEHÍCULO</span>
            <strong>
              {modelStats.carDims.length.toFixed(2)} × {modelStats.carDims.width.toFixed(2)} ×{" "}
              {modelStats.carDims.height.toFixed(2)} M
            </strong>
          </div>
          <div className="rb-hud-cell">
            <span>APERTURA CAD</span>
            <strong>
              {sliderValue}% {detachedIds.size > 0 ? `(+${detachedIds.size} SUELTAS)` : ""}
            </strong>
          </div>
          <div className="rb-hud-cell">
            <span>MODO VISUAL</span>
            <strong className="rb-text-green">{activeModeBadge}</strong>
          </div>
        </div>

        {/* ==================== LEFT DOCKED SUBSYSTEM EXPLORER ==================== */}
        <aside className={`rb-left-rail ${leftOpen ? "is-open" : "is-collapsed"}`}>
          <button
            type="button"
            className="rb-rail-toggle left"
            onClick={() => setLeftOpen((v) => !v)}
            title={leftOpen ? "Ocultar árbol de subconjuntos" : "Abrir árbol de subconjuntos"}
          >
            <span>{leftOpen ? "◀" : "▶"}</span>
            {!leftOpen && <span className="rb-vertical-tag">SUBCONJUNTOS</span>}
          </button>

          <div className="rb-rail-inner">
            <div className="rb-panel-head">
              <span>ARQUITECTURA DE PIEZAS</span>
              <div className="rb-panel-head-meta">
                {hiddenIds.size > 0 && (
                  <button
                    type="button"
                    className="rb-inline-link"
                    onClick={() => setHiddenIds(new Set())}
                  >
                    VER TODAS ({hiddenIds.size})
                  </button>
                )}
                <strong>{filteredParts.length}/{modelStats.partsCount}</strong>
              </div>
            </div>

            {/* Search Input */}
            <div className="rb-search-row">
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="BUSCAR PIEZA (HALO, DRS, FRENO)..."
                className="rb-search-input"
                aria-label="Filtrar piezas del monoplaza"
              />
              {searchQuery && (
                <button
                  type="button"
                  className="rb-clear-search"
                  onClick={() => setSearchQuery("")}
                  aria-label="Limpiar búsqueda"
                >
                  ✕
                </button>
              )}
            </div>

            {/* Category Filter Tabs */}
            <div className="rb-cat-tabs" role="tablist">
              {CATEGORY_FILTERS.map((cf) => (
                <button
                  key={cf.id}
                  type="button"
                  className={`rb-cat-tab ${categoryFilter === cf.id ? "active" : ""}`}
                  onClick={() => setCategoryFilter(cf.id)}
                >
                  {cf.label}
                </button>
              ))}
            </div>

            {/* Scrollable Ruled Part Directory */}
            <div className="rb-parts-scroll">
              {filteredParts.map((part) => {
                const isSel = part.id === selectedPartId;
                const isHov = part.id === hoveredPartId;
                const isDetached = detachedIds.has(part.id);
                const isHidden = hiddenIds.has(part.id);

                return (
                  <div
                    key={part.id}
                    className={`rb-part-row ${isSel ? "is-selected" : ""} ${
                      isHov ? "is-hovered" : ""
                    } ${isHidden ? "is-hidden" : ""}`}
                    onClick={() => handleSelectFromList(part)}
                    onDoubleClick={() => {
                      handleSelectFromList(part);
                      focusOnPart(part);
                    }}
                    onMouseEnter={() => handleHoverFromList(part)}
                    onMouseLeave={() => handleHoverFromList(null)}
                  >
                    <div className="rb-part-main">
                      <span className="rb-part-cat">
                        {(isSel || isDetached) && <i className="rb-green-dot" />}
                        {part.category}
                      </span>
                      <span className="rb-part-name">{part.name}</span>
                    </div>

                    <div className="rb-part-controls">
                      <button
                        type="button"
                        className={`rb-micro-btn ${isDetached ? "active" : ""}`}
                        onClick={(e) => togglePartDetached(part.id, e)}
                        title={
                          isDetached
                            ? "Acoplar pieza a posición base"
                            : "Desacoplar solo esta pieza"
                        }
                      >
                        ↗
                      </button>
                      <button
                        type="button"
                        className={`rb-micro-btn ${isHidden ? "muted" : ""}`}
                        onClick={(e) => togglePartHidden(part.id, e)}
                        title={isHidden ? "Mostrar pieza en 3D" : "Ocultar capa en 3D"}
                      >
                        {isHidden ? "○" : "◉"}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="rb-rail-foot">
              <span>CLIC: INSPECCIONAR · DOBLE CLIC: ENFOCAR</span>
            </div>
          </div>
        </aside>

        {/* ==================== RIGHT DOCKED METROLOGY & TELEMETRY INSPECTOR ==================== */}
        <aside className={`rb-right-rail ${rightOpen ? "is-open" : "is-collapsed"}`}>
          <button
            type="button"
            className="rb-rail-toggle right"
            onClick={() => setRightOpen((v) => !v)}
            title={rightOpen ? "Ocultar inspector técnico" : "Abrir inspector técnico"}
          >
            <span>{rightOpen ? "▶" : "◀"}</span>
            {!rightOpen && <span className="rb-vertical-tag">INSPECTOR</span>}
          </button>

          <div className="rb-rail-inner">
            {selectedPart ? (
              /* ---------- SELECTED PART INSPECTOR ---------- */
              <div className="rb-inspector-content">
                <button
                  type="button"
                  className="rb-back-overview"
                  onClick={() => {
                    setSelectedPartId(null);
                    setIsolateSelected(false);
                  }}
                >
                  <span>← VISTA GENERAL DEL MONOPLAZA</span>
                </button>

                <div className="rb-part-hero-head">
                  <span className="rb-eyebrow">
                    <i className="rb-green-dot" /> {selectedPart.category}
                  </span>
                  <h2 className="rb-inspector-title">{selectedPart.name}</h2>
                </div>

                {/* 2x2 Ruled CAD Metrology Matrix */}
                <div className="rb-metric-matrix">
                  <div className="rb-metric-cell">
                    <span>COTAS BOX3 (X·Y·Z)</span>
                    <strong>
                      {selectedPart.dimensions.x.toFixed(2)} ×{" "}
                      {selectedPart.dimensions.y.toFixed(2)} ×{" "}
                      {selectedPart.dimensions.z.toFixed(2)} m
                    </strong>
                  </div>
                  <div className="rb-metric-cell">
                    <span>DENSIDAD GEOMÉTRICA</span>
                    <strong>{selectedPart.triangles.toLocaleString()} tris</strong>
                  </div>
                  <div className="rb-metric-cell">
                    <span>DESPLAZAMIENTO ACTUAL</span>
                    <strong className="rb-text-green">+{selectedDisplacement} m</strong>
                  </div>
                  <div className="rb-metric-cell">
                    <span>CENTROIDE (M)</span>
                    <strong>
                      {selectedPart.worldOrigin.x.toFixed(2)},{" "}
                      {selectedPart.worldOrigin.y.toFixed(2)},{" "}
                      {selectedPart.worldOrigin.z.toFixed(2)}
                    </strong>
                  </div>
                </div>

                {/* Subsystem Operational Telemetry Block */}
                {selectedProfile && (
                  <div className="rb-telemetry-card">
                    <div className="rb-telemetry-head">
                      <span>{selectedProfile.sensorCode}</span>
                    </div>

                    <div className="rb-telemetry-kpis">
                      <div>
                        <span>{selectedProfile.metricA.label}</span>
                        <strong>{selectedProfile.metricA.value}</strong>
                      </div>
                      <div>
                        <span>{selectedProfile.metricB.label}</span>
                        <strong>{selectedProfile.metricB.value}</strong>
                      </div>
                      <div>
                        <span>{selectedProfile.metricC.label}</span>
                        <strong>{selectedProfile.metricC.value}</strong>
                      </div>
                    </div>

                    <div className="rb-sparkline-box">
                      <svg viewBox="0 0 280 52" className="rb-sparkline-svg" preserveAspectRatio="none">
                        <line x1="0" y1="16" x2="280" y2="16" stroke="currentColor" strokeOpacity="0.14" />
                        <line x1="0" y1="34" x2="280" y2="34" stroke="currentColor" strokeOpacity="0.14" />
                        <path
                          d={selectedProfile.sparkline}
                          fill="none"
                          stroke="#357f46"
                          strokeWidth="2"
                        />
                      </svg>
                      <div className="rb-telemetry-foot">
                        <i className="rb-green-dot" />
                        <span>{selectedProfile.status}</span>
                      </div>
                    </div>
                  </div>
                )}

                {/* Component Direct Equipment Actions */}
                <div className="rb-action-stack">
                  <button
                    type="button"
                    className="rb-equip-btn primary"
                    onClick={() => focusOnPart(selectedPart)}
                  >
                    ENFOCAR CÁMARA EN PIEZA
                  </button>
                  <button
                    type="button"
                    className={`rb-equip-btn ${isolateSelected ? "is-active" : ""}`}
                    onClick={() => {
                      setActiveGroup(null);
                      setIsolateSelected((v) => !v);
                    }}
                  >
                    {isolateSelected
                      ? "RAYOS X AISLADO: ACTIVO"
                      : "AISLAR PIEZA (RAYOS X)"}
                  </button>
                  <button
                    type="button"
                    className={`rb-equip-btn ${
                      detachedIds.has(selectedPart.id) ? "is-active" : ""
                    }`}
                    onClick={() => togglePartDetached(selectedPart.id)}
                  >
                    {detachedIds.has(selectedPart.id)
                      ? "ACOPLAR PIEZA A ENSAMBLAJE"
                      : "DESACOPLAR SOLO ESTA PIEZA"}
                  </button>
                  <button
                    type="button"
                    className="rb-equip-btn"
                    onClick={() => togglePartHidden(selectedPart.id)}
                  >
                    {hiddenIds.has(selectedPart.id)
                      ? "MOSTRAR PIEZA EN ESCENA"
                      : "OCULTAR PIEZA TEMPORALMENTE"}
                  </button>
                </div>
              </div>
            ) : (
              /* ---------- GLOBAL VEHICLE OVERVIEW INSPECTOR ---------- */
              <div className="rb-inspector-content">
                <div className="rb-panel-head">
                  <span>TELEMETRÍA DE ENSAMBLAJE</span>
                  <span className="rb-text-green">● EN LÍNEA</span>
                </div>

                <div className="rb-part-hero-head">
                  <span className="rb-eyebrow">PLATAFORMA MONOPLAZA // 2026</span>
                  <h1 className="rb-inspector-title">{title}</h1>
                  <p className="rb-inspector-sub">
                    Haz clic sobre cualquier superficie del monoplaza para inspeccionar su
                    geometría, aislar subsistemas en Rayos X o desacoplar piezas individuales.
                  </p>
                </div>

                {/* Lightweight je.md Stat Numerals */}
                <div className="rb-stat-pair">
                  <div className="rb-stat-box">
                    <div className="rb-stat-num">
                      {modelStats.partsCount}
                      <span>+</span>
                    </div>
                    <small>ZONAS ANATÓMICAS</small>
                  </div>
                  <div className="rb-stat-box">
                    <div className="rb-stat-num">
                      {Math.round(modelStats.totalTriangles / 1000)}
                      <span>k</span>
                    </div>
                    <small>TRIÁNGULOS CAD</small>
                  </div>
                </div>

                {/* Quick Engineering Package Isolation Matrix */}
                <div className="rb-section-block">
                  <div className="rb-section-label">
                    <span>AISLAR PAQUETE FUNCIONAL (RAYOS X)</span>
                    {activeGroup && (
                      <button
                        type="button"
                        className="rb-inline-link"
                        onClick={() => setActiveGroup(null)}
                      >
                        LIMPIAR
                      </button>
                    )}
                  </div>
                  <div className="rb-group-grid">
                    {ENGINEERING_GROUPS.map((grp) => (
                      <button
                        key={grp.id}
                        type="button"
                        className={`rb-group-card ${
                          activeGroup === grp.id ? "is-active" : ""
                        }`}
                        onClick={() => handleToggleEngineeringGroup(grp.id)}
                      >
                        <strong>{grp.label}</strong>
                        <small>{grp.sub}</small>
                      </button>
                    ))}
                  </div>
                </div>

                {/* 3-Axis Independent Explosion Multipliers */}
                <div className="rb-section-block">
                  <div className="rb-section-label">
                    <span>VECTORES DE DESPIECE POR EJE</span>
                    <button
                      type="button"
                      className="rb-inline-link"
                      onClick={() =>
                        setAxisMult({ radial: 1.0, vertical: 1.0, longitudinal: 1.0 })
                      }
                    >
                      1.0× BASE
                    </button>
                  </div>

                  <div className="rb-axis-controls">
                    <label className="rb-axis-row">
                      <div>
                        <span>RADIAL / LATERAL (RUEDAS Y PONTONES)</span>
                        <strong>{axisMult.radial.toFixed(1)}×</strong>
                      </div>
                      <input
                        type="range"
                        min="0"
                        max="2"
                        step="0.1"
                        value={axisMult.radial}
                        onChange={(e) =>
                          setAxisMult((m) => ({ ...m, radial: Number(e.target.value) }))
                        }
                        className="rb-mini-range"
                      />
                    </label>

                    <label className="rb-axis-row">
                      <div>
                        <span>ELEVACIÓN VERTICAL (HALO Y CUBIERTA)</span>
                        <strong>{axisMult.vertical.toFixed(1)}×</strong>
                      </div>
                      <input
                        type="range"
                        min="0"
                        max="2"
                        step="0.1"
                        value={axisMult.vertical}
                        onChange={(e) =>
                          setAxisMult((m) => ({ ...m, vertical: Number(e.target.value) }))
                        }
                        className="rb-mini-range"
                      />
                    </label>

                    <label className="rb-axis-row">
                      <div>
                        <span>LONGITUDINAL (MORRO Y ALERONES)</span>
                        <strong>{axisMult.longitudinal.toFixed(1)}×</strong>
                      </div>
                      <input
                        type="range"
                        min="0"
                        max="2"
                        step="0.1"
                        value={axisMult.longitudinal}
                        onChange={(e) =>
                          setAxisMult((m) => ({
                            ...m,
                            longitudinal: Number(e.target.value),
                          }))
                        }
                        className="rb-mini-range"
                      />
                    </label>
                  </div>
                </div>
              </div>
            )}
          </div>
        </aside>

        {/* ==================== FLOATING RAYCASTER CURSOR TOOLTIP ==================== */}
        <div
          ref={tooltipRef}
          className={`rb-cursor-tooltip ${hoveredPart ? "visible" : ""}`}
        >
          {hoveredPart && (
            <>
              <span className="rb-tt-cat">{hoveredPart.category}</span>
              <strong className="rb-tt-name">{hoveredPart.name}</strong>
              <div className="rb-tt-meta">
                <span>
                  {hoveredPart.dimensions.x.toFixed(2)}×{hoveredPart.dimensions.y.toFixed(2)}×
                  {hoveredPart.dimensions.z.toFixed(2)} M
                </span>
                <span>CLIC: INSPECCIONAR</span>
              </div>
            </>
          )}
        </div>

        {/* ==================== LOADING & ERROR OVERLAYS ==================== */}
        {loading && (
          <div className="rb-modal-overlay">
            <div className="rb-status-panel">
              <div className="rb-status-top">
                <i className="rb-green-dot" />
                <span>PROCESANDO ENSAMBLAJE 3D // {loadPercent}%</span>
              </div>
              <div className="rb-load-track">
                <div
                  className="rb-load-fill"
                  style={{ width: `${Math.max(loadPercent, 8)}%` }}
                />
              </div>
              <p>
                Segmentando islas conectadas de triángulos (DSU 0.2 mm), calculando volúmenes
                THREE.Box3 y calibrando cámaras del monoplaza.
              </p>
            </div>
          </div>
        )}

        {errorMsg && (
          <div className="rb-modal-overlay">
            <div className="rb-status-panel">
              <div className="rb-status-top">
                <span>ERROR DE LECTURA GEOMÉTRICA</span>
              </div>
              <p>{errorMsg}</p>
              <button
                type="button"
                className="rb-equip-btn primary"
                onClick={() => fileInputRef.current?.click()}
              >
                SELECCIONAR ARCHIVO .GLB LOCAL
              </button>
            </div>
          </div>
        )}

        {/* ==================== BOTTOM KINEMATICS & VIEWPORT INSTRUMENT DOCK ==================== */}
        <footer className="rb-bottom-dock">
          <div className="rb-dock-primary">
            <button
              type="button"
              className="rb-explode-trigger"
              onClick={handleToggleMasterExplode}
              disabled={loading || !!errorMsg}
            >
              {sliderValue >= 50 ? "ENSAMBLAR [0%]" : "DESMONTAR [100%]"}
            </button>
            <button
              type="button"
              className={`rb-square-ctrl ${autoCycle ? "is-active" : ""}`}
              onClick={() => setAutoCycle((c) => !c)}
              disabled={loading || !!errorMsg}
              title={
                autoCycle
                  ? "Pausar ciclo automático de despiece"
                  : "Iniciar ciclo continuo de despiece"
              }
              aria-label="Alternar ciclo automático de despiece"
            >
              {autoCycle ? "❚❚" : "▶"}
            </button>
          </div>

          {/* Ruled Precision Master Slider */}
          <div className="rb-dock-slider-zone">
            <div className="rb-slider-meta-row">
              <span>DESPIECE MAESTRO DEL VEHÍCULO</span>
              <div className="rb-quick-percents">
                {[0, 25, 50, 75, 100].map((pct) => (
                  <button
                    key={pct}
                    type="button"
                    className={`rb-pct-chip ${sliderValue === pct ? "active" : ""}`}
                    onClick={() => setMasterExplode(pct)}
                    disabled={loading}
                  >
                    {pct}%
                  </button>
                ))}
                <strong className="rb-pct-readout">{sliderValue}%</strong>
              </div>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              step={1}
              value={sliderValue}
              onChange={(e) => setMasterExplode(Number(e.target.value))}
              disabled={loading || !!errorMsg}
              className="rb-master-range"
              aria-label="Porcentaje maestro de vista explosionada"
            />
          </div>

          {/* Viewport Instrument Switches */}
          <div className="rb-dock-tools">
            <button
              type="button"
              className={`rb-tool-btn ${showGuides ? "is-active" : ""}`}
              onClick={() => setShowGuides((v) => !v)}
              title="Mostrar u ocultar vectores verdes de despiece"
            >
              VECTORES
            </button>
            <button
              type="button"
              className={`rb-tool-btn ${globalXray ? "is-active" : ""}`}
              onClick={() => setGlobalXray((v) => !v)}
              title="Modo Rayos X traslúcido sobre carrocería"
            >
              RAYOS X
            </button>
            <button
              type="button"
              className={`rb-tool-btn ${wireframeMode ? "is-active" : ""}`}
              onClick={() => setWireframeMode((v) => !v)}
              title="Superponer malla poligonal CAD"
            >
              MALLA
            </button>
            <button
              type="button"
              className={`rb-tool-btn ${showDatumCage ? "is-active" : ""}`}
              onClick={() => setShowDatumCage((v) => !v)}
              title="Mostrar u ocultar cotas de suelo"
            >
              COTAS
            </button>
            <button
              type="button"
              className={`rb-tool-btn ${autoOrbit ? "is-active" : ""}`}
              onClick={() => setAutoOrbit((v) => !v)}
              title="Rotación orbital continua de 360 grados"
            >
              {autoOrbit ? "GIRO: ON" : "GIRO"}
            </button>
            <button
              type="button"
              className="rb-tool-btn"
              onClick={handleResetAll}
              title="Restablecer cámara, ejes, piezas ocultas y despiece"
            >
              ORIGEN
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
}
