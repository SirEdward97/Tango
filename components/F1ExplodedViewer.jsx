"use client";

import React, { useEffect, useRef, useState, useCallback } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/addons/loaders/DRACOLoader.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { buildExplodedVehicle } from "@/utils/explodeGeometry";

function setMeshHighlight(mesh, active) {
  if (!mesh) return;
  const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
  for (const m of mats) {
    if (!m || !m.emissive) continue;
    if (!m.userData.baseEmissive) {
      m.userData.baseEmissive = m.emissive.clone();
      m.userData.baseEmissiveIntensity = m.emissiveIntensity ?? 1;
    }
    if (active) {
      m.emissive.setHex(0x1b6ef3);
      m.emissiveIntensity = 0.55;
    } else {
      m.emissive.copy(m.userData.baseEmissive);
      m.emissiveIntensity = m.userData.baseEmissiveIntensity;
    }
  }
}

export default function F1ExplodedViewer({
  modelUrl = "/models/2026_redbull_rb22.glb",
  title = "Oracle Red Bull Racing RB22 — Vista Explosionada 3D",
}) {
  const mountRef = useRef(null);
  const tooltipRef = useRef(null);
  const fileInputRef = useRef(null);

  const engineRef = useRef({
    renderer: null,
    scene: null,
    camera: null,
    controls: null,
    parts: [],
    vehicleRoot: null,
    guideLines: null,
    hoverBoxHelper: null,
    hoveredMesh: null,
    targetProgress: 0,
    currentProgress: 0,
    defaultCamPos: new THREE.Vector3(-4.6, 2.2, 5.2),
    defaultTarget: new THREE.Vector3(0, 0.55, 0.15),
  });

  const [activeUrl, setActiveUrl] = useState(modelUrl);
  const [activeFileName, setActiveFileName] = useState("2026_redbull_rb22.glb");
  const [loading, setLoading] = useState(true);
  const [loadPercent, setLoadPercent] = useState(0);
  const [errorMsg, setErrorMsg] = useState(null);

  const [sliderValue, setSliderValue] = useState(0);
  const [isExplodedTarget, setIsExplodedTarget] = useState(false);
  const [showGuides, setShowGuides] = useState(true);
  const [hoveredPart, setHoveredPart] = useState(null);
  const [modelStats, setModelStats] = useState({
    partsCount: 0,
    totalTriangles: 0,
    mode: "",
  });

  // Inicialización de escena Three.js + PMREMGenerator + RoomEnvironment + OrbitControls + Raycaster
  useEffect(() => {
    const containerEl = mountRef.current;
    if (!containerEl) return;

    const state = engineRef.current;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x090d14);
    scene.fog = new THREE.FogExp2(0x090d14, 0.022);

    const width = containerEl.clientWidth || window.innerWidth;
    const height = containerEl.clientHeight || window.innerHeight;

    const camera = new THREE.PerspectiveCamera(40, width / height, 0.05, 150);
    camera.position.copy(state.defaultCamPos);

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: "high-performance",
    });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    containerEl.appendChild(renderer.domElement);

    // Iluminación de estudio con PMREMGenerator + RoomEnvironment
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    pmremGenerator.compileEquirectangularShader();
    const roomEnvironment = new RoomEnvironment();
    const envRT = pmremGenerator.fromScene(roomEnvironment, 0.04);
    scene.environment = envRT.texture;
    scene.environmentIntensity = 0.95;
    roomEnvironment.dispose();

    // Luces direccionales de estudio complementarias para sombras suaves en el suelo
    const keyLight = new THREE.DirectionalLight(0xf8fbff, 1.65);
    keyLight.position.set(-6, 9, 7);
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

    const rimLight = new THREE.DirectionalLight(0x6ea8ff, 0.75);
    rimLight.position.set(7, 4, -8);
    scene.add(rimLight);

    // Piso técnico de taller F1 + retícula sutil de ingeniería
    const floorGeo = new THREE.CircleGeometry(18, 72);
    const floorMat = new THREE.MeshStandardMaterial({
      color: 0x0d121b,
      roughness: 0.28,
      metalness: 0.35,
    });
    const floorMesh = new THREE.Mesh(floorGeo, floorMat);
    floorMesh.rotation.x = -Math.PI / 2;
    floorMesh.position.y = -0.032;
    floorMesh.receiveShadow = true;
    scene.add(floorMesh);

    const gridHelper = new THREE.GridHelper(22, 44, 0x24344d, 0x141d2b);
    gridHelper.position.y = -0.03;
    gridHelper.material.transparent = true;
    gridHelper.material.opacity = 0.55;
    scene.add(gridHelper);

    // Controles de órbita
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.maxPolarAngle = Math.PI * 0.492;
    controls.minDistance = 1.6;
    controls.maxDistance = 22;
    controls.target.copy(state.defaultTarget);
    controls.update();

    // Helper visual de selección por Raycaster
    const hoverBox = new THREE.Box3();
    const hoverBoxHelper = new THREE.Box3Helper(hoverBox, 0x38bdf8);
    hoverBoxHelper.visible = false;
    hoverBoxHelper.material.transparent = true;
    hoverBoxHelper.material.opacity = 0.65;
    scene.add(hoverBoxHelper);

    state.renderer = renderer;
    state.scene = scene;
    state.camera = camera;
    state.controls = controls;
    state.hoverBoxHelper = hoverBoxHelper;

    // Raycaster para identificar y resaltar cada pieza con el cursor
    const raycaster = new THREE.Raycaster();
    const pointerNDC = new THREE.Vector2(-999, -999);
    let pointerInside = false;
    let isOrbitDragging = false;

    const onPointerDown = () => {
      isOrbitDragging = false;
    };

    const onPointerMove = (e) => {
      if (e.buttons > 0) isOrbitDragging = true;
      const rect = renderer.domElement.getBoundingClientRect();
      pointerNDC.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointerNDC.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      pointerInside = true;

      if (tooltipRef.current) {
        const tx = Math.min(e.clientX - rect.left + 18, rect.width - 290);
        const ty = Math.max(e.clientY - rect.top - 16, 14);
        tooltipRef.current.style.transform = `translate3d(${tx}px, ${ty}px, 0)`;
      }
    };

    const onPointerLeave = () => {
      pointerInside = false;
      if (state.hoveredMesh) {
        setMeshHighlight(state.hoveredMesh, false);
        state.hoveredMesh = null;
        hoverBoxHelper.visible = false;
        renderer.domElement.style.cursor = "grab";
        setHoveredPart(null);
      }
    };

    renderer.domElement.addEventListener("pointerdown", onPointerDown);
    renderer.domElement.addEventListener("pointermove", onPointerMove);
    renderer.domElement.addEventListener("pointerleave", onPointerLeave);

    // ResizeObserver responsivo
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

    // Bucle de animación con interpolación suave THREE.MathUtils.lerp
    let animFrameId = 0;
    const tempWorldPos = new THREE.Vector3();

    const animate = () => {
      animFrameId = requestAnimationFrame(animate);

      // Interpolación suave de progreso 0..1 con THREE.MathUtils.lerp
      const diff = Math.abs(state.targetProgress - state.currentProgress);
      if (diff > 0.0002) {
        state.currentProgress = THREE.MathUtils.lerp(
          state.currentProgress,
          state.targetProgress,
          0.085
        );
      } else {
        state.currentProgress = state.targetProgress;
      }

      const t = state.currentProgress;
      const parts = state.parts;

      if (parts.length > 0) {
        const guideAttr = state.guideLines?.geometry?.attributes?.position;
        for (let i = 0; i < parts.length; i++) {
          const p = parts[i];
          p.mesh.position.x = THREE.MathUtils.lerp(p.originalPos.x, p.explodedPos.x, t);
          p.mesh.position.y = THREE.MathUtils.lerp(p.originalPos.y, p.explodedPos.y, t);
          p.mesh.position.z = THREE.MathUtils.lerp(p.originalPos.z, p.explodedPos.z, t);

          if (guideAttr) {
            p.mesh.getWorldPosition(tempWorldPos);
            guideAttr.setXYZ(i * 2, p.worldOrigin.x, p.worldOrigin.y, p.worldOrigin.z);
            guideAttr.setXYZ(i * 2 + 1, tempWorldPos.x, tempWorldPos.y, tempWorldPos.z);
          }
        }
        if (guideAttr) {
          guideAttr.needsUpdate = true;
          state.guideLines.material.opacity = t * 0.42;
        }
      }

      // Raycasting interactivo cuando el usuario mueve el cursor sin arrastrar la órbita
      if (pointerInside && !isOrbitDragging && parts.length > 0) {
        raycaster.setFromCamera(pointerNDC, camera);
        const meshes = parts.map((p) => p.mesh);
        const hits = raycaster.intersectObjects(meshes, false);
        const hitMesh = hits.length > 0 ? hits[0].object : null;

        if (hitMesh !== state.hoveredMesh) {
          if (state.hoveredMesh) {
            setMeshHighlight(state.hoveredMesh, false);
          }
          state.hoveredMesh = hitMesh;

          if (hitMesh) {
            setMeshHighlight(hitMesh, true);
            hoverBox.setFromObject(hitMesh);
            hoverBoxHelper.visible = true;
            renderer.domElement.style.cursor = "pointer";
            setHoveredPart(hitMesh.userData.partInfo || null);
          } else {
            hoverBoxHelper.visible = false;
            renderer.domElement.style.cursor = "grab";
            setHoveredPart(null);
          }
        } else if (hitMesh) {
          hoverBox.setFromObject(hitMesh);
        }
      }

      controls.update();
      renderer.render(scene, camera);
    };

    animate();

    return () => {
      cancelAnimationFrame(animFrameId);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener("pointerdown", onPointerDown);
      renderer.domElement.removeEventListener("pointermove", onPointerMove);
      renderer.domElement.removeEventListener("pointerleave", onPointerLeave);
      controls.dispose();
      envRT.dispose();
      pmremGenerator.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === containerEl) {
        containerEl.removeChild(renderer.domElement);
      }
    };
  }, []);

  // Carga del archivo .glb y construcción de piezas (separadas o auto-divididas)
  useEffect(() => {
    const state = engineRef.current;
    if (!state.scene || !state.renderer) return;

    let cancelled = false;
    setLoading(true);
    setLoadPercent(0);
    setErrorMsg(null);
    setHoveredPart(null);

    // Limpiar modelo anterior si existía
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
    state.parts = [];
    state.hoveredMesh = null;
    if (state.hoverBoxHelper) state.hoverBoxHelper.visible = false;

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

          state.vehicleRoot = result.container;
          state.parts = result.parts;
          state.scene.add(result.container);

          // Construir líneas guía técnicas sutiles entre posición ensamblada y posición actual
          const linePositions = new Float32Array(result.parts.length * 6);
          const lineGeo = new THREE.BufferGeometry();
          lineGeo.setAttribute("position", new THREE.BufferAttribute(linePositions, 3));
          const lineMat = new THREE.LineBasicMaterial({
            color: 0x60a5fa,
            transparent: true,
            opacity: 0,
            depthWrite: false,
          });
          const guideLines = new THREE.LineSegments(lineGeo, lineMat);
          guideLines.frustumCulled = false;
          state.scene.add(guideLines);
          state.guideLines = guideLines;

          // Ajustar cámara automáticamente a las dimensiones reales del .glb
          const box = result.carBox;
          const size = new THREE.Vector3();
          const center = new THREE.Vector3();
          box.getSize(size);
          box.getCenter(center);

          const maxDim = Math.max(size.x, size.y, size.z);
          const target = new THREE.Vector3(center.x, center.y + size.y * 0.15, center.z * 0.25);
          const camPos = new THREE.Vector3(
            center.x - maxDim * 0.92,
            center.y + maxDim * 0.44,
            center.z + maxDim * 1.02
          );

          state.defaultCamPos.copy(camPos);
          state.defaultTarget.copy(target);
          state.camera.position.copy(camPos);
          state.controls.target.copy(target);
          state.controls.update();

          // Reiniciar estado de explosión suavemente
          state.currentProgress = 0;
          state.targetProgress = 0;
          setSliderValue(0);
          setIsExplodedTarget(false);

          const totalTriangles = result.parts.reduce((acc, p) => acc + p.triangles, 0);
          setModelStats({
            partsCount: result.parts.length,
            totalTriangles,
            mode: result.mode,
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
        setErrorMsg(`No se pudo cargar el modelo (${activeUrl}). Verifica la ruta en /public/models.`);
        setLoading(false);
        dracoLoader.dispose();
      }
    );

    return () => {
      cancelled = true;
    };
  }, [activeUrl]);

  // Sincronizar visibilidad de líneas guía
  useEffect(() => {
    const gl = engineRef.current.guideLines;
    if (gl) gl.visible = showGuides;
  }, [showGuides]);

  const handleToggleExplode = useCallback(() => {
    const nextExploded = !isExplodedTarget;
    const nextVal = nextExploded ? 100 : 0;
    setIsExplodedTarget(nextExploded);
    setSliderValue(nextVal);
    engineRef.current.targetProgress = nextExploded ? 1 : 0;
  }, [isExplodedTarget]);

  const handleSliderChange = useCallback((e) => {
    const val = Number(e.target.value);
    setSliderValue(val);
    setIsExplodedTarget(val >= 50);
    engineRef.current.targetProgress = val / 100;
  }, []);

  const handleResetCamera = useCallback(() => {
    const state = engineRef.current;
    if (!state.camera || !state.controls) return;
    state.camera.position.copy(state.defaultCamPos);
    state.controls.target.copy(state.defaultTarget);
    state.controls.update();
  }, []);

  const handleCustomFile = useCallback((e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const blobUrl = URL.createObjectURL(file);
    setActiveFileName(file.name);
    setActiveUrl(blobUrl);
  }, []);

  const modeLabel =
    modelStats.mode === "single-mesh-auto-split"
      ? "Auto-división JS (Malla Única → Islas + Zonas)"
      : modelStats.mode === "merged-materials-auto-split"
      ? "Auto-división JS (Materiales Fusionados → Islas + Zonas)"
      : "Mallas Separadas Nativas (model.traverse + Box3)";

  return (
    <div className="f1-viewer-shell">
      {/* Encabezado Superior Técnico */}
      <header className="f1-topbar">
        <div className="f1-brand">
          <span className="f1-accent-pill">F1 CAD TELEMETRY</span>
          <div>
            <h1 className="f1-title">{title}</h1>
            <p className="f1-subtitle">
              Archivo: <strong>{activeFileName}</strong> · {modelStats.partsCount} subconjuntos ·{" "}
              {modelStats.totalTriangles.toLocaleString()} triángulos · <span>{modeLabel}</span>
            </p>
          </div>
        </div>

        <div className="f1-top-actions">
          <button
            type="button"
            className={`f1-chip-btn ${showGuides ? "active" : ""}`}
            onClick={() => setShowGuides((v) => !v)}
          >
            {showGuides ? "Guías Técnicas: ON" : "Guías Técnicas: OFF"}
          </button>
          <button type="button" className="f1-chip-btn" onClick={handleResetCamera}>
            Restablecer Cámara
          </button>
          <button
            type="button"
            className="f1-chip-btn upload"
            onClick={() => fileInputRef.current?.click()}
          >
            Cargar otro .glb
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

      {/* Lienzo WebGL 3D */}
      <div ref={mountRef} className="f1-canvas-stage" />

      {/* Tooltip Flotante del Raycaster al pasar el cursor sobre cada pieza */}
      <div
        ref={tooltipRef}
        className={`f1-raycast-tooltip ${hoveredPart ? "visible" : ""}`}
      >
        {hoveredPart && (
          <>
            <span className="f1-tooltip-cat">{hoveredPart.category}</span>
            <strong className="f1-tooltip-name">{hoveredPart.name}</strong>
            <div className="f1-tooltip-meta">
              <span>
                Dim: {hoveredPart.dimensions.x.toFixed(2)} × {hoveredPart.dimensions.y.toFixed(2)} ×{" "}
                {hoveredPart.dimensions.z.toFixed(2)} m
              </span>
              <span>{hoveredPart.triangles.toLocaleString()} tris</span>
            </div>
          </>
        )}
      </div>

      {/* Overlay de Carga */}
      {loading && (
        <div className="f1-overlay-status">
          <div className="f1-loader-card">
            <div className="f1-spinner" />
            <p className="f1-loader-title">
              Cargando y segmentando geometría 3D ({loadPercent}%)…
            </p>
            <div className="f1-progress-track">
              <div className="f1-progress-fill" style={{ width: `${Math.max(loadPercent, 8)}%` }} />
            </div>
            <p className="f1-loader-sub">
              Analizando islas de triángulos, zonas espaciales (THREE.Box3) y texturas 4K
            </p>
          </div>
        </div>
      )}

      {/* Overlay de Error */}
      {errorMsg && (
        <div className="f1-overlay-status">
          <div className="f1-loader-card error">
            <p className="f1-loader-title">{errorMsg}</p>
            <button
              type="button"
              className="f1-primary-btn"
              onClick={() => fileInputRef.current?.click()}
            >
              Seleccionar archivo .glb local
            </button>
          </div>
        </div>
      )}

      {/* Panel Inferior de Controles: Botón Desmontar/Ensamblar + Slider 0% a 100% */}
      <footer className="f1-control-dock">
        <button
          type="button"
          className={`f1-primary-btn ${isExplodedTarget ? "assembled" : ""}`}
          onClick={handleToggleExplode}
          disabled={loading || !!errorMsg}
        >
          {isExplodedTarget ? "Ensamblar Vehículo" : "Desmontar Vehículo"}
        </button>

        <div className="f1-slider-group">
          <div className="f1-slider-labels">
            <span>Nivel de Despiece Longitudinal / Radial</span>
            <strong>{sliderValue}%</strong>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            step={1}
            value={sliderValue}
            onChange={handleSliderChange}
            disabled={loading || !!errorMsg}
            className="f1-range-slider"
            aria-label="Porcentaje de vista explosionada"
          />
          <div className="f1-slider-ticks">
            <span>0% Ensamblado</span>
            <span>50% Inspección Media</span>
            <span>100% Vista Explosionada</span>
          </div>
        </div>

        <div className="f1-inspector-readout">
          <span className="f1-readout-label">Pieza bajo el cursor</span>
          <span className="f1-readout-value">
            {hoveredPart ? hoveredPart.name : "Pasa el cursor sobre el monoplaza"}
          </span>
        </div>
      </footer>
    </div>
  );
}
