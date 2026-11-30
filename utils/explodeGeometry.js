import * as THREE from "three";

/**
 * Diccionario de metadatos legibles para las zonas anatómicas del monoplaza / vehículo.
 */
const ZONE_METADATA = {
  FW_Main: { label: "Alerón Delantero — Plano Principal y Flaps", category: "Aerodinámica Delantera", mult: [0.0, 0.10, 1.45], liftY: 0.16 },
  FW_Endplate_L: { label: "Endplate Delantero Izquierdo", category: "Aerodinámica Delantera", mult: [1.35, 0.15, 1.35], liftY: 0.20 },
  FW_Endplate_R: { label: "Endplate Delantero Derecho", category: "Aerodinámica Delantera", mult: [1.35, 0.15, 1.35], liftY: 0.20 },
  Nosecone: { label: "Cono Frontal (Nosecone)", category: "Aerodinámica Delantera", mult: [0.0, 0.20, 0.95], liftY: 0.28 },

  Susp_F_L: { label: "Suspensión Delantera Izquierda (Wishbones / Pushrod)", category: "Suspensión y Dirección", mult: [0.85, 0.15, 0.45], liftY: 0.28 },
  Susp_F_R: { label: "Suspensión Delantera Derecha (Wishbones / Pushrod)", category: "Suspensión y Dirección", mult: [0.85, 0.15, 0.45], liftY: 0.28 },
  Brake_F_L: { label: "Ducto, Disco Carbono-Cerámico y Pinza Del. Izq.", category: "Ruedas y Frenos", mult: [1.35, 0.0, 0.45], liftY: 0.30 },
  Brake_F_R: { label: "Ducto, Disco Carbono-Cerámico y Pinza Del. Der.", category: "Ruedas y Frenos", mult: [1.35, 0.0, 0.45], liftY: 0.30 },
  Rim_F_L: { label: "Llanta Forjada 18\" y Cubierta Aero Del. Izq.", category: "Ruedas y Frenos", mult: [1.65, 0.0, 0.45], liftY: 0.30 },
  Rim_F_R: { label: "Llanta Forjada 18\" y Cubierta Aero Del. Der.", category: "Ruedas y Frenos", mult: [1.65, 0.0, 0.45], liftY: 0.30 },
  Tire_F_L: { label: "Neumático Pirelli P Zero Delantero Izquierdo", category: "Ruedas y Frenos", mult: [3.10, 0.0, 0.45], liftY: 0.30 },
  Tire_F_R: { label: "Neumático Pirelli P Zero Delantero Derecho", category: "Ruedas y Frenos", mult: [3.10, 0.0, 0.45], liftY: 0.30 },

  Monocoque: { label: "Monocasco de Fibra de Carbono (Célula de Supervivencia)", category: "Chasis y Cabina", mult: [0.0, 0.25, 0.15], liftY: 0.34 },
  Steering_Wheel: { label: "Volante Multifunción F1 con Display LCD", category: "Chasis y Cabina", mult: [0.0, 1.35, 0.45], liftY: 0.78 },
  Cockpit_Seat_Pedals: { label: "Asiento de Carbono, Arnés de 6 Puntos y Pedales", category: "Chasis y Cabina", mult: [0.0, 1.45, 0.20], liftY: 0.82 },
  Headrest_Collar: { label: "Collarín Protector de Cabina (Headrest)", category: "Chasis y Cabina", mult: [0.0, 1.15, 0.18], liftY: 0.64 },
  Halo: { label: "Estructura Protectora de Titanio Halo", category: "Chasis y Cabina", mult: [0.0, 1.85, 0.18], liftY: 1.08 },
  Mirror_L: { label: "Espejo Retrovisor Aerodinámico Izquierdo", category: "Chasis y Cabina", mult: [1.55, 0.95, 0.22], liftY: 0.58 },
  Mirror_R: { label: "Espejo Retrovisor Aerodinámico Derecho", category: "Chasis y Cabina", mult: [1.55, 0.95, 0.22], liftY: 0.58 },

  Bargeboard_L: { label: "Bargeboards y Derivadores de Flujo Izquierdos", category: "Fondo y Pontones", mult: [1.45, 0.15, 0.15], liftY: 0.12 },
  Bargeboard_R: { label: "Bargeboards y Derivadores de Flujo Derechos", category: "Fondo y Pontones", mult: [1.45, 0.15, 0.15], liftY: 0.12 },
  Sidepod_L: { label: "Pontón Lateral y Matriz de Refrigeración Izq.", category: "Fondo y Pontones", mult: [2.25, 0.35, 0.12], liftY: 0.42 },
  Sidepod_R: { label: "Pontón Lateral y Matriz de Refrigeración Der.", category: "Fondo y Pontones", mult: [2.25, 0.35, 0.12], liftY: 0.42 },
  Floor_Venturi: { label: "Fondo Plano Aerodinámico y Túneles Venturi", category: "Fondo y Pontones", mult: [0.0, 0.35, 0.0], liftY: -0.18 },

  Airbox_TCam: { label: "Toma Dinámica Superior (Airbox) y Cámara T-Cam", category: "Cubierta y Tren Motriz", mult: [0.0, 1.85, 0.30], liftY: 1.16 },
  Engine_Cover_L: { label: "Cubierta de Motor y Aleta Dorsal Izquierda", category: "Cubierta y Tren Motriz", mult: [2.15, 1.55, 0.42], liftY: 0.98 },
  Engine_Cover_R: { label: "Cubierta de Motor y Aleta Dorsal Derecha", category: "Cubierta y Tren Motriz", mult: [2.15, 1.55, 0.42], liftY: 0.98 },

  Gearbox_Diffuser: { label: "Caja de Cambios, Difusor y Estructura Trasera", category: "Tren Trasero", mult: [0.0, 0.15, 0.78], liftY: 0.28 },
  Susp_R_L: { label: "Suspensión Trasera y Palier Izquierdo", category: "Tren Trasero", mult: [0.90, 0.18, 0.78], liftY: 0.30 },
  Susp_R_R: { label: "Suspensión Trasera y Palier Derecho", category: "Tren Trasero", mult: [0.90, 0.18, 0.78], liftY: 0.30 },
  Brake_R_L: { label: "Ducto, Disco Carbono-Cerámico y Pinza Tras. Izq.", category: "Ruedas y Frenos", mult: [1.45, 0.0, 0.78], liftY: 0.30 },
  Brake_R_R: { label: "Ducto, Disco Carbono-Cerámico y Pinza Tras. Der.", category: "Ruedas y Frenos", mult: [1.45, 0.0, 0.78], liftY: 0.30 },
  Rim_R_L: { label: "Llanta Forjada 18\" y Cubierta Aero Tras. Izq.", category: "Ruedas y Frenos", mult: [1.72, 0.0, 0.78], liftY: 0.30 },
  Rim_R_R: { label: "Llanta Forjada 18\" y Cubierta Aero Tras. Der.", category: "Ruedas y Frenos", mult: [1.72, 0.0, 0.78], liftY: 0.30 },
  Tire_R_L: { label: "Neumático Pirelli P Zero Trasero Izquierdo", category: "Ruedas y Frenos", mult: [3.20, 0.0, 0.78], liftY: 0.30 },
  Tire_R_R: { label: "Neumático Pirelli P Zero Trasero Derecho", category: "Ruedas y Frenos", mult: [3.20, 0.0, 0.78], liftY: 0.30 },

  RW_Main: { label: "Alerón Trasero — Plano Principal y Pilares", category: "Aerodinámica Trasera", mult: [0.0, 0.55, 1.38], liftY: 0.55 },
  RW_DRS: { label: "Mecanismo DRS y Flap Superior Móvil", category: "Aerodinámica Trasera", mult: [0.0, 0.95, 1.62], liftY: 0.85 },
  RW_Endplate_L: { label: "Endplate Trasero Izquierdo", category: "Aerodinámica Trasera", mult: [1.45, 0.58, 1.45], liftY: 0.58 },
  RW_Endplate_R: { label: "Endplate Trasero Derecho", category: "Aerodinámica Trasera", mult: [1.45, 0.58, 1.45], liftY: 0.58 },
};

