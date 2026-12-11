"use client";

import { useEffect, useRef, useState } from "react";
import { FilesetResolver, HandLandmarker } from "@mediapipe/tasks-vision";

const VISION_WASM_URL =
  "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.3.0/wasm";
const HAND_MODEL_ASSET_URL =
  "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task";

// Umbrales normalizados invariantes a la distancia (respecto a palmSize)
const PINCH_ENTER_RATIO = 0.34;
const PINCH_EXIT_RATIO = 0.46;

// Rango de separación entre dedos índice (landmark 8) para despiece con 2 manos
const SPREAD_MIN_DIST = 0.11;
const SPREAD_MAX_DIST = 0.56;
const SPREAD_EMA_ALPHA = 0.32;
const ZOOM_EMA_ALPHA = 0.34;

const ONE_EURO_MIN_CUTOFF = 0.8;
const ONE_EURO_BETA = 16;
const ONE_EURO_DERIVATIVE_CUTOFF = 2;
const MOVEMENT_DEADZONE = 0.0018;

// Tolerancia ante pérdida breve de tracking (oclusión o desenfoque de movimiento)
const MAX_LOST_FRAMES = 4;

// Parámetros de Gatillo Pulgar–Índice (selección inmediata con histéresis y congelación de cursor)
const TRIGGER_PRESS_RATIO = 0.3;
const TRIGGER_RELEASE_RATIO = 0.38;
const TRIGGER_COOLDOWN_MS = 450;
const TRIGGER_LABEL_HOLD_MS = 750;

// Máquina de estados de 2 pasos para Chasquido (Pulgar 4 + Medio 12)
const SNAP_CHARGE_RATIO = 0.48;
const SNAP_RELEASE_RATIO = 0.5;
const SNAP_MIN_JUMP_RATIO = 0.14;
const SNAP_MAX_WINDOW_MS = 450;
const SNAP_COOLDOWN_MS = 450;
const SNAP_LABEL_HOLD_MS = 850;

// Confirmación y enfriamiento para Pulgar Arriba / Pulgar Abajo (Selector de modo)
const THUMB_HOLD_CONFIRM_MS = 250;
const THUMB_COOLDOWN_MS = 850;
const THUMB_LABEL_HOLD_MS = 900;

// Parámetros de Swipe Horizontal con 1 mano abierta (Rotación 90°)
const SWIPE_VELOCITY_THRESHOLD = 0.85;
const SWIPE_MIN_DISPLACEMENT = 0.025;
const SWIPE_DIRECTION_RATIO = 0.85;
const SWIPE_COOLDOWN_MS = 350;
const SWIPE_LABEL_HOLD_MS = 650;

// Conexiones ligeras de referencia para el esqueleto visual en miniatura
const HAND_BONES = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [0, 17], [17, 18], [18, 19], [19, 20],
];

