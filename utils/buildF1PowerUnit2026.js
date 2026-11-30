import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

/**
 * Construye un material PBR preparado con metadatos baseProps/baseEmissive
 * 100% compatible con el motor de Rayos X, Wireframe, Selección y Hover de F1ExplodedViewer.
 */
function createPuMaterial(params) {
  const mat = new THREE.MeshStandardMaterial({
    side: THREE.DoubleSide,
    ...params,
  });
  mat.userData.baseEmissive = mat.emissive.clone();
  mat.userData.baseEmissiveIntensity = mat.emissiveIntensity ?? 1;
  mat.userData.baseProps = {
    transparent: !!mat.transparent,
    opacity: mat.opacity ?? 1,
    depthWrite: mat.depthWrite ?? true,
    wireframe: !!mat.wireframe,
  };
  return mat;
}

/**
 * Normaliza cualquier BufferGeometry primitiva a no-indexada con atributos exactos (position, normal, uv)
 * para que mergeGeometries funcione siempre sin conflictos de atributos.
 */
function normalizeGeo(geo) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  if (!g.attributes.normal) {
    g.computeVertexNormals();
  }
  const count = g.attributes.position.count;
  if (!g.attributes.uv) {
    g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  }
  for (const key of Object.keys(g.attributes)) {
    if (key !== "position" && key !== "normal" && key !== "uv") {
      g.deleteAttribute(key);
    }
  }
  return g;
}

/**
 * Acumulador ligero de geometrías por cubeta de material en coordenadas FIA (mm):
 *   +X_FIA = Hacia atrás (0 = cara frontal ICE / mamparo trasero célula supervivencia, +480 = cara trasera ICE)
 *   +Y_FIA = Derecha del piloto (-Y_FIA = Izquierda del piloto, 0 = plano central del auto)
 *   +Z_FIA = Hacia arriba (0 = plano de referencia del fondo, +90 = eje del cigüeñal Art. C5.4.5)
 */
class SectionBuilder {
  constructor() {
    this.buckets = new Map();
  }

  add(matKey, rawGeo, matrix = null) {
    const g = normalizeGeo(rawGeo);
    rawGeo.dispose();
    if (matrix) {
      g.applyMatrix4(matrix);
    }
    if (!this.buckets.has(matKey)) {
      this.buckets.set(matKey, []);
    }
    this.buckets.get(matKey).push(g);
  }

  addBox(matKey, sx, sy, sz, cx, cy, cz, rx = 0, ry = 0, rz = 0) {
    const geo = new THREE.BoxGeometry(sx, sy, sz);
    const m = new THREE.Matrix4();
    if (rx || ry || rz) {
      m.makeRotationFromEuler(new THREE.Euler(rx, ry, rz, "XYZ"));
    }
    m.setPosition(cx, cy, cz);
    this.add(matKey, geo, m);
  }

  /**
   * Cilindro orientado por defecto a lo largo de uno de los ejes FIA ("x", "y" o "z").
   */
  addAxisCyl(matKey, rTop, rBot, length, segs, axis, cx, cy, cz, openEnded = false) {
    const geo = new THREE.CylinderGeometry(rTop, rBot, length, segs, 1, openEnded);
    const m = new THREE.Matrix4();
    if (axis === "x") {
      m.makeRotationZ(-Math.PI / 2);
    } else if (axis === "z") {
      m.makeRotationX(Math.PI / 2);
    }
    m.setPosition(cx, cy, cz);
    this.add(matKey, geo, m);
  }

  /**
   * Cilindro orientado arbitrariamente desde el punto p1 hasta p2 en coordenadas FIA (mm).
   */
  addSegmentCyl(matKey, rTop, rBot, p1, p2, segs = 16) {
    const v1 = new THREE.Vector3(...p1);
    const v2 = new THREE.Vector3(...p2);
    const dir = v2.clone().sub(v1);
    const len = dir.length();
    if (len < 1e-3) return;
    const mid = v1.clone().add(v2).multiplyScalar(0.5);
    const quat = new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      dir.normalize()
    );
    const m = new THREE.Matrix4().compose(mid, quat, new THREE.Vector3(1, 1, 1));
    const geo = new THREE.CylinderGeometry(rTop, rBot, len, segs);
    this.add(matKey, geo, m);
  }

  /**
   * Tubo curvo suave mediante CatmullRomCurve3 en espacio FIA (mm).
   */
  addTube(matKey, pointsArray, radius, tubularSegs = 28, radialSegs = 14) {
    const pts = pointsArray.map((p) => new THREE.Vector3(p[0], p[1], p[2]));
    const curve = new THREE.CatmullRomCurve3(pts, false, "centripetal", 0.45);
    const geo = new THREE.TubeGeometry(curve, tubularSegs, radius, radialSegs, false);
    this.add(matKey, geo, null);
  }

  /**
   * Añade un subconjunto local posicionado en el plano de una bancada del V6 a 90°:
   * bankSign = -1 (Bancada Izquierda, -45° en Y) | +1 (Bancada Derecha, +45° en Y).
   * En el marco local de bancada:
   *   lx = longitudinal (+X_FIA)
   *   ly = transversal a la bancada (positivo hacia el exterior / outboard, negativo hacia el valle V)
   *   lz = eje del cilindro desde el cigüeñal [0, 90] hacia la culata (lz = 168 mm = plano de junta deck!)
   */
  addBankLocal(matKey, rawGeo, bankSign, lx, lyOutboard, lzDeckAxis, localRx = 0, localRy = 0, localRz = 0) {
    // Vector unitario del eje del cilindro desde (y=0, z=90): (0, bankSign * sin45, cos45)
    // Vector unitario outboard perpendicular en YZ: (0, bankSign * cos45, -sin45)
    const s = Math.SQRT1_2;
    const uAxis = new THREE.Vector3(1, 0, 0);
    const vAxis = new THREE.Vector3(0, bankSign * s, -s); // +ly = siempre hacia afuera (outboard)
    const wAxis = new THREE.Vector3(0, bankSign * s, s);  // +lz = hacia arriba por el eje del cilindro
    // Asegurar base ortonormal dextrógira (det = +1) para no invertir normales
    // uAxis x vAxis = (1,0,0) x (0, bankSign*s, -s) = (0, s, bankSign*s)
    // Para bankSign = +1: u x v = (0, s, s) = wAxis -> det = +1!
    // Para bankSign = -1: si usamos vAxisSigned = -vAxis internamente, det = +1!
    const basisV = bankSign > 0 ? vAxis : vAxis.clone().negate();
    const rotBasis = new THREE.Matrix4().makeBasis(uAxis, basisV, wAxis);

    const localEulerMat = new THREE.Matrix4();
    if (localRx || localRy || localRz) {
      localEulerMat.makeRotationFromEuler(
        new THREE.Euler(localRx, bankSign > 0 ? localRy : -localRy, bankSign > 0 ? localRz : -localRz, "XYZ")
      );
    }

    const localPos = new THREE.Vector3(
      lx,
      bankSign > 0 ? lyOutboard : -lyOutboard,
      lzDeckAxis
    );

    const localTransform = new THREE.Matrix4()
      .copy(rotBasis)
      .multiply(new THREE.Matrix4().makeTranslation(localPos.x, localPos.y, localPos.z))
      .multiply(localEulerMat);

    // Trasladar origen al eje del cigüeñal (X=0, Y=0, Z=90)
    const crankOrigin = new THREE.Matrix4().makeTranslation(0, 0, 90);
    const finalMat = crankOrigin.multiply(localTransform);
    this.add(matKey, rawGeo, finalMat);
  }
}

const MATERIAL_PALETTE = {
  alumBlock: { color: 0xbcc3cc, metalness: 0.84, roughness: 0.28 },
  alumHead: { color: 0xcbd2db, metalness: 0.87, roughness: 0.22 },
  darkAnodized: { color: 0x23262b, metalness: 0.76, roughness: 0.33 },
  honedSteel: { color: 0xe0e5ec, metalness: 0.94, roughness: 0.14 },
  forgedSteel: { color: 0x8f96a0, metalness: 0.89, roughness: 0.23 },
  titanium: { color: 0x9e9a91, metalness: 0.86, roughness: 0.26 },
  inconel: { color: 0xad8762, metalness: 0.88, roughness: 0.24 },
  inconelAM: { color: 0x7d6676, metalness: 0.82, roughness: 0.34 },
  carbon: { color: 0x1a1c20, metalness: 0.34, roughness: 0.35 },
  goldFoil: { color: 0xd6a338, metalness: 0.92, roughness: 0.20 },
  safetyOrange: { color: 0xe85d04, metalness: 0.20, roughness: 0.36 },
  hvCableOrange: { color: 0xf4681b, metalness: 0.12, roughness: 0.42 },
  alLiComp: { color: 0xd2d9e2, metalness: 0.89, roughness: 0.19 },
  copperBus: { color: 0xc27638, metalness: 0.90, roughness: 0.22 },
  fiaSensorGreen: { color: 0x357f46, metalness: 0.48, roughness: 0.32 },
  radiatorCore: { color: 0x969fa8, metalness: 0.80, roughness: 0.42 },
  siliconeHose: { color: 0x1f242b, metalness: 0.16, roughness: 0.58 },
};

