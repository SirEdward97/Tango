/**
 * Perfiles de telemetría, filtros y paquetes de homologación FIA 2026 (Sección C — Art. C5)
 * para el monoplaza Oracle Red Bull Racing RB22 y su Unidad de Potencia C5 integrada.
 */

export const CATEGORY_FILTERS = [
  { id: "ALL", label: "TODOS" },
  { id: "MOTOR_PU", label: "MOTOR C5" },
  { id: "ERS_HV", label: "ERS 350KW" },
  { id: "TURBO_ESC", label: "TURBO/ESC" },
  { id: "AERO", label: "AERO" },
  { id: "CHASIS", label: "CHASIS" },
  { id: "SUELO", label: "SUELO" },
  { id: "RUEDAS", label: "RUEDAS" },
];

export const PU_CATEGORY_FILTERS = [
  { id: "ALL", label: "TODO C5" },
  { id: "PU_BLOCK", label: "BLOQUE/TREN" },
  { id: "PU_HEADS", label: "CULATAS/24V" },
  { id: "PU_INTAKE", label: "ADM/350BAR" },
  { id: "PU_TURBO", label: "TURBO/ESC" },
  { id: "PU_ERS", label: "ERS 350KW" },
  { id: "PU_COOL", label: "ACEITE/RAD" },
  { id: "PU_SENSORS", label: "FIA/SSPUC" },
];

export const ENGINEERING_GROUPS = [
  { id: "PU_FULL_PACK", label: "MOTOR FIA C5", sub: "V6 + TURBO + ERS 350KW" },
  { id: "PU_ERS_PACK", label: "SISTEMA ERS-K", sub: "ESME NARANJA + MGU-K" },
  { id: "AERO_PACK", label: "PAQUETE AERO", sub: "ALERONES + ENDPLATES + DRS" },
  { id: "VENTURI_PACK", label: "EFECTO SUELO", sub: "VENTURI + PONTONES" },
  { id: "CORNER_PACK", label: "4 ESQUINAS", sub: "RUEDAS + FRENOS + SUSP." },
  { id: "SURVIVAL_PACK", label: "CÉLULA PILOTO", sub: "MONOCASCO + HALO + VOLANTE" },
];

export const PU_ENGINEERING_GROUPS = [
  { id: "PU_ICE_CORE", label: "NÚCLEO V6 90°", sub: "BLOQUE + CIGÜEÑAL + 24V" },
  { id: "PU_TURBO_EXH", label: "TURBO + INCONEL", sub: "TC SIN MGU-H + ESCAPE 3-A-1" },
  { id: "PU_ERS_HV", label: "ERS-K 350 KW", sub: "ESME NARANJA + CU-K + MGU-K" },
  { id: "PU_FUEL_COOL", label: "COMBUST. + TÉRMICO", sub: "PLÉNUM + 350 BAR + RAD." },
];

/**
 * Piezas de carrocería envolvente que se vuelven traslúcidas cuando se activa CAPÓ TRASLÚCIDO
 * para ver la Unidad de Potencia FIA 2026 alojada en el interior del RB22 ensamblado.
 */
export const BODYWORK_SHROUD_IDS = new Set([
  "Engine_Cover_L",
  "Engine_Cover_R",
  "Sidepod_L",
  "Sidepod_R",
  "Airbox_TCam",
  "Monocoque",
  "Gearbox_Diffuser",
]);