const OVERLAY_MATERIAL_REGEX = /decal|number|sw_decal|lcd|clearled|kers|rear_light|badge|sticker/i;

/**
 * Mejora la nitidez 4K (anisotropía) y clonado seguro de materiales para evitar contaminación de resaltado en Raycaster.
 */
function preparePartMaterial(srcMat, maxAnisotropy = 8, forceDoubleSide = false) {
  const mat = srcMat ? srcMat.clone() : new THREE.MeshStandardMaterial({ color: 0x888888 });
  const texProps = ["map", "normalMap", "roughnessMap", "metalnessMap", "emissiveMap", "aoMap", "alphaMap"];
  for (const prop of texProps) {
    if (mat[prop]) {
      mat[prop].anisotropy = maxAnisotropy;
    }
  }
  if (forceDoubleSide) {
    mat.side = THREE.DoubleSide;
  }
  if (mat.emissive) {
    mat.userData.baseEmissive = mat.emissive.clone();
    mat.userData.baseEmissiveIntensity = mat.emissiveIntensity ?? 1;
  }
  mat.userData.baseProps = {
    transparent: !!mat.transparent,
    opacity: mat.opacity ?? 1,
    depthWrite: mat.depthWrite ?? true,
    wireframe: !!mat.wireframe,
  };
  return mat;
}

/**
 * Detecta automáticamente los ejes del vehículo (Longitudinal, Lateral, Vertical) y cuál extremo es el frente.
 */