/**
 * Construye la Unidad de Potencia FIA 2026 completa (Sección C — Artículo C5, Issue 21)
 * dividida en 18 subconjuntos CAD desplegables, seleccionables e integrados al monoplaza RB22.
 */
export function buildF1PowerUnit2026(orient, options = {}) {
  const {
    center,
    longAxis,
    latAxis,
    carLength,
    carWidth,
    carHeight,
    frontSign,
  } = orient;

  // Escala isotrópica exacta de milímetros FIA a unidades Three.js del monoplaza RB22
  const mm = Math.min(
    carLength / 5460,
    carWidth / 2000,
    carHeight / 980
  );

  // Base ortonormal dextrógira (det = +1) alineada con los ejes FIA Art. C2.1.1:
  // uX = +X_FIA (hacia atrás), uZ = +Z_FIA (arriba), uY = +Y_FIA (derecha del piloto = uZ x uX)
  const frontVec =
    longAxis === "z"
      ? new THREE.Vector3(0, 0, frontSign)
      : new THREE.Vector3(frontSign, 0, 0);
  const uX = frontVec.clone().negate().normalize();
  const uZ = new THREE.Vector3(0, 1, 0);
  const uY = new THREE.Vector3().crossVectors(uZ, uX).normalize();

  // Origen X_PU = 0 (cara frontal del ICE / mamparo trasero de célula de supervivencia)
  // ubicado en u = -0.13 para alojar RV-PU-ERS delante y RV-PU-ICE + RV-PU-TC bajo la cubierta motor
  const originWorld = new THREE.Vector3();
  originWorld[longAxis] = center[longAxis] - frontSign * (carLength * 0.065);
  originWorld[latAxis] = center[latAxis];
  originWorld.y = orient.minY + carHeight * 0.068;

  // Matriz afín de (x_mm, y_mm, z_mm) -> Espacio mundial Three.js
  const fiaToWorld = new THREE.Matrix4().makeBasis(
    uX.clone().multiplyScalar(mm),
    uY.clone().multiplyScalar(mm),
    uZ.clone().multiplyScalar(mm)
  );
  fiaToWorld.setPosition(originWorld);

  const fiaDeltaToWorld = (dxMm, dyMm, dzMm) =>
    new THREE.Vector3()
      .addScaledVector(uX, dxMm * mm)
      .addScaledVector(uY, dyMm * mm)
      .addScaledVector(uZ, dzMm * mm);

  // Coordenadas axiales de los 3 cilindros por bancada (paso = 101.0 mm exacto Art. C5.4.2)
  // Bancada derecha ligeramente adelantada respecto a la izquierda por ancho de biela en muñequilla compartida
  const cylXR = [130, 231, 332];
  const cylXL = [148, 249, 350];

  const sectionDefs = [];

  // =========================================================================================
  // 1. BLOQUE V6 90° MONOBLOQUE, BANCADA INFERIOR Y ESPÁRRAGOS ESTRUCTURALES M12 (Art. C5.4)
  // =========================================================================================
  {
    const sb = new SectionBuilder();

    // Bancada estructural inferior (bedplate) alrededor de Y=0, Z=90 mm (longitud exacta 480 mm)
    sb.addBox("alumBlock", 480, 224, 96, 240, 0, 72);
    sb.addBox("darkAnodized", 476, 246, 24, 240, 0, 20); // Cárter seco inferior plano mecanizado

    // Nervaduras laterales CNC de rigidez estructural (8 costillas por flanco)
    for (let i = 0; i < 8; i++) {
      const rx = 42 + i * 56;
      sb.addBox("alumBlock", 10, 244, 92, rx, 0, 82);
    }

    // Alojamiento semicircular del túnel del cigüeñal (Z = 90 mm)
    sb.addAxisCyl("alumBlock", 68, 68, 480, 24, "x", 240, 0, 90);

    // Dos bancadas de cilindros a ±45° (altura de deck = 168.0 mm exacta Art. C5.4.8)
    for (const bankSign of [-1, 1]) {
      const xs = bankSign < 0 ? cylXL : cylXR;
      // Cuerpo fundido/CNC de la bancada desde lz=46 hasta lz=168 mm
      sb.addBankLocal("alumBlock", new THREE.BoxGeometry(430, 128, 122), bankSign, 240, 0, 107);

      // Pestaña superior del plano de junta (deck face lz = 168 mm)
      sb.addBankLocal("alumHead", new THREE.BoxGeometry(444, 142, 10), bankSign, 240, 0, 163);

      // 3 camisas de cilindro bruñidas Ø80.0 mm (Art. C5.4.1) + chaflán superior expuesto
      for (const cx of xs) {
        sb.addBankLocal(
          "honedSteel",
          new THREE.CylinderGeometry(40, 40, 114, 28, 1, true),
          bankSign,
          cx,
          0,
          112,
          Math.PI / 2,
          0,
          0
        );
        sb.addBankLocal(
          "forgedSteel",
          new THREE.CylinderGeometry(44.5, 44.5, 8, 28),
          bankSign,
          cx,
          0,
          165,
          Math.PI / 2,
          0,
          0
        );
      }
    }

    // Placa frontal de distribución (X_PU = 0..18 mm) y brida estructural trasera (X_PU = 464..480 mm)
    sb.addBox("alumBlock", 18, 310, 240, 9, 0, 145);
    sb.addBox("alumBlock", 18, 290, 235, 471, 0, 145);

    // Orejetas estructurales y los 6 Espárragos Delanteros M12 exactos (Art. C5.4.17.a, X_PU = 0)
    const frontStuds = [
      [0, -270, 25], [0, 270, 25],
      [0, -360, 270], [0, 360, 270],
      [0, -190, 440], [0, 190, 440],
    ];
    for (const [sx, sy, sz] of frontStuds) {
      // Brazo estructural CNC desde el bloque hasta el punto reglamentario del espárrago
      const anchorY = Math.sign(sy) * Math.min(Math.abs(sy), 135);
      const anchorZ = Math.min(Math.max(sz, 55), 235);
      sb.addSegmentCyl("alumBlock", 16, 22, [26, anchorY, anchorZ], [10, sy, sz], 12);
      sb.addAxisCyl("alumHead", 18, 18, 22, 16, "x", 11, sy, sz);
      sb.addAxisCyl("titanium", 6, 6, 46, 12, "x", -12, sy, sz); // Espárrago Ti M12 (>100 kN)
      sb.addAxisCyl("copperBus", 10, 10, 10, 6, "x", -4, sy, sz); // Tuerca 12 puntas
    }

    // 6 Espárragos Traseros M12 a Caja de Cambios (Art. C5.4.17.b, X_PU = 480 mm)
    const rearStuds = [
      [480, -125, 25], [480, 125, 25],
      [480, -150, 140], [480, 150, 140],
      [480, -265, 360], [480, 265, 360],
    ];
    for (const [sx, sy, sz] of rearStuds) {
      const anchorY = Math.sign(sy) * Math.min(Math.abs(sy), 125);
      const anchorZ = Math.min(Math.max(sz, 50), 225);
      sb.addSegmentCyl("alumBlock", 15, 20, [456, anchorY, anchorZ], [470, sy, sz], 12);
      sb.addAxisCyl("alumHead", 17, 17, 20, 16, "x", 470, sy, sz);
      sb.addAxisCyl("titanium", 6, 6, 44, 12, "x", 492, sy, sz);
      sb.addAxisCyl("copperBus", 10, 10, 10, 6, "x", 484, sy, sz);
    }

    sectionDefs.push({
      id: "PU_Block_Crankcase",
      name: "Bloque V6 90° CNC, Bancada y 12 Espárragos FIA M12",
      category: "Motor C5 — Bloque y Tren Alternativo",
      puGroup: "PU_ICE_CORE",
      builder: sb,
      carOffsetMm: [0, 0, 340],
      benchOffsetMm: [0, 0, 45],
      fiaRegulation: {
        article: "Art. C5.1.2, C5.4.1–C5.4.8, C5.4.17, C15.6",
        classification: "LPUC (Fabricante PU)",
        refVolume: "RV-PU-ICE (X_PU: 0 a +480 mm)",
        materialSpec: "Aleación Al mecanizada/fundida (Mg prohibido C15.6.1)",
        keyLimit: "6 cil. V90° · Ø80.0 mm · Paso 101 mm · Deck ≥168 mm",
        notes:
          "Longitud estructural de 480 mm fijada entre los 6 espárragos M12 delanteros (X_PU=0) y los 6 espárragos M12 traseros a caja de cambios (X_PU=480).",
      },
    });
  }

  // =========================================================================================
  // 2. CIGÜEÑAL MONOBLOQUE ACERO (3 MUÑEQUILLAS / 4 APOYOS) Y VOLANTE (Art. C5.1.6, C5.4.5)
  // =========================================================================================
  {
    const sb = new SectionBuilder();
    // Eje central obligatorio Y = 0, Z = 90 mm (±0.5 mm)
    sb.addAxisCyl("honedSteel", 22.5, 22.5, 466, 22, "x", 238, 0, 90);

    // 4 apoyos principales de bancada >= Ø44.95 mm x 18.95 mm (Art. C5.4.6)
    const mainX = [82, 188, 292, 398];
    for (const mx of mainX) {
      sb.addAxisCyl("honedSteel", 25, 25, 22, 24, "x", mx, 0, 90);
    }

    // 3 muñequillas de biela compartidas (Art. C5.1.6, carrera = 53.05 mm -> radio = 26.5 mm, desfase 120°)
    const pinAngles = [0, (2 * Math.PI) / 3, (4 * Math.PI) / 3];
    const pinCentersX = [139, 240, 341];
    for (let i = 0; i < 3; i++) {
      const ang = pinAngles[i];
      const py = Math.cos(ang) * 26.5;
      const pz = 90 + Math.sin(ang) * 26.5;
      const px = pinCentersX[i];

      // Muñequilla >= Ø41.95 mm (Art. C5.4.7)
      sb.addAxisCyl("honedSteel", 21.5, 21.5, 38, 22, "x", px, py, pz);

      // Brazos y contrapesos perfilados con insertos de equilibrado
      for (const wx of [px - 25, px + 25]) {
        sb.addSegmentCyl("forgedSteel", 26, 22, [wx, py * 0.8, 90 + (pz - 90) * 0.8], [wx, -py * 1.15, 90 - (pz - 90) * 1.15], 14);
        sb.addAxisCyl("copperBus", 14, 14, 12, 14, "x", wx, -py * 1.05, 90 - (pz - 90) * 1.05);
      }
    }

    // Piñón recto delantero de toma de fuerza para MGU-K y bombas (X_PU = 36 mm < 100 mm Art. C5.18.3)
    sb.addAxisCyl("forgedSteel", 42, 42, 18, 28, "x", 36, 0, 90);
    sb.addAxisCyl("darkAnodized", 30, 30, 22, 20, "x", 36, 0, 90);

    // Volante de inercia aligerado + cesta de embrague multidisco carbono en X_PU = 456 mm
    sb.addAxisCyl("forgedSteel", 68, 68, 12, 32, "x", 448, 0, 90);
    sb.addAxisCyl("carbon", 56, 56, 28, 28, "x", 466, 0, 90);
    sb.addAxisCyl("titanium", 20, 20, 36, 18, "x", 478, 0, 90); // Eje primario estriado salida

    sectionDefs.push({
      id: "PU_Crankshaft_Flywheel",
      name: "Cigüeñal Monobloque Acero (3 Muñequillas) y Embrague Carbono",
      category: "Motor C5 — Bloque y Tren Alternativo",
      puGroup: "PU_ICE_CORE",
      builder: sb,
      carOffsetMm: [0, 0, 145],
      benchOffsetMm: [0, 0, -215],
      fiaRegulation: {
        article: "Art. C5.1.6, C5.4.5–C5.4.7, C5.5.4, C15.7.4",
        classification: "LPUC (Fabricante PU)",
        refVolume: "RV-PU-ICE (Eje fijo Y=0, Z=90±0.5 mm)",
        materialSpec: "Acero monobloque forjado (masa ≥ 5.800 g)",
        keyLimit: "3 muñequillas Ø≥41.95 mm · 4 apoyos Ø≥44.95 mm · Giro horario",
        notes:
          "Eje de giro bloqueado por reglamento en Y=0, Z=90 mm con carrera de 53.05 mm (1.600 cc) y toma mecánica delantera para el MGU-K.",
      },
    });
  }

  // =========================================================================================
  // 3 & 4. PISTONES DE ACERO FORJADO (Ø80 MM, 3 SEGMENTOS) Y BIELAS TI 120 MM (BANCADAS L & R)
  // =========================================================================================
  for (const bank of [
    {
      sign: -1,
      code: "L",
      label: "Izquierda",
      xs: cylXL,
      carOff: [0, -210, 520],
      benchOff: [0, -215, 225],
    },
    {
      sign: 1,
      code: "R",
      label: "Derecha",
      xs: cylXR,
      carOff: [0, 210, 520],
      benchOff: [0, 215, 225],
    },
  ]) {
    const sb = new SectionBuilder();
    const strokesLz = [148, 118, 134]; // Alturas escalonadas realistas según giro de 120°

    for (let i = 0; i < 3; i++) {
      const cx = bank.xs[i];
      const pistonLz = strokesLz[i];

      // Corona y falda corta de pistón de aleación base hierro Ø79.8 mm (Art. C15.7.1)
      sb.addBankLocal(
        "forgedSteel",
        new THREE.CylinderGeometry(39.6, 39.6, 28, 28),
        bank.sign,
        cx,
        0,
        pistonLz,
        Math.PI / 2,
        0,
        0
      );
      // Domo de alta compresión (16.0:1 máx Art. C5.4.3)
      sb.addBankLocal(
        "honedSteel",
        new THREE.CylinderGeometry(31, 39.2, 7, 24),
        bank.sign,
        cx,
        0,
        pistonLz + 16.5,
        Math.PI / 2,
        0,
        0
      );
      // 3 segmentos obligatorios: 2 de fuego/compresión + 1 rascador de aceite (Art. C5.4.11)
      for (const rOff of [9, 4.5, 0]) {
        sb.addBankLocal(
          "copperBus",
          new THREE.CylinderGeometry(40.1, 40.1, 1.4, 28),
          bank.sign,
          cx,
          0,
          pistonLz + rOff,
          Math.PI / 2,
          0,
          0
        );
      }
      // Bulón (gudgeon pin) Ø18.5 mm DLC (Ø18.0–19.0 mm Art. C5.4.10)
      sb.addBankLocal(
        "darkAnodized",
        new THREE.CylinderGeometry(9.25, 9.25, 56, 16),
        bank.sign,
        cx,
        0,
        pistonLz - 6,
        0,
        0,
        Math.PI / 2
      );
      // Biela monobloque de Titanio de sección en "I" longitud 120.0 mm (Art. C5.4.9, C15.7.3)
      sb.addBankLocal(
        "titanium",
        new THREE.BoxGeometry(13, 18, 112),
        bank.sign,
        cx,
        0,
        pistonLz - 64
      );
      // Sombrerete cabeza de biela (big-end)
      sb.addBankLocal(
        "titanium",
        new THREE.CylinderGeometry(27, 27, 17, 20),
        bank.sign,
        cx,
        0,
        pistonLz - 120,
        0,
        0,
        Math.PI / 2
      );
    }

    sectionDefs.push({
      id: `PU_Pistons_Rods_${bank.code}`,
      name: `Pistones de Acero Ø80 mm (×3) y Bielas Ti 120 mm — Bancada ${bank.label}`,
      category: "Motor C5 — Bloque y Tren Alternativo",
      puGroup: "PU_ICE_CORE",
      builder: sb,
      carOffsetMm: bank.carOff,
      benchOffsetMm: bank.benchOff,
      fiaRegulation: {
        article: "Art. C5.4.3, C5.4.9–C5.4.12, C5.5.4, C15.7.1–C15.7.3",
        classification: "LPUC (Fabricante PU)",
        refVolume: "RV-PU-ICE",
        materialSpec: "Pistones: Acero X38CrMoV5-3 / 42CrMo4 · Bielas: Ti-6Al-4V",
        keyLimit: "RC ≤ 16.0:1 · Biela 120.0±0.5 mm (≥320 g) · Pistón ≥350 g",
        notes:
          "3 aros obligatorios por pistón (2 compresión + 1 aceite), bulón Ø18–19 mm y relación de compresión máxima 16.0:1 medida en frío y a 130 °C.",
      },
    });
  }

  // =========================================================================================
  // 5 & 6. CULATAS MONOBLOQUE AL Y 12 VÁLVULAS TiAl POR BANCADA (ADM. INBOARD / ESC. OUTBOARD)
  // =========================================================================================
  for (const bank of [
    {
      sign: -1,
      code: "L",
      label: "Izquierda",
      xs: cylXL,
      carOff: [0, -310, 640],
      benchOff: [0, -310, 320],
    },
    {
      sign: 1,
      code: "R",
      label: "Derecha",
      xs: cylXR,
      carOff: [0, 310, 640],
      benchOff: [0, 310, 320],
    },
  ]) {
    const sb = new SectionBuilder();

    // Bloque principal de culata asentado sobre lz = 168..236 mm
    sb.addBankLocal("alumHead", new THREE.BoxGeometry(436, 146, 66), bank.sign, 240, 0, 201);

    // Lumbreras de admisión INBOARD (hacia el valle central V, ly < 0) y escape OUTBOARD (ly > 0, Art. C5.4.15!)
    for (const cx of bank.xs) {
      // Conducto admisión inboard
      sb.addBankLocal(
        "alumBlock",
        new THREE.CylinderGeometry(23, 21, 38, 18),
        bank.sign,
        cx,
        -64,
        214,
        0.55,
        0,
        0
      );
      // 2 bridas de salida de escape OUTBOARD (Art. C5.4.15: gases salen por el exterior de la V!)
      for (const dx of [-18, 18]) {
        sb.addBankLocal(
          "alumHead",
          new THREE.CylinderGeometry(18, 18, 24, 16),
          bank.sign,
          cx + dx,
          74,
          198,
          0,
          0,
          0
        );
      }

      // 2 válvulas de admisión TiAl INBOARD Ø33.5 mm (Ø32.5–34.5 mm Art. C5.4.14, vástago Ø5 mm)
      for (const dx of [-18.5, 18.5]) {
        sb.addBankLocal(
          "titanium",
          new THREE.CylinderGeometry(16.75, 4.5, 5.5, 18),
          bank.sign,
          cx + dx,
          -17,
          170,
          Math.PI / 2,
          0,
          0
        );
        sb.addBankLocal(
          "honedSteel",
          new THREE.CylinderGeometry(2.6, 2.6, 56, 10),
          bank.sign,
          cx + dx,
          -19,
          198,
          Math.PI / 2,
          0,
          0
        );
      }

      // 2 válvulas de escape huecas con sodio OUTBOARD Ø28.0 mm (Ø27.0–29.0 mm Art. C5.4.14)
      for (const dx of [-16.5, 16.5]) {
        sb.addBankLocal(
          "inconel",
          new THREE.CylinderGeometry(14.0, 4.2, 5.5, 18),
          bank.sign,
          cx + dx,
          17,
          170,
          Math.PI / 2,
          0,
          0
        );
        sb.addBankLocal(
          "honedSteel",
          new THREE.CylinderGeometry(2.6, 2.6, 56, 10),
          bank.sign,
          cx + dx,
          19,
          198,
          Math.PI / 2,
          0,
          0
        );
      }

      // Bujía central coaxial + sensor piezoeléctrico de detonación SSPUC (Art. C5.13.11)
      sb.addBankLocal(
        "honedSteel",
        new THREE.CylinderGeometry(6, 6, 48, 12),
        bank.sign,
        cx,
        0,
        204,
        Math.PI / 2,
        0,
        0
      );
      sb.addBankLocal(
        "fiaSensorGreen",
        new THREE.CylinderGeometry(7, 7, 14, 12),
        bank.sign,
        cx + 34,
        -48,
        192
      );
    }

    sectionDefs.push({
      id: `PU_CylHead_Valves_${bank.code}`,
      name: `Culata Monobloque Al y 12 Válvulas TiAl — Bancada ${bank.label}`,
      category: "Motor C5 — Culatas y Distribución",
      puGroup: "PU_ICE_CORE",
      builder: sb,
      carOffsetMm: bank.carOff,
      benchOffsetMm: bank.benchOff,
      fiaRegulation: {
        article: "Art. C5.1.5, C5.4.13–C5.4.15, C5.13.11, C15.7.6",
        classification: "LPUC + Sensores Knock SSPUC",
        refVolume: "RV-PU-ICE",
        materialSpec: "Culata Aleación Al · Válvulas TiAl / Ni con sodio interno",
        keyLimit: "Admisión Ø32.5–34.5 mm (Inboard) · Escape Ø27–29 mm (Outboard)",
        notes:
          "Por Art. C5.4.15 las válvulas de admisión se sitúan al interior de la V y los gases de escape salen obligatoriamente hacia el exterior de cada bancada.",
      },
    });
  }

  // =========================================================================================
  // 7. ÁRBOLES DE LEVAS DOHC (×4), TAPAS MECANIZADAS Y SISTEMA NEUMÁTICO DE VÁLVULAS
  // =========================================================================================
  {
    const sb = new SectionBuilder();

    for (const bankSign of [-1, 1]) {
      const xs = bankSign < 0 ? cylXL : cylXR;
      // 2 árboles de levas de acero monobloque por bancada (sin VVT ni VVL, Art. C5.7.2)
      for (const camLy of [-26, 26]) {
        sb.addBankLocal(
          "honedSteel",
          new THREE.CylinderGeometry(10.5, 10.5, 428, 18),
          bankSign,
          240,
          camLy,
          244,
          0,
          0,
          Math.PI / 2
        );
        // Engranaje delantero de distribución
        sb.addBankLocal(
          "forgedSteel",
          new THREE.CylinderGeometry(25, 25, 12, 22),
          bankSign,
          24,
          camLy,
          244,
          0,
          0,
          Math.PI / 2
        );
        // Levas mecanizadas por cilindro
        for (const cx of xs) {
          for (const dx of [-17.5, 17.5]) {
            sb.addBankLocal(
              "forgedSteel",
              new THREE.BoxGeometry(11, 28, 34),
              bankSign,
              cx + dx,
              camLy,
              246
            );
          }
        }
      }

      // Tapa de culata CNC anodizada oscura (libre de magnesio Art. C15.6.1.a) con nervaduras superiores
      sb.addBankLocal("darkAnodized", new THREE.BoxGeometry(438, 140, 32), bankSign, 240, 0, 264);
      for (let r = 0; r < 6; r++) {
        sb.addBankLocal(
          "alumHead",
          new THREE.BoxGeometry(8, 144, 36),
          bankSign,
          72 + r * 66,
          0,
          266
        );
      }
    }

    // Botella de nitrógeno a alta presión para muelles neumáticos de válvulas (Art. C5.1.5)
    sb.addAxisCyl("carbon", 28, 28, 155, 22, "x", 160, 148, 92);
    sb.addAxisCyl("goldFoil", 28.5, 28.5, 46, 22, "x", 160, 148, 92);
    sb.addAxisCyl("titanium", 14, 14, 28, 16, "x", 72, 148, 92); // Regulador neumático

    sectionDefs.push({
      id: "PU_CamCovers_AirValves",
      name: "Árboles de Levas DOHC (×4), Tapas CNC y Botella Neumática N₂",
      category: "Motor C5 — Culatas y Distribución",
      puGroup: "PU_ICE_CORE",
      builder: sb,
      carOffsetMm: [0, 0, 770],
      benchOffsetMm: [0, 0, 445],
      fiaRegulation: {
        article: "Art. C5.1.5, C5.7.2, C15.6.1, C15.7.5",
        classification: "LPUC (Precintado FIA)",
        refVolume: "RV-PU-ICE",
        materialSpec: "Levas: Acero monobloque · Tapas: Al CNC anodizado (0% Mg)",
        keyLimit: "24 válvulas · Distribución variable VVT / VVL PROHIBIDA",
        notes:
          "Accionamiento axial por levas con retorno neumático de nitrógeno presurizado; prohibido cualquier sistema de alzada o fase variable de válvulas.",
      },
    });
  }

  // =========================================================================================
  // 8. PLÉNUM PRESURIZADO DE FIBRA DE CARBONO, 6 TROMPETAS FIJAS Y VÁLVULAS POP-OFF
  // =========================================================================================
  {
    const sb = new SectionBuilder();

    // Cámara plénum esculpida en CFRP alojada en el valle de 90° (X_PU = 35..445 mm, Z = 275..430 mm)
    sb.addAxisCyl("carbon", 92, 104, 395, 28, "x", 242, 0, 352);
    sb.addBox("carbon", 385, 168, 72, 242, 0, 320);

    // Esfera/cono frontal y trasero aerodinámicos del plénum
    sb.addAxisCyl("carbon", 52, 92, 56, 24, "x", 22, 0, 355);
    sb.addAxisCyl("carbon", 98, 48, 52, 24, "x", 462, 0, 355);

    // Toma superior hacia el conducto del Airbox / Roll-hoop + brida metálica rápida
    sb.addSegmentCyl("carbon", 50, 64, [75, 0, 495], [125, 0, 395], 24);
    sb.addAxisCyl("alumHead", 54, 54, 12, 24, "z", 75, 0, 492);

    // Costillas estructurales anti-expansión (4.8 barA de presión absoluta de turbo!)
    for (let i = 0; i < 6; i++) {
      const rx = 95 + i * 58;
      sb.addAxisCyl("darkAnodized", 107, 107, 8, 28, "x", rx, 0, 352);
    }

    // 6 trompetas de admisión de longitud fija (geometría variable prohibida Art. C5.7.3) + mariposas rotativas
    for (let i = 0; i < 3; i++) {
      sb.addSegmentCyl("titanium", 24, 21, [cylXL[i], -42, 295], [cylXL[i], -68, 244], 18);
      sb.addSegmentCyl("titanium", 24, 21, [cylXR[i], 42, 295], [cylXR[i], 68, 244], 18);
      sb.addAxisCyl("goldFoil", 27, 24, 10, 18, "z", cylXL[i], -42, 298);
      sb.addAxisCyl("goldFoil", 27, 24, 10, 18, "z", cylXR[i], 42, 298);
    }

    // Máximo 2 válvulas Pop-Off de sobrepresión reglamentarias (Art. C5.1.12)
    for (const py of [-58, 58]) {
      sb.addAxisCyl("alumHead", 18, 18, 44, 16, "z", 412, py, 424);
      sb.addAxisCyl("fiaSensorGreen", 14, 14, 12, 16, "z", 412, py, 448);
    }

    sectionDefs.push({
      id: "PU_Plenum_Trumpets",
      name: "Plénum Presurizado CFRP (4.8 barA), 6 Trompetas Fijas y 2 Pop-Off",
      category: "Motor C5 — Admisión y Combustible AS",
      puGroup: "PU_FUEL_COOL",
      builder: sb,
      carOffsetMm: [0, 0, 960],
      benchOffsetMm: [0, 0, 620],
      fiaRegulation: {
        article: "Art. C5.1.11–C5.1.12, C5.3.2, C5.7.3, C5.13.8",
        classification: "LPUC + Sensores P/T FIA",
        refVolume: "RV-PU-ICE (Valle V90°)",
        materialSpec: "Pre-preg Fibra de Carbono Autoclave + Trompetas Ti",
        keyLimit: "Boost ≤ 4.8 barA · Máx. 2 Pop-Off · Trompetas fijas",
        notes:
          "Cámara de admisión presurizada en el centro de la V; trompetas de longitud variable prohibidas y temperatura de carga > ambiente + 10 °C.",
      },
    });
  }

  // =========================================================================================
  // 9. BOMBA 350 BARG (SSPUC), RIELES INOX, 6 INYECTORES DIRECTOS (70°) Y 6 BOBINAS (DSPUC)
  // =========================================================================================
  {
    const sb = new SectionBuilder();

    // Bomba única de alta presión accionada mecánicamente por árbol de levas (SSPUC, Art. C5.9.7)
    sb.addAxisCyl("honedSteel", 28, 28, 72, 20, "x", 48, -64, 258);
    sb.addAxisCyl("copperBus", 18, 18, 34, 16, "z", 48, -64, 298);

    // Caudalímetro ultrasónico oficial FIA (Fuel Flow Meter, Z < 400 mm)
    sb.addBox("darkAnodized", 74, 46, 46, -42, 0, 295);
    sb.addBox("fiaSensorGreen", 52, 50, 16, -42, 0, 314);

    // Rieles gemelos de acero inoxidable para gasolina 100% sostenible AS a 350 barG (Art. C5.9.1)
    for (const ry of [-56, 56]) {
      sb.addAxisCyl("honedSteel", 9.5, 9.5, 320, 16, "x", 240, ry, 252);
    }
    // Línea trenzada transversal de unión bomba -> rieles
    sb.addTube(
      "honedSteel",
      [
        [-5, 0, 295],
        [48, -64, 278],
        [82, -56, 252],
        [82, 56, 252],
      ],
      5.5,
      20,
      10
    );

    // 1 Inyector directo SSPUC por cilindro inclinado a 70° (Art. C5.4.15.d) + 1 Bobina DSPUC (<=120 mJ, Art. C5.10)
    for (let i = 0; i < 3; i++) {
      // Bancada Izquierda
      sb.addSegmentCyl("titanium", 7.5, 5.5, [cylXL[i], -56, 252], [cylXL[i], -88, 214], 12);
      sb.addBankLocal("darkAnodized", new THREE.CylinderGeometry(11, 9, 64, 14), -1, cylXL[i], 0, 248, Math.PI / 2, 0, 0);
      sb.addBankLocal("copperBus", new THREE.BoxGeometry(26, 24, 16), -1, cylXL[i], 0, 282);

      // Bancada Derecha
      sb.addSegmentCyl("titanium", 7.5, 5.5, [cylXR[i], 56, 252], [cylXR[i], 88, 214], 12);
      sb.addBankLocal("darkAnodized", new THREE.CylinderGeometry(11, 9, 64, 14), 1, cylXR[i], 0, 248, Math.PI / 2, 0, 0);
      sb.addBankLocal("copperBus", new THREE.BoxGeometry(26, 24, 16), 1, cylXR[i], 0, 282);
    }

    sectionDefs.push({
      id: "PU_Fuel_HP_Rails",
      name: "Bomba 350 barG (SSPUC), Rieles AS, 6 Inyectores 70° y 6 Bobinas",
      category: "Motor C5 — Admisión y Combustible AS",
      puGroup: "PU_FUEL_COOL",
      builder: sb,
      carOffsetMm: [-90, 0, 845],
      benchOffsetMm: [-110, 0, 515],
      fiaRegulation: {
        article: "Art. C5.2.3–C5.2.5, C5.4.15.d, C5.9, C5.10, C16",
        classification: "Inyectores/Bomba SSPUC · Bobinas DSPUC",
        refVolume: "RV-PU-ICE",
        materialSpec: "Inox 350 barG · Gasolina 100% Sostenible Avanzada (AS)",
        keyLimit: "Flujo Energía ≤ 3.000 MJ/h (≤550 MJ/h/cil) · 350 barG máx",
        notes:
          "En 2026 el límite pasa de caudal másico a flujo energético (3.000 MJ/h con gasolina sostenible AS), un único inyector SSPUC a 70°±5° y bobina ≤120 mJ por cilindro.",
      },
    });
  }

  // =========================================================================================
  // 10. TURBOCOMPRESOR COAXIAL MONOFÁSICO EN Y=0 (SIN MGU-H — Art. C5.3, Dibujo 4)
  // =========================================================================================
  {
    const sb = new SectionBuilder();
    const tcZ = 248;
    // Compresor en X_PU = 528 mm, Turbina en X_PU = 678 mm (separación E = 150 mm <= 175 mm máx Art. C5.3!)

    // Voluta del compresor en aleación Aluminio-Litio (<=2.5% Li, Art. C15.8.3)
    const compTorus = new THREE.TorusGeometry(62, 26, 18, 32);
    const mComp = new THREE.Matrix4().makeRotationY(Math.PI / 2);
    mComp.setPosition(528, 0, tcZ);
    sb.add("alLiComp", compTorus, mComp);
    sb.addAxisCyl("alLiComp", 46, 56, 42, 26, "x", 502, 0, tcZ); // Boca admisión con guía variable permitida C5.7.4

    // Rueda compresora monofásica Ø105 mm (regla A = 100–110 mm, ancho B = 30–35 mm) + 11 álabes radiales
    sb.addAxisCyl("titanium", 18, 52.5, 32.5, 28, "x", 528, 0, tcZ);
    for (let b = 0; b < 11; b++) {
      const a = (b / 11) * Math.PI * 2;
      const blade = new THREE.BoxGeometry(28, 3.2, 46);
      const mb = new THREE.Matrix4().makeRotationX(a);
      mb.setPosition(526, Math.sin(a) * 24, tcZ + Math.cos(a) * 24);
      sb.add("honedSteel", blade, mb);
    }

    // Cuerpo central de cojinetes refrigerado + escudo térmico oro (SIN MGU-H en el eje, Art. C5.2.1!)
    sb.addAxisCyl("darkAnodized", 34, 34, 118, 24, "x", 603, 0, tcZ);
    sb.addAxisCyl("goldFoil", 37, 37, 68, 24, "x", 603, 0, tcZ);
    sb.addAxisCyl("honedSteel", 12, 12, 186, 18, "x", 603, 0, tcZ); // Eje común de inercia fija <=150.000 rpm

    // Boca de salida de aire comprimido hacia intercoolers laterales
    sb.addSegmentCyl("alLiComp", 26, 26, [528, 58, tcZ + 44], [492, 118, tcZ + 82], 18);

    // Voluta de turbina de doble entrada en Inconel 718 (VGT/VNT prohibido Art. C5.7.1)
    const turbTorus = new THREE.TorusGeometry(56, 24, 18, 32);
    const mTurb = new THREE.Matrix4().makeRotationY(Math.PI / 2);
    mTurb.setPosition(678, 0, tcZ);
    sb.add("inconel", turbTorus, mTurb);

    // Rueda de turbina Ø95 mm (regla C = 90–100 mm, ancho axial D = 35–40 mm) + 10 álabes
    sb.addAxisCyl("inconelAM", 47.5, 22, 37.5, 26, "x", 678, 0, tcZ);
    for (let b = 0; b < 10; b++) {
      const a = (b / 10) * Math.PI * 2;
      const blade = new THREE.BoxGeometry(32, 3.2, 40);
      const mb = new THREE.Matrix4().makeRotationX(a);
      mb.setPosition(680, Math.sin(a) * 21, tcZ + Math.cos(a) * 21);
      sb.add("inconel", blade, mb);
    }

    // Codo ascendente de descarga de turbina hacia el escape central (Z > 350 mm)
    sb.addTube(
      "inconel",
      [
        [698, 0, tcZ],
        [734, 0, tcZ + 46],
        [764, 0, 362],
      ],
      46,
      18,
      20
    );

    sectionDefs.push({
      id: "PU_Turbocharger_Coaxial",
      name: "Turbocompresor Coaxial Monofásico Ø105/Ø95 mm (Sin MGU-H)",
      category: "Motor C5 — Turbo y Escape Inconel",
      puGroup: "PU_TURBO_EXH",
      builder: sb,
      carOffsetMm: [290, 0, 480],
      benchOffsetMm: [310, 0, 75],
      fiaRegulation: {
        article: "Art. C5.2.1, C5.3.1–C5.3.6, C5.7.1, C15.8.3, Dibujo 4",
        classification: "LPUC (Fabricante PU)",
        refVolume: "RV-PU-TC (Eje en |Y| ≤ 25 mm, 0±1° a X)",
        materialSpec: "Compresor Al-Li (≤2.5% Li) · Turbina Superaleación Ni/Inconel",
        keyLimit: "≤150.000 rpm · Masa ≥ 12.0 kg · Comp Ø100–110 · Turb Ø90–100",
        notes:
          "El MGU-H queda estrictamente prohibido en 2026. Rueda compresora y turbina monofásicas sobre eje coaxial separado ≤175 mm.",
      },
    });
  }

  // =========================================================================================
  // 11 & 12. COLECTORES DE ESCAPE OUTBOARD 3-A-1 EN INCONEL 625/718 (IZQUIERDA Y DERECHA)
  // =========================================================================================
  for (const bank of [
    {
      sign: -1,
      code: "L",
      label: "Izquierdo",
      xs: cylXL,
      carOff: [90, -395, 410],
      benchOff: [60, -345, 55],
    },
    {
      sign: 1,
      code: "R",
      label: "Derecho",
      xs: cylXR,
      carOff: [90, 395, 410],
      benchOff: [60, 345, 55],
    },
  ]) {
    const sb = new SectionBuilder();
    const s = bank.sign;
    const mergePt = [432, s * 168, 236];

    // 3 tubos primarios curvados de igual longitud saliendo por el EXTERIOR (outboard) de la culata
    for (let i = 0; i < 3; i++) {
      const cx = bank.xs[i];
      const portY = s * 188;
      const portZ = 186;

      // Brida aditiva 3D permitida junto a culata (<=150 mm, Art. C5.8 Dibujo 8)
      sb.addAxisCyl("inconelAM", 25, 25, 16, 16, "y", cx, s * 176, portZ);

      const archZ = 212 + (2 - i) * 28;
      const outY = s * (232 + (2 - i) * 14);
      sb.addTube(
        "inconel",
        [
          [cx, s * 178, portZ],
          [cx + 16, outY, archZ],
          [cx + 95, outY * 0.94, archZ + 8],
          mergePt,
        ],
        21,
        24,
        14
      );
    }

    // Colector 3-en-1 fabricado por manufactura aditiva láser (zona <=230 mm Art. C5.8 Dibujo 8)
    sb.addAxisCyl("inconelAM", 36, 29, 76, 20, "x", 456, s * 158, 238);
    // Abrazadera rápida V-Band mecanizada
    sb.addAxisCyl("titanium", 39, 39, 10, 20, "x", 494, s * 148, 238);

    // Tubo secundario hacia la entrada de la voluta de turbina en X_PU = 668 mm
    sb.addTube(
      "inconel",
      [
        [494, s * 148, 238],
        [578, s * 118, 244],
        [662, s * 46, 248],
      ],
      28,
      20,
      16
    );

    sectionDefs.push({
      id: `PU_Exhaust_Inconel_${bank.code}`,
      name: `Colector Primario 3-a-1 Outboard Inconel 625 — Lado ${bank.label}`,
      category: "Motor C5 — Turbo y Escape Inconel",
      puGroup: "PU_TURBO_EXH",
      builder: sb,
      carOffsetMm: bank.carOff,
      benchOffsetMm: bank.benchOff,
      fiaRegulation: {
        article: "Art. C5.4.15, C5.8, C15.8.6–C15.8.7, Dibujo 8",
        classification: "LPUC (3 Zonas Aditivas Permitidas)",
        refVolume: "RV-PU-ICE / RV-PU-TC",
        materialSpec: "Inconel 625 / 625 LCF / 718 (espesor pared ≥ 1.0 mm)",
        keyLimit: "Salida Outboard obligatoria · Colector 3D ≤ 230 mm",
        notes:
          "Tubos primarios hidroformados en Inconel con 3 zonas reglamentarias de impresión 3D metálica (brida culata ≤150 mm, colector 3-a-1 ≤230 mm y transición TC ≤150 mm).",
      },
    });
  }

  // =========================================================================================
  // 13. TUBO DE ESCAPE CENTRAL Ø110 MM, DOBLE WASTEGATE AXIAL Y SONDA LAMBDA (Art. C3.9.2)
  // =========================================================================================
  {
    const sb = new SectionBuilder();

    // Escape central circular Ø110 mm (regla Ø90–130 mm últimos 370 mm, eje Y=0, Z>350 mm, +2.0° arriba)
    sb.addTube(
      "inconel",
      [
        [758, 0, 362],
        [930, 0, 369],
        [1135, 0, 378],
      ],
      55,
      22,
      26
    );
    // Labio terminal biselado en Inconel + anillo de soporte de carbono a caja de cambios
    sb.addAxisCyl("titanium", 57.5, 57.5, 14, 28, "x", 772, 0, 363);
    sb.addAxisCyl("carbon", 61, 61, 28, 28, "x", 985, 0, 371);

    // Máximo 2 válvulas Wastegate de vástago axial (Art. C5.1.12, C5.1.14) fusionadas al escape principal
    for (const wy of [-84, 84]) {
      // Cuerpo actuador neumático/electrónico Wastegate
      sb.addAxisCyl("darkAnodized", 26, 26, 56, 18, "x", 652, wy, 326);
      sb.addAxisCyl("copperBus", 28, 28, 10, 18, "x", 626, wy, 326);
      // Derivación desde entrada de turbina hasta el tubo central (sin colas separadas externas en 2026)
      sb.addTube(
        "inconel",
        [
          [628, wy * 1.1, 264],
          [668, wy, 326],
          [758, wy * 0.65, 355],
          [832, 0, 366],
        ],
        20,
        18,
        12
      );
    }

    // Sonda Lambda / sensor de oxígeno y termopar oficial DSPUC en la salida de turbina
    sb.addSegmentCyl("fiaSensorGreen", 9, 9, [805, 0, 414], [805, 0, 458], 12);
    sb.addAxisCyl("honedSteel", 12, 12, 14, 12, "z", 805, 0, 418);

    sectionDefs.push({
      id: "PU_Tailpipe_Wastegates",
      name: "Escape Central Ø110 mm (+2°), Doble Wastegate y Sonda Lambda",
      category: "Motor C5 — Turbo y Escape Inconel",
      puGroup: "PU_TURBO_EXH",
      builder: sb,
      carOffsetMm: [520, 0, 560],
      benchOffsetMm: [565, 0, 115],
      fiaRegulation: {
        article: "Art. C3.9.2, C5.1.12, C5.1.14, C5.8.3",
        classification: "LPUC + Sonda Lambda DSPUC",
        refVolume: "Plano Y=0 · Z > 350 mm · Últimos 370 mm rectos",
        materialSpec: "Inconel 625 pared fina + Soporte CFRP",
        keyLimit: "Ø90–130 mm circular · Ángulo 0° a +2.5° · Máx. 2 Wastegates",
        notes:
          "Toda la descarga de turbina y de las 2 válvulas wastegate debe confluir en una única salida cilíndrica central sobre Y=0 por encima de Z=350 mm.",
      },
    });
  }

  // =========================================================================================
  // 14. MGU-K 350 kW / 500 Nm CON TOMA DELANTERA (X_PU < 100 MM) Y EJE TORQUÍMETRO FIA
  // =========================================================================================
  {
    const sb = new SectionBuilder();
    const mkY = -168;
    const mkZ = 104;

    // Carcasa cilíndrica de aluminio con aletas longitudinales de refrigeración líquida/aire (Art. C15.9.1)
    sb.addAxisCyl("alumHead", 54, 54, 196, 26, "x", 188, mkY, mkZ);
    sb.addAxisCyl("darkAnodized", 56, 56, 26, 26, "x", 98, mkY, mkZ);
    sb.addAxisCyl("darkAnodized", 52, 52, 22, 26, "x", 278, mkY, mkZ);

    for (let f = 0; f < 12; f++) {
      const a = (f / 12) * Math.PI * 2;
      sb.addBox(
        "alumBlock",
        164,
        4,
        12,
        188,
        mkY + Math.cos(a) * 55,
        mkZ + Math.sin(a) * 55,
        a,
        0,
        0
      );
    }

    // Eje desmontable con sensor de par oficial FIA (Item 31) + embrague limitador >520 Nm (Art. C5.18.4)
    sb.addAxisCyl("titanium", 20, 20, 62, 18, "x", 66, mkY, mkZ);
    sb.addAxisCyl("fiaSensorGreen", 24, 24, 22, 18, "x", 68, mkY, mkZ);

    // Cascada de engranajes rectos cerrada DELANTE de X_PU = 100 mm (X_PU = 36 mm, Art. C5.18.3!)
    sb.addSegmentCyl("alumBlock", 44, 48, [36, 0, 90], [36, mkY, mkZ], 18);
    sb.addAxisCyl("forgedSteel", 38, 38, 28, 22, "x", 36, mkY, mkZ);

    // Bloque colector de las 3 fases de alta tensión (U, V, W) coloreado en Naranja Seguridad
    sb.addBox("safetyOrange", 44, 34, 28, 124, mkY - 32, mkZ + 48);
    for (const px of [112, 124, 136]) {
      sb.addAxisCyl("copperBus", 5.5, 5.5, 18, 12, "z", px, mkY - 32, mkZ + 66);
    }

    sectionDefs.push({
      id: "PU_MGUK_350kW",
      name: "Motor-Generador Cinético MGU-K (350 kW / 500 Nm / 60.000 rpm)",
      category: "Motor C5 — Sistema Híbrido ERS-K",
      puGroup: "PU_ERS_HV",
      builder: sb,
      carOffsetMm: [-40, -420, 290],
      benchOffsetMm: [-30, -365, -25],
      fiaRegulation: {
        article: "Art. C5.2.7, C5.2.11, C5.15, C5.18.1–C5.18.7, C15.9",
        classification: "LPUC + Torquímetro FIA",
        refVolume: "RV-PU-ICE (Enlace mecánico X_PU < 100 mm)",
        materialSpec: "Carcasa Al · Laminaciones Fe-Co ≥ 50 µm · Imanes permanentes",
        keyLimit: "350 kW DC (×3 vs 2025) · ≤500 Nm cigüeñal · ≤60.000 rpm · ≥16 kg",
        notes:
          "Triplica la potencia eléctrica en 2026 hasta 350 kW, arranca el motor térmico sin arrancador externo (C5.15) y conecta delante de X_PU=100 mm con embrague de sobrecarga >520 Nm.",
      },
    });
  }

  // =========================================================================================
  // 15. COFRE DE ALMACENAMIENTO DE ENERGÍA ESME (≥70% NARANJA SEGURIDAD RAL — Art. C5.21.3)
  // =========================================================================================
  {
    const sb = new SectionBuilder();

    // Perfil poligonal RV-PU-ERS delante de X_PU = 0 (X_PU = -565..-14 mm, dentro de la Célula de Supervivencia)
    // Base escalonada CFRP + Cuerpo principal recubierto en >70% Naranja Seguridad RAL 2009 obligatorio!
    sb.addBox("carbon", 554, 430, 18, -290, 0, 22); // Bandeja estructural inferior Z=13..31 mm
    sb.addBox("safetyOrange", 542, 376, 152, -290, 0, 108); // Envolvente principal Naranja Seguridad (>70% área!)
    sb.addBox("safetyOrange", 510, 320, 26, -290, 0, 196);

    // Módulos internos visibles de celdas Li-ion de alta descarga (4 MJ delta SoC, 1000 V máx)
    for (let m = 0; m < 4; m++) {
      const mx = -500 + m * 124;
      sb.addBox("darkAnodized", 104, 344, 16, mx, 0, 188);
      sb.addBox("copperBus", 92, 16, 20, mx, 0, 198);
    }

    // Costillas perimetrales naranja seguridad + cierres rápidos metálicos y válvula de venteo de gases (C5.21)
    for (let r = 0; r < 6; r++) {
      const rx = -520 + r * 92;
      sb.addBox("safetyOrange", 12, 392, 146, rx, 0, 106);
    }
    // Contactores principales HV dobles + fusible pirotécnico + puerto de venteo trasero
    sb.addBox("alumHead", 58, 96, 42, -48, -110, 196);
    sb.addBox("alumHead", 58, 96, 42, -48, 110, 196);
    sb.addAxisCyl("titanium", 18, 18, 32, 16, "x", -10, 0, 96); // Válvula alivio sobrepresión gases ESME
    // Placa triangular/rectangular de advertencia Alta Tensión ISO 7010 ≤1000V
    sb.addBox("goldFoil", 76, 76, 4, -290, 0, 211);

    sectionDefs.push({
      id: "PU_ESME_Battery_Orange",
      name: "Cofre Principal Batería ESME 4 MJ (≥70% Naranja Seguridad FIA)",
      category: "Motor C5 — Sistema Híbrido ERS-K",
      puGroup: "PU_ERS_HV",
      builder: sb,
      carOffsetMm: [-390, 0, 95],
      benchOffsetMm: [-380, 0, -140],
      fiaRegulation: {
        article: "Art. C5.2.9–C5.2.10, C5.17.6–C5.17.9, C5.20, C5.21.3, Apx. C2 §3",
        classification: "LPUC (1 Cofre Único ESME Sellado)",
        refVolume: "RV-PU-ERS (X_PU: -1500 a 0 mm bajo depósito)",
        materialSpec: "Carcasa Al/CFRP con ≥70% superficie Naranja RAL 2003–2011",
        keyLimit: "Masa ≥ 35.0 kg · ΔSoC ≤ 4.0 MJ · Recarga ≤ 8.5 MJ/vuelta · ≤1000 V",
        notes:
          "El Art. C5.21.3 exige pintar al menos el 70% de la superficie externa del ESME en Naranja Seguridad RAL 2003–2011 con símbolo ISO 7010 de Alta Tensión.",
      },
    });
  }

  // =========================================================================================
  // 16. INVERSOR CU-K SiC, CONVERTIDOR DC-DC, SENSORES DC FIA Y CABLEADO HV NARANJA
  // =========================================================================================
  {
    const sb = new SectionBuilder();

    // Unidad CU-K (Control Unit - Kinetic, inversor trifásico bidireccional carburo de silicio SiC)
    // Separada térmicamente 1 mm sobre el ESME dentro de RV-PU-ERS (Art. C5.17.7)
    sb.addBox("darkAnodized", 248, 224, 58, -255, -36, 248);
    // Disipador superior micro-aleteado en aluminio mecanizado
    for (let f = 0; f < 11; f++) {
      sb.addBox("alumHead", 232, 6, 16, -255, -132 + f * 19, 282);
    }

    // Unidad convertidora DC-DC con diodo serie obligatorio (Art. C5.20.4) + Powerbox
    sb.addBox("alumBlock", 168, 108, 52, -245, 132, 245);
    sb.addBox("copperBus", 42, 64, 18, -245, 132, 278);

    // 2 Sensores externos oficiales FIA de corriente/energía DC (Art. C5.2.14)
    sb.addBox("fiaSensorGreen", 46, 44, 34, -102, -62, 252);
    sb.addBox("fiaSensorGreen", 46, 44, 34, -102, 42, 252);

    // 3 Conductores trifásicos externos HV obligatoriamente NARANJAS (Art. C5.21.2.e) hacia el MGU-K!
    for (let p = 0; p < 3; p++) {
      const offY = -14 + p * 14;
      const offX = 112 + p * 12;
      sb.addTube(
        "hvCableOrange",
        [
          [-128, -58 + offY, 246],
          [-38, -112 + offY * 0.6, 218],
          [42, -186 + offY * 0.4, 188],
          [offX, -200, 162],
        ],
        7.5,
        24,
        12
      );
    }

    sectionDefs.push({
      id: "PU_CUK_DCDC_HVBus",
      name: "Inversor CU-K SiC, Convertidor DC-DC, Sensores FIA y Bus HV Naranja",
      category: "Motor C5 — Sistema Híbrido ERS-K",
      puGroup: "PU_ERS_HV",
      builder: sb,
      carOffsetMm: [-310, -140, 490],
      benchOffsetMm: [-285, -90, 210],
      fiaRegulation: {
        article: "Art. C5.2.14, C5.17.7, C5.20.4, C5.21.2.e",
        classification: "CU-K / DC-DC LPUC · 2 Sensores DC FIA",
        refVolume: "RV-PU-ERS + Enlace Trifásico a MGU-K",
        materialSpec: "Aluminio CNC + Semiconductores SiC + Aislamiento HV Naranja",
        keyLimit: "2 sensores DC FIA externos · Conductores HV color Naranja",
        notes:
          "Controla los ±350 kW del MGU-K, incorpora diodo de bloqueo en serie en la etapa DC-DC y mazos trifásicos exteriores en color naranja reglamentario.",
      },
    });
  }

  // =========================================================================================
  // 17. TANQUE DE ACEITE DE CÁRTER SECO (RV-PU-OT EN Y=0) Y BOMBAS MECÁNICAS (Art. C5.22)
  // =========================================================================================
  {
    const sb = new SectionBuilder();

    // Tanque único de aceite vertical esculpido en aluminio delante del bloque sobre Y = 0 (X_PU = -126..-18 mm)
    sb.addAxisCyl("alumHead", 56, 46, 265, 26, "z", -68, 0, 188);
    // Cúpula ciclónica desaireadora superior + tapón rápido FIA
    sb.addAxisCyl("alumBlock", 36, 56, 38, 24, "z", -68, 0, 338);
    sb.addAxisCyl("goldFoil", 57.5, 48, 95, 26, "z", -68, 0, 145);

    // Sensor vertical continuo obligatorio de nivel de aceite FIA (Art. C5.22.4)
    sb.addAxisCyl("fiaSensorGreen", 11, 11, 240, 14, "z", -68, 54, 215);

    // Bomba multietapa de barrido de aceite (cárter seco, lado derecho) + bomba centrífuga de agua
    sb.addAxisCyl("darkAnodized", 28, 28, 138, 20, "x", 108, 152, 58);
    sb.addAxisCyl("alumBlock", 36, 36, 44, 22, "x", -8, 112, 115); // Voluta bomba de agua principal

    // Líneas trenzadas inox entre tanque de aceite y cárter seco
    sb.addTube(
      "honedSteel",
      [
        [-68, 42, 72],
        [-12, 112, 58],
        [45, 152, 58],
      ],
      9,
      18,
      12
    );

    sectionDefs.push({
      id: "PU_OilTank_Pumps",
      name: "Tanque de Aceite Cárter Seco (RV-PU-OT), Sensor Nivel y Bombas",
      category: "Motor C5 — Lubricación y Refrigeración",
      puGroup: "PU_FUEL_COOL",
      builder: sb,
      carOffsetMm: [-215, 120, 420],
      benchOffsetMm: [-260, 40, 65],
      fiaRegulation: {
        article: "Art. C5.1.13, C5.22.2–C5.22.5",
        classification: "LPUC + Sensor Nivel FIA",
        refVolume: "RV-PU-OT (Simétrico en Y=0 delante del ICE)",
        materialSpec: "Aleación de Aluminio TIG + Escudo Térmico Oro",
        keyLimit: "Consumo Aceite ≤ 0.30 L / 100 km · 1 Tanque Único",
        notes:
          "Alojado íntegramente en RV-PU-OT delante de la cara X_PU=0 con desaireador centrífugo y medición continua de nivel para vigilar el límite de 0.30 L/100 km.",
      },
    });
  }

  // =========================================================================================
  // 18 & 19. INTERCAMBIADORES DE CALOR PRIMARIOS AL (PONTONES IZQ/DER) Y VASO PRV 3.75 BARG
  // =========================================================================================
  for (const rad of [
    {
      sign: -1,
      code: "L",
      label: "Izquierdo",
      carOff: [0, -520, 440],
      benchOff: [0, -430, -35],
    },
    {
      sign: 1,
      code: "R",
      label: "Derecho (con Vaso PRV 3.75 barG)",
      carOff: [0, 520, 440],
      benchOff: [0, 430, -35],
    },
  ]) {
    const sb = new SectionBuilder();
    const sideSign = rad.sign;
    const ry = sideSign * 385;

    // Núcleo inclinado de aluminio NO aditivo (espesor tubo >= 0.18 mm, Art. C7.4.1 & C15.8.2)
    sb.addBox(
      "radiatorCore",
      285,
      46,
      186,
      110,
      ry,
      215,
      sideSign * 0.42,
      0,
      -sideSign * 0.16
    );
    // Colectores soldados TIG (header tanks superior e inferior)
    sb.addBox(
      "alumHead",
      292,
      54,
      24,
      110,
      ry - sideSign * 36,
      298,
      sideSign * 0.42,
      0,
      -sideSign * 0.16
    );
    sb.addBox(
      "alumHead",
      292,
      54,
      24,
      110,
      ry + sideSign * 36,
      132,
      sideSign * 0.42,
      0,
      -sideSign * 0.16
    );

    // Rejillas finas de laminillas visibles sobre el núcleo
    for (let k = 0; k < 7; k++) {
      sb.addBox(
        "alumBlock",
        4,
        50,
        184,
        -10 + k * 40,
        ry,
        215,
        sideSign * 0.42,
        0,
        -sideSign * 0.16
      );
    }

    // Conducto de aire de sobrealimentación / refrigerante en silicona reforzada hacia el plénum
    sb.addTube(
      "siliconeHose",
      [
        [245, ry - sideSign * 30, 275],
        [165, sideSign * 225, 315],
        [68, sideSign * 92, 348],
      ],
      18,
      20,
      14
    );

    // En el subconjunto derecho incluimos el vaso de expansión presurizado con PRV <= 3.75 barG (SSPUC, Art. C5.22.1)
    if (sideSign > 0) {
      sb.addBox("alumHead", 68, 84, 58, 42, 168, 292);
      sb.addAxisCyl("copperBus", 14, 14, 18, 16, "z", 42, 168, 328);
    }

    sectionDefs.push({
      id: `PU_HeatExchanger_${rad.code}`,
      name: `Intercambiador Primario Aluminio — Pontón ${rad.label}`,
      category: "Motor C5 — Lubricación y Refrigeración",
      puGroup: "PU_FUEL_COOL",
      builder: sb,
      carOffsetMm: rad.carOff,
      benchOffsetMm: rad.benchOff,
      fiaRegulation: {
        article: "Art. C5.22.1, C7.4.1–C7.4.3, C15.8.2",
        classification: "Núcleos LPUC · Válvula Alivio PRV SSPUC",
        refVolume: "Interior Pontones Laterales (Sidepods)",
        materialSpec: "Aleación de Aluminio NO aditiva (pared tubo ≥ 0.18 mm)",
        keyLimit: "Presión Refrigerante ≤ 3.75 barG · Impresión 3D prohibida",
        notes:
          "Intercambiador primario agua/aceite y aire de carga construido en aluminio convencional soldado con espesor mínimo de tubo de 0.18 mm.",
      },
    });
  }

  // =========================================================================================
  // ENSAMBLAJE FINAL DE MALLAS THREE.MESH CENTRADAS + CÁLCULO DE VECTORES DE DESPIECE
  // =========================================================================================
  const puGroup = new THREE.Group();
  puGroup.name = "FIA_2026_PowerUnit_C5";
  const parts = [];
  const puBox = new THREE.Box3();

  for (const def of sectionDefs) {
    const bucketEntries = Array.from(def.builder.buckets.entries());
    const bucketMergedGeos = [];
    const materials = [];

    for (const [matKey, geoList] of bucketEntries) {
      if (!geoList.length) continue;
      const singleMatGeo = geoList.length === 1 ? geoList[0] : mergeGeometries(geoList, false);
      if (geoList.length > 1) {
        for (const g of geoList) g.dispose();
      }
      bucketMergedGeos.push(singleMatGeo);
      materials.push(createPuMaterial(MATERIAL_PALETTE[matKey] || MATERIAL_PALETTE.alumBlock));
    }

    if (!bucketMergedGeos.length) continue;

    const mergedWorldGeo =
      bucketMergedGeos.length === 1
        ? bucketMergedGeos[0]
        : mergeGeometries(bucketMergedGeos, true);
    if (bucketMergedGeos.length > 1) {
      for (const bg of bucketMergedGeos) bg.dispose();
    }

    // Transformar del sistema regulatorio FIA (mm) al espacio mundial exacto del RB22
    mergedWorldGeo.applyMatrix4(fiaToWorld);
    mergedWorldGeo.computeVertexNormals();
    mergedWorldGeo.computeBoundingBox();

    const wBox = mergedWorldGeo.boundingBox.clone();
    puBox.union(wBox);

    const partCenter = new THREE.Vector3();
    const partSize = new THREE.Vector3();
    wBox.getCenter(partCenter);
    wBox.getSize(partSize);

    // Centrar los vértices respecto al centroide propio de la sección (idéntico a explodeGeometry.js)
    mergedWorldGeo.translate(-partCenter.x, -partCenter.y, -partCenter.z);
    mergedWorldGeo.computeBoundingBox();
    mergedWorldGeo.computeBoundingSphere();

    const mesh = new THREE.Mesh(
      mergedWorldGeo,
      materials.length === 1 ? materials[0] : materials
    );
    mesh.name = def.name;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.position.copy(partCenter);

    const originalPos = partCenter.clone();

    // Para intercambiadores simétricos (PU_HeatExchangers_Cooling) o piezas desplazadas:
    // vector en modo Auto+Motor y vector en modo Banco Motor C5
    const deltaCar = fiaDeltaToWorld(
      def.carOffsetMm[0],
      def.carOffsetMm[1],
      def.carOffsetMm[2]
    );
    const deltaBench = fiaDeltaToWorld(
      def.benchOffsetMm[0],
      def.benchOffsetMm[1],
      def.benchOffsetMm[2]
    );

    const explodedPosCar = originalPos.clone().add(deltaCar);
    const explodedPosBench = originalPos.clone().add(deltaBench);

    // Evitar cruce de cota de suelo en modo Auto+Motor
    const minAllowedY = orient.minY + 0.055;
    if (explodedPosCar.y - partSize.y * 0.5 < minAllowedY) {
      explodedPosCar.y = minAllowedY + partSize.y * 0.5;
    }
    if (explodedPosBench.y - partSize.y * 0.5 < minAllowedY) {
      explodedPosBench.y = minAllowedY + partSize.y * 0.5;
    }

    const triCount = Math.floor(mergedWorldGeo.attributes.position.count / 3);

    const partData = {
      id: def.id,
      mesh,
      name: def.name,
      category: def.category,
      puGroup: def.puGroup,
      isPowerUnit: true,
      originalPos,
      explodedPos: explodedPosCar.clone(),
      explodedPosCar,
      explodedPosBench,
      worldOrigin: partCenter.clone(),
      dimensions: partSize,
      triangles: triCount,
      fiaRegulation: def.fiaRegulation,
    };

    mesh.userData.partInfo = partData;
    puGroup.add(mesh);
    parts.push(partData);
  }

  return {
    container: puGroup,
    parts,
    puBox,
    mmScale: mm,
    originWorld,
    axes: { uX, uY, uZ },
  };
}