export function matchCategoryFilter(part, filterId) {
  if (!filterId || filterId === "ALL") return true;
  const cat = (part.category || "").toLowerCase();
  const id = (part.id || "").toLowerCase();

  switch (filterId) {
    // Filtros combinados Auto + Motor
    case "MOTOR_PU":
      return (
        !!part.isPowerUnit ||
        cat.includes("motor c5") ||
        cat.includes("cubierta") ||
        id.includes("engine") ||
        id.includes("airbox")
      );
    case "ERS_HV":
      return (
        part.puGroup === "PU_ERS_HV" ||
        id.includes("mguk") ||
        id.includes("esme") ||
        id.includes("cuk")
      );
    case "TURBO_ESC":
      return (
        part.puGroup === "PU_TURBO_EXH" ||
        id.includes("turbo") ||
        id.includes("exhaust") ||
        id.includes("tailpipe")
      );
    case "AERO":
      return (
        (!part.isPowerUnit && cat.includes("aerodinámica")) ||
        id.startsWith("fw_") ||
        id.startsWith("rw_") ||
        id.includes("nose")
      );
    case "CHASIS":
      return (
        !part.isPowerUnit &&
        (cat.includes("chasis") ||
          cat.includes("suspensión") ||
          id.includes("halo") ||
          id.includes("monocoque"))
      );
    case "SUELO":
      return (
        !part.isPowerUnit &&
        (cat.includes("fondo") ||
          cat.includes("pontones") ||
          id.includes("floor") ||
          id.includes("sidepod") ||
          id.includes("barge"))
      );
    case "RUEDAS":
      return (
        !part.isPowerUnit &&
        (cat.includes("ruedas") ||
          cat.includes("frenos") ||
          id.includes("tire") ||
          id.includes("rim") ||
          id.includes("brake"))
      );

    // Filtros específicos Banco Motor C5
    case "PU_BLOCK":
      return (
        id.includes("pu_block") ||
        id.includes("pu_crankshaft") ||
        id.includes("pu_pistons")
      );
    case "PU_HEADS":
      return id.includes("pu_cylhead") || id.includes("pu_camcovers");
    case "PU_INTAKE":
      return id.includes("pu_plenum") || id.includes("pu_fuel");
    case "PU_TURBO":
      return (
        id.includes("pu_turbo") ||
        id.includes("pu_exhaust") ||
        id.includes("pu_tailpipe")
      );
    case "PU_ERS":
      return (
        id.includes("pu_mguk") ||
        id.includes("pu_esme") ||
        id.includes("pu_cuk")
      );
    case "PU_COOL":
      return id.includes("pu_oiltank") || id.includes("pu_heatexchanger");
    case "PU_SENSORS": {
      const cls = (part.fiaRegulation?.classification || "").toLowerCase();
      return cls.includes("sspuc") || cls.includes("dspuc") || cls.includes("fia");
    }
    default:
      return true;
  }
}

export function matchEngineeringGroup(part, groupId) {
  if (!groupId) return true;
  const cat = (part.category || "").toLowerCase();
  const id = (part.id || "").toLowerCase();

  switch (groupId) {
    case "PU_FULL_PACK":
      return !!part.isPowerUnit;
    case "PU_ERS_PACK":
    case "PU_ERS_HV":
      return part.puGroup === "PU_ERS_HV";
    case "PU_ICE_CORE":
      return part.puGroup === "PU_ICE_CORE";
    case "PU_TURBO_EXH":
      return part.puGroup === "PU_TURBO_EXH";
    case "PU_FUEL_COOL":
      return part.puGroup === "PU_FUEL_COOL";
    case "AERO_PACK":
      return (
        !part.isPowerUnit &&
        (cat.includes("aerodinámica") ||
          id.startsWith("fw_") ||
          id.startsWith("rw_") ||
          id.includes("nose"))
      );
    case "VENTURI_PACK":
      return (
        !part.isPowerUnit &&
        (cat.includes("fondo") ||
          id.includes("floor") ||
          id.includes("sidepod") ||
          id.includes("barge"))
      );
    case "CORNER_PACK":
      return (
        !part.isPowerUnit &&
        (cat.includes("ruedas") || cat.includes("suspensión") || id.includes("susp_"))
      );
    case "SURVIVAL_PACK":
      return (
        !part.isPowerUnit &&
        (cat.includes("chasis") ||
          id.includes("monocoque") ||
          id.includes("halo") ||
          id.includes("steering") ||
          id.includes("cockpit"))
      );
    default:
      return true;
  }
}