function createInitialHandState() {
  return {
    detected: false,
    x: 0.5,
    y: 0.5,
    deltaX: 0,
    deltaY: 0,
    isPinching: false,
    isPointing: false,
    pointerX: 0.5,
    pointerY: 0.5,
    selectTriggered: false,
    snapTriggered: false,
    thumbsUpTriggered: false,
    thumbsDownTriggered: false,
    swipeDirection: 0,
    twoHandActive: false,
    twoHandSpread: 0,
    spreadDelta: 0,
    twoHandZoomActive: false,
    zoomDelta: 0,
  };
}
function dist2D(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function oneEuroAlpha(cutoff, dt) {
  const factor = 2 * Math.PI * cutoff * dt;
  return factor / (1 + factor);
}

class OneEuroFilter {
  reset(x, y, timestamp) {
    this.x = x;
    this.y = y;
    this.rawX = x;
    this.rawY = y;
    this.velocityX = 0;
    this.velocityY = 0;
    this.timestamp = timestamp;
  }

  update(x, y, timestamp) {
    const dt = (timestamp - this.timestamp) / 1000;
    const velocityAlpha = oneEuroAlpha(ONE_EURO_DERIVATIVE_CUTOFF, dt);
    this.velocityX += ((x - this.rawX) / dt - this.velocityX) * velocityAlpha;
    this.velocityY += ((y - this.rawY) / dt - this.velocityY) * velocityAlpha;

    const cutoff =
      ONE_EURO_MIN_CUTOFF +
      ONE_EURO_BETA * Math.hypot(this.velocityX, this.velocityY);
    const alpha = oneEuroAlpha(cutoff, dt);
    this.x += (x - this.x) * alpha;
    this.y += (y - this.y) * alpha;
    this.rawX = x;
    this.rawY = y;
    this.timestamp = timestamp;
  }
}

function filterTfliteConsoleError(fn) {
  const originalConsoleError = console.error;
  console.error = (...args) => {
    const msg = args.map((a) => (typeof a === "string" ? a : "")).join(" ");
    if (msg.includes("Created TensorFlow Lite")) {
      return;
    }
    originalConsoleError.apply(console, args);
  };
  return fn(() => {
    console.error = originalConsoleError;
  });
}

/**
 * Crea HandLandmarker silenciando temporalmente el mensaje informativo de TFLite XNNPACK
 * que Emscripten envía por console.error y que dispara el overlay rojo de Next.js en dev.
 */
async function createHandLandmarkerQuietly(vision) {
  return filterTfliteConsoleError(async (restore) => {
    try {
      return await HandLandmarker.createFromOptions(vision, {
        baseOptions: {
          modelAssetPath: HAND_MODEL_ASSET_URL,
          delegate: "CPU",
        },
        runningMode: "VIDEO",
        numHands: 2,
        minHandDetectionConfidence: 0.58,
        minHandPresenceConfidence: 0.58,
        minTrackingConfidence: 0.56,
      });
    } finally {
      restore();
    }
  });
}

/**
 * Analiza una mano con métricas invariantes a la escala (palmSize = hypot(h[0], h[9]))
 * e histéresis estricta para separar Pinza, Apuntado, Chasquido, Pulgar y Mano Abierta.
 */
function evaluateHandGeometry(h, wasPinching) {
  if (!Array.isArray(h) || h.length < 21) return null;

  const wrist = h[0];
  const thumbMcp = h[2];
  const thumbIp = h[3];
  const thumbTip = h[4];
  const indexMcp = h[5];
  const indexPip = h[6];
  const indexTip = h[8];
  const middleMcp = h[9];
  const middlePip = h[10];
  const middleTip = h[12];
  const ringPip = h[14];
  const ringTip = h[16];
  const pinkyMcp = h[17];
  const pinkyPip = h[18];
  const pinkyTip = h[20];

  const rawPalmDist = dist2D(wrist, middleMcp);
  if (!Number.isFinite(rawPalmDist) || rawPalmDist < 0.03) {
    return null;
  }
  const palmSize = Math.max(rawPalmDist, 0.04);

  const pinchDist = dist2D(thumbTip, indexTip);
  const pinchRatio = pinchDist / palmSize;
  const triggerRatio =
    Math.min(dist2D(thumbTip, indexPip), dist2D(thumbTip, indexTip)) / palmSize;
  const thumbMiddleRatio = dist2D(thumbTip, middleTip) / palmSize;
  const middleWristRatio = dist2D(middleTip, wrist) / palmSize;
  const middleSlappedToPalm = dist2D(middleTip, wrist) < dist2D(middlePip, wrist) * 1.18;

  // Extensión individual de dedos respecto a la muñeca / base palmar
  const thumbExtended =
    dist2D(thumbTip, pinkyMcp) > dist2D(thumbMcp, pinkyMcp) * 1.04 &&
    dist2D(thumbTip, indexMcp) > palmSize * 0.4;
  const indexExtended = dist2D(indexTip, wrist) > dist2D(indexPip, wrist) * 1.04;
  const middleExtended = dist2D(middleTip, wrist) > dist2D(middlePip, wrist) * 1.04;
  const ringExtended = dist2D(ringTip, wrist) > dist2D(ringPip, wrist) * 1.04;
  const pinkyExtended = dist2D(pinkyTip, wrist) > dist2D(pinkyPip, wrist) * 1.04;

  const extendedSupportCount =
    (middleExtended ? 1 : 0) + (ringExtended ? 1 : 0) + (pinkyExtended ? 1 : 0);
  const mainExtendedCount = (indexExtended ? 1 : 0) + extendedSupportCount;
  const extendedFingerCount = (thumbExtended ? 1 : 0) + mainExtendedCount;

  // Dedos doblados hacia la muñeca para descartar falso enganche de pinza con mano cerrada
  const indexFolded = dist2D(indexTip, wrist) < dist2D(indexPip, wrist) * 1.02;
  const middleFolded = dist2D(middleTip, wrist) < dist2D(middlePip, wrist) * 1.02;
  const ringFolded = dist2D(ringTip, wrist) < dist2D(ringPip, wrist) * 1.02;
  const pinkyFolded = dist2D(pinkyTip, wrist) < dist2D(pinkyPip, wrist) * 1.02;
  const allFourFolded = indexFolded && middleFolded && ringFolded && pinkyFolded;

  // Condición relajada de postura de apuntado: índice levantado (> 1.07) y medio/anular/meñique doblados (< 1.12)
  const indexPointExtended = dist2D(indexTip, wrist) > dist2D(indexPip, wrist) * 1.07;
  const middleFoldedForPoint = dist2D(middleTip, wrist) < dist2D(middlePip, wrist) * 1.12;
  const ringFoldedForPoint = dist2D(ringTip, wrist) < dist2D(ringPip, wrist) * 1.12;
  const pinkyFoldedForPoint = dist2D(pinkyTip, wrist) < dist2D(pinkyPip, wrist) * 1.12;
  const supportFoldedForPoint =
    middleFoldedForPoint && ringFoldedForPoint && pinkyFoldedForPoint;

  // Histéresis de Pinza:
  // - Activa cuando pinchRatio < 0.34 y al menos 2 dedos (medio, anular o meñique) están extendidos (no en postura de apuntado).
  // - Se mantiene activa hasta que pinchRatio > 0.46 (salvo que pliegue los 4 dedos).
  let isPinching = false;
  if (wasPinching) {
    isPinching = pinchRatio <= PINCH_EXIT_RATIO && !allFourFolded;
  } else {
    isPinching =
      pinchRatio < PINCH_ENTER_RATIO &&
      extendedSupportCount >= 2 &&
      !supportFoldedForPoint;
  }

  // Pulgar Arriba / Pulgar Abajo: los 4 dedos principales doblados (mainExtendedCount === 0) y !isPinching
  const isThumbsUp =
    !isPinching &&
    mainExtendedCount === 0 &&
    thumbTip.y < thumbIp.y &&
    thumbIp.y < thumbMcp.y &&
    indexMcp.y - thumbTip.y > palmSize * 0.35;

  const isThumbsDown =
    !isPinching &&
    mainExtendedCount === 0 &&
    thumbTip.y > thumbIp.y &&
    thumbIp.y > thumbMcp.y &&
    thumbTip.y - pinkyMcp.y > palmSize * 0.35;

  // Precarga de chasquido: pulgar (4) en contacto con dedo medio (12), sin interferir con el gatillo pulgar–índice
  const isSnapCharging =
    !isPinching &&
    !isThumbsUp &&
    !isThumbsDown &&
    triggerRatio > 0.36 &&
    pinchRatio > 0.35 &&
    thumbMiddleRatio < SNAP_CHARGE_RATIO &&
    thumbMiddleRatio < triggerRatio * 0.9 &&
    middleWristRatio > 0.95;

  // Apuntar (isPointing): índice (8) extendido y medio (12), anular (16) y meñique (20) doblados,
  // sin exigir pinchRatio > 0.42 para permitir acercar el pulgar al índice (gatillo) sin apagar el cursor.
  const isPointing =
    !isPinching &&
    !allFourFolded &&
    !isThumbsUp &&
    !isThumbsDown &&
    !isSnapCharging &&
    indexPointExtended &&
    supportFoldedForPoint;

  // Mano abierta (Swipe unimanual o Zoom bimanual): al menos 3 dedos principales extendidos (sin exigir pulgar)
  const isOpenHand =
    !isPinching &&
    !isPointing &&
    !isThumbsUp &&
    !isThumbsDown &&
    mainExtendedCount >= 3;

  // Punto de control estable en la palma para traslación/swipe sin saltos al mover falanges
  const anchorX =
    wrist.x * 0.3 + indexMcp.x * 0.25 + middleMcp.x * 0.25 + pinkyMcp.x * 0.2;
  const anchorY =
    wrist.y * 0.3 + indexMcp.y * 0.25 + middleMcp.y * 0.25 + pinkyMcp.y * 0.2;

  if (!Number.isFinite(anchorX) || !Number.isFinite(anchorY)) {
    return null;
  }

  return {
    landmarks: h,
    anchorX: Math.max(0, Math.min(1, anchorX)),
    anchorY: Math.max(0, Math.min(1, anchorY)),
    thumbTip,
    indexTip,
    middleTip,
    middleMcp,
    pinchRatio,
    triggerRatio,
    thumbMiddleRatio,
    middleWristRatio,
    indexExtended,
    middleExtended,
    middleSlappedToPalm,
    isSnapCharging,
    extendedFingerCount,
    isPinching,
    isPointing,
    isThumbsUp,
    isThumbsDown,
    isOpenHand,
  };
}

/**
 * Dibuja el esqueleto clave (pulgar 4, índice 8, nudillo 9 en zoom y vector #357f46) sobre la miniatura.
 */
function drawHandOverlay(canvas, handsEval, twoHandActive, twoHandZoomActive = false) {
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  if (!handsEval.length) return;

  // Línea bimanual entre ambos índices (8) cuando hay despiece a 2 manos con pinza
  if (twoHandActive && handsEval.length >= 2) {
    const i0 = handsEval[0].indexTip;
    const i1 = handsEval[1].indexTip;
    ctx.save();
    ctx.beginPath();
    ctx.setLineDash([4, 3]);
    ctx.moveTo(i0.x * w, i0.y * h);
    ctx.lineTo(i1.x * w, i1.y * h);
    ctx.strokeStyle = "#357f46";
    ctx.lineWidth = 2.2;
    ctx.stroke();
    ctx.restore();
  }

  // Eje de telemetría verde entre nudillos centrales (9) cuando hay Zoom con 2 manos abiertas
  if (twoHandZoomActive && handsEval.length >= 2) {
    const m0 = handsEval[0].middleMcp;
    const m1 = handsEval[1].middleMcp;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(m0.x * w, m0.y * h);
    ctx.lineTo(m1.x * w, m1.y * h);
    ctx.strokeStyle = "#357f46";
    ctx.lineWidth = 2.4;
    ctx.stroke();

    for (const pt of [m0, m1]) {
      ctx.beginPath();
      ctx.arc(pt.x * w, pt.y * h, 5.2, 0, Math.PI * 2);
      ctx.fillStyle = "#357f46";
      ctx.fill();
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }
    ctx.restore();
  }

  for (let k = 0; k < handsEval.length; k++) {
    const item = handsEval[k];
    const lm = item.landmarks;
    const pinchActive = item.isPinching || twoHandActive;

    // Esqueleto base sutil
    ctx.beginPath();
    for (let b = 0; b < HAND_BONES.length; b++) {
      const [aIdx, bIdx] = HAND_BONES[b];
      ctx.moveTo(lm[aIdx].x * w, lm[aIdx].y * h);
      ctx.lineTo(lm[bIdx].x * w, lm[bIdx].y * h);
    }
    ctx.strokeStyle = "rgba(255, 255, 255, 0.28)";
    ctx.lineWidth = 1.15;
    ctx.stroke();

    const tx = item.thumbTip.x * w;
    const ty = item.thumbTip.y * h;
    const ix = item.indexTip.x * w;
    const iy = item.indexTip.y * h;

    // Línea de conexión entre pulgar (4) e índice (8)
    ctx.beginPath();
    ctx.moveTo(tx, ty);
    ctx.lineTo(ix, iy);
    ctx.strokeStyle = pinchActive ? "#357f46" : "rgba(255, 255, 255, 0.45)";
    ctx.lineWidth = pinchActive ? 3 : 1.2;
    ctx.stroke();

    // Anillo central de confirmación cuando la pinza está enganchada
    if (pinchActive) {
      const mx = (tx + ix) * 0.5;
      const my = (ty + iy) * 0.5;
      ctx.beginPath();
      ctx.arc(mx, my, 6, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(53, 127, 70, 0.35)";
      ctx.fill();
      ctx.strokeStyle = "#357f46";
      ctx.lineWidth = 1.8;
      ctx.stroke();
    }

    // Anillo verde de precarga cuando pulgar (4) y medio (12) están en contacto listos para chasquear
    if (!pinchActive && item.isSnapCharging) {
      const mx = ((item.thumbTip.x + item.middleTip.x) * 0.5) * w;
      const my = ((item.thumbTip.y + item.middleTip.y) * 0.5) * h;
      ctx.beginPath();
      ctx.arc(mx, my, 7, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(53, 127, 70, 0.38)";
      ctx.fill();
      ctx.strokeStyle = "#357f46";
      ctx.lineWidth = 2.2;
      ctx.stroke();
    }

    // Vector verde sobre la cadena del pulgar (1-2-3-4) cuando detecta Pulgar Arriba o Abajo
    if ((item.isThumbsUp || item.isThumbsDown) && !twoHandActive && !twoHandZoomActive) {
      ctx.beginPath();
      ctx.moveTo(lm[1].x * w, lm[1].y * h);
      ctx.lineTo(lm[2].x * w, lm[2].y * h);
      ctx.lineTo(lm[3].x * w, lm[3].y * h);
      ctx.lineTo(tx, ty);
      ctx.strokeStyle = "#357f46";
      ctx.lineWidth = 3;
      ctx.stroke();
    }

    // Retícula verde en la punta del índice (8) cuando el usuario está apuntando
    if (item.isPointing && !twoHandActive && !twoHandZoomActive) {
      const triggerEngaged = item.triggerRatio < TRIGGER_PRESS_RATIO;
      ctx.beginPath();
      ctx.arc(ix, iy, triggerEngaged ? 9 : 7.5, 0, Math.PI * 2);
      if (triggerEngaged) {
        ctx.fillStyle = "rgba(53, 127, 70, 0.38)";
        ctx.fill();
      }
      ctx.strokeStyle = "#357f46";
      ctx.lineWidth = triggerEngaged ? 2.6 : 2;
      ctx.stroke();
    }

    // Puntos clave: 4 (pulgar) y 8 (índice)
    for (const [idxPt, [px, py]] of [
      [4, [tx, ty]],
      [8, [ix, iy]],
    ]) {
      const highlightGreen =
        pinchActive ||
        (item.isPointing && idxPt === 8) ||
        ((item.isThumbsUp || item.isThumbsDown || item.isSnapCharging) && idxPt === 4);
      ctx.beginPath();
      ctx.arc(px, py, highlightGreen ? 4.4 : 3.2, 0, Math.PI * 2);
      ctx.fillStyle = highlightGreen ? "#357f46" : "#ffffff";
      ctx.fill();
      ctx.strokeStyle = "#000000";
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  }
}

/**
 * Hook modular de seguimiento de manos a 60 FPS para Next.js + Three.js imperativo.
 */
export function useHandTracking(enabled = false) {
  const videoRef = useRef(null);
  const overlayCanvasRef = useRef(null);
  const handRef = useRef(createInitialHandState());
  const [gestureLabel, setGestureLabel] = useState("MANOS: OFF");

  useEffect(() => {
    const clearOverlay = () => {
      const canvas = overlayCanvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext("2d");
        ctx?.clearRect(0, 0, canvas.width, canvas.height);
      }
    };

    const resetHandState = () => {
      Object.assign(handRef.current, createInitialHandState());
      clearOverlay();
    };

    if (!enabled) {
      resetHandState();
      setGestureLabel("MANOS: OFF");
      return undefined;
    }

    if (
      typeof window === "undefined" ||
      !navigator?.mediaDevices?.getUserMedia
    ) {
      resetHandState();
      setGestureLabel("CÁMARA NO DISPONIBLE");
      return undefined;
    }

    let cancelled = false;
    let rafId = 0;
    let stream = null;
    let handLandmarker = null;
    let lastVideoTime = -1;
    let lastNowMs = -1;
    let lastLabel = "";

    const positionFilter = new OneEuroFilter();
    const pointerFilter = new OneEuroFilter();
    let hasSmoothedPos = false;
    let hasSmoothedPointer = false;
    let movementAnchorX = 0.5;
    let movementAnchorY = 0.5;
    let triggerPressed = false;
    let frozenClickX = 0.5;
    let frozenClickY = 0.5;
    let triggerCooldownUntil = 0;
    let triggerLabelUntil = 0;
    let smoothedZoomSpan = null;
    let prevActiveSlot = 0;
    let lostFrameCount = 0;
    let firstDetectDone = false;
    let snapCooldownUntil = 0;
    let snapLabelUntil = 0;
    const snapStates = [
      { phase: "IDLE", chargedAt: 0, minThumbMid: 1, maxMidWrist: 0 },
      { phase: "IDLE", chargedAt: 0, minThumbMid: 1, maxMidWrist: 0 },
    ];
    let thumbCandidate = null;
    let thumbHoldStartMs = 0;
    let thumbFiredForHold = false;
    let thumbCooldownUntil = 0;
    let thumbLabelUntil = 0;
    let activeThumbLabel = "";
    let prevSwipeRawX = null;
    let prevSwipeRawY = null;
    let prevSwipeTimeMs = 0;
    let lastSwipeFrameX = null;
    let lastSwipeFrameY = null;
    let lastSwipeFrameMs = 0;
    let swipeCooldownUntil = 0;
    let swipeLabelUntil = 0;
    let activeSwipeLabel = "";
    const prevPinchBySlot = [false, false];

    const resetSwipeTracking = () => {
      prevSwipeRawX = null;
      prevSwipeRawY = null;
      prevSwipeTimeMs = 0;
      lastSwipeFrameX = null;
      lastSwipeFrameY = null;
      lastSwipeFrameMs = 0;
    };

    const updatePosition = (x, y, nowMs, reset) => {
      const h = handRef.current;
      if (reset) {
        positionFilter.reset(x, y, nowMs);
        movementAnchorX = x;
        movementAnchorY = y;
        h.x = x;
        h.y = y;
        h.deltaX = 0;
        h.deltaY = 0;
        hasSmoothedPos = true;
        return;
      }

      positionFilter.update(x, y, nowMs);
      h.x = positionFilter.x;
      h.y = positionFilter.y;

      // La referencia solo avanza al superar la zona muerta, incluso a velocidad baja.
      const deltaX = h.x - movementAnchorX;
      const deltaY = h.y - movementAnchorY;
      if (Math.abs(deltaX) > MOVEMENT_DEADZONE) {
        h.deltaX += deltaX;
        movementAnchorX = h.x;
      }
      if (Math.abs(deltaY) > MOVEMENT_DEADZONE) {
        h.deltaY += deltaY;
        movementAnchorY = h.y;
      }
    };

    const updateLabelSafe = (nextLabel) => {
      if (!cancelled && nextLabel !== lastLabel) {
        lastLabel = nextLabel;
        setGestureLabel(nextLabel);
      }
    };

    const cleanupResources = () => {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }

      const videoEl = videoRef.current;
      if (videoEl) {
        try {
          videoEl.pause();
        } catch (_) {
          // Ignorar pausa en desmontaje
        }
        if (videoEl.srcObject) {
          videoEl.srcObject = null;
        }
      }

      if (stream) {
        stream.getTracks().forEach((track) => track.stop());
        stream = null;
      }

      if (handLandmarker) {
        try {
          handLandmarker.close();
        } catch (_) {
          // Ignorar cierre duplicado
        }
        handLandmarker = null;
      }

      resetHandState();
    };

    const initVision = async () => {
      try {
        updateLabelSafe("INICIANDO VISIÓN IA...");

        const vision = await FilesetResolver.forVisionTasks(VISION_WASM_URL);
        if (cancelled) return;

        handLandmarker = await createHandLandmarkerQuietly(vision);
        if (cancelled) {
          cleanupResources();
          return;
        }

        updateLabelSafe("CONECTANDO CÁMARA...");

        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            width: { ideal: 320 },
            height: { ideal: 240 },
            frameRate: { ideal: 60, max: 60 },
            facingMode: "user",
          },
          audio: false,
        });

        if (cancelled) {
          cleanupResources();
          return;
        }

        const videoEl = videoRef.current;
        if (!videoEl) {
          cleanupResources();
          return;
        }

        videoEl.srcObject = stream;
        videoEl.playsInline = true;
        videoEl.muted = true;
        await videoEl.play();

        if (cancelled) {
          cleanupResources();
          return;
        }

        updateLabelSafe("BUSCANDO MANOS...");

        const processFrame = () => {
          if (cancelled) return;
          rafId = requestAnimationFrame(processFrame);

          const h = handRef.current;
          h.selectTriggered = false;
          h.swipeDirection = 0;

          const vid = videoRef.current;
          if (!vid || !handLandmarker) return;

          // Inferencia estrictamente sin fotogramas duplicados y con timestamp monótono
          if (vid.readyState < 2 || vid.videoWidth <= 0) return;

          const nowMs = performance.now();

          if (vid.currentTime === lastVideoTime || nowMs <= lastNowMs) {
            return;
          }

          lastVideoTime = vid.currentTime;
          lastNowMs = nowMs;

          // Sincronizar resolución interna del canvas de esqueleto si difiere
          const overlay = overlayCanvasRef.current;
          if (
            overlay &&
            (overlay.width !== vid.videoWidth || overlay.height !== vid.videoHeight)
          ) {
            overlay.width = vid.videoWidth;
            overlay.height = vid.videoHeight;
          }

          let result = null;
          try {
            if (!firstDetectDone) {
              firstDetectDone = true;
              result = filterTfliteConsoleError((restore) => {
                try {
                  return handLandmarker.detectForVideo(vid, nowMs);
                } finally {
                  restore();
                }
              });
            } else {
              result = handLandmarker.detectForVideo(vid, nowMs);
            }
          } catch (_) {
            return;
          }

          const rawHands = result?.landmarks || [];

          const evalHands = [];
          for (let i = 0; i < Math.min(rawHands.length, 2); i++) {
            const evaluated = evaluateHandGeometry(rawHands[i], prevPinchBySlot[i]);
            if (evaluated) {
              prevPinchBySlot[i] = evaluated.isPinching;
              evalHands.push(evaluated);
            } else {
              prevPinchBySlot[i] = false;
            }
          }
          if (rawHands.length < 2) {
            prevPinchBySlot[1] = false;
          }

          // Tolerancia de 4 fotogramas ante pérdida momentánea del rastro
          if (evalHands.length === 0) {
            drawHandOverlay(overlay, [], false, false);
            if (h.detected && lostFrameCount < MAX_LOST_FRAMES) {
              lostFrameCount += 1;
              return;
            }
            lostFrameCount = 0;
            hasSmoothedPos = false;
            hasSmoothedPointer = false;
            triggerPressed = false;
            smoothedZoomSpan = null;
            h.detected = false;
            h.deltaX = 0;
            h.deltaY = 0;
            h.isPinching = false;
            h.isPointing = false;
            h.selectTriggered = false;
            h.snapTriggered = false;
            h.thumbsUpTriggered = false;
            h.thumbsDownTriggered = false;
            h.swipeDirection = 0;
            resetSwipeTracking();
            snapStates[0].phase = "IDLE";
            snapStates[1].phase = "IDLE";
            thumbCandidate = null;
            thumbHoldStartMs = 0;
            thumbFiredForHold = false;
            h.twoHandActive = false;
            h.spreadDelta = 0;
            h.twoHandZoomActive = false;
            h.zoomDelta = 0;
            updateLabelSafe("BUSCANDO MANOS...");
            return;
          }

          lostFrameCount = 0;
          h.detected = true;

          const hand0 = evalHands[0];
          const hand1 = evalHands.length >= 2 ? evalHands[1] : null;

          const clearPointingState = () => {
            hasSmoothedPointer = false;
            triggerPressed = false;
            h.isPointing = false;
            h.selectTriggered = false;
          };

          // 1) Gesto bimanual de Pinza: ambas manos haciendo pinza simultáneamente -> Despiece
          if (hand1 && hand0.isPinching && hand1.isPinching) {
            clearPointingState();
            snapStates[0].phase = "IDLE";
            snapStates[1].phase = "IDLE";
            thumbCandidate = null;
            thumbFiredForHold = false;
            smoothedZoomSpan = null;
            h.twoHandZoomActive = false;
            h.zoomDelta = 0;

            const midX = (hand0.anchorX + hand1.anchorX) * 0.5;
            const midY = (hand0.anchorY + hand1.anchorY) * 0.5;
            updatePosition(midX, midY, nowMs, !hasSmoothedPos || !h.twoHandActive);

            // Distancia entre ambos dedos índice (landmark 8) y su variación incremental
            const indexDist = dist2D(hand0.indexTip, hand1.indexTip);
            const targetSpread = Math.max(
              0,
              Math.min(
                1,
                (indexDist - SPREAD_MIN_DIST) / (SPREAD_MAX_DIST - SPREAD_MIN_DIST)
              )
            );

            if (!h.twoHandActive) {
              h.twoHandSpread = targetSpread;
              h.spreadDelta = 0;
            } else {
              const nextSpread =
                h.twoHandSpread + (targetSpread - h.twoHandSpread) * SPREAD_EMA_ALPHA;
              h.spreadDelta += nextSpread - h.twoHandSpread;
              h.twoHandSpread = nextSpread;
            }

            h.twoHandActive = true;
            h.isPinching = false;
            h.swipeDirection = 0;
            resetSwipeTracking();

            drawHandOverlay(overlay, evalHands, true, false);
            const pctStep = Math.round((h.twoHandSpread * 100) / 5) * 5;
            updateLabelSafe(`PINZA 2 MANOS · DESPIECE ${pctStep}%`);
            return;
          }

          // 2) Gesto bimanual de Manos Abiertas: 2 manos con >=3 dedos principales extendidos y sin pinza -> Zoom
          if (evalHands.length === 2 && hand0.isOpenHand && hand1 && hand1.isOpenHand) {
            clearPointingState();
            snapStates[0].phase = "IDLE";
            snapStates[1].phase = "IDLE";
            thumbCandidate = null;
            thumbFiredForHold = false;
            const knuckleDist = dist2D(hand0.middleMcp, hand1.middleMcp);

            if (!h.twoHandZoomActive || smoothedZoomSpan === null) {
              smoothedZoomSpan = knuckleDist;
              h.zoomDelta = 0;
            } else {
              const nextZoomSpan =
                smoothedZoomSpan + (knuckleDist - smoothedZoomSpan) * ZOOM_EMA_ALPHA;
              h.zoomDelta += nextZoomSpan - smoothedZoomSpan;
              smoothedZoomSpan = nextZoomSpan;
            }

            h.twoHandZoomActive = true;
            h.twoHandActive = false;
            h.spreadDelta = 0;
            h.isPinching = false;
            h.swipeDirection = 0;
            resetSwipeTracking();
            h.deltaX = 0;
            h.deltaY = 0;

            drawHandOverlay(overlay, evalHands, false, true);
            updateLabelSafe("ZOOM (2 MANOS)");
            return;
          }

          // 3) Control unimanual: elegir la mano con gesto activo (pinza, apuntar, pulgar, chasquido o swipe)
          const wasTwoHandZoom = h.twoHandZoomActive;
          smoothedZoomSpan = null;
          h.twoHandZoomActive = false;
          h.zoomDelta = 0;

          const secondIsActive =
            !!hand1 &&
            !hand0.isPinching &&
            !hand0.isPointing &&
            !hand0.isThumbsUp &&
            !hand0.isThumbsDown &&
            !hand0.isSnapCharging &&
            (hand1.isPinching ||
              hand1.isPointing ||
              hand1.isThumbsUp ||
              hand1.isThumbsDown ||
              hand1.isSnapCharging ||
              (!hand0.isOpenHand && hand1.isOpenHand));
          const activeSlot = secondIsActive ? 1 : 0;
          const activeHand = secondIsActive ? hand1 : hand0;

          updatePosition(
            activeHand.anchorX,
            activeHand.anchorY,
            nowMs,
            !hasSmoothedPos ||
              activeSlot !== prevActiveSlot ||
              h.twoHandActive ||
              wasTwoHandZoom ||
              (activeHand.isPinching && !h.isPinching)
          );

          h.twoHandActive = false;
          h.spreadDelta = 0;
          h.isPinching = activeHand.isPinching;

          // Detector de Swipe Horizontal con 1 mano abierta (mainExtendedCount >= 3, sin pinza)
          if (activeHand.isOpenHand && activeSlot === prevActiveSlot) {
            const rawX = activeHand.anchorX;
            const rawY = activeHand.anchorY;

            if (
              prevSwipeRawX === null ||
              prevSwipeRawY === null ||
              lastSwipeFrameX === null
            ) {
              prevSwipeRawX = rawX;
              prevSwipeRawY = rawY;
              prevSwipeTimeMs = nowMs;
            } else {
              const frameDt = (nowMs - lastSwipeFrameMs) / 1000;
              const frameDx = rawX - lastSwipeFrameX;
              const frameVx = frameDt > 0 ? frameDx / frameDt : 0;
              const accumDxFromAnchor = rawX - prevSwipeRawX;

              if (Math.abs(frameVx) < 0.25) {
                // Mano en reposo: mantiene el ancla fresca para no diluir dt al iniciar el swipe
                prevSwipeRawX = rawX;
                prevSwipeRawY = rawY;
                prevSwipeTimeMs = nowMs;
              } else if (
                accumDxFromAnchor * frameDx < 0 ||
                nowMs - prevSwipeTimeMs > 160
              ) {
                // Cambio de sentido en movimiento o ventana > 160 ms: reancla al frame previo conservando el trazo actual
                prevSwipeRawX = lastSwipeFrameX;
                prevSwipeRawY = lastSwipeFrameY;
                prevSwipeTimeMs = lastSwipeFrameMs;
              }

              const dt = (nowMs - prevSwipeTimeMs) / 1000;
              if (dt > 0) {
                const dispX = rawX - prevSwipeRawX;
                const vx = dispX / dt;
                const vy = (rawY - prevSwipeRawY) / dt;

                if (
                  nowMs >= swipeCooldownUntil &&
                  Math.abs(rawX - prevSwipeRawX) > SWIPE_MIN_DISPLACEMENT &&
                  Math.abs(vx) > Math.abs(vy) * SWIPE_DIRECTION_RATIO
                ) {
                  if (vx < -SWIPE_VELOCITY_THRESHOLD) {
                    // En coordenadas espejo, vx negativo es swipe hacia la derecha.
                    h.swipeDirection = 1;
                    swipeCooldownUntil = nowMs + SWIPE_COOLDOWN_MS;
                    swipeLabelUntil = nowMs + SWIPE_LABEL_HOLD_MS;
                    activeSwipeLabel = "SWIPE DERECHA (ROTAR)";
                    updateLabelSafe(activeSwipeLabel);
                    prevSwipeRawX = rawX;
                    prevSwipeRawY = rawY;
                    prevSwipeTimeMs = nowMs;
                  } else if (vx > SWIPE_VELOCITY_THRESHOLD) {
                    // En coordenadas espejo, vx positivo es swipe hacia la izquierda.
                    h.swipeDirection = -1;
                    swipeCooldownUntil = nowMs + SWIPE_COOLDOWN_MS;
                    swipeLabelUntil = nowMs + SWIPE_LABEL_HOLD_MS;
                    activeSwipeLabel = "SWIPE IZQUIERDA (ROTAR)";
                    updateLabelSafe(activeSwipeLabel);
                    prevSwipeRawX = rawX;
                    prevSwipeRawY = rawY;
                    prevSwipeTimeMs = nowMs;
                  }
                }
              }
            }

            lastSwipeFrameX = rawX;
            lastSwipeFrameY = rawY;
            lastSwipeFrameMs = nowMs;
          } else {
            resetSwipeTracking();
          }

          // Detector de chasquido de 2 pasos (CHARGED -> TRIGGERED en <= 450 ms con cooldown de 650 ms)
          let anySnapCharged = false;
          if (nowMs >= snapCooldownUntil) {
            for (let s = 0; s < evalHands.length; s++) {
              const eh = evalHands[s];
              const st = snapStates[s];

              if (eh.isSnapCharging) {
                if (st.phase !== "CHARGED") {
                  st.phase = "CHARGED";
                  st.minThumbMid = eh.thumbMiddleRatio;
                  st.maxMidWrist = eh.middleWristRatio;
                } else {
                  st.minThumbMid = Math.min(st.minThumbMid, eh.thumbMiddleRatio);
                  st.maxMidWrist = Math.max(st.maxMidWrist, eh.middleWristRatio);
                }
                st.chargedAt = nowMs;
                anySnapCharged = true;
              } else if (st.phase === "CHARGED") {
                const elapsedSnap = nowMs - st.chargedAt;
                const separatedFast =
                  (eh.thumbMiddleRatio > 0.40 &&
                    eh.thumbMiddleRatio - st.minThumbMid > 0.09) ||
                  eh.thumbMiddleRatio > 0.54;
                const middleCurledDown =
                  eh.middleSlappedToPalm ||
                  eh.middleWristRatio < st.maxMidWrist - 0.12 ||
                  !eh.middleExtended;

                if (elapsedSnap > SNAP_MAX_WINDOW_MS) {
                  st.phase = "IDLE";
                } else if (separatedFast && middleCurledDown) {
                  h.snapTriggered = true;
                  snapStates[0].phase = "IDLE";
                  snapStates[1].phase = "IDLE";
                  anySnapCharged = false;
                  snapCooldownUntil = nowMs + SNAP_COOLDOWN_MS;
                  snapLabelUntil = nowMs + SNAP_LABEL_HOLD_MS;
                  updateLabelSafe("CHASQUIDO DETECTADO!");
                  break;
                }
              }
            }
          } else {
            snapStates[0].phase = "IDLE";
            snapStates[1].phase = "IDLE";
          }
          if (evalHands.length < 2) {
            snapStates[1].phase = "IDLE";
          }

          // Detector de Pulgar Arriba / Pulgar Abajo (confirmación sostenida 250 ms + cooldown 850 ms)
          const rawThumbDir = activeHand.isThumbsUp
            ? "up"
            : activeHand.isThumbsDown
            ? "down"
            : null;

          if (!rawThumbDir) {
            thumbCandidate = null;
            thumbHoldStartMs = 0;
            thumbFiredForHold = false;
          } else if (nowMs >= thumbCooldownUntil) {
            if (rawThumbDir !== thumbCandidate) {
              thumbCandidate = rawThumbDir;
              thumbHoldStartMs = nowMs;
              thumbFiredForHold = false;
            } else if (
              !thumbFiredForHold &&
              nowMs - thumbHoldStartMs >= THUMB_HOLD_CONFIRM_MS
            ) {
              if (rawThumbDir === "up") {
                h.thumbsUpTriggered = true;
                activeThumbLabel = "PULGAR ARRIBA (CAMBIAR MODO)";
              } else {
                h.thumbsDownTriggered = true;
                activeThumbLabel = "PULGAR ABAJO (MODO ANTERIOR)";
              }
              thumbFiredForHold = true;
              thumbCooldownUntil = nowMs + THUMB_COOLDOWN_MS;
              thumbLabelUntil = nowMs + THUMB_LABEL_HOLD_MS;
              updateLabelSafe(activeThumbLabel);
            }
          }

          // Cursor inmediato al mostrar el índice + Gatillo Pulgar–Índice (disparo de 1 fotograma + congelación)
          if (activeHand.isPointing && nowMs >= snapCooldownUntil) {
            const rawTipX = Math.max(0, Math.min(1, activeHand.indexTip.x));
            const rawTipY = Math.max(0, Math.min(1, activeHand.indexTip.y));
            const isInitialPointerFrame =
              !hasSmoothedPointer || !h.isPointing || activeSlot !== prevActiveSlot;

            if (isInitialPointerFrame) {
              pointerFilter.reset(rawTipX, rawTipY, nowMs);
              frozenClickX = rawTipX;
              frozenClickY = rawTipY;
              h.pointerX = rawTipX;
              h.pointerY = rawTipY;
              hasSmoothedPointer = true;
              triggerPressed = false;
            }

            // Histéresis del gatillo: clic al presionar (< 0.30) fuera de cooldown (450 ms); rearme al soltar (> 0.38)
            if (triggerPressed && activeHand.triggerRatio > TRIGGER_RELEASE_RATIO) {
              triggerPressed = false;
            } else if (
              !triggerPressed &&
              activeHand.triggerRatio < TRIGGER_PRESS_RATIO &&
              nowMs >= triggerCooldownUntil
            ) {
              triggerPressed = true;
              h.selectTriggered = true;
              triggerCooldownUntil = nowMs + TRIGGER_COOLDOWN_MS;
              triggerLabelUntil = nowMs + TRIGGER_LABEL_HOLD_MS;
              updateLabelSafe("CLIC PULGAR · PIEZA SELECCIONADA");
            }

            if (!isInitialPointerFrame) {
              pointerFilter.update(rawTipX, rawTipY, nowMs);
              if (triggerPressed) {
                // Congela las coordenadas en la última posición libre mientras el pulgar presiona el índice
                h.pointerX = frozenClickX;
                h.pointerY = frozenClickY;
              } else {
                h.pointerX = pointerFilter.x;
                h.pointerY = pointerFilter.y;
                frozenClickX = h.pointerX;
                frozenClickY = h.pointerY;
              }
            } else if (triggerPressed) {
              h.pointerX = frozenClickX;
              h.pointerY = frozenClickY;
            }

            h.isPointing = true;
          } else {
            clearPointingState();
          }

          prevActiveSlot = activeSlot;

          drawHandOverlay(overlay, evalHands, false, false);

          if (nowMs < snapLabelUntil) {
            updateLabelSafe("CHASQUIDO DETECTADO!");
          } else if (nowMs < triggerLabelUntil) {
            updateLabelSafe("CLIC PULGAR · PIEZA SELECCIONADA");
          } else if (nowMs < swipeLabelUntil && activeSwipeLabel) {
            updateLabelSafe(activeSwipeLabel);
          } else if (nowMs < thumbLabelUntil && activeThumbLabel) {
            updateLabelSafe(activeThumbLabel);
          } else if (rawThumbDir === "up") {
            updateLabelSafe("PULGAR ARRIBA (CAMBIAR MODO)");
          } else if (rawThumbDir === "down") {
            updateLabelSafe("PULGAR ABAJO (MODO ANTERIOR)");
          } else if (anySnapCharged) {
            updateLabelSafe("CHASQUIDO · LISTO");
          } else if (h.isPinching) {
            updateLabelSafe("PINZA (1M) · ARRASTRE XZ");
          } else if (h.isPointing) {
            updateLabelSafe("APUNTANDO PIEZA");
          } else {
            updateLabelSafe("MANO EN ESPERA · ABIERTA");
          } 
        };

        rafId = requestAnimationFrame(processFrame);
      } catch (err) {
        if (!cancelled) {
          console.error("Error inicializando control gestual MediaPipe:", err);
          const denied =
            err?.name === "NotAllowedError" ||
            err?.name === "PermissionDeniedError";
          updateLabelSafe(
            denied ? "PERMISO DE CÁMARA DENEGADO" : "ERROR DE CÁMARA / VISIÓN"
          );
          cleanupResources();
        }
      }
    };

    initVision();

    return () => {
      cancelled = true;
      cleanupResources();
    };
  }, [enabled]);

  return { videoRef, overlayCanvasRef, handRef, gestureLabel };
}

export default useHandTracking;