function detectVehicleOrientation(carBox, sampleVertices) {
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  carBox.getSize(size);
  carBox.getCenter(center);

  const longAxis = size.z >= size.x ? "z" : "x";
  const latAxis = longAxis === "z" ? "x" : "z";
  const carLength = size[longAxis];
  const carWidth = size[latAxis];
  const carHeight = size.y;

  // El morro / alerón delantero de un auto de carreras es más bajo en el extremo frontal que el alerón trasero
  const posThreshold = carBox.max[longAxis] - carLength * 0.1;
  const negThreshold = carBox.min[longAxis] + carLength * 0.1;
  let maxPosY = -Infinity;
  let maxNegY = -Infinity;

  for (let i = 0; i < sampleVertices.length; i += 3) {
    const lx = longAxis === "z" ? sampleVertices[i + 2] : sampleVertices[i];
    const vy = sampleVertices[i + 1];
    if (lx >= posThreshold && vy > maxPosY) maxPosY = vy;
    if (lx <= negThreshold && vy > maxNegY) maxNegY = vy;
  }

  const frontSign = maxPosY <= maxNegY ? 1 : -1;

  return {
    center,
    size,
    longAxis,
    latAxis,
    carLength: Math.max(carLength, 0.001),
    carWidth: Math.max(carWidth, 0.001),
    carHeight: Math.max(carHeight, 0.001),
    frontSign,
    minY: carBox.min.y,
  };
}

/**
 * MODO 1: Cuando el .glb trae todas sus piezas realmente separadas como Meshes individuales.
 * Recorre el grafo con model.traverse, guarda originalPos y proyecta explodedPos desde el centro (THREE.Box3).
 */
export function prepareSeparatedMeshes(rootModel, maxAnisotropy = 8) {
  rootModel.updateMatrixWorld(true);
  const carBox = new THREE.Box3().setFromObject(rootModel);
  const carCenter = new THREE.Vector3();
  const carSize = new THREE.Vector3();
  carBox.getCenter(carCenter);
  carBox.getSize(carSize);

  // Elevar ligeramente el conjunto al desmontar para evitar que piezas bajas crucen el piso
  const baseLiftWorld = new THREE.Vector3(0, carSize.y * 0.35, 0);
  const parts = [];
  let index = 0;

  rootModel.traverse((child) => {
    if (!child.isMesh || !child.geometry) return;
    index += 1;

    child.material = Array.isArray(child.material)
      ? child.material.map((m) => preparePartMaterial(m, maxAnisotropy, true))
      : preparePartMaterial(child.material, maxAnisotropy, true);

    const partBox = new THREE.Box3().setFromObject(child);
    const partCenter = new THREE.Vector3();
    const partSize = new THREE.Vector3();
    partBox.getCenter(partCenter);
    partBox.getSize(partSize);

    // Proyección radial/axial hacia afuera desde el centro del auto (THREE.Box3)
    const dirWorld = partCenter.clone().sub(carCenter);
    dirWorld.x *= 1.35;
    dirWorld.y = Math.max(dirWorld.y * 1.45, -carSize.y * 0.22);
    dirWorld.z *= 1.15;
    dirWorld.add(baseLiftWorld);

    const originalPos = child.position.clone();
    let explodedPos = originalPos.clone().add(dirWorld);

    if (child.parent) {
      const worldTarget = partCenter.clone().add(dirWorld);
      const localOrigin = child.parent.worldToLocal(partCenter.clone());
      const localTarget = child.parent.worldToLocal(worldTarget);
      const localDelta = localTarget.sub(localOrigin);
      explodedPos = originalPos.clone().add(localDelta);
    }

    const triCount = child.geometry.index
      ? Math.floor(child.geometry.index.count / 3)
      : Math.floor(child.geometry.attributes.position.count / 3);

    const partData = {
      id: `part_${index}`,
      mesh: child,
      name: child.name && !/^Object_\d+$/i.test(child.name) ? child.name : `Componente #${index}`,
      category: "Malla Nativa (.glb)",
      originalPos,
      explodedPos,
      worldOrigin: partCenter.clone(),
      dimensions: partSize,
      triangles: triCount,
    };

    child.userData.partInfo = partData;
    parts.push(partData);
  });

  const sampleVerts = [];
  rootModel.traverse((c) => {
    if (c.isMesh && c.geometry?.attributes?.position) {
      const p = c.geometry.attributes.position;
      const step = Math.max(1, Math.floor(p.count / 200));
      const v = new THREE.Vector3();
      for (let i = 0; i < p.count; i += step) {
        v.fromBufferAttribute(p, i).applyMatrix4(c.matrixWorld);
        sampleVerts.push(v.x, v.y, v.z);
      }
    }
  });
  const orient = detectVehicleOrientation(carBox, sampleVerts);

  return {
    container: rootModel,
    parts,
    carBox,
    orient,
    mode: "separated-traverse",
  };
}

/**
 * Unión-Búsqueda (Disjoint Set Union) iterativa ultrarrápida sobre TypedArray para hallar islas conectadas de triángulos.
 */
