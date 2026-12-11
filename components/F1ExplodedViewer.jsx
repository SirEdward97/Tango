"use client";

import React, { useEffect, useRef, useState, useCallback, useMemo } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/addons/loaders/DRACOLoader.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { buildExplodedVehicle } from "@/utils/explodeGeometry";
import { buildF1PowerUnit2026 } from "@/utils/buildF1PowerUnit2026";
import {
  CATEGORY_FILTERS,
  PU_CATEGORY_FILTERS,
  ENGINEERING_GROUPS,
  PU_ENGINEERING_GROUPS,
  BODYWORK_SHROUD_IDS,
  matchCategoryFilter,
  matchEngineeringGroup,
  getPartTelemetryProfile,
} from "@/utils/f1TelemetryProfiles";
import GrainyMonochromeLight from "@/components/GrainyMonochromeLight";
import { useHandTracking } from "@/utils/useHandTracking";

const CAR_CAMERA_PRESETS = [
  { id: "iso", label: "ISO 3/4" },
  { id: "front", label: "FRONTAL" },
  { id: "cockpit", label: "CABINA" },
  { id: "side", label: "PERFIL" },
  { id: "rear", label: "TRASERA" },
  { id: "top", label: "PLANTA" },
];

const PU_CAMERA_PRESETS = [
  { id: "iso", label: "ISO MOTOR" },
  { id: "front", label: "ERS / FRENTE" },
  { id: "cockpit", label: "VALLE V90°" },
  { id: "side", label: "PERFIL C5" },
  { id: "rear", label: "TURBO / ESC." },
  { id: "top", label: "PLANTA PU" },
];

const CURSOR_RING_RADIUS = 16;
const CURSOR_RING_CIRCUMFERENCE = 2 * Math.PI * CURSOR_RING_RADIUS;
const PIVOT_TRANSLATION_DAMPING = 0.86;
const PIVOT_ROTATION_LERP = 0.16;
const PIVOT_POSITION_LIMIT = 4.2;
const PIVOT_VELOCITY_EPSILON = 0.00001;

const ASSEMBLY_MODES = [
  { id: "combined", label: "AUTO + MOTOR C5" },
  { id: "engine", label: "BANCO MOTOR C5" },
  { id: "chassis", label: "SOLO CHASIS" },
];

const GESTURE_MANUAL_CARDS = [
  {
    id: "pinch1",
    title: "02 // PINZA CON 1 MANO",
    tag: "MOVER / TRASLACIÓN XZ",
    description:
      "Junta pulgar e índice (gesto OK manteniendo los demás dedos levantados) para arrastrar el monoplaza y el motor FIA C5; al soltar, el conjunto se desliza y frena.",
    icon: (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <circle cx="9.5" cy="11.5" r="3.5" stroke="currentColor" strokeWidth="1.5" />
        <circle cx="9.5" cy="11.5" r="1.2" fill="#357f46" />
        <path
          d="M13 10.5L15.5 4.5M14.5 12L18 6M15 14L19.5 9.5M9.5 15C9.5 18.5 11.8 20.5 15 20.5"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="square"
        />
      </svg>
    ),
  },
  {
    id: "swipe1",
    title: "03 // SWIPE HORIZONTAL (MANO ABIERTA RÁPIDA — ROTAR 90°)",
    tag: "GIRO ±90°",
    description:
      "Desliza rápidamente una mano abierta hacia la derecha o la izquierda para rotar el monoplaza o el Banco Motor C5 en pasos fluidos de 90°.",
    icon: (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path
          d="M4 12H20M16 8L20 12L16 16M8 8L4 12L8 16"
          stroke="#357f46"
          strokeWidth="1.6"
          strokeLinecap="square"
        />
        <line x1="12" y1="5" x2="12" y2="19" stroke="currentColor" strokeWidth="1.2" strokeDasharray="2 2" />
      </svg>
    ),
  },
  {
    id: "pinch2",
    title: "04 // DOBLE PINZA (2 MANOS)",
    tag: "DESPIECE 0%–100%",
    description:
      "Haz pinza con ambas manos simultáneamente y sepáralas o júntalas para abrir o cerrar el despiece del chasis y la Unidad de Potencia.",
    icon: (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <circle cx="5.5" cy="12" r="2.6" stroke="currentColor" strokeWidth="1.5" />
        <circle cx="18.5" cy="12" r="2.6" stroke="currentColor" strokeWidth="1.5" />
        <line
          x1="8.8"
          y1="12"
          x2="15.2"
          y2="12"
          stroke="#357f46"
          strokeWidth="1.6"
          strokeDasharray="2 2"
        />
        <path d="M10.2 9.8L8.2 12L10.2 14.2M13.8 9.8L15.8 12L13.8 14.2" stroke="#357f46" strokeWidth="1.4" />
      </svg>
    ),
  },
  {
    id: "zoom2",
    title: "05 // ZOOM (2 MANOS ABIERTAS)",
    tag: "ACERCAR / ALEJAR CÁMARA",
    description:
      "Muestra ambas manos abiertas (4 o 5 dedos extendidos sin pinza): sepáralas para acercar el zoom macro al conjunto o júntalas para alejar la cámara.",
    icon: (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path
          d="M4.5 14.5V8.5M6.5 14V7M8.5 14.5V8.5M4.5 14.5C4.5 16.5 5.5 17.5 7 17.5H8.5"
          stroke="currentColor"
          strokeWidth="1.35"
          strokeLinecap="square"
        />
        <path
          d="M15.5 14.5V8.5M17.5 14V7M19.5 14.5V8.5M19.5 14.5C19.5 16.5 18.5 17.5 17 17.5H15.5"
          stroke="currentColor"
          strokeWidth="1.35"
          strokeLinecap="square"
        />
        <line x1="9.8" y1="12" x2="14.2" y2="12" stroke="#357f46" strokeWidth="1.6" />
        <circle cx="12" cy="12" r="1.4" fill="#357f46" />
      </svg>
    ),
  },
  {
    id: "point1",
    title: "06 // ÍNDICE + GATILLO PULGAR",
    tag: "CURSOR + CLIC PULGAR",
    description:
      "Levanta el dedo índice para activar de inmediato el cursor sobre el modelo 3D y presiona el pulgar contra el índice (gatillo) para seleccionar la pieza.",
    icon: (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <circle cx="10.5" cy="4.5" r="2.2" stroke="#357f46" strokeWidth="1.5" />
        <path
          d="M10.5 6.8V14.5M10.5 11.5H16.5V16.5C16.5 19 14.5 20.5 11.5 20.5H9.5C7 20.5 5.5 18.8 5.5 16.2V13.5L9.5 11.5"
          stroke="currentColor"
          strokeWidth="1.45"
          strokeLinecap="square"
        />
        <circle cx="9.5" cy="11.5" r="1.5" fill="#357f46" />
      </svg>
    ),
  },
  {
    id: "snap1",
    title: "07 // CHASQUIDO (PULGAR + MEDIO)",
    tag: "DESACOPLE / EXPLOSIÓN",
    description:
      "Junta pulgar y dedo medio y chasquea: desacopla o acopla al instante la pieza seleccionada ('Iron Man'), o alterna 0% ↔ 100% todo el conjunto si no hay selección.",
    icon: (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path
          d="M9 14L13 10M11.5 18.5C8.5 18.5 6.5 16.5 6.5 13.8V11.5L11 8.5"
          stroke="currentColor"
          strokeWidth="1.4"
          strokeLinecap="square"
        />
        <path
          d="M14.5 4L13.5 7M18.5 5.5L16 7.8M20 9.8L17 10.2"
          stroke="#357f46"
          strokeWidth="1.6"
          strokeLinecap="square"
        />
        <circle cx="14" cy="9.5" r="1.6" fill="#357f46" />
      </svg>
    ),
  },
  {
    id: "thumbs1",
    title: "08 // PULGAR ARRIBA / ABAJO (CAMBIAR MODO DE ENSAMBLAJE)",
    tag: "AUTO+PU ↔ MOTOR C5 ↔ CHASIS",
    description:
      "Cierra los 4 dedos y sostén el pulgar arriba (0.25 s) para avanzar al siguiente modo de ensamblaje, o pulgar abajo para volver al modo anterior.",
    icon: (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path
          d="M9.5 10.5V5.5C9.5 4.4 10.4 3.5 11.5 3.5V10.5H17.5V17.5H8.5V10.5H9.5Z"
          stroke="currentColor"
          strokeWidth="1.4"
          strokeLinecap="square"
        />
        <path d="M5 9.5V17.5" stroke="#357f46" strokeWidth="2" strokeLinecap="square" />
        <path d="M19.5 7.5L21 9L19.5 10.5" stroke="#357f46" strokeWidth="1.4" />
      </svg>
    ),
  },
];

/**
 * Construye una jaula perimetral de metrología FIA en la cota del suelo (THREE.LineSegments).
 */
function createFloorDatumCage(targetBox, floorY, isLightStage) {
  const spanX = Math.max(targetBox.max.x - targetBox.min.x, 0.4);
  const spanZ = Math.max(targetBox.max.z - targetBox.min.z, 0.4);
  const padX = spanX * 0.14;
  const padZ = spanZ * 0.12;
  const minX = targetBox.min.x - padX;
  const maxX = targetBox.max.x + padX;
  const minZ = targetBox.min.z - padZ;
  const maxZ = targetBox.max.z + padZ;
  const cx = (minX + maxX) * 0.5;
  const cz = (minZ + maxZ) * 0.5;
  const y = floorY + 0.004;

  const tickX = (maxX - minX) * 0.14;
  const tickZ = (maxZ - minZ) * 0.14;
  const postH = Math.min(0.18, Math.max(spanX, spanZ) * 0.06);

  const pts = [
    minX, y, minZ, minX + tickX, y, minZ,
    minX, y, minZ, minX, y, minZ + tickZ,
    maxX, y, minZ, maxX - tickX, y, minZ,
    maxX, y, minZ, maxX, y, minZ + tickZ,
    minX, y, maxZ, minX + tickX, y, maxZ,
    minX, y, maxZ, minX, y, maxZ - tickZ,
    maxX, y, maxZ, maxX - tickX, y, maxZ,
    maxX, y, maxZ, maxX, y, maxZ - tickZ,
    cx, y, minZ - padZ * 0.45, cx, y, minZ + tickZ * 0.6,
    cx, y, maxZ - tickZ * 0.6, cx, y, maxZ + padZ * 0.45,
    minX - padX * 0.45, y, cz, minX + tickX * 0.6, y, cz,
    maxX - tickX * 0.6, y, cz, maxX + padX * 0.45, y, cz,
    minX, y, minZ, minX, y + postH, minZ,
    maxX, y, minZ, maxX, y + postH, minZ,
    minX, y, maxZ, minX, y + postH, maxZ,
    maxX, y, maxZ, maxX, y + postH, maxZ,
  ];

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
  const mat = new THREE.LineBasicMaterial({
    color: isLightStage ? 0x595959 : 0x6e6e6e,
    transparent: true,
    opacity: 0.78,
  });
  return new THREE.LineSegments(geo, mat);
}

