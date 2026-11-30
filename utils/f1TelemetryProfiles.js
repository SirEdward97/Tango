/**
 * Perfiles de telemetría e ingeniería por subconjunto anatómico del monoplaza RB22.
 * Proporciona métricas operativas realistas y curvas de referencia para el Inspector CAD.
 */

export const CATEGORY_FILTERS = [
  { id: "ALL", label: "TODOS" },
  { id: "AERO", label: "AERO" },
  { id: "CHASIS", label: "CHASIS" },
  { id: "SUELO", label: "SUELO" },
  { id: "RUEDAS", label: "RUEDAS" },
  { id: "MOTOR", label: "MOTOR" },
  { id: "TRASERA", label: "TRASERA" },
];

export const ENGINEERING_GROUPS = [
  { id: "AERO_PACK", label: "PAQUETE AERO", sub: "ALERONES + ENDPLATES + DRS" },
  { id: "VENTURI_PACK", label: "EFECTO SUELO", sub: "VENTURI + PONTONES" },
  { id: "CORNER_PACK", label: "4 ESQUINAS", sub: "RUEDAS + FRENOS + SUSP." },
  { id: "SURVIVAL_PACK", label: "CÉLULA PILOTO", sub: "MONOCASCO + HALO + VOLANTE" },
];

export function matchCategoryFilter(part, filterId) {
  if (!filterId || filterId === "ALL") return true;
  const cat = (part.category || "").toLowerCase();
  const id = (part.id || "").toLowerCase();

  switch (filterId) {
    case "AERO":
      return cat.includes("aerodinámica") || id.startsWith("fw_") || id.startsWith("rw_") || id.includes("nose");
    case "CHASIS":
      return cat.includes("chasis") || cat.includes("suspensión") || id.includes("halo") || id.includes("monocoque");
    case "SUELO":
      return cat.includes("fondo") || cat.includes("pontones") || id.includes("floor") || id.includes("sidepod") || id.includes("barge");
    case "RUEDAS":
      return cat.includes("ruedas") || cat.includes("frenos") || id.includes("tire") || id.includes("rim") || id.includes("brake");
    case "MOTOR":
      return cat.includes("cubierta") || cat.includes("motriz") || id.includes("engine") || id.includes("airbox");
    case "TRASERA":
      return cat.includes("trasero") || cat.includes("trasera") || id.startsWith("rw_") || id.includes("gearbox") || id.includes("susp_r");
    default:
      return true;
  }
}

export function matchEngineeringGroup(part, groupId) {
  if (!groupId) return true;
  const cat = (part.category || "").toLowerCase();
  const id = (part.id || "").toLowerCase();

  switch (groupId) {
    case "AERO_PACK":
      return cat.includes("aerodinámica") || id.startsWith("fw_") || id.startsWith("rw_") || id.includes("nose");
    case "VENTURI_PACK":
      return cat.includes("fondo") || id.includes("floor") || id.includes("sidepod") || id.includes("barge");
    case "CORNER_PACK":
      return cat.includes("ruedas") || cat.includes("suspensión") || id.includes("susp_");
    case "SURVIVAL_PACK":
      return cat.includes("chasis") || id.includes("monocoque") || id.includes("halo") || id.includes("steering") || id.includes("cockpit");
    default:
      return true;
  }
}