function findConnectedTriangleIslands(posAttr, indexAttr) {
  const triCount = indexAttr
    ? Math.floor(indexAttr.count / 3)
    : Math.floor(posAttr.count / 3);

  const parent = new Int32Array(triCount);
  for (let i = 0; i < triCount; i++) parent[i] = i;

  function find(x) {
    let root = x;
    while (parent[root] !== root) root = parent[root];
    let curr = x;
    while (curr !== root) {
      const nxt = parent[curr];
      parent[curr] = root;
      curr = nxt;
    }
    return root;
  }

  // Empaquetado entero exacto de 51 bits (0.2mm de precisión, cero asignaciones de strings, cero colisiones)
  const vertToFirstTri = new Map();
  for (let t = 0; t < triCount; t++) {
    for (let k = 0; k < 3; k++) {
      const vi = indexAttr ? indexAttr.getX(t * 3 + k) : t * 3 + k;
      const qx = (Math.round(posAttr.getX(vi) * 5000) + 65536) & 131071;
      const qy = (Math.round(posAttr.getY(vi) * 5000) + 65536) & 131071;
      const qz = (Math.round(posAttr.getZ(vi) * 5000) + 65536) & 131071;
      const key = (qx * 131072 + qy) * 131072 + qz;
      const prevTri = vertToFirstTri.get(key);
      if (prevTri === undefined) {
        vertToFirstTri.set(key, t);
      } else {
        const ra = find(t);
        const rb = find(prevTri);
        if (ra !== rb) parent[ra] = rb;
      }
    }
  }

  const islandsMap = new Map();
  for (let t = 0; t < triCount; t++) {
    const r = find(t);
    let list = islandsMap.get(r);
    if (!list) {
      list = [];
      islandsMap.set(r, list);
    }
    list.push(t);
  }

  return Array.from(islandsMap.values());
}

/**
 * Clasifica una isla o triángulo en su zona anatómica exacta usando coordenadas normalizadas del auto (BoundingBox).
 */