/**
 * Calcula los 6 ángulos de cámara de ingeniería para el monoplaza completo.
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
      ? new THREE.Vector3(-frontSign, 0, 0)
      : new THREE.Vector3(0, 0, frontSign);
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
        .addScaledVector(frontVec, maxDim * 0.24)
        .addScaledVector(rightVec, -maxDim * 0.44)
        .addScaledVector(upVec, size.y * 1.24),
      target: center
        .clone()
        .addScaledVector(frontVec, -maxDim * 0.08)
        .addScaledVector(upVec, size.y * 0.24),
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
 * Calcula 6 ángulos macro específicos para el Banco de Ensayo de la Unidad de Potencia FIA 2026 (Art. C5).
 */
function buildPuCameraPresetMap(puBox, orient) {
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  puBox.getSize(size);
  puBox.getCenter(center);

  const maxDim = Math.max(size.x, size.y, size.z, 0.8);
  const longAxis = orient?.longAxis || "z";
  const frontSign = orient?.frontSign || 1;

  const frontVec =
    longAxis === "z"
      ? new THREE.Vector3(0, 0, frontSign)
      : new THREE.Vector3(frontSign, 0, 0);
  const upVec = new THREE.Vector3(0, 1, 0);
  // Derecha del piloto (+Y_FIA)
  const rightVec = new THREE.Vector3().crossVectors(frontVec, upVec).normalize();

  return {
    iso: {
      pos: center
        .clone()
        .addScaledVector(frontVec, maxDim * 0.92)
        .addScaledVector(rightVec, -maxDim * 1.02)
        .addScaledVector(upVec, maxDim * 0.56),
      target: center.clone().addScaledVector(upVec, size.y * 0.06),
    },
    front: {
      pos: center
        .clone()
        .addScaledVector(frontVec, maxDim * 1.24)
        .addScaledVector(rightVec, -maxDim * 0.26)
        .addScaledVector(upVec, maxDim * 0.38),
      target: center.clone().addScaledVector(frontVec, maxDim * 0.12),
    },
    cockpit: {
      pos: center
        .clone()
        .addScaledVector(frontVec, maxDim * 0.34)
        .addScaledVector(rightVec, -maxDim * 0.62)
        .addScaledVector(upVec, maxDim * 0.86),
      target: center.clone().addScaledVector(upVec, size.y * 0.16),
    },
    side: {
      pos: center
        .clone()
        .addScaledVector(rightVec, -maxDim * 1.38)
        .addScaledVector(upVec, maxDim * 0.28),
      target: center.clone(),
    },
    rear: {
      pos: center
        .clone()
        .addScaledVector(frontVec, -maxDim * 1.18)
        .addScaledVector(rightVec, maxDim * 0.64)
        .addScaledVector(upVec, maxDim * 0.46),
      target: center.clone().addScaledVector(frontVec, -maxDim * 0.14),
    },
    top: {
      pos: center
        .clone()
        .addScaledVector(upVec, maxDim * 1.62)
        .addScaledVector(frontVec, -maxDim * 0.04),
      target: center.clone(),
    },
  };
}

/**
 * Sincroniza de forma determinista visibilidad, modo de ensamblaje, Capó Rayos X, Wireframe, Selección y Hover.
 */