export function getPartTelemetryProfile(part) {
  if (!part) return null;
  const id = (part.id || "").toLowerCase();
  const cat = (part.category || "").toLowerCase();

  // ==================== TELEMETRÍA ESPECÍFICA UNIDAD DE POTENCIA FIA 2026 (ART. C5) ====================
  if (id === "pu_block_crankcase") {
    return {
      sensorCode: "FIA_RV_PU_ICE // 12 ESPÁRRAGOS M12",
      metricA: { label: "CILINDRADA V6 90°", value: "1.600 cc" },
      metricB: { label: "DIÁM. × PASO", value: "80 × 101 mm" },
      metricC: { label: "MASA GRUPO ICE", value: "≥130.0 kg" },
      status: "BLOQUE ESTRUCTURAL L=480 MM HOMOLOGADO",
      sparkline: "M0,26 L28,25 L56,26 L84,24 L112,25 L140,24 L168,25 L196,24 L224,25 L252,25 L280,24",
    };
  }

  if (id === "pu_crankshaft_flywheel") {
    return {
      sensorCode: "HALL_CRANK_SYNC // EJE Y=0, Z=90 MM",
      metricA: { label: "RÉGIMEN PICO", value: "15.000 rpm" },
      metricB: { label: "CARRERA PISTÓN", value: "53.05 mm" },
      metricC: { label: "MASA CIGÜEÑAL", value: "≥5.800 g" },
      status: "SINCRONÍA 3 MUÑEQUILLAS EN FASE",
      sparkline: "M0,42 L28,35 L56,27 L84,19 L112,14 L140,12 L168,11 L196,28 L224,21 L252,15 L280,11",
    };
  }

  if (id.startsWith("pu_pistons_rods")) {
    return {
      sensorCode: "PIEZO_COMB_CYL // ACERO X38CrMoV5-3",
      metricA: { label: "REL. COMPRESIÓN", value: "16.0 : 1" },
      metricB: { label: "LONGITUD BIELA TI", value: "120.0 mm" },
      metricC: { label: "MASA PISTÓN+BULÓN", value: "≥350 g" },
      status: "COMPRESIÓN VERIFICADA AMBIENTE Y 130 °C",
      sparkline: "M0,44 L28,12 L56,42 L84,10 L112,41 L140,11 L168,42 L196,12 L224,41 L252,10 L280,40",
    };
  }

  if (id.startsWith("pu_cylhead_valves")) {
    return {
      sensorCode: "SSPUC_KNOCK_SEN // 24 VÁLVULAS TIAL",
      metricA: { label: "ADM. INBOARD", value: "Ø33.5 mm" },
      metricB: { label: "ESC. OUTBOARD", value: "Ø28.0 mm" },
      metricC: { label: "DETONACIÓN", value: "0.02 g RMS" },
      status: "ESCAPE OUTBOARD REGLAMENTARIO ART. C5.4.15",
      sparkline: "M0,36 L28,34 L56,28 L84,31 L112,19 L140,26 L168,22 L196,29 L224,18 L252,25 L280,22",
    };
  }

  if (id === "pu_camcovers_airvalves") {
    return {
      sensorCode: "PNEUMATIC_VALVE // DOHC SIN VVT/VVL",
      metricA: { label: "PRESIÓN RESERVA N₂", value: "195 bar" },
      metricB: { label: "ÁRBOLES LEVAS", value: "4 MONOBL." },
      metricC: { label: "ALEACIÓN MAGNESIO", value: "0.0% PROH." },
      status: "CIERRE NEUMÁTICO SIN FLOTACIÓN A 15K RPM",
      sparkline: "M0,20 L28,21 L56,21 L84,22 L112,22 L140,23 L168,23 L196,24 L224,24 L252,25 L280,25",
    };
  }

  if (id === "pu_plenum_trumpets") {
    return {
      sensorCode: "FIA_PLENUM_MAP // ADMISIÓN CFRP V90°",
      metricA: { label: "SOBREALIMENTACIÓN", value: "4.80 barA" },
      metricB: { label: "TEMP. PLÉNUM", value: "Amb +13 °C" },
      metricC: { label: "VÁLVULAS POP-OFF", value: "2 UNID." },
      status: "TROMPETAS FIJAS · PRESIÓN DENTRO DE LÍMITE",
      sparkline: "M0,38 L28,30 L56,18 L84,14 L112,13 L140,13 L168,14 L196,35 L224,20 L252,14 L280,13",
    };
  }

  if (id === "pu_fuel_hp_rails") {
    return {
      sensorCode: "FIA_FFM_AS2026 // GASOLINA 100% SOST.",
      metricA: { label: "FLUJO ENERGÉTICO", value: "3.000 MJ/h" },
      metricB: { label: "PRESIÓN INYECCIÓN", value: "350 barG" },
      metricC: { label: "ENERGÍA BOBINA", value: "118 mJ" },
      status: "CAUDALÍMETRO FIA EN CUMPLIMIENTO ART. C5.2.3",
      sparkline: "M0,41 L28,33 L56,22 L84,15 L112,12 L140,12 L168,12 L196,39 L224,24 L252,13 L280,12",
    };
  }

  if (id === "pu_turbocharger_coaxial") {
    return {
      sensorCode: "SPEED_TC_COAX // TURBO 2026 SIN MGU-H",
      metricA: { label: "VELOCIDAD EJE TC", value: "148.600 rpm" },
      metricB: { label: "COMP. / TURB.", value: "Ø105/Ø95 mm" },
      metricC: { label: "MASA GRUPO TC", value: "≥12.0 kg" },
      status: "SIN MGU-H · EJE EN |Y| ≤ 25 MM VERIFICADO",
      sparkline: "M0,43 L28,36 L56,26 L84,17 L112,13 L140,11 L168,10 L196,24 L224,18 L252,13 L280,10",
    };
  }

  if (id.startsWith("pu_exhaust_inconel")) {
    return {
      sensorCode: "THERM_EGT_BANK // INCONEL 625 OUTBOARD",
      metricA: { label: "TEMP. PRIMARIOS", value: "984 °C" },
      metricB: { label: "ESPESOR PARED", value: "≥1.00 mm" },
      metricC: { label: "ZONA ADITIVA 3D", value: "≤230 mm" },
      status: "COLECTOR 3-A-1 CON PULSOS EQUILIBRADOS",
      sparkline: "M0,36 L28,31 L56,25 L84,20 L112,16 L140,14 L168,13 L196,22 L224,19 L252,15 L280,13",
    };
  }

  if (id === "pu_tailpipe_wastegates") {
    return {
      sensorCode: "DSPUC_LAMBDA // COLA CENTRAL Y=0",
      metricA: { label: "SECCIÓN SALIDA", value: "Ø110 mm" },
      metricB: { label: "ALTURA EJE Z", value: "378 mm" },
      metricC: { label: "SONDA LAMBDA", value: "1.08 λ" },
      status: "INCLINACIÓN +2.0° · COTA Z > 350 MM OK",
      sparkline: "M0,32 L28,30 L56,28 L84,24 L112,21 L140,20 L168,19 L196,27 L224,23 L252,20 L280,19",
    };
  }

  if (id === "pu_mguk_350kw") {
    return {
      sensorCode: "FIA_TORQUE_M31 // ERS-K 350 KW DC",
      metricA: { label: "POTENCIA ELÉCTRICA", value: "350.0 kW" },
      metricB: { label: "PAR AL CIGÜEÑAL", value: "496 Nm" },
      metricC: { label: "RÉGIMEN MGU-K", value: "58.400 rpm" },
      status: "TOMA MECÁNICA X_PU < 100 MM EN LÍNEA",
      sparkline: "M0,26 L28,14 L56,14 L84,14 L112,26 L140,42 L168,42 L196,15 L224,14 L252,18 L280,38",
    };
  }

  if (id === "pu_esme_battery_orange") {
    return {
      sensorCode: "FIA_DC_ESME // COFRE ≥70% NARANJA RAL",
      metricA: { label: "VENTANA ΔSOC", value: "4.00 MJ" },
      metricB: { label: "RECARGA / VUELTA", value: "8.50 MJ" },
      metricC: { label: "TENSIÓN TRABAJO", value: "965 V DC" },
      status: "AISLAMIENTO HV >500 MΩ · MASA ≥ 35.0 KG",
      sparkline: "M0,18 L28,22 L56,27 L84,33 L112,38 L140,24 L168,16 L196,21 L224,28 L252,34 L280,19",
    };
  }

  if (id === "pu_cuk_dcdc_hvbus") {
    return {
      sensorCode: "CAN_CUK_SIC // INVERSOR + 2 SENS. FIA",
      metricA: { label: "RENDIMIENTO SIC", value: "98.7%" },
      metricB: { label: "CORRIENTE FASE", value: "364 A RMS" },
      metricC: { label: "BUS SECUNDARIO", value: "14.2 V DC" },
      status: "DIODO SERIE DC-DC Y BUS NARANJA ACTIVOS",
      sparkline: "M0,30 L28,16 L56,17 L84,19 L112,28 L140,39 L168,37 L196,18 L224,16 L252,22 L280,34",
    };
  }

  if (id === "pu_oiltank_pumps") {
    return {
      sensorCode: "FIA_OIL_LEVEL // TANQUE RV-PU-OT",
      metricA: { label: "CONSUMO ACEITE", value: "0.24 L/100" },
      metricB: { label: "MÁXIMO FIA", value: "0.30 L/100" },
      metricC: { label: "PRESIÓN GALERÍA", value: "6.8 bar" },
      status: "DESAIREADOR CENTRÍFUGO EN EJE Y=0 ESTABLE",
      sparkline: "M0,22 L28,22 L56,23 L84,23 L112,24 L140,24 L168,25 L196,25 L224,26 L252,26 L280,27",
    };
  }

  if (id.startsWith("pu_heatexchanger")) {
    return {
      sensorCode: "SSPUC_PRV_375 // INTERCAMBIADORES AL",
      metricA: { label: "TARADO VÁLV. PRV", value: "3.75 barG" },
      metricB: { label: "PARED TUBO AL", value: "≥0.18 mm" },
      metricC: { label: "DISIPACIÓN TÉRM.", value: "138 kW" },
      status: "NÚCLEO ALUMINIO NO ADITIVO ART. C7.4.1",
      sparkline: "M0,34 L28,32 L56,29 L84,26 L112,24 L140,22 L168,21 L196,25 L224,23 L252,21 L280,20",
    };
  }

  // ==================== TELEMETRÍA CHASIS Y AERODINÁMICA RB22 ====================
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
      sensorCode: "CAN_AERO_REAR // AERO ACTIVA MODO Z/X",
      metricA: { label: "CARGA EJE TRAS.", value: "5.42 kN" },
      metricB: { label: "DELTA MODO RECTA", value: "+18.4 km/h" },
      metricC: { label: "TIEMPO ACTUACIÓN", value: "118 ms" },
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
    metricC: { label: "PRESIÓN ADMISIÓN", value: "4.8 barA" },
    status: "UNIDAD DE POTENCIA EN RÉGIMEN",
    sparkline: "M0,40 L28,34 L56,28 L84,22 L112,18 L140,14 L168,13 L196,12 L224,32 L252,26 L280,16",
  };
}