function classifySpatialZone(matName, triCount, islandBounds, orient) {
  const { center, longAxis, latAxis, carLength, carWidth, carHeight, frontSign, minY } = orient;

  const cx = (islandBounds.minX + islandBounds.maxX) * 0.5;
  const cy = (islandBounds.minY + islandBounds.maxY) * 0.5;
  const cz = (islandBounds.minZ + islandBounds.maxZ) * 0.5;

  const sx = islandBounds.maxX - islandBounds.minX;
  const sy = islandBounds.maxY - islandBounds.minY;
  const sz = islandBounds.maxZ - islandBounds.minZ;

  const pLong = longAxis === "z" ? cz : cx;
  const pLat = latAxis === "x" ? cx : cz;
  const sLong = longAxis === "z" ? sz : sx;

  // Coordenadas normalizadas del vehículo:
  // u in [-1 (trasera), +1 (frente)], w in [-1, +1] lateral, v in [0 (piso), 1 (techo)]
  const u = ((pLong - center[longAxis]) * frontSign) / (carLength * 0.5);
  const w = (pLat - center[latAxis]) / (carWidth * 0.5);
  const aw = Math.abs(w);
  const v = (cy - minY) / carHeight;
  const vMax = (islandBounds.maxY - minY) / carHeight;
  const side = w >= 0 ? "L" : "R";

  const mLower = (matName || "").toLowerCase();

  // Descartar pantallas planas internas de oclusión (baffles de luz típicos de modelos Sketchfab)
  if (mLower.includes("generics2") && vMax > 0.08 && u < 0.14 && sy > carHeight * 0.16) {
    return null;
  }
  if (mLower.includes("carbon2") && u > -0.54 && u < -0.02 && v > 0.34 && aw < 0.38 && triCount < 450 && sy > carHeight * 0.18) {
    return null;
  }

  // 1. Neumáticos, discos y cubos por material o posición de rueda
  if (mLower.includes("sidewall") || mLower.includes("tire") || mLower.includes("tyre")) {
    return u >= 0 ? `Tire_F_${side}` : `Tire_R_${side}`;
  }
  if (mLower.includes("disc")) {
    return u >= 0 ? `Brake_F_${side}` : `Brake_R_${side}`;
  }
  if (mLower.includes("wheel_hub") || mLower.includes("rim")) {
    if (aw >= 0.78) return u >= 0 ? `Rim_F_${side}` : `Rim_R_${side}`;
    return u >= 0 ? `Brake_F_${side}` : `Brake_R_${side}`;
  }

  // Detección geométrica pura de ruedas/llantas (para mallas únicas fusionadas sin materiales separados)
  const isFrontAxleLong = u > 0.34 && u < 0.72;
  const isRearAxleLong = u > -0.82 && u < -0.45;
  if ((isFrontAxleLong || isRearAxleLong) && aw > 0.55 && v < 0.62) {
    const axle = isFrontAxleLong ? "F" : "R";
    if (aw > 0.86) return `Rim_${axle}_${side}`;
    if (aw > 0.68 && sy > carHeight * 0.38) return `Tire_${axle}_${side}`;
    if (aw > 0.78) return `Rim_${axle}_${side}`;
    return `Brake_${axle}_${side}`;
  }

  // 2. Volante, espejos, asiento/pedales y T-Cam
  if (mLower.includes("steering") || (u > 0.14 && u < 0.24 && aw < 0.18 && v > 0.42 && v < 0.62 && sLong < carLength * 0.06)) {
    return "Steering_Wheel";
  }
  if (mLower.includes("mirror") || mLower.includes("glass") || (u > 0.10 && u < 0.24 && aw > 0.48 && v > 0.56)) {
    return `Mirror_${side}`;
  }
  if (mLower.includes("color") || v > 0.87) {
    return "Airbox_TCam";
  }
  if (mLower.includes("cinture") || mLower.includes("chrome")) {
    if (u > -0.14) return "Cockpit_Seat_Pedals";
  }

  // 3. Alerón delantero y cono frontal (u > 0.58)
  if (u > 0.58) {
    if (aw > 0.55 && u > 0.64) return `FW_Endplate_${side}`;
    if (u > 0.70 && vMax < 0.29) return "FW_Main";
    if (aw <= 0.30 && vMax >= 0.22) return "Nosecone";
    if (u > 0.66) return "FW_Main";
  }

  // 4. Suspensión delantera
  if (u >= 0.34 && u <= 0.68 && aw > 0.15 && aw <= 0.56 && sLong < carLength * 0.18) {
    return `Susp_F_${side}`;
  }

  // 5. Bargeboards y Fondo Plano / Túneles Venturi
  if (u > -0.02 && u < 0.36 && aw > 0.68 && v < 0.42) {
    return `Bargeboard_${side}`;
  }
  if (vMax < 0.24 && u > -0.66 && u < 0.52) {
    return "Floor_Venturi";
  }

  // 6. Halo y Collarín de Cabina
  if (u > -0.12 && u < 0.32 && v > 0.64 && aw < 0.38) {
    return "Halo";
  }
  if (u > -0.12 && u < 0.26 && aw >= 0.10 && aw <= 0.30 && v >= 0.50 && v <= 0.66 && sLong < carLength * 0.20) {
    return "Headrest_Collar";
  }

  // 7. Alerón trasero y DRS (u < -0.66)
  if (u < -0.66 && vMax > 0.42) {
    if (aw >= 0.34) return `RW_Endplate_${side}`;
    if (v > 0.73) return "RW_DRS";
    return "RW_Main";
  }

  // 8. Suspensión trasera y Caja de cambios / Difusor
  if (u <= -0.42 && u >= -0.80 && aw >= 0.15 && aw <= 0.56 && v < 0.50 && sLong < carLength * 0.16) {
    return `Susp_R_${side}`;
  }
  if (u < -0.42 && v < 0.54 && aw < 0.48) {
    return "Gearbox_Diffuser";
  }

  // 9. Toma dinámica (Airbox) y Cubierta de motor
  if (u >= -0.22 && u <= -0.04 && v > 0.62 && aw < 0.28) {
    return "Airbox_TCam";
  }
  if (u < -0.10 && v >= 0.36 && aw < 0.40) {
    return `Engine_Cover_${side}`;
  }

  // 10. Pontones laterales (Sidepods)
  if (u >= -0.48 && u <= 0.24 && aw >= 0.22 && v >= 0.18) {
    return `Sidepod_${side}`;
  }

  return "Monocoque";
}

/**
 * MODO 2: División automática en JavaScript para mallas únicas fusionadas o agrupadas por material.
 * Divide primero por componentes conectados (islas de triángulos) y aplica partición espacial por BoundingBox
 * cuando una isla abarca múltiples zonas del auto (ej. malla única 100% soldada), manteniendo adheridas las calcomanías.
 */