function applyMaterialStates(
  parts,
  {
    assemblyMode,
    selectedPartId,
    hoveredPartId,
    isolateSelected,
    activeGroup,
    globalXray,
    capoXray,
    wireframeMode,
    hiddenIds,
    stageTheme,
  }
) {
  const hasGroupIsolation = !!activeGroup;
  const hasPartIsolation = isolateSelected && !!selectedPartId;

  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    const hiddenByMode =
      (assemblyMode === "engine" && !p.isPowerUnit) ||
      (assemblyMode === "chassis" && !!p.isPowerUnit);
    const isHidden = hiddenByMode || hiddenIds.has(p.id);

    p.mesh.visible = !isHidden;
    if (isHidden) {
      p.isGhost = false;
      continue;
    }

    let isGhost = false;
    if (hasGroupIsolation) {
      isGhost = !matchEngineeringGroup(p, activeGroup);
    } else if (hasPartIsolation) {
      isGhost = p.id !== selectedPartId;
    } else if (globalXray) {
      isGhost = p.id !== selectedPartId && p.id !== hoveredPartId;
    } else if (assemblyMode === "combined" && capoXray) {
      isGhost = !p.isPowerUnit && BODYWORK_SHROUD_IDS.has(p.id) && p.id !== selectedPartId;
    }

    p.isGhost = isGhost;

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
        if (assemblyMode === "combined" && capoXray && !hasGroupIsolation && !hasPartIsolation && !globalXray) {
          m.opacity = stageTheme === "light" ? 0.19 : 0.15;
        } else if (globalXray && !hasGroupIsolation && !hasPartIsolation) {
          m.opacity = stageTheme === "light" ? 0.24 : 0.2;
        } else {
          m.opacity = stageTheme === "light" ? 0.13 : 0.09;
        }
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
  const handCursorRef = useRef(null);
  const handCursorArcRef = useRef(null);
  const fileInputRef = useRef(null);

  const engineRef = useRef({
    renderer: null,
    scene: null,
    camera: null,
    controls: null,
    floorMesh: null,
    gridHelper: null,
    carDatumCage: null,
    puDatumCage: null,
    parts: [],
    orient: null,
    carBox: null,
    puBox: null,
    mmScale: 0.001,
    carPresets: null,
    puPresets: null,
    assemblyPivot: null,
    vehicleRoot: null,
    puRoot: null,
    guideLines: null,
    hoverBoxHelper: null,
    selectedBoxHelper: null,
    hoveredMesh: null,
    assemblyMode: "combined",
    linkPuExplode: true,
    targetProgress: 0,
    currentProgress: 0,
    puTargetProgress: 0,
    puCurrentProgress: 0,
    autoCycle: false,
    cyclePhase: 0,
    autoOrbit: false,
    handTrackingEnabled: false,
    pivotVelocity: new THREE.Vector3(0, 0, 0),
    targetPivotRotY: 0,
    zoomTargetDist: null,
    gestureAnchor: {
      mode: "none",
    },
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
  const [sceneEpoch, setSceneEpoch] = useState(0);
  const [activeFileName, setActiveFileName] = useState("2026_redbull_rb22.glb");
  const [loading, setLoading] = useState(true);
  const [loadPercent, setLoadPercent] = useState(0);
  const [errorMsg, setErrorMsg] = useState(null);
  const [partsList, setPartsList] = useState([]);
  const [modelStats, setModelStats] = useState({
    partsCount: 0,
    carPartsCount: 0,
    puPartsCount: 0,
    totalTriangles: 0,
    puTriangles: 0,
    mode: "",
    carDims: { length: 0, width: 0, height: 0 },
    puDimsMm: { length: 1704, width: 942, height: 516 },
  });

  // Workbench UI & 3D state
  const [stageTheme, setStageTheme] = useState("dark");
  const [assemblyMode, setAssemblyMode] = useState("combined"); // "combined" | "engine" | "chassis"
  const [activeCamera, setActiveCamera] = useState("iso");

  // Explosion sliders (Chassis + Power Unit C5)
  const [sliderValue, setSliderValue] = useState(0);
  const [puSliderValue, setPuSliderValue] = useState(0);
  const [linkPuExplode, setLinkPuExplode] = useState(true);

  const [autoCycle, setAutoCycle] = useState(false);
  const [autoOrbit, setAutoOrbit] = useState(false);
  const [handTrackingEnabled, setHandTrackingEnabled] = useState(false);
  const [showGestureManual, setShowGestureManual] = useState(false);
  const hasAutoOpenedManualRef = useRef(false);

  const { videoRef, overlayCanvasRef, handRef, gestureLabel } =
    useHandTracking(handTrackingEnabled);

  const handleToggleHandTracking = useCallback(() => {
    setHandTrackingEnabled((prev) => {
      const next = !prev;
      if (next && !hasAutoOpenedManualRef.current) {
        hasAutoOpenedManualRef.current = true;
        setShowGestureManual(true);
      }
      return next;
    });
  }, []);

  // Calibración visual en vivo: identifica qué tarjeta del manual coincide con gestureLabel
  const activeGestureCardId = useMemo(() => {
    if (!handTrackingEnabled || !gestureLabel) return null;
    if (gestureLabel.includes("CHASQUIDO")) return "snap1";
    if (gestureLabel.includes("SWIPE")) return "swipe1";
    if (gestureLabel.includes("CLIC PULGAR") || gestureLabel.includes("APUNTANDO")) {
      return "point1";
    }
    if (gestureLabel.includes("PULGAR")) return "thumbs1";
    if (gestureLabel.includes("ZOOM")) return "zoom2";
    if (gestureLabel.includes("2 MANOS")) return "pinch2";
    if (gestureLabel.includes("PINZA (1M)")) return "pinch1";
    if (gestureLabel.includes("ESPERA")) return "open";
    return null;
  }, [handTrackingEnabled, gestureLabel]);

  const [showGuides, setShowGuides] = useState(true);
  const [showDatumCage, setShowDatumCage] = useState(true);
  const [wireframeMode, setWireframeMode] = useState(false);
  const [globalXray, setGlobalXray] = useState(false);
  const [capoXray, setCapoXray] = useState(true); // Muestra el motor C5 integrado bajo carrocería traslúcida al iniciar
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

  const activeCameraPresets =
    assemblyMode === "engine" ? PU_CAMERA_PRESETS : CAR_CAMERA_PRESETS;
  const activeCategoryTabs =
    assemblyMode === "engine" ? PU_CATEGORY_FILTERS : CATEGORY_FILTERS;
  const activeEngineeringGroups =
    assemblyMode === "engine" ? PU_ENGINEERING_GROUPS : ENGINEERING_GROUPS;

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

  const modeScopedParts = useMemo(() => {
    if (assemblyMode === "engine") return partsList.filter((p) => p.isPowerUnit);
    if (assemblyMode === "chassis") return partsList.filter((p) => !p.isPowerUnit);
    return partsList;
  }, [partsList, assemblyMode]);

  const filteredParts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return modeScopedParts.filter((p) => {
      if (!matchCategoryFilter(p, categoryFilter)) return false;
      if (!q) return true;
      const regArt = (p.fiaRegulation?.article || "").toLowerCase();
      return (
        p.name.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        p.id.toLowerCase().includes(q) ||
        regArt.includes(q)
      );
    });
  }, [modeScopedParts, categoryFilter, searchQuery]);

  // Sync mutable refs for 60fps animation loop
  useEffect(() => {
    engineRef.current.assemblyMode = assemblyMode;
  }, [assemblyMode]);

  useEffect(() => {
    engineRef.current.linkPuExplode = linkPuExplode;
  }, [linkPuExplode]);

  useEffect(() => {
    engineRef.current.autoCycle = autoCycle;
  }, [autoCycle]);

  useEffect(() => {
    engineRef.current.autoOrbit = autoOrbit;
  }, [autoOrbit]);

  useEffect(() => {
    engineRef.current.handTrackingEnabled = handTrackingEnabled;
    if (!handTrackingEnabled) {
      engineRef.current.gestureAnchor.mode = "none";
      if (engineRef.current.controls) {
        engineRef.current.controls.enabled = true;
      }
    }
  }, [handTrackingEnabled]);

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

  // Sync material states & datum cages whenever mode, selection, hover, X-ray or theme change
  useEffect(() => {
    const state = engineRef.current;
    if (!state.parts.length) return;
    applyMaterialStates(state.parts, {
      assemblyMode,
      selectedPartId,
      hoveredPartId,
      isolateSelected,
      activeGroup,
      globalXray,
      capoXray,
      wireframeMode,
      hiddenIds,
      stageTheme,
    });

    if (state.carDatumCage) {
      state.carDatumCage.visible = showDatumCage && assemblyMode !== "engine";
    }
    if (state.puDatumCage) {
      state.puDatumCage.visible = showDatumCage && assemblyMode === "engine";
    }

    if (state.selectedBoxHelper) {
      const sel = state.parts.find((p) => p.id === selectedPartId);
      if (sel && sel.mesh.visible) {
        state.selectedBoxHelper.box.setFromObject(sel.mesh);
        state.selectedBoxHelper.visible = true;
      } else {
        state.selectedBoxHelper.visible = false;
      }
    }
  }, [
    partsList,
    assemblyMode,
    selectedPartId,
    hoveredPartId,
    isolateSelected,
    activeGroup,
    globalXray,
    capoXray,
    wireframeMode,
    hiddenIds,
    stageTheme,
    showDatumCage,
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

    if (state.carDatumCage) {
      state.carDatumCage.material.color.setHex(isLight ? 0x595959 : 0x767676);
    }
    if (state.puDatumCage) {
      state.puDatumCage.material.color.setHex(isLight ? 0x595959 : 0x767676);
    }
  }, [stageTheme]);

  // Sync guide lines visibility
  useEffect(() => {
    const gl = engineRef.current.guideLines;
    if (gl) gl.visible = showGuides;
  }, [showGuides]);

  // Camera fly-to helpers
  const flyToPreset = useCallback((presetId, explicitMode = null) => {
    const state = engineRef.current;
    const mode = explicitMode || state.assemblyMode;
    const presetBank = mode === "engine" ? state.puPresets : state.carPresets;
    const preset = presetBank?.[presetId];
    if (!preset) return;
    setActiveCamera(presetId);
    if (state.assemblyPivot) {
      state.assemblyPivot.updateMatrixWorld(true);
      state.camAnim.pos.copy(preset.pos).applyMatrix4(state.assemblyPivot.matrixWorld);
      state.camAnim.target.copy(preset.target).applyMatrix4(state.assemblyPivot.matrixWorld);
    } else {
      state.camAnim.pos.copy(preset.pos);
      state.camAnim.target.copy(preset.target);
    }
    state.camAnim.active = true;
  }, []);

  const focusOnPart = useCallback((part) => {
    const state = engineRef.current;
    if (!part || !state.camera || !state.controls) return;

    if (state.assemblyPivot) {
      state.assemblyPivot.updateMatrixWorld(true);
    }

    const worldBox = new THREE.Box3().setFromObject(part.mesh);
    const pCenter = new THREE.Vector3();
    const pSize = new THREE.Vector3();
    worldBox.getCenter(pCenter);
    worldBox.getSize(pSize);

    const partSpan = Math.max(pSize.x, pSize.y, pSize.z, 0.16);
    const refCenter = new THREE.Vector3();
    if (state.assemblyMode === "engine" && state.puBox) {
      state.puBox.getCenter(refCenter);
    } else if (state.orient?.center) {
      refCenter.copy(state.orient.center);
    } else {
      refCenter.set(0, 0.35, 0);
    }

    if (state.assemblyPivot) {
      state.assemblyPivot.localToWorld(refCenter);
    }

    const outDir = pCenter.clone().sub(refCenter);
    if (outDir.lengthSq() < 0.015) {
      outDir.set(-0.75, 0.52, 0.82);
    }
    outDir.y = Math.max(outDir.y, 0.35);
    outDir.normalize();

    const minFocusDist = part.isPowerUnit ? 0.56 : 1.45;
    const dist = Math.max(partSpan * 2.3, minFocusDist);
    state.camAnim.target.copy(pCenter);
    state.camAnim.pos.copy(pCenter).addScaledVector(outDir, dist);
    state.camAnim.active = true;
    setActiveCamera("");
  }, []);

  const focusOnPartRef = useRef(focusOnPart);
  focusOnPartRef.current = focusOnPart;
  const handDataRef = useRef(handRef);
  handDataRef.current = handRef;
  const togglePartDetachedRef = useRef(null);
  const handleToggleMasterExplodeRef = useRef(null);
  const handleSwitchAssemblyModeRef = useRef(null);

  // Switch between AUTO + MOTOR C5, BANCO MOTOR C5, and SOLO CHASIS
  const handleSwitchAssemblyMode = useCallback(
    (nextMode) => {
      setAssemblyMode(nextMode);
      engineRef.current.assemblyMode = nextMode;
      setCategoryFilter("ALL");
      setActiveGroup(null);
      setIsolateSelected(false);

      // Clear selection if current part belongs to hidden layer
      if (selectedPart) {
        if (
          (nextMode === "engine" && !selectedPart.isPowerUnit) ||
          (nextMode === "chassis" && selectedPart.isPowerUnit)
        ) {
          setSelectedPartId(null);
        }
      }

      flyToPreset("iso", nextMode);
    },
    [selectedPart, flyToPreset]
  );

  handleSwitchAssemblyModeRef.current = handleSwitchAssemblyMode;

  // Initialize Three.js WebGL stage, studio lighting, controls & X-Ray-aware raycasting
  useEffect(() => {
    const containerEl = mountRef.current;
    if (!containerEl) return;

    const state = engineRef.current;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x050505);
    scene.fog = new THREE.FogExp2(0x050505, 0.018);

    const width = containerEl.clientWidth || window.innerWidth;
    const height = containerEl.clientHeight || window.innerHeight - 65;

    const camera = new THREE.PerspectiveCamera(38, width / height, 0.02, 160);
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

    const rimLight = new THREE.DirectionalLight(0xeaeaea, 0.85);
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
    controls.minDistance = 0.32;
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

    // Master Pivot Group: mueve y rota solidariamente vehículo, motor FIA C5, vectores y jaulas metrológicas
    const assemblyPivot = new THREE.Group();
    assemblyPivot.name = "F1_MasterAssemblyPivot";
    assemblyPivot.rotation.order = "YXZ";
    scene.add(assemblyPivot);

    state.renderer = renderer;
    state.scene = scene;
    state.camera = camera;
    state.controls = controls;
    state.floorMesh = floorMesh;
    state.gridHelper = gridHelper;
    state.hoverBoxHelper = hoverBoxHelper;
    state.selectedBoxHelper = selectedBoxHelper;
    state.assemblyPivot = assemblyPivot;

    const raycaster = new THREE.Raycaster();
    const pointerNDC = new THREE.Vector2(-999, -999);
    const queuedPointerNDC = new THREE.Vector2();
    const visibleMeshes = [];
    const raycastHits = [];
    const pendingPicks = [];
    let pointerInside = false;
    let isOrbitDragging = false;
    let downX = 0;
    let downY = 0;

    // Prioriza piezas sólidas visibles detrás de cubiertas fantasma (Rayos X / Capó Traslúcido)
    const pickBestHit = (hits) => {
      if (!hits.length) return null;
      for (let i = 0; i < hits.length; i++) {
        const info = hits[i].object?.userData?.partInfo;
        if (info && !info.isGhost) return hits[i];
      }
      return hits[0];
    };

    const queueMousePick = (e, type) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pendingPicks.push({
        type,
        x: ((e.clientX - rect.left) / rect.width) * 2 - 1,
        y: -((e.clientY - rect.top) / rect.height) * 2 + 1,
      });
    };

    const isObjectVisible = (object) => {
      for (let current = object; current; current = current.parent) {
        if (!current.visible) return false;
      }
      return true;
    };

    const getVisibleHit = (ndc, parts) => {
      visibleMeshes.length = 0;
      for (const part of parts) {
        if (isObjectVisible(part.mesh)) visibleMeshes.push(part.mesh);
      }
      if (!visibleMeshes.length) return null;

      raycaster.setFromCamera(ndc, camera);
      raycastHits.length = 0;
      raycaster.intersectObjects(visibleMeshes, false, raycastHits);
      return pickBestHit(raycastHits);
    };

    const onPointerDown = (e) => {
      downX = e.clientX;
      downY = e.clientY;
      isOrbitDragging = false;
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
        const tx = Math.min(e.clientX - rect.left + 18, Math.max(12, rect.width - 310));
        const ty = Math.max(e.clientY - rect.top - 22, 54);
        tooltipRef.current.style.transform = `translate3d(${tx}px, ${ty}px, 0)`;
      }
    };

    const onPointerUp = (e) => {
      const dist = Math.hypot(e.clientX - downX, e.clientY - downY);
      if (dist < 6 && e.button === 0) {
        queueMousePick(e, "mouse");
      }
      isOrbitDragging = false;
    };

    const onDoubleClick = (e) => {
      queueMousePick(e, "doubleClick");
    };

    const onContextLost = (e) => {
      e.preventDefault();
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
    renderer.domElement.addEventListener("webglcontextlost", onContextLost, false);

    setSceneEpoch((n) => n + 1);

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
    let raycastFrame = 0;
    let lastSliderSync = 0;
    const tempWorldPos = new THREE.Vector3();
    const tempCamDir = new THREE.Vector3();
    const handPointerNDC = new THREE.Vector2();

    const animate = (now) => {
      animFrameId = requestAnimationFrame(animate);

      // ==================== HAND GESTURE KINEMATICS (60 FPS, ZERO RE-RENDERS) ====================
      const hand = handDataRef.current.current;

      // Acción instantánea por Chasquido (Pulgar + Medio): desacople individual o explosión maestra 0% <-> 100%
      if (state.handTrackingEnabled && hand.snapTriggered) {
        hand.snapTriggered = false;
        if (state.selectedPartId) {
          togglePartDetachedRef.current?.(state.selectedPartId);
        } else {
          handleToggleMasterExplodeRef.current?.();
        }
      }

      // Cambio cíclico de Modo de Ensamblaje con Pulgar Arriba / Pulgar Abajo
      if (state.handTrackingEnabled && hand.thumbsUpTriggered) {
        hand.thumbsUpTriggered = false;
        const curIdx = ASSEMBLY_MODES.findIndex((m) => m.id === state.assemblyMode);
        const nextIdx = ((curIdx >= 0 ? curIdx : 0) + 1) % ASSEMBLY_MODES.length;
        handleSwitchAssemblyModeRef.current?.(ASSEMBLY_MODES[nextIdx].id);
      } else if (state.handTrackingEnabled && hand.thumbsDownTriggered) {
        hand.thumbsDownTriggered = false;
        const curIdx = ASSEMBLY_MODES.findIndex((m) => m.id === state.assemblyMode);
        const prevIdx =
          ((curIdx >= 0 ? curIdx : 0) - 1 + ASSEMBLY_MODES.length) % ASSEMBLY_MODES.length;
        handleSwitchAssemblyModeRef.current?.(ASSEMBLY_MODES[prevIdx].id);
      }

      // Rotación por pasos de 90° con Swipe Horizontal de mano abierta
      if (state.handTrackingEnabled && hand.swipeDirection !== 0) {
        state.targetPivotRotY += hand.swipeDirection * (Math.PI * 0.5);
        hand.swipeDirection = 0;
      }

      const validHandCoords = Number.isFinite(hand.x) && Number.isFinite(hand.y);
      let gestureMode = "none";
      if (state.handTrackingEnabled && hand.detected) {
        if (hand.twoHandActive) {
          gestureMode = "pinch2";
        } else if (hand.twoHandZoomActive) {
          gestureMode = "zoom2";
        } else if (validHandCoords && hand.isPinching) {
          gestureMode = "pinch1";
        } else if (hand.isPointing) {
          gestureMode = "point1";
        }
      }

      const hasActiveGesture = gestureMode !== "none";
      controls.enabled = !hasActiveGesture;

      if (hasActiveGesture && gestureMode !== "point1") {
        state.camAnim.active = false;
      }

      // Consumir deltas incrementales acumulados desde el último frame de inferencia
      let stepDX = Number.isFinite(hand.deltaX) ? hand.deltaX : 0;
      let stepDY = Number.isFinite(hand.deltaY) ? hand.deltaY : 0;
      let stepZoom = Number.isFinite(hand.zoomDelta) ? hand.zoomDelta : 0;
      hand.deltaX = 0;
      hand.deltaY = 0;
      hand.spreadDelta = 0;
      hand.zoomDelta = 0;

      // Al iniciar o cambiar de gesto, descartar deltas previos para arrancar sin saltos
      const prevGestureMode = state.gestureAnchor.mode;
      if (gestureMode !== prevGestureMode) {
        state.gestureAnchor.mode = gestureMode;
        stepDX = 0;
        stepDY = 0;
        stepZoom = 0;

        if (prevGestureMode === "point1" && !pointerInside && state.hoveredMesh) {
          state.hoveredMesh = null;
          hoverBoxHelper.visible = false;
          setHoveredPartId(null);
        }

        if (gestureMode === "zoom2") {
          state.zoomTargetDist = THREE.MathUtils.clamp(
            camera.position.distanceTo(controls.target),
            controls.minDistance,
            controls.maxDistance
          );
        } else {
          state.zoomTargetDist = null;
        }

        if (gestureMode === "pinch2" && state.autoCycle) {
          state.autoCycle = false;
          setAutoCycle(false);
        }
      }

      if (gestureMode === "zoom2") {
        // Zoom bimanual (2 manos abiertas): acercar al separar manos, alejar al juntarlas
        tempCamDir.subVectors(camera.position, controls.target);
        let currentDist = tempCamDir.length();
        if (currentDist < 1e-4) {
          tempCamDir.set(0, 0.35, 1);
          currentDist = tempCamDir.length();
        }
        if (state.zoomTargetDist === null) {
          state.zoomTargetDist = currentDist;
        }

        // Factor proporcional a la distancia actual para respuesta uniforme en macro y plano general
        const zoomScale = Math.max(0.35, 1 - stepZoom * 2.65);
        state.zoomTargetDist = THREE.MathUtils.clamp(
          state.zoomTargetDist * zoomScale,
          controls.minDistance,
          controls.maxDistance
        );

        const nextDist = THREE.MathUtils.clamp(
          THREE.MathUtils.lerp(currentDist, state.zoomTargetDist, 0.25),
          controls.minDistance,
          controls.maxDistance
        );
        tempCamDir.normalize().multiplyScalar(nextDist);
        camera.position.copy(controls.target).add(tempCamDir);
      } else if (gestureMode === "pinch1") {
        // El factor de fricción conserva la distancia total del arrastre al integrar la inercia.
        const impulseScale = 5.2 * (1 - PIVOT_TRANSLATION_DAMPING);
        state.pivotVelocity.x -= stepDX * impulseScale;
        state.pivotVelocity.z += stepDY * impulseScale;
      } else if (gestureMode === "pinch2") {
        // Pinza con 2 manos: Mapea twoHandSpread al porcentaje de despiece (sync React cada ~80 ms)
        const rawSpread = Number.isFinite(hand.twoHandSpread) ? hand.twoHandSpread : 0;
        const spread = THREE.MathUtils.clamp(rawSpread, 0, 1);
        const pct = Math.round(spread * 100);
        if (state.assemblyMode === "engine") {
          state.puTargetProgress = spread;
          if (now - lastSliderSync > 80) {
            lastSliderSync = now;
            setPuSliderValue(pct);
          }
        } else if (state.assemblyMode === "chassis") {
          state.targetProgress = spread;
          if (now - lastSliderSync > 80) {
            lastSliderSync = now;
            setSliderValue(pct);
          }
        } else {
          state.targetProgress = spread;
          if (state.linkPuExplode) {
            state.puTargetProgress = spread;
          }
          if (now - lastSliderSync > 80) {
            lastSliderSync = now;
            setSliderValue(pct);
            if (state.linkPuExplode) setPuSliderValue(pct);
          }
        }
      }

      if (state.assemblyPivot) {
        const position = state.assemblyPivot.position;
        position.add(state.pivotVelocity);
        const clampedX = THREE.MathUtils.clamp(
          position.x,
          -PIVOT_POSITION_LIMIT,
          PIVOT_POSITION_LIMIT
        );
        const clampedZ = THREE.MathUtils.clamp(
          position.z,
          -PIVOT_POSITION_LIMIT,
          PIVOT_POSITION_LIMIT
        );
        if (clampedX !== position.x) state.pivotVelocity.x = 0;
        if (clampedZ !== position.z) state.pivotVelocity.z = 0;
        position.x = clampedX;
        position.z = clampedZ;
        position.y = Math.max(0, position.y);
        state.pivotVelocity.multiplyScalar(PIVOT_TRANSLATION_DAMPING);
        if (state.pivotVelocity.lengthSq() < PIVOT_VELOCITY_EPSILON ** 2) {
          state.pivotVelocity.set(0, 0, 0);
        }

        const nextRotY = THREE.MathUtils.lerp(
          state.assemblyPivot.rotation.y,
          state.targetPivotRotY,
          PIVOT_ROTATION_LERP
        );
        state.assemblyPivot.rotation.y =
          Math.abs(state.targetPivotRotY - nextRotY) < PIVOT_VELOCITY_EPSILON
            ? state.targetPivotRotY
            : nextRotY;
      }

      // Automatic sinusoidal assembly/disassembly cycle
      if (state.autoCycle && gestureMode !== "pinch2") {
        state.cyclePhase += 0.011;
        const wave = (1 - Math.cos(state.cyclePhase)) * 0.5;
        if (state.assemblyMode === "engine") {
          state.puTargetProgress = wave;
          if (now - lastSliderSync > 60) {
            lastSliderSync = now;
            setPuSliderValue(Math.round(wave * 100));
          }
        } else if (state.assemblyMode === "chassis") {
          state.targetProgress = wave;
          if (now - lastSliderSync > 60) {
            lastSliderSync = now;
            setSliderValue(Math.round(wave * 100));
          }
        } else {
          state.targetProgress = wave;
          if (state.linkPuExplode) {
            state.puTargetProgress = wave;
          }
          if (now - lastSliderSync > 60) {
            lastSliderSync = now;
            const pct = Math.round(wave * 100);
            setSliderValue(pct);
            if (state.linkPuExplode) setPuSliderValue(pct);
          }
        }
      }

      // Smooth progress interpolation (Chassis & Power Unit C5)
      const diffCar = Math.abs(state.targetProgress - state.currentProgress);
      state.currentProgress =
        diffCar > 0.0002
          ? THREE.MathUtils.lerp(state.currentProgress, state.targetProgress, 0.24)
          : state.targetProgress;

      const diffPu = Math.abs(state.puTargetProgress - state.puCurrentProgress);
      state.puCurrentProgress =
        diffPu > 0.0002
          ? THREE.MathUtils.lerp(state.puCurrentProgress, state.puTargetProgress, 0.085)
          : state.puTargetProgress;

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
        const minFloorY = (state.orient?.minY ?? 0) + 0.045;
        const { radial, vertical, longitudinal } = state.axisMult;
        let maxLocalT = 0;

        for (let i = 0; i < parts.length; i++) {
          const p = parts[i];
          if (!p.mesh.visible) {
            if (guideAttr) {
              guideAttr.setXYZ(i * 2, p.worldOrigin.x, p.worldOrigin.y, p.worldOrigin.z);
              guideAttr.setXYZ(i * 2 + 1, p.worldOrigin.x, p.worldOrigin.y, p.worldOrigin.z);
            }
            continue;
          }

          const baseProgress = p.isPowerUnit ? state.puCurrentProgress : state.currentProgress;
          const targetPartT = state.detachedSet.has(p.id) ? 1 : baseProgress;
          const curPartT = p.currentT ?? 0;
          const nextPartT =
            Math.abs(targetPartT - curPartT) > 0.0002
              ? THREE.MathUtils.lerp(curPartT, targetPartT, 0.28)
              : targetPartT;
          p.currentT = nextPartT;
          if (nextPartT > maxLocalT) maxLocalT = nextPartT;

          const targetPos = p.isPowerUnit
            ? state.assemblyMode === "engine"
              ? p.explodedPosBench
              : p.explodedPosCar
            : p.explodedPos;

          const dx = targetPos.x - p.originalPos.x;
          const dy = targetPos.y - p.originalPos.y;
          const dz = targetPos.z - p.originalPos.z;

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
        }

        if (state.assemblyPivot) {
          state.assemblyPivot.updateMatrixWorld(true);
        }

        if (guideAttr) {
          for (let i = 0; i < parts.length; i++) {
            const p = parts[i];
            if (!p.mesh.visible) continue;
            p.mesh.getWorldPosition(tempWorldPos);
            if (state.assemblyPivot) {
              state.assemblyPivot.worldToLocal(tempWorldPos);
            }
            guideAttr.setXYZ(i * 2, p.worldOrigin.x, p.worldOrigin.y, p.worldOrigin.z);
            guideAttr.setXYZ(i * 2 + 1, tempWorldPos.x, tempWorldPos.y, tempWorldPos.z);
          }
          guideAttr.needsUpdate = true;
          state.guideLines.material.opacity = Math.min(0.72, maxLocalT * 0.65);
        }

        if (state.selectedBoxHelper?.visible && state.selectedPartId) {
          const sel = parts.find((p) => p.id === state.selectedPartId);
          if (sel && sel.mesh.visible) {
            state.selectedBoxHelper.box.setFromObject(sel.mesh);
          }
        }
      }

      // Interactive X-Ray-aware pointer & hand-pointing raycasting
      if (gestureMode === "point1") {
        const normX =
          1 -
          THREE.MathUtils.clamp(
            Number.isFinite(hand.pointerX) ? hand.pointerX : 0.5,
            0,
            1
          );
        const normY = THREE.MathUtils.clamp(
          Number.isFinite(hand.pointerY) ? hand.pointerY : 0.5,
          0,
          1
        );
        const canvasW = renderer.domElement.clientWidth || containerEl.clientWidth || 1;
        const canvasH = renderer.domElement.clientHeight || containerEl.clientHeight || 1;
        const px = normX * canvasW;
        const py = normY * canvasH;

        if (handCursorRef.current) {
          handCursorRef.current.style.opacity = "1";
          handCursorRef.current.style.transform = `translate3d(${px - 20}px, ${
            py - 20
          }px, 0)`;
        }
        if (handCursorArcRef.current) {
          handCursorArcRef.current.style.strokeDashoffset = "0";
        }
        if (tooltipRef.current) {
          const tx = Math.min(px + 24, Math.max(12, canvasW - 310));
          const ty = Math.max(py - 22, 54);
          tooltipRef.current.style.transform = `translate3d(${tx}px, ${ty}px, 0)`;
        }

        handPointerNDC.set(normX * 2 - 1, -(normY * 2 - 1));

        // Dispara la selección al presionar el gatillo Pulgar–Índice
        if (hand.selectTriggered) {
          hand.selectTriggered = false;
          pendingPicks.push({ type: "hand", x: handPointerNDC.x, y: handPointerNDC.y });
        }
      } else {
        if (handCursorRef.current && handCursorRef.current.style.opacity !== "0") {
          handCursorRef.current.style.opacity = "0";
        }
        hand.selectTriggered = false;
      }
      raycastFrame = 1 - raycastFrame;
      if (raycastFrame === 0) {
        const pendingPick = pendingPicks.shift();
        let pickNDC = null;
        let handHover = false;
        if (pendingPick) {
          queuedPointerNDC.set(pendingPick.x, pendingPick.y);
          pickNDC = queuedPointerNDC;
        } else if (gestureMode === "point1" && parts.length > 0) {
          pickNDC = handPointerNDC;
          handHover = true;
        } else if (pointerInside && !isOrbitDragging && !hasActiveGesture && parts.length > 0) {
          pickNDC = pointerNDC;
        }

        if (pickNDC) {
          const best = getVisibleHit(pickNDC, parts);
          const hitMesh = best ? best.object : null;
          const hitInfo = hitMesh?.userData?.partInfo || null;

          if (pendingPick) {
            if (pendingPick.type === "doubleClick") {
              if (hitInfo) {
                setSelectedPartId(hitInfo.id);
                setRightOpen(true);
                focusOnPartRef.current?.(hitInfo);
              }
            } else if (hitInfo) {
              const wasAlreadySelected = state.selectedPartId === hitInfo.id;
              setSelectedPartId(hitInfo.id);
              setRightOpen(true);
              if (pendingPick.type === "hand" && wasAlreadySelected) {
                focusOnPartRef.current?.(hitInfo);
              }
            } else {
              setSelectedPartId(null);
              setIsolateSelected(false);
            }
          } else {
            if (hitMesh !== state.hoveredMesh) {
              state.hoveredMesh = hitMesh;
              setHoveredPartId(hitInfo?.id || null);
            }
            hoverBoxHelper.visible = !!hitInfo && hitInfo.id !== state.selectedPartId;
            if (!handHover) {
              renderer.domElement.style.cursor = hitInfo ? "pointer" : "grab";
            }
          }
        }
      }

      if (state.hoveredMesh) {
        if (!isObjectVisible(state.hoveredMesh)) {
          state.hoveredMesh = null;
          hoverBoxHelper.visible = false;
          setHoveredPartId(null);
        } else if (hoverBoxHelper.visible) {
          hoverBoxHelper.box.setFromObject(state.hoveredMesh);
        }
      }

      controls.autoRotate =
        state.autoOrbit && !hasActiveGesture && !state.hoveredMesh && !state.camAnim.active;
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
      renderer.domElement.removeEventListener("webglcontextlost", onContextLost);
      controls.dispose();
      envRT.dispose();
      pmremGenerator.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === containerEl) {
        containerEl.removeChild(renderer.domElement);
      }
      state.assemblyPivot = null;
      state.scene = null;
      state.renderer = null;
    };
  }, []);

  // Load .glb model and construct segmented vehicle + FIA 2026 C5 Power Unit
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
      state.vehicleRoot.parent?.remove(state.vehicleRoot);
      state.vehicleRoot = null;
    }
    if (state.puRoot) {
      state.puRoot.parent?.remove(state.puRoot);
      state.puRoot = null;
    }
    if (state.guideLines) {
      state.guideLines.parent?.remove(state.guideLines);
      state.guideLines.geometry.dispose();
      state.guideLines.material.dispose();
      state.guideLines = null;
    }
    if (state.carDatumCage) {
      state.carDatumCage.parent?.remove(state.carDatumCage);
      state.carDatumCage.geometry.dispose();
      state.carDatumCage.material.dispose();
      state.carDatumCage = null;
    }
    if (state.puDatumCage) {
      state.puDatumCage.parent?.remove(state.puDatumCage);
      state.puDatumCage.geometry.dispose();
      state.puDatumCage.material.dispose();
      state.puDatumCage = null;
    }

    state.pivotVelocity.set(0, 0, 0);
    state.targetPivotRotY = 0;
    state.zoomTargetDist = null;
    state.gestureAnchor.mode = "none";
    if (state.assemblyPivot) {
      state.assemblyPivot.position.set(0, 0, 0);
      state.assemblyPivot.rotation.set(0, 0, 0);
      state.assemblyPivot.updateMatrixWorld(true);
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
          const carResult = buildExplodedVehicle(gltf.scene, {
            maxAnisotropy,
            forceMode: "auto",
          });

          // Construir e integrar la Unidad de Potencia FIA 2026 (Sección C — Art. C5)
          const puResult = buildF1PowerUnit2026(carResult.orient);

          const allParts = [...puResult.parts, ...carResult.parts];
          for (const p of allParts) {
            p.currentT = 0;
            p.isGhost = false;
          }

          state.vehicleRoot = carResult.container;
          state.puRoot = puResult.container;
          state.parts = allParts;
          state.carBox = carResult.carBox;
          state.puBox = puResult.puBox;
          state.mmScale = puResult.mmScale;
          state.orient = carResult.orient;

          const pivotGroup = state.assemblyPivot || state.scene;
          pivotGroup.add(carResult.container);
          pivotGroup.add(puResult.container);

          // Operational green (#357f46) vector leader lines for both Car & Power Unit
          const linePositions = new Float32Array(allParts.length * 6);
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
          pivotGroup.add(guideLines);
          state.guideLines = guideLines;

          // Floor metrology datum cages (Car & Dedicated PU Bench)
          const floorY = carResult.carBox.min.y;
          const carDatumCage = createFloorDatumCage(
            carResult.carBox,
            floorY,
            stageTheme === "light"
          );
          carDatumCage.visible = showDatumCage && state.assemblyMode !== "engine";
          pivotGroup.add(carDatumCage);
          state.carDatumCage = carDatumCage;

          const puDatumCage = createFloorDatumCage(
            puResult.puBox,
            floorY,
            stageTheme === "light"
          );
          puDatumCage.visible = showDatumCage && state.assemblyMode === "engine";
          pivotGroup.add(puDatumCage);
          state.puDatumCage = puDatumCage;

          // Camera presets for Car & PU Bench
          const carPresets = buildCameraPresetMap(carResult.carBox, carResult.orient);
          const puPresets = buildPuCameraPresetMap(puResult.puBox, carResult.orient);
          state.carPresets = carPresets;
          state.puPresets = puPresets;

          const initialBank = state.assemblyMode === "engine" ? puPresets : carPresets;
          state.camera.position.copy(initialBank.iso.pos);
          state.controls.target.copy(initialBank.iso.target);
          state.controls.update();
          setActiveCamera("iso");

          state.currentProgress = 0;
          state.targetProgress = 0;
          state.puCurrentProgress = 0;
          state.puTargetProgress = 0;
          setSliderValue(0);
          setPuSliderValue(0);
          setAutoCycle(false);

          const totalTriangles = allParts.reduce((acc, p) => acc + p.triangles, 0);
          const puTriangles = puResult.parts.reduce((acc, p) => acc + p.triangles, 0);

          // Ordenar colocando primero las secciones del Motor C5 y luego los sistemas del Chasis
          const sortedParts = [...allParts].sort((a, b) => {
            if (!!a.isPowerUnit !== !!b.isPowerUnit) {
              return a.isPowerUnit ? -1 : 1;
            }
            return a.category.localeCompare(b.category) || b.triangles - a.triangles;
          });
          setPartsList(sortedParts);

          const rawSize = new THREE.Vector3();
          carResult.carBox.getSize(rawSize);
          const length = Math.max(rawSize.x, rawSize.z);
          const width = Math.min(rawSize.x, rawSize.z);

          const puSize = new THREE.Vector3();
          puResult.puBox.getSize(puSize);
          const invMm = 1 / Math.max(puResult.mmScale, 1e-6);

          setModelStats({
            partsCount: allParts.length,
            carPartsCount: carResult.parts.length,
            puPartsCount: puResult.parts.length,
            totalTriangles,
            puTriangles,
            mode: carResult.mode,
            carDims: { length, width, height: rawSize.y },
            puDimsMm: {
              length: Math.round(Math.max(puSize.x, puSize.z) * invMm),
              width: Math.round(Math.min(puSize.x, puSize.z) * invMm),
              height: Math.round(puSize.y * invMm),
            },
          });
          setLoading(false);
        } catch (err) {
          console.error("Error procesando ensamblaje .glb + Unidad PU:", err);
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
  }, [activeUrl, sceneEpoch]);

  // Explosion Handlers
  const setMasterExplode = useCallback(
    (percent) => {
      const clamped = Math.max(0, Math.min(100, Math.round(percent)));
      setAutoCycle(false);
      if (assemblyMode === "engine") {
        setPuSliderValue(clamped);
        engineRef.current.puTargetProgress = clamped / 100;
      } else if (assemblyMode === "chassis") {
        setSliderValue(clamped);
        engineRef.current.targetProgress = clamped / 100;
      } else {
        setSliderValue(clamped);
        engineRef.current.targetProgress = clamped / 100;
        if (linkPuExplode) {
          setPuSliderValue(clamped);
          engineRef.current.puTargetProgress = clamped / 100;
        }
      }
    },
    [assemblyMode, linkPuExplode]
  );

  const setIndependentPuExplode = useCallback((percent) => {
    const clamped = Math.max(0, Math.min(100, Math.round(percent)));
    setAutoCycle(false);
    setPuSliderValue(clamped);
    engineRef.current.puTargetProgress = clamped / 100;
  }, []);

  const primarySliderVal = assemblyMode === "engine" ? puSliderValue : sliderValue;

  const handleToggleMasterExplode = useCallback(() => {
    setMasterExplode(primarySliderVal >= 50 ? 0 : 100);
  }, [primarySliderVal, setMasterExplode]);

  const togglePartDetached = useCallback((partId, e) => {
    if (e) e.stopPropagation();
    setDetachedIds((prev) => {
      const next = new Set(prev);
      if (next.has(partId)) next.delete(partId);
      else next.add(partId);
      return next;
    });
  }, []);

  handleToggleMasterExplodeRef.current = handleToggleMasterExplode;
  togglePartDetachedRef.current = togglePartDetached;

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
    const state = engineRef.current;
    setAutoCycle(false);
    setAutoOrbit(false);
    setSliderValue(0);
    setPuSliderValue(0);
    state.targetProgress = 0;
    state.puTargetProgress = 0;
    state.pivotVelocity.set(0, 0, 0);
    state.targetPivotRotY = 0;
    state.zoomTargetDist = null;
    state.gestureAnchor.mode = "none";
    if (state.assemblyPivot) {
      state.assemblyPivot.position.set(0, 0, 0);
      state.assemblyPivot.rotation.set(0, 0, 0);
      state.assemblyPivot.updateMatrixWorld(true);
    }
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
    const pct = selectedPart.isPowerUnit ? puSliderValue : sliderValue;
    const t = isDetached ? 1 : pct / 100;
    const targetVec = selectedPart.isPowerUnit
      ? assemblyMode === "engine"
        ? selectedPart.explodedPosBench
        : selectedPart.explodedPosCar
      : selectedPart.explodedPos;
    const fullDist = targetVec.distanceTo(selectedPart.originalPos);
    return (fullDist * t).toFixed(2);
  }, [selectedPart, detachedIds, puSliderValue, sliderValue, assemblyMode]);

  // Dimensiones formateadas en mm (FIA C5) para el motor o en m para el chasis
  const selectedDimsFormatted = useMemo(() => {
    if (!selectedPart) return "";
    if (selectedPart.isPowerUnit) {
      const invMm = 1 / Math.max(engineRef.current.mmScale || 0.001, 1e-6);
      return `${Math.round(selectedPart.dimensions.x * invMm)} × ${Math.round(
        selectedPart.dimensions.y * invMm
      )} × ${Math.round(selectedPart.dimensions.z * invMm)} mm`;
    }
    return `${selectedPart.dimensions.x.toFixed(2)} × ${selectedPart.dimensions.y.toFixed(
      2
    )} × ${selectedPart.dimensions.z.toFixed(2)} m`;
  }, [selectedPart]);

  const activeModeBadge = activeGroup
    ? `AISLADO: ${
        [...ENGINEERING_GROUPS, ...PU_ENGINEERING_GROUPS].find((g) => g.id === activeGroup)
          ?.label || activeGroup
      }`
    : isolateSelected && selectedPart
    ? "RAYOS X: PIEZA AISLADA"
    : globalXray
    ? "RAYOS X: GLOBAL"
    : assemblyMode === "engine"
    ? "BANCO FIA C5 // 19 SECCIONES"
    : assemblyMode === "combined" && capoXray
    ? "CAPÓ RAYOS X // MOTOR C5 VISIBLE"
    : wireframeMode
    ? "MALLA CAD WIREFRAME"
    : "PBR INSTRUMENTADO";

  return (
    <div className={`rb-workbench theme-${stageTheme}`}>
      {/* ==================== FIXED 65PX BLACK NOMINAL TOPBAR ==================== */}
      <header className="rb-header">
        <div className="rb-header-left">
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
              <span className="rb-brand-name">ALPHA // RB22 + PU C5</span>
              <span className="rb-brand-file">
                <i className="rb-green-dot" /> FIA 2026 ISS.21 · {activeFileName}
              </span>
            </div>
          </div>

          {/* 3-Way Assembly Mode Switcher */}
          <div className="rb-mode-switcher" role="tablist" aria-label="Modo de ensamblaje">
            {ASSEMBLY_MODES.map((m) => (
              <button
                key={m.id}
                type="button"
                role="tab"
                aria-selected={assemblyMode === m.id}
                className={`rb-mode-btn ${assemblyMode === m.id ? "is-active" : ""}`}
                onClick={() => handleSwitchAssemblyMode(m.id)}
                disabled={loading}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>

        {/* Center Camera Rig Selector */}
        <nav className="rb-camera-rig" aria-label="Ángulos de cámara de ingeniería">
          <span className="rb-rig-prefix">CÁMARA</span>
          {activeCameraPresets.map((cam) => (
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
          <div className="rb-header-cam-group">
            <button
              type="button"
              className="rb-btn-outline-dark"
              onClick={handleToggleHandTracking}
              style={
                handTrackingEnabled
                  ? {
                      borderColor: "#357f46",
                      background: "rgba(53, 127, 70, 0.24)",
                      color: "#ffffff",
                    }
                  : undefined
              }
              title={
                handTrackingEnabled
                  ? "Detener cámara web y desactivar detección de manos"
                  : "Activar cámara web para detección de gestos de manos"
              }
            >
              {handTrackingEnabled ? "● DETENER CÁMARA" : "CÁMARA MANOS"}
            </button>
            <button
              type="button"
              className={`rb-guide-trigger ${showGestureManual ? "is-active" : ""}`}
              onClick={() => setShowGestureManual((v) => !v)}
              title="Abrir o cerrar Manual de Control por Gestos (?)"
              aria-expanded={showGestureManual}
            >
              GUÍA GESTOS (?)
            </button>
          </div>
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
            className="rb-btn-outline-dark rb-hide-mobile"
            onClick={() => fileInputRef.current?.click()}
          >
            .GLB
          </button>
          <button
            type="button"
            className="rb-btn-solid-white"
            onClick={handleToggleCleanMode}
          >
            {cleanMode ? "PANELES" : "VISTA LIMPIA"}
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
        {/* Signature je.md Atmospheric Layers */}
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
          {assemblyMode === "engine" ? (
            <>
              <div className="rb-hud-cell">
                <span>UNIDAD POTENCIA FIA C5</span>
                <strong>
                  {modelStats.puDimsMm.length} × {modelStats.puDimsMm.width} ×{" "}
                  {modelStats.puDimsMm.height} MM
                </strong>
              </div>
              <div className="rb-hud-cell">
                <span>ARQUITECTURA 2026</span>
                <strong>V6 90° 1.6L + MGU-K 350KW (SIN MGU-H)</strong>
              </div>
              <div className="rb-hud-cell">
                <span>APERTURA MOTOR</span>
                <strong className="rb-text-green">{puSliderValue}%</strong>
              </div>
            </>
          ) : (
            <>
              <div className="rb-hud-cell">
                <span>COTAS CONJUNTO</span>
                <strong>
                  {modelStats.carDims.length.toFixed(2)} × {modelStats.carDims.width.toFixed(2)} ×{" "}
                  {modelStats.carDims.height.toFixed(2)} M
                </strong>
              </div>
              <div className="rb-hud-cell">
                <span>DESPIECE CHASIS / MOTOR</span>
                <strong>
                  {sliderValue}% / {puSliderValue}%{" "}
                  {detachedIds.size > 0 ? `(+${detachedIds.size})` : ""}
                </strong>
              </div>
              <div className="rb-hud-cell">
                <span>MODO VISUAL</span>
                <strong className="rb-text-green">{activeModeBadge}</strong>
              </div>
            </>
          )}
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
              <span>
                {assemblyMode === "engine" ? "SECCIONES MOTOR C5" : "ARQUITECTURA DE PIEZAS"}
              </span>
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
                <strong>
                  {filteredParts.length}/{modeScopedParts.length}
                </strong>
              </div>
            </div>

            {/* Search Input */}
            <div className="rb-search-row">
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={
                  assemblyMode === "engine"
                    ? "BUSCAR EN MOTOR (ESME, MGU-K, TURBO, PISTÓN)..."
                    : "BUSCAR PIEZA (MOTOR, ESME, TURBO, HALO)..."
                }
                className="rb-search-input"
                aria-label="Filtrar subconjuntos"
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
              {activeCategoryTabs.map((cf) => (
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
                        {part.isPowerUnit && (
                          <em className="rb-pu-tag">C5</em>
                        )}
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
                            ? "Acoplar sección a posición base"
                            : "Desplegar solo esta sección"
                        }
                      >
                        ↗
                      </button>
                      <button
                        type="button"
                        className={`rb-micro-btn ${isHidden ? "muted" : ""}`}
                        onClick={(e) => togglePartHidden(part.id, e)}
                        title={isHidden ? "Mostrar sección en 3D" : "Ocultar sección en 3D"}
                      >
                        {isHidden ? "○" : "◉"}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="rb-rail-foot">
              <span>CLIC: INSPECCIONAR · DOBLE CLIC: ENFOCAR MACRO</span>
            </div>
          </div>
        </aside>

        {/* ==================== RIGHT DOCKED METROLOGY, FIA C5 & TELEMETRY INSPECTOR ==================== */}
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
              /* ---------- SELECTED PART / PU SECTION INSPECTOR ---------- */
              <div className="rb-inspector-content">
                <button
                  type="button"
                  className="rb-back-overview"
                  onClick={() => {
                    setSelectedPartId(null);
                    setIsolateSelected(false);
                  }}
                >
                  <span>
                    ←{" "}
                    {assemblyMode === "engine"
                      ? "RESUMEN BANCO MOTOR FIA C5"
                      : "VISTA GENERAL DEL ENSAMBLAJE"}
                  </span>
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
                    <span>
                      {selectedPart.isPowerUnit ? "COTAS PIEZA (MM)" : "COTAS BOX3 (M)"}
                    </span>
                    <strong>{selectedDimsFormatted}</strong>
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
                    <span>
                      {selectedPart.isPowerUnit ? "CLASIFICACIÓN FIA" : "CENTROIDE (M)"}
                    </span>
                    <strong>
                      {selectedPart.isPowerUnit
                        ? selectedPart.fiaRegulation?.classification.split(" ")[0]
                        : `${selectedPart.worldOrigin.x.toFixed(2)}, ${selectedPart.worldOrigin.y.toFixed(
                            2
                          )}, ${selectedPart.worldOrigin.z.toFixed(2)}`}
                    </strong>
                  </div>
                </div>

                {/* Dedicated FIA 2026 Technical Regulation Dossier Card for Power Unit Sections */}
                {selectedPart.isPowerUnit && selectedPart.fiaRegulation && (
                  <div className="rb-fia-dossier">
                    <div className="rb-telemetry-head">
                      <span>REGLAMENTO TÉCNICO FIA 2026 // {selectedPart.fiaRegulation.article}</span>
                    </div>
                    <div className="rb-fia-grid">
                      <div className="rb-fia-row">
                        <span>VOLUMEN / PERÍMETRO</span>
                        <strong>{selectedPart.fiaRegulation.refVolume}</strong>
                      </div>
                      <div className="rb-fia-row">
                        <span>RÉGIMEN SUMINISTRO</span>
                        <strong>{selectedPart.fiaRegulation.classification}</strong>
                      </div>
                      <div className="rb-fia-row">
                        <span>MATERIAL ART. C15</span>
                        <strong>{selectedPart.fiaRegulation.materialSpec}</strong>
                      </div>
                      <div className="rb-fia-row">
                        <span>PARÁMETRO NORMATIVO</span>
                        <strong className="rb-text-green">
                          {selectedPart.fiaRegulation.keyLimit}
                        </strong>
                      </div>
                    </div>
                    <p className="rb-fia-note">{selectedPart.fiaRegulation.notes}</p>
                  </div>
                )}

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
                    ENFOCAR CÁMARA EN SECCIÓN
                  </button>
                  {selectedPart.isPowerUnit && assemblyMode !== "engine" && (
                    <button
                      type="button"
                      className="rb-equip-btn"
                      onClick={() => handleSwitchAssemblyMode("engine")}
                    >
                      ABRIR EN BANCO MOTOR C5 (SOLO PU)
                    </button>
                  )}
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
                      : "AISLAR SECCIÓN (RAYOS X)"}
                  </button>
                  <button
                    type="button"
                    className={`rb-equip-btn ${
                      detachedIds.has(selectedPart.id) ? "is-active" : ""
                    }`}
                    onClick={() => togglePartDetached(selectedPart.id)}
                  >
                    {detachedIds.has(selectedPart.id)
                      ? "ACOPLAR SECCIÓN A ENSAMBLAJE"
                      : "DESACOPLAR SOLO ESTA SECCIÓN"}
                  </button>
                  <button
                    type="button"
                    className="rb-equip-btn"
                    onClick={() => togglePartHidden(selectedPart.id)}
                  >
                    {hiddenIds.has(selectedPart.id)
                      ? "MOSTRAR SECCIÓN EN ESCENA"
                      : "OCULTAR SECCIÓN TEMPORALMENTE"}
                  </button>
                </div>
              </div>
            ) : (
              /* ---------- GLOBAL OVERVIEW INSPECTOR (CAR+PU OR DEDICATED PU BENCH) ---------- */
              <div className="rb-inspector-content">
                <div className="rb-panel-head">
                  <span>
                    {assemblyMode === "engine"
                      ? "HOMOLOGACIÓN FIA C5 // 2026"
                      : "TELEMETRÍA DE ENSAMBLAJE"}
                  </span>
                  <span className="rb-text-green">● EN LÍNEA</span>
                </div>

                {assemblyMode === "engine" ? (
                  <>
                    <div className="rb-part-hero-head">
                      <span className="rb-eyebrow">FIA SECCIÓN C · ARTÍCULO C5 (ISS. 21)</span>
                      <h1 className="rb-inspector-title">Unidad de Potencia F1 2026</h1>
                      <p className="rb-inspector-sub">
                        V6 1.6L 90° biturbo-equivalente monofásico coaxial sin MGU-H, sistema
                        ERS-K de 350 kW, cofre ESME ≥70% Naranja Seguridad y combustible 100%
                        sostenible (3.000 MJ/h).
                      </p>
                    </div>

                    <div className="rb-stat-pair">
                      <div className="rb-stat-box">
                        <div className="rb-stat-num">
                          350
                          <span>kW</span>
                        </div>
                        <small>POTENCIA MGU-K (500 NM)</small>
                      </div>
                      <div className="rb-stat-box">
                        <div className="rb-stat-num">
                          185
                          <span>kg</span>
                        </div>
                        <small>MASA MÍNIMA PU (Z&gt;200)</small>
                      </div>
                    </div>

                    <div className="rb-metric-matrix">
                      <div className="rb-metric-cell">
                        <span>DIÁMETRO × CARRERA</span>
                        <strong>80.0 × 53.05 mm</strong>
                      </div>
                      <div className="rb-metric-cell">
                        <span> FLUJO ENERGÍA AS</span>
                        <strong>≤ 3.000 MJ/h</strong>
                      </div>
                      <div className="rb-metric-cell">
                        <span>TURBO COAXIAL (Y=0)</span>
                        <strong>150k rpm · 4.8 barA</strong>
                      </div>
                      <div className="rb-metric-cell">
                        <span>SECCIONES CAD PU</span>
                        <strong className="rb-text-green">
                          {modelStats.puPartsCount} desplegables
                        </strong>
                      </div>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="rb-part-hero-head">
                      <span className="rb-eyebrow">PLATAFORMA MONOPLAZA + MOTOR C5 // 2026</span>
                      <h1 className="rb-inspector-title">{title}</h1>
                      <p className="rb-inspector-sub">
                        Unidad de Potencia FIA 2026 (19 secciones) integrada en la bahía trasera.
                        Inspecciona a través del capó traslúcido, despliega el motor dentro del
                        auto o ábrelo en el Banco Motor C5.
                      </p>
                    </div>

                    <div className="rb-stat-pair">
                      <div className="rb-stat-box">
                        <div className="rb-stat-num">
                          {modelStats.partsCount}
                          <span></span>
                        </div>
                        <small>
                          {modelStats.carPartsCount} CHASIS + {modelStats.puPartsCount} MOTOR C5
                        </small>
                      </div>
                      <div className="rb-stat-box">
                        <div className="rb-stat-num">
                          {Math.round(modelStats.totalTriangles / 1000)}
                          <span>k</span>
                        </div>
                        <small>TRIÁNGULOS CAD TOTALES</small>
                      </div>
                    </div>

                    {/* Dedicated Independent Power Unit Explosion Control inside Combined Mode */}
                    {assemblyMode === "combined" && (
                      <div className="rb-section-block">
                        <div className="rb-section-label">
                          <span>CONTROL MOTOR FIA C5 EN CHASIS</span>
                          <button
                            type="button"
                            className="rb-inline-link"
                            onClick={() => {
                              const nextLink = !linkPuExplode;
                              setLinkPuExplode(nextLink);
                              if (nextLink) {
                                setIndependentPuExplode(sliderValue);
                              }
                            }}
                          >
                            {linkPuExplode ? "VINCULADO A CHASIS" : "INDEPENDIENTE"}
                          </button>
                        </div>

                        <label className="rb-axis-row">
                          <div>
                            <span>DESPIECE SECCIONES MOTOR C5</span>
                            <strong className="rb-text-green">{puSliderValue}%</strong>
                          </div>
                          <input
                            type="range"
                            min="0"
                            max="100"
                            step="1"
                            value={puSliderValue}
                            onChange={(e) => {
                              setLinkPuExplode(false);
                              setIndependentPuExplode(Number(e.target.value));
                            }}
                            className="rb-mini-range"
                          />
                        </label>

                        <div className="rb-dual-cta-row">
                          <button
                            type="button"
                            className={`rb-group-card ${capoXray ? "is-active" : ""}`}
                            onClick={() => setCapoXray((v) => !v)}
                          >
                            <strong>{capoXray ? "CAPÓ: RAYOS X" : "CAPÓ: OPACO"}</strong>
                            <small>VER MOTOR EN BAHÍA</small>
                          </button>
                          <button
                            type="button"
                            className="rb-group-card"
                            onClick={() => handleSwitchAssemblyMode("engine")}
                          >
                            <strong>BANCO MOTOR C5 →</strong>
                            <small>AISLAR Y DESPLEGAR PU</small>
                          </button>
                        </div>
                      </div>
                    )}
                  </>
                )}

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
                    {activeEngineeringGroups.map((grp) => (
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
                        <span>RADIAL / BANCADAS V90° (LATERAL)</span>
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
                        <span>ELEVACIÓN VERTICAL (PLÉNUM / CULATAS)</span>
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
                        <span>AXIAL X_PU (ESME / TURBO / ESCAPE)</span>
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

        {/* ==================== HAND POINTING 3D CURSOR RING ==================== */}
        <div
          ref={handCursorRef}
          aria-hidden="true"
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            width: "40px",
            height: "40px",
            zIndex: 31,
            pointerEvents: "none",
            opacity: 0,
            transition: "opacity 0.12s ease",
            willChange: "transform, opacity",
          }}
        >
          <svg width="40" height="40" viewBox="0 0 40 40" fill="none">
            <circle
              cx="20"
              cy="20"
              r={CURSOR_RING_RADIUS}
              stroke="rgba(255, 255, 255, 0.24)"
              strokeWidth="2"
            />
            <circle
              ref={handCursorArcRef}
              cx="20"
              cy="20"
              r={CURSOR_RING_RADIUS}
              stroke="#357f46"
              strokeWidth="2.8"
              strokeLinecap="butt"
              strokeDasharray={CURSOR_RING_CIRCUMFERENCE}
              strokeDashoffset="0"
              transform="rotate(-90 20 20)"
            />
            <circle
              cx="20"
              cy="20"
              r="6.5"
              fill="rgba(53, 127, 70, 0.2)"
              stroke="#357f46"
              strokeWidth="1.8"
            />
            <circle cx="20" cy="20" r="1.8" fill="#ffffff" />
          </svg>
        </div>

        {/* ==================== FLOATING RAYCASTER CURSOR TOOLTIP ==================== */}
        <div
          ref={tooltipRef}
          className={`rb-cursor-tooltip ${hoveredPart ? "visible" : ""}`}
        >
          {hoveredPart && (
            <>
              <span className="rb-tt-cat">
                {hoveredPart.isPowerUnit ? "FIA 2026 ART. C5 · " : ""}
                {hoveredPart.category}
              </span>
              <strong className="rb-tt-name">{hoveredPart.name}</strong>
              <div className="rb-tt-meta">
                <span>
                  {hoveredPart.isPowerUnit
                    ? hoveredPart.fiaRegulation?.refVolume.split(" ")[0]
                    : `${hoveredPart.dimensions.x.toFixed(2)}×${hoveredPart.dimensions.y.toFixed(
                        2
                      )}×${hoveredPart.dimensions.z.toFixed(2)} M`}
                </span>
                <span>CLIC: INSPECCIONAR</span>
              </div>
            </>
          )}
        </div>

        {/* ==================== INTERACTIVE GESTURE CALIBRATION MANUAL ==================== */}
        {showGestureManual && (
          <section
            className="rb-gesture-manual"
            role="dialog"
            aria-label="Manual de Control por Gestos"
          >
            <div className="rb-gm-header">
              <div className="rb-gm-title-row">
                <span className="rb-gm-title">
                  <i className="rb-green-dot" />
                  MANUAL DE CONTROL POR GESTOS // VISIÓN ARTIFICIAL
                </span>
                <button
                  type="button"
                  className="rb-gm-close-icon"
                  onClick={() => setShowGestureManual(false)}
                  aria-label="Cerrar manual de gestos"
                >
                  ✕
                </button>
              </div>
              <div className="rb-gm-tip-bar">
                <span>Coloca la palma a 40–70 cm de la cámara con luz frontal</span>
                <span className={`rb-gm-live-pill ${handTrackingEnabled ? "is-live" : ""}`}>
                  {handTrackingEnabled ? "● CALIBRACIÓN ACTIVA" : "CÁMARA OFF"}
                </span>
              </div>
            </div>

            <div className="rb-gm-cards">
              {GESTURE_MANUAL_CARDS.map((card) => {
                const isDetected = activeGestureCardId === card.id;
                return (
                  <div
                    key={card.id}
                    className={`rb-gm-card ${isDetected ? "is-detected" : ""}`}
                  >
                    <div className="rb-gm-icon-box">{card.icon}</div>
                    <div className="rb-gm-card-body">
                      <div className="rb-gm-card-head">
                        <strong className="rb-gm-card-title">{card.title}</strong>
                        <span className="rb-gm-card-tag">
                          {isDetected ? `● ${card.tag}` : card.tag}
                        </span>
                      </div>
                      <p className="rb-gm-card-desc">{card.description}</p>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="rb-gm-footer">
              <p className="rb-gm-note">
                NOTA OPERATIVA: Los controles orbitales del mouse se pausan automáticamente
                mientras un gesto está activo. El botón ORIGEN restablece la posición y rotación
                del modelo.
              </p>
              <div className="rb-gm-actions">
                {!handTrackingEnabled && (
                  <button
                    type="button"
                    className="rb-gm-btn"
                    onClick={() => setHandTrackingEnabled(true)}
                  >
                    ENCENDER CÁMARA
                  </button>
                )}
                <button
                  type="button"
                  className="rb-gm-btn primary"
                  onClick={() => setShowGestureManual(false)}
                >
                  ENTENDIDO / CERRAR
                </button>
              </div>
            </div>
          </section>
        )}

        {/* ==================== HAND TRACKING MIRROR PREVIEW & GESTURE HUD ==================== */}
        {handTrackingEnabled && (
          <div className="rb-hand-hud">
            <div className="rb-hand-hud-head">
              <span style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}>
                <i className="rb-green-dot" />
                VISIÓN GESTUAL IA
              </span>
              <div className="rb-hand-hud-actions">
                <button
                  type="button"
                  className={`rb-hud-mini-btn ${showGestureManual ? "is-active" : ""}`}
                  onClick={() => setShowGestureManual((v) => !v)}
                  title="Abrir o cerrar Guía de Gestos (?)"
                >
                  GUÍA (?)
                </button>
                <button
                  type="button"
                  className="rb-hud-mini-btn"
                  onClick={() => setHandTrackingEnabled(false)}
                  title="Detener cámara y cerrar seguimiento de manos"
                >
                  ✕ DETENER
                </button>
              </div>
            </div>

            <div
              style={{
                position: "relative",
                width: "100%",
                aspectRatio: "4 / 3",
                background: "#050505",
                overflow: "hidden",
                borderBottom: "1px solid var(--ui-rule)",
              }}
            >
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                style={{
                  width: "100%",
                  height: "100%",
                  objectFit: "cover",
                  transform: "scaleX(-1)",
                  display: "block",
                }}
              />
              <canvas
                ref={overlayCanvasRef}
                style={{
                  position: "absolute",
                  inset: 0,
                  width: "100%",
                  height: "100%",
                  objectFit: "cover",
                  transform: "scaleX(-1)",
                  pointerEvents: "none",
                }}
              />
              <div
                style={{
                  position: "absolute",
                  left: "6px",
                  right: "6px",
                  bottom: "6px",
                  padding: "4px 7px",
                  background: "rgba(0, 0, 0, 0.84)",
                  border: "1px solid #357f46",
                  borderLeft: "3px solid #357f46",
                  fontFamily: "var(--font-mono)",
                  fontSize: "9.5px",
                  fontWeight: 700,
                  color: "#ffffff",
                  textTransform: "uppercase",
                  letterSpacing: "0.02em",
                  whiteSpace: "nowrap",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                }}
              >
                {gestureLabel}
              </div>
            </div>

            <div className="rb-hand-hud-foot">
              <span>40–70 CM · LUZ FRONTAL</span>
              <button
                type="button"
                className="rb-inline-link"
                onClick={() => setShowGestureManual((v) => !v)}
              >
                {showGestureManual ? "OCULTAR GUÍA" : "GUÍA GESTOS (?)"}
              </button>
            </div>
          </div>
        )}

        {/* ==================== LOADING & ERROR OVERLAYS ==================== */}
        {loading && (
          <div className="rb-modal-overlay">
            <div className="rb-status-panel">
              <div className="rb-status-top">
                <i className="rb-green-dot" />
                <span>CONSTRUYENDO RB22 + MOTOR FIA C5 // {loadPercent}%</span>
              </div>
              <div className="rb-load-track">
                <div
                  className="rb-load-fill"
                  style={{ width: `${Math.max(loadPercent, 8)}%` }}
                />
              </div>
              <p>
                Segmentando chasis (DSU 0.2 mm) y generando las 19 secciones reglamentarias de la
                Unidad de Potencia FIA 2026 (V6 90°, MGU-K 350 kW, ESME y Turbo coaxial).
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
              {primarySliderVal >= 50 ? "ENSAMBLAR [0%]" : "DESMONTAR [100%]"}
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
              <span>
                {assemblyMode === "engine"
                  ? "DESPIECE POR SECCIÓN — MOTOR FIA 2026 C5"
                  : assemblyMode === "chassis"
                  ? "DESPIECE ESTRUCTURAL — SOLO CHASIS"
                  : linkPuExplode
                  ? "DESPIECE CONJUNTO (CHASIS + MOTOR C5)"
                  : "DESPIECE CHASIS (MOTOR INDEPENDIENTE)"}
              </span>
              <div className="rb-quick-percents">
                {[0, 25, 50, 75, 100].map((pct) => (
                  <button
                    key={pct}
                    type="button"
                    className={`rb-pct-chip ${primarySliderVal === pct ? "active" : ""}`}
                    onClick={() => setMasterExplode(pct)}
                    disabled={loading}
                  >
                    {pct}%
                  </button>
                ))}
                <strong className="rb-pct-readout">{primarySliderVal}%</strong>
              </div>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              step={1}
              value={primarySliderVal}
              onChange={(e) => setMasterExplode(Number(e.target.value))}
              disabled={loading || !!errorMsg}
              className="rb-master-range"
              aria-label="Porcentaje maestro de vista explosionada"
            />
          </div>

          {/* Viewport Instrument Switches */}
          <div className="rb-dock-tools">
            {assemblyMode === "combined" && (
              <button
                type="button"
                className={`rb-tool-btn ${capoXray ? "is-active" : ""}`}
                onClick={() => setCapoXray((v) => !v)}
                title="Hacer traslúcida la cubierta motor para ver la Unidad de Potencia FIA C5 montada"
              >
                CAPÓ RX
              </button>
            )}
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
              title="Modo Rayos X global sobre todo el conjunto"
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
              title="Mostrar u ocultar jaula metrológica FIA en suelo"
            >
              COTAS
            </button>
            <button
              type="button"
              className={`rb-tool-btn ${handTrackingEnabled ? "is-active" : ""}`}
              onClick={handleToggleHandTracking}
              title="Control por gestos de manos con cámara web (MediaPipe)"
            >
              {handTrackingEnabled ? "MANOS: ON" : "MANOS: OFF"}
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
              title="Restablecer ensamblaje, posición, cámara, ejes, piezas ocultas y despiece"
            >
              ORIGEN
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
}