export function getPartTelemetryProfile(part) {
  if (!part) return null;
  const id = (part.id || "").toLowerCase();
  const cat = (part.category || "").toLowerCase();

  if (id.startsWith("fw_") || id.includes("nose")) {
    return {
      sensorCode: "CAN_AERO_FRONT // 280 KM/H",
      metricA: { label: "CARGA EJE DEL.", value: "4.86 kN" },
      metricB: { label: "EQUILIBRIO AERO", value: "46.8% F" },
      metricC: { label: "FLEXIÓN BAJO CARGA", value: "11.4 mm" },
      status: "CORRELACIÓN CFD 99.1%",
      sparkline: "M0,42 L28,39 L56,34 L84,26 L112,19 L140,15 L168,12 L196,14 L224,30 L252,38 L280,22",
    };
  }

  if (id.startsWith("rw_")) {
    return {
      sensorCode: "CAN_AERO_REAR // ACTUADOR DRS",
      metricA: { label: "CARGA EJE TRAS.", value: "5.42 kN" },
      metricB: { label: "DELTA VEL. DRS", value: "+14.6 km/h" },
      metricC: { label: "TIEMPO APERTURA", value: "118 ms" },
      status: "ACTUADOR HIDRÁULICO NOMINAL",
      sparkline: "M0,38 L28,36 L56,30 L84,24 L112,14 L140,14 L168,36 L196,36 L224,18 L252,15 L280,12",
    };
  }

  if (id.includes("floor") || id.includes("sidepod") || id.includes("barge") || cat.includes("fondo")) {
    return {
      sensorCode: "CAN_VENTURI // SUCCIÓN SUELO",
      metricA: { label: "SUCCIÓN PICO Cp", value: "-2.84 Cp" },
      metricB: { label: "ALTURA DINÁMICA", value: "18.2 mm" },
      metricC: { label: "CUOTA CARGA TOTAL", value: "58.4%" },
      status: "SELLADO DE VÓRTICE ESTABLE",
      sparkline: "M0,44 L28,40 L56,31 L84,22 L112,14 L140,11 L168,10 L196,12 L224,26 L252,34 L280,18",
    };
  }

  if (id.includes("brake")) {
    return {
      sensorCode: "IR_THERM_BRAKE // CARBONO-CARBONO",
      metricA: { label: "TEMP. PICO DISCO", value: "892 °C" },
      metricB: { label: "PRESIÓN LÍNEA", value: "118.4 bar" },
      metricC: { label: "CAUDAL DUCTO", value: "0.42 kg/s" },
      status: "VENTANA DE OXIDACIÓN CONTROLADA",
      sparkline: "M0,44 L28,45 L56,45 L84,46 L112,10 L140,16 L168,28 L196,36 L224,41 L252,43 L280,44",
    };
  }

  if (id.includes("tire") || id.includes("rim")) {
    return {
      sensorCode: "TPMS_PIRELLI_18 // TELEMETRÍA IR",
      metricA: { label: "TEMP. CARCASA", value: "102.4 °C" },
      metricB: { label: "PRESIÓN DINÁMICA", value: "23.1 psi" },
      metricC: { label: "DESLIZAMIENTO", value: "3.8%" },
      status: "VENTANA ÓPTIMA DE ADHERENCIA",
      sparkline: "M0,34 L28,31 L56,28 L84,26 L112,18 L140,21 L168,25 L196,24 L224,19 L252,22 L280,20",
    };
  }

  if (id.includes("susp")) {
    return {
      sensorCode: "STRAIN_GAUGE // PUSHROD-PULLROD",
      metricA: { label: "CARGA AXIAL PICO", value: "15.8 kN" },
      metricB: { label: "ÁNGULO CAMBER", value: "-3.25°" },
      metricC: { label: "RECORRIDO MUELLE", value: "26.4 mm" },
      status: "GALGAS EXTENSOMÉTRICAS EN LÍNEA",
      sparkline: "M0,30 L28,26 L56,33 L84,19 L112,14 L140,28 L168,22 L196,17 L224,31 L252,24 L280,21",
    };
  }

  if (id.includes("halo") || id.includes("monocoque") || id.includes("cockpit") || id.includes("headrest")) {
    return {
      sensorCode: "FIA_HOMOLOGATION // CÉLULA TI-CFRP",
      metricA: { label: "CARGA ENSAYO FIA", value: "125.0 kN" },
      metricB: { label: "RIGIDEZ TORSIONAL", value: "48.4 kNm/°" },
      metricC: { label: "ACELERACIÓN PICO", value: "5.6 G" },
      status: "INTEGRIDAD ESTRUCTURAL VERIFICADA",
      sparkline: "M0,26 L28,25 L56,26 L84,24 L112,25 L140,26 L168,25 L196,24 L224,26 L252,25 L280,25",
    };
  }

  if (id.includes("steering")) {
    return {
      sensorCode: "CAN_ECU_STEER // TELEMETRÍA PILOTO",
      metricA: { label: "PAR DIRECCIÓN", value: "21.4 Nm" },
      metricB: { label: "REFRESCO LCD", value: "120 Hz" },
      metricC: { label: "CANALES ROTATIVOS", value: "28 ENT." },
      status: "ENLACE CAN SIN PÉRDIDA DE TRAMAS",
      sparkline: "M0,28 L28,16 L56,38 L84,22 L112,14 L140,36 L168,28 L196,26 L224,18 L252,32 L280,26",
    };
  }

  return {
    sensorCode: "CAN_POWERTRAIN // TREN MOTRIZ V6-ERS",
    metricA: { label: "FLUJO TÉRMICO", value: "142 kW" },
    metricB: { label: "RECUPERACIÓN MGU-K", value: "350 kW" },
    metricC: { label: "PRESIÓN ADMISIÓN", value: "3.4 bar" },
    status: "UNIDAD DE POTENCIA EN RÉGIMEN",
    sparkline: "M0,40 L28,34 L56,28 L84,22 L112,18 L140,14 L168,13 L196,12 L224,32 L252,26 L280,16",
  };
}