export function splitAndPrepareFusedModel(rootModel, maxAnisotropy = 8) {
  rootModel.updateMatrixWorld(true);

  const sourceMeshes = [];
  rootModel.traverse((child) => {
    if (child.isMesh && child.geometry && child.geometry.attributes.position) {
      sourceMeshes.push(child);
    }
  });

  // Transformar cada geometría al espacio global una sola vez
  const worldEntries = [];
  const globalBox = new THREE.Box3();
  const sampleVertices = [];

  for (const mesh of sourceMeshes) {
    const geom = mesh.geometry.clone();
    geom.applyMatrix4(mesh.matrixWorld);
    if (!geom.attributes.normal) {
      geom.computeVertexNormals();
    }
    geom.computeBoundingBox();
    globalBox.union(geom.boundingBox);

    const pos = geom.attributes.position;
    const step = Math.max(1, Math.floor(pos.count / 400));
    for (let i = 0; i < pos.count; i += step) {
      sampleVertices.push(pos.getX(i), pos.getY(i), pos.getZ(i));
    }

    const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
    worldEntries.push({
      geom,
      mat,
      matName: mat?.name || mesh.name || "",
    });
  }

  const orient = detectVehicleOrientation(globalBox, sampleVertices);

  // Fase 1: Extraer islas conectadas y subdividir por BoundingBox si toda la malla venía soldada
  const structuralChunks = [];
  const overlayChunks = [];
  const zoneAnchorSamples = new Map(); // zoneKey -> Float32 coordenadas muestra para adherir decals

  for (let entryIdx = 0; entryIdx < worldEntries.length; entryIdx++) {
    const entry = worldEntries[entryIdx];
    const pos = entry.geom.attributes.position;
    const idx = entry.geom.index;
    const islands = findConnectedTriangleIslands(pos, idx);
    const isOverlayMat = OVERLAY_MATERIAL_REGEX.test(entry.matName);

    for (const triList of islands) {
      let minX = Infinity, minY = Infinity, minZ = Infinity;
      let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
      const samplePts = [];
      const sampleStride = Math.max(1, Math.floor(triList.length / 18));

      for (let tIdx = 0; tIdx < triList.length; tIdx++) {
        const t = triList[tIdx];
        for (let k = 0; k < 3; k++) {
          const vi = idx ? idx.getX(t * 3 + k) : t * 3 + k;
          const vx = pos.getX(vi);
          const vy = pos.getY(vi);
          const vz = pos.getZ(vi);
          if (vx < minX) minX = vx;
          if (vy < minY) minY = vy;
          if (vz < minZ) minZ = vz;
          if (vx > maxX) maxX = vx;
          if (vy > maxY) maxY = vy;
          if (vz > maxZ) maxZ = vz;
          if (k === 0 && tIdx % sampleStride === 0) {
            samplePts.push(vx, vy, vz);
          }
        }
      }

      const spanLong = orient.longAxis === "z" ? maxZ - minZ : maxX - minX;
      const spanLat = orient.latAxis === "x" ? maxX - minX : maxZ - minZ;

      // Si una sola isla conectada abarca más del 62% del largo o ancho con ruedas unidas (malla 100% fusionada),
      // dividimos triángulo por triángulo según zonas espaciales (BoundingBox).
      const isFusedMacroIsland = !isOverlayMat && spanLong > orient.carLength * 0.62 && spanLat > orient.carWidth * 0.55;

      if (isFusedMacroIsland) {
        const subZoneTris = new Map();
        for (let tIdx = 0; tIdx < triList.length; tIdx++) {
          const t = triList[tIdx];
          const i0 = idx ? idx.getX(t * 3) : t * 3;
          const i1 = idx ? idx.getX(t * 3 + 1) : t * 3 + 1;
          const i2 = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;
          const tBounds = {
            minX: Math.min(pos.getX(i0), pos.getX(i1), pos.getX(i2)),
            maxX: Math.max(pos.getX(i0), pos.getX(i1), pos.getX(i2)),
            minY: Math.min(pos.getY(i0), pos.getY(i1), pos.getY(i2)),
            maxY: Math.max(pos.getY(i0), pos.getY(i1), pos.getY(i2)),
            minZ: Math.min(pos.getZ(i0), pos.getZ(i1), pos.getZ(i2)),
            maxZ: Math.max(pos.getZ(i0), pos.getZ(i1), pos.getZ(i2)),
          };
          const zKey = classifySpatialZone(entry.matName, 1, tBounds, orient) || "Monocoque";
          let arr = subZoneTris.get(zKey);
          if (!arr) {
            arr = [];
            subZoneTris.set(zKey, arr);
          }
          arr.push(t);
        }
        for (const [zKey, subTris] of subZoneTris.entries()) {
          structuralChunks.push({ zKey, entryIdx, triList: subTris });
        }
        continue;
      }

      const bounds = { minX, minY, minZ, maxX, maxY, maxZ };
      const isTinyDetail = entry.matName.toLowerCase().includes("detail") && triList.length < 95;

      if (isOverlayMat || isTinyDetail) {
        overlayChunks.push({ entryIdx, matName: entry.matName, triList, bounds, samplePts });
      } else {
        const zKey = classifySpatialZone(entry.matName, triList.length, bounds, orient);
        if (!zKey) continue; // Baffle interno descartado
        structuralChunks.push({ zKey, entryIdx, triList });

        let anchors = zoneAnchorSamples.get(zKey);
        if (!anchors) {
          anchors = [];
          zoneAnchorSamples.set(zKey, anchors);
        }
        if (anchors.length < 600) {
          for (let s = 0; s < samplePts.length && anchors.length < 600; s += 3) {
            anchors.push(samplePts[s], samplePts[s + 1], samplePts[s + 2]);
          }
        }
      }
    }
  }

  // Fase 2: Vincular calcomanías y micro-detalles a la superficie estructural más cercana para evitar desprendimientos
  for (const ov of overlayChunks) {
    if (/sw_decal|lcd|clearled|kers/i.test(ov.matName)) {
      structuralChunks.push({ zKey: "Steering_Wheel", entryIdx: ov.entryIdx, triList: ov.triList });
      continue;
    }

    let bestZone = null;
    let bestScore = Infinity;

    for (const [zKey, anchors] of zoneAnchorSamples.entries()) {
      let sumDistSq = 0;
      let count = 0;
      for (let s = 0; s < ov.samplePts.length && count < 6; s += 3) {
        const sx = ov.samplePts[s];
        const sy = ov.samplePts[s + 1];
        const sz = ov.samplePts[s + 2];
        let minD = Infinity;
        for (let a = 0; a < anchors.length; a += 3) {
          const dx = sx - anchors[a];
          const dy = sy - anchors[a + 1];
          const dz = sz - anchors[a + 2];
          const d2 = dx * dx + dy * dy + dz * dz;
          if (d2 < minD) minD = d2;
        }
        sumDistSq += minD;
        count += 1;
      }
      const avgD = count > 0 ? sumDistSq / count : Infinity;
      if (avgD < bestScore) {
        bestScore = avgD;
        bestZone = zKey;
      }
    }

    if (!bestZone) {
      bestZone = classifySpatialZone(ov.matName, ov.triList.length, ov.bounds, orient) || "Monocoque";
    }
    structuralChunks.push({ zKey: bestZone, entryIdx: ov.entryIdx, triList: ov.triList });
  }

  // Fase 3: Construir un THREE.Mesh limpio y centrado por cada subconjunto mecánico
  const zoneBuckets = new Map(); // zKey -> Map<entryIdx, number[]>
  for (const item of structuralChunks) {
    let matMap = zoneBuckets.get(item.zKey);
    if (!matMap) {
      matMap = new Map();
      zoneBuckets.set(item.zKey, matMap);
    }
    let tris = matMap.get(item.entryIdx);
    if (!tris) {
      tris = [];
      matMap.set(item.entryIdx, tris);
    }
    for (let i = 0; i < item.triList.length; i++) {
      tris.push(item.triList[i]);
    }
  }

  const container = new THREE.Group();
  container.name = "ExplodedVehicleRoot";
  const parts = [];

  for (const [zKey, matMap] of zoneBuckets.entries()) {
    let totalVerts = 0;
    for (const tris of matMap.values()) {
      totalVerts += tris.length * 3;
    }
    if (totalVerts === 0) continue;

    const positions = new Float32Array(totalVerts * 3);
    const normals = new Float32Array(totalVerts * 3);
    const uvs = new Float32Array(totalVerts * 2);
    const materials = [];
    const mergedGeo = new THREE.BufferGeometry();

    let vCursor = 0;
    let minX = Infinity, minY = Infinity, minZ = Infinity;
    let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;

    for (const [entryIdx, tris] of matMap.entries()) {
      const entry = worldEntries[entryIdx];
      const posAttr = entry.geom.attributes.position;
      const normAttr = entry.geom.attributes.normal;
      const uvAttr = entry.geom.attributes.uv;
      const idxAttr = entry.geom.index;

      const groupStart = vCursor;
      for (let tIdx = 0; tIdx < tris.length; tIdx++) {
        const t = tris[tIdx];
        for (let k = 0; k < 3; k++) {
          const vi = idxAttr ? idxAttr.getX(t * 3 + k) : t * 3 + k;
          const px = posAttr.getX(vi);
          const py = posAttr.getY(vi);
          const pz = posAttr.getZ(vi);

          positions[vCursor * 3] = px;
          positions[vCursor * 3 + 1] = py;
          positions[vCursor * 3 + 2] = pz;

          if (px < minX) minX = px;
          if (py < minY) minY = py;
          if (pz < minZ) minZ = pz;
          if (px > maxX) maxX = px;
          if (py > maxY) maxY = py;
          if (pz > maxZ) maxZ = pz;

          if (normAttr) {
            normals[vCursor * 3] = normAttr.getX(vi);
            normals[vCursor * 3 + 1] = normAttr.getY(vi);
            normals[vCursor * 3 + 2] = normAttr.getZ(vi);
          }

          if (uvAttr) {
            uvs[vCursor * 2] = uvAttr.getX(vi);
            uvs[vCursor * 2 + 1] = uvAttr.getY(vi);
          }

          vCursor += 1;
        }
      }

      const groupCount = vCursor - groupStart;
      mergedGeo.addGroup(groupStart, groupCount, materials.length);
      materials.push(preparePartMaterial(entry.mat, maxAnisotropy, true));
    }

    // Centrar el pivote local de la pieza en el centro de su propio THREE.Box3
    const partCenter = new THREE.Vector3(
      (minX + maxX) * 0.5,
      (minY + maxY) * 0.5,
      (minZ + maxZ) * 0.5
    );
    const partSize = new THREE.Vector3(maxX - minX, maxY - minY, maxZ - minZ);

    for (let i = 0; i < vCursor; i++) {
      positions[i * 3] -= partCenter.x;
      positions[i * 3 + 1] -= partCenter.y;
      positions[i * 3 + 2] -= partCenter.z;
    }

    mergedGeo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    mergedGeo.setAttribute("normal", new THREE.BufferAttribute(normals, 3));
    mergedGeo.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
    mergedGeo.computeBoundingBox();
    mergedGeo.computeBoundingSphere();

    const meta = ZONE_METADATA[zKey] || {
      label: zKey,
      category: "Subconjunto Mecánico",
      mult: [1.2, 1.0, 1.0],
      liftY: 0.25,
    };

    const partMesh = new THREE.Mesh(
      mergedGeo,
      materials.length === 1 ? materials[0] : materials
    );
    partMesh.name = meta.label;
    partMesh.castShadow = true;
    partMesh.receiveShadow = true;
    partMesh.position.copy(partCenter);

    // Proyección hacia afuera desde el centro del auto (THREE.Box3) ponderada por capa mecánica
    const radialFromCar = partCenter.clone().sub(orient.center);
    const offset = new THREE.Vector3();

    if (orient.longAxis === "z") {
      offset.x = radialFromCar.x * meta.mult[0];
      offset.y = radialFromCar.y * meta.mult[1] + meta.liftY * orient.carHeight + orient.carHeight * 0.36;
      offset.z = radialFromCar.z * meta.mult[2];
    } else {
      offset.z = radialFromCar.z * meta.mult[0];
      offset.y = radialFromCar.y * meta.mult[1] + meta.liftY * orient.carHeight + orient.carHeight * 0.36;
      offset.x = radialFromCar.x * meta.mult[2];
    }

    // Evitar que el fondo plano atraviese la cota del suelo (minY + margen)
    const targetMinY = partCenter.y + offset.y - partSize.y * 0.5;
    if (targetMinY < orient.minY + 0.08) {
      offset.y += orient.minY + 0.08 - targetMinY;
    }

    const originalPos = partCenter.clone();
    const explodedPos = partCenter.clone().add(offset);

    const partData = {
      id: zKey,
      mesh: partMesh,
      name: meta.label,
      category: meta.category,
      originalPos,
      explodedPos,
      worldOrigin: partCenter.clone(),
      dimensions: partSize,
      triangles: Math.floor(vCursor / 3),
    };

    partMesh.userData.partInfo = partData;
    container.add(partMesh);
    parts.push(partData);
  }

  // Liberar geometrías temporales clonadas
  for (const entry of worldEntries) {
    entry.geom.dispose();
  }

  return {
    container,
    parts,
    carBox: globalBox,
    orient,
    mode: sourceMeshes.length === 1 ? "single-mesh-auto-split" : "merged-materials-auto-split",
  };
}

/**
 * Punto de entrada inteligente:
 * - Si viene en 1 sola malla fusionada (o mallas fusionadas globalmente por material), aplica la división automática JS.
 * - Si viene con mallas separadas por pieza individual, recorre con model.traverse y proyecta con THREE.Box3.
 */
export function buildExplodedVehicle(gltfScene, options = {}) {
  const { maxAnisotropy = 8, forceMode = "auto" } = options;

  gltfScene.updateMatrixWorld(true);
  const carBox = new THREE.Box3().setFromObject(gltfScene);
  const carSize = new THREE.Vector3();
  carBox.getSize(carSize);

  const meshes = [];
  gltfScene.traverse((c) => {
    if (c.isMesh && c.geometry) meshes.push(c);
  });

  if (forceMode === "traverse" && meshes.length > 1) {
    return prepareSeparatedMeshes(gltfScene, maxAnisotropy);
  }
  if (forceMode === "split") {
    return splitAndPrepareFusedModel(gltfScene, maxAnisotropy);
  }

  // Detección automática:
  // 1) Si solo hay 1 Mesh -> dividir automáticamente.
  // 2) Si hay múltiples Meshes, verificar si están agrupadas globalmente por material
  //    (ej. las 4 ruedas en una sola malla o toda la carrocería pintada en una sola malla).
  if (meshes.length <= 1) {
    return splitAndPrepareFusedModel(gltfScene, maxAnisotropy);
  }

  const maxHoriz = Math.max(carSize.x, carSize.z);
  const minHoriz = Math.min(carSize.x, carSize.z);
  let globalMergedMeshes = 0;

  for (const m of meshes) {
    const mb = new THREE.Box3().setFromObject(m);
    const ms = new THREE.Vector3();
    mb.getSize(ms);
    const mMaxH = Math.max(ms.x, ms.z);
    const mMinH = Math.min(ms.x, ms.z);
    if (mMaxH > maxHoriz * 0.65 && mMinH > minHoriz * 0.65) {
      globalMergedMeshes += 1;
    }
  }

  if (globalMergedMeshes >= 2) {
    return splitAndPrepareFusedModel(gltfScene, maxAnisotropy);
  }

  return prepareSeparatedMeshes(gltfScene, maxAnisotropy);
}
