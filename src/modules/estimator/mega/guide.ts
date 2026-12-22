/* ---------------------------------------------------------------------------------------------------------------------
 * NIOC «راهنمای نحوه برآورد هزینه طرح‌ها و پروژه‌ها (در مرحله ایجاد)» — the tables of each chapter, transcribed from the
 * page images (the PDFs' Persian digits do not extract as text). Every value carries its table and page so a reader
 * can check it. These are the *seed* values: the admin can override any of them (est_mega_rates), and the engine
 * escalates each to the estimate's base year from the edition's year.
 *
 * Units: USD tables are in US dollars of the edition's year; Rial tables in Rials of the edition's year.
 * ------------------------------------------------------------------------------------------------------------------- */

export interface Band { min: number; max: number | null; value: number }
/** the value of the band holding x (min ≤ x < max) */
export function band(bands: Band[], x: number): number {
  const b = bands.find((r) => x >= r.min && (r.max == null || x < r.max)) ?? bands[bands.length - 1]
  return b.value
}
export interface Ref { chapter: number; table: string; page: number }

// ===================================================================================================== chapter 7
/** فصل هفتم: احداث سکوهای دریایی — ویرایش اول، شهریور ۱۳۹۵ (USD) */
export const CH7 = {
  edition: { year: 1395, gregorian: 2016, currency: 'USD' as const },
  /** جدول ۷-۱: هزینه ساخت و نصب پایه سکو (jacket), $/kg — supply, fabrication, transport and offshore installation */
  jacketUsdPerKg: {
    icofc: [ // شرکت نفت فلات قاره
      { min: 0, max: 1000, value: 11 }, { min: 1000, max: 2000, value: 9 }, { min: 2000, max: 3000, value: 8 },
      { min: 3000, max: 4000, value: 7 }, { min: 4000, max: 5000, value: 5 }, { min: 5000, max: null, value: 4 },
    ] as Band[],
    pogc: [ // شرکت نفت و گاز پارس (پارس جنوبی)
      { min: 0, max: 2500, value: 9 }, { min: 2500, max: 3000, value: 10 }, { min: 3000, max: 3500, value: 11 }, { min: 3500, max: null, value: 11.5 },
    ] as Band[],
    ref: { chapter: 7, table: '۷-۱', page: 6 } as Ref,
  },
  /** جدول ۷-۲: offshore share (transport and installation) of the jacket cost, ICOFC — $/kg and % of the total */
  jacketMarineShare: [
    { min: 0, max: 1000, usdPerKg: 5, pct: 45 }, { min: 1000, max: 2000, usdPerKg: 4, pct: 44 }, { min: 2000, max: 3000, usdPerKg: 3, pct: 38 },
    { min: 3000, max: 4000, usdPerKg: 2, pct: 29 }, { min: 4000, max: null, usdPerKg: 1.75, pct: 35 },
  ],
  /** جدول ۷-۳: هزینه ساخت و نصب سازه فلزی بخش فوقانی (topside steel, without equipment), $/kg */
  topsideSteelUsdPerKg: {
    icofc: [
      { min: 0, max: 1000, value: 12 }, { min: 1000, max: 2000, value: 10 }, { min: 2000, max: 3000, value: 8.5 },
      { min: 3000, max: 4000, value: 7.5 }, { min: 4000, max: 5000, value: 6.5 }, { min: 5000, max: null, value: 5.5 },
    ] as Band[],
    pogc: [
      { min: 0, max: 1000, value: 25 }, { min: 1000, max: 1500, value: 20 }, { min: 1500, max: 2000, value: 18 },
      { min: 2000, max: 2500, value: 16 }, { min: 2500, max: null, value: 12 },
    ] as Band[],
    ref: { chapter: 7, table: '۷-۳', page: 8 } as Ref,
  },
  /** جدول ۷-۵: process equipment of ICOFC wellhead platforms by daily production (bbl/d), million USD */
  wellheadEquipMusdByBpd: [
    { min: 0, max: 10000, value: 8 }, { min: 10000, max: 15000, value: 10 }, { min: 15000, max: 20000, value: 12 },
    { min: 20000, max: 25000, value: 14 }, { min: 25000, max: 30000, value: 17 }, { min: 30000, max: null, value: 20 },
  ] as Band[],
  wellheadEquipRef: { chapter: 7, table: '۷-۵', page: 10 } as Ref,
  /** living quarters (LQ): equipment and facilities per bed, USD (page 10) */
  lqUsdPerPerson: 615_000,
  /** جدول ۷-۶: POGC production platforms, average equipment cost by capacity (MMSCFD), million USD */
  pogcProductionEquipMusd: [{ mmscfd: 500, value: 87 }, { mmscfd: 1000, value: 106 }],
  pogcRef: { chapter: 7, table: '۷-۶', page: 11 } as Ref,
  /** جدول ۷-۴: the main equipment of each platform type (for the report) */
  platformKinds: {
    wellhead: 'سرچاهی (Wellhead)', production: 'فرآورش (Production)', gasLift: 'تقویت فشار گاز (Gas Lift)',
    facility: 'تأسیسات و تجهیزات (Facility)', lq: 'مسکونی (Living Quarter)', pogcWellhead: 'سرچاهی نفت و گاز پارس',
  },
}

// ===================================================================================================== chapter 8
/** فصل هشتم: احداث راه و ابنیه — ویرایش هشتم، مرداد ۱۴۰۴ (Rial, regional coefficient 1) */
export const CH8 = {
  edition: { year: 1404, gregorian: 2025, currency: 'IRR' as const },
  note: 'مبالغ بر پایهٔ ضریب منطقه‌ای ۱؛ برای مناطق دیگر در ضریب منطقه‌ای سازمان برنامه و بودجه ضرب شود. تحصیل اراضی، راه دسترسی، تجهیزات و مجوزها جدا هستند.',
  /** جدول ۸-۱: asphalt road, one layer, Rial per m² of road (lane width 3.65 m) */
  roadRialPerM2: { plain: 12_550_000, foothill: 16_400_000, mountain: 35_200_000 },
  roadRef: { chapter: 8, table: '۸-۱', page: 5 } as Ref,
  freewayFactor: 1.75,
  laneWidthM: 3.65,
  /** جدول ۸-۲: bridges, Rial per m² of deck */
  bridgeRialPerM2: { lt25One: 430_000_000, lt25Two: 314_000_000, m25to35One: 633_000_000, m35to50Two: 656_000_000 },
  bridgeRef: { chapter: 8, table: '۸-۲', page: 5 } as Ref,
  /** جدول ۸-۳: tunnels by rock mass rating (RMR), Rial per m² */
  tunnelRialPerM2: [
    { min: 0, max: 20.0001, value: 480_000_000 }, { min: 20.0001, max: 40.0001, value: 330_000_000 },
    { min: 40.0001, max: 60.0001, value: 260_000_000 }, { min: 60.0001, max: null, value: 90_000_000 },
  ] as Band[],
  tunnelRef: { chapter: 8, table: '۸-۳', page: 6 } as Ref,
  /** جداول ۸-۴ تا ۸-۱۳: buildings, Rial per m² of floor (ranges kept as [low, high]) */
  buildings: {
    stadiumPer1000Seats: { upTo30k: 305_000_000_000, over30k: 425_000_000_000, ref: { chapter: 8, table: '۸-۴', page: 8 } as Ref },
    hall: [{ landM2: 500, rial: 240_000_000 }, { landM2: 1500, rial: 195_000_000 }, { landM2: 2000, rial: 215_000_000 }],
    turf: { rial: 38_700_000, note: '۴۴×۲۵ متر، زمین حدود ۱۳۰۰ مترمربع' },
    pool: { rial: 1_100_000_000, note: 'به ازای هر مترمربع کاسهٔ استخر (۲۵×۱۲٫۵)' },
    school: [210_000_000, 230_000_000] as [number, number],
    university: [230_000_000, 250_000_000] as [number, number],
    clinic: [435_000_000, 435_000_000] as [number, number],
    healthHouse: [230_000_000, 240_000_000] as [number, number],
    hospital: [620_000_000, 620_000_000] as [number, number],
    /** اداری، مجتمع فرهنگی، مهمانسرا، خوابگاه، مسکونی */
    misc: [250_000_000, 280_000_000] as [number, number],
    ref: { chapter: 8, table: '۸-۴ تا ۸-۱۳', page: 8 } as Ref,
  },
  /** جدول ۸-۱۴: industrial sheds, finished cost Rial per m² */
  shed: { light: [80_000_000, 100_000_000] as [number, number], heavy: [90_000_000, 140_000_000] as [number, number], ref: { chapter: 8, table: '۸-۱۴', page: 11 } as Ref },
  /** ۸-۴: exploration well pad (150×110 m, 50×64 concrete pad) without earthwork, Rial; access road Rial per m² */
  wellPadRial: [210_000_000_000, 260_000_000_000] as [number, number],
  accessRoadRialPerM2: [2_100_000, 3_850_000] as [number, number],
  wellPadRef: { chapter: 8, table: '۸-۴ (متن)', page: 12 } as Ref,
}

// ===================================================================================================== chapter 2
/** فصل دوم: احداث مخازن ذخیره‌سازی هیدروکربور (USD) — steel crude/condensate tanks of 140 to 1365 thousand barrels */
export const CH2 = {
  edition: { year: 1400, gregorian: 2021, currency: 'USD' as const }, // ویرایش سوم، شهریور ۱۴۰۰
  note: 'محدودهٔ مخزن تا باندوال؛ ایستگاه پمپاژ، میترینگ، تحصیل اراضی و مجوزها جدا هستند.',
  /** جدول ۲-۱: overall split — goods 61–66 %, construction/test/commissioning 29–33 %, management & engineering 4–6 % */
  split: { goods: [61, 66], works: [29, 33], mgmt: [4, 6] } as Record<string, [number, number]>,
  capacitiesKbbl: [140, 272, 500, 1000, 1365],
  /** جدول ۲-۳: dimensions (m) */
  diameterM: [43.9, 54.86, 77.27, 108.97, 120], heightM: [14.6, 18.29, 17.07, 17.83, 19.2],
  /** جدول ۲-۷ الف و ب: total cost (USD) by capacity; A516 has no 1000/1365 (shell thickness needs elastic analysis) */
  totalUsd: {
    floatingA537: [2_290_748, 3_526_726, 6_225_162, 11_087_109, 14_008_884],
    fixedA537: [2_056_515, 3_165_256, 5_522_464, 9_719_306, 12_322_987],
    floatingA516: [1_677_720, 2_801_991, 5_319_044, null, null],
    fixedA516: [1_443_487, 2_440_521, 4_616_346, null, null],
  } as Record<string, (number | null)[]>,
  totalRef: { chapter: 2, table: '۲-۷ الف و ب', page: 9 } as Ref,
  /** جدول ۲-۳ (ص ۴): plate weight (tonnes) by capacity — shell (A537 or A516) and roof, bottom, stairs, wind girders (A283) */
  weightsTon: {
    shellA537: [309, 473, 780, 1280, 1672], shellA516: [252, 459, 856, null, null] as (number | null)[],
    roofFloating: [326, 506, 976, 1903, 2322], roofFixed: [245, 381, 733, 1420, 1739],
  },
  /** جدول ۲-۵ و ۲-۶ (ص ۵ تا ۸): other mechanical equipment 10 % of the steel; mechanical goods 80 % of the goods (electrical 5, coating 10, miscellaneous 5) */
  otherMechOfSteel: 0.10, goodsShares: { mechanical: 80, electrical: 5, coating: 10, misc: 5 },
  /** جدول ۲-۷ (ص ۹): goods 63 %, construction 32 %, management and engineering 5 % of the total */
  totalShares: { goods: 63, works: 32, mgmt: 5 },
  /** جدول ۲-۴: steel price at the mill (USD/kg), domestic purchase; ×1.1422 for logistics, inspection, insurance, customs */
  steelUsdPerKg: { A537: 1.75, A516: 1.17, A283: 1.16 }, goodsFactor: 1.1422,
  /** جدول ۲-۸: correction factors */
  corrections: { nacePlateOfGoodsPct: [10, 15] as [number, number], rockyGroundWorksPct: 8 },
  /** جدول ۲-۹: major overhaul of crude tanks (thousand USD) by capacity */
  overhaulKusd: [639, 1137, 2150, 4107, 5117],
  overhaulRef: { chapter: 2, table: '۲-۹', page: 12 } as Ref,
}
/** a tank's cost by capacity: linear between the tabulated capacities, per-barrel rate held flat outside them */
export function tankUsd(kind: keyof typeof CH2.totalUsd, kbbl: number): number {
  const caps = CH2.capacitiesKbbl, vals = CH2.totalUsd[kind]
  const pts = caps.map((c, i) => [c, vals[i]] as [number, number | null]).filter((p): p is [number, number] => p[1] != null)
  if (kbbl <= pts[0][0]) return (pts[0][1] / pts[0][0]) * kbbl
  for (let i = 1; i < pts.length; i++) if (kbbl <= pts[i][0]) { const [x0, y0] = pts[i - 1], [x1, y1] = pts[i]; return y0 + ((y1 - y0) * (kbbl - x0)) / (x1 - x0) }
  const [xl, yl] = pts[pts.length - 1]
  return (yl / xl) * kbbl
}

// ===================================================================================================== chapter 4
/** فصل چهارم: تلمبه‌خانه‌های نفت و ایستگاه‌های تقویت فشار گاز — ویرایش دوم، اردیبهشت ۱۴۰۱ (USD; equipment @2019) */
export const CH4 = {
  edition: { year: 1401, gregorian: 2019, currency: 'USD' as const },
  note: 'فقط تأسیسات اصلی ایستگاه؛ مخازن، خطوط انتقال و پست‌های برق جدا برآورد می‌شوند.',
  /** جدول ۴-۲: pumps in service and standby by count — capacity share of each pump */
  pumpArrangement: [
    { n: 1, share: 1.10, standby: 1 }, { n: 2, share: 0.55, standby: 1 }, { n: 3, share: 0.40, standby: 1 },
    { n: 4, share: 0.30, standby: 1 }, { n: 5, share: 0.25, standby: 2 }, { n: 6, share: 0.20, standby: 2 },
  ],
  /** جدول ۴-۵: one multistage cast-steel pump (European) by flow (thousand bbl/d) and head (bar), USD 2019 */
  pumpPrice: {
    kbpd: [25, 50, 100, 150, 200, 250],
    headBar: [20, 30, 40, 50, 60, 70, 80, 90, 100],
    usd: [
      [119_435, 132_287, 143_198, 152_866, 161_651, 169_769, 177_360, 184_523, 191_326],
      [177_360, 204_059, 226_931, 247_374, 266_102, 283_536, 299_947, 315_526, 330_408],
      [299_947, 358_474, 409_555, 455_892, 498_864, 539_287, 577_691, 614_444, 649_815],
      [433_212, 529_388, 614_444, 692_387, 765_267, 834_301, 900_285, 963_770, 1_025_158],
      [577_691, 717_171, 841_772, 956_826, 1_065_071, 1_168_139, 1_267_095, 1_362_678, 1_455_431],
      [733_410, 921_702, 1_091_275, 1_248_816, 1_397_768, 1_540_183, 1_677_403, 1_810_364, 1_939_751],
    ],
    ref: { chapter: 4, table: '۴-۵', page: 7 } as Ref,
  },
  /** domestic or East-Asian pumps and motors: about 30 % less */
  eastAsiaDiscount: 0.30,
  /** جدول ۴-۶ و ۴-۷: electric motors 3600 rpm 60 Hz, USD 2019, by HP (TEFC and TEAAC, 6600 V; 4000 V where 6600 V is missing) */
  motorUsd: {
    hp: [200, 250, 300, 350, 400, 450, 500, 600, 700, 800, 900, 1000, 1250, 1500, 1750, 2000, 2250, 2500, 3000, 3500, 4000],
    tefc: [60_471, 64_490, 69_513, 71_847, 80_175, 84_864, 104_043, 109_202, 154_555, 181_225, 186_323, 201_578, 259_760, 359_686, 379_522, 394_272, 401_960, 431_018, 488_162, 520_000, 550_000],
    teaac: [128_335, 128_335, 128_335, 130_366, 132_462, 134_626, 137_219, 138_678, 154_918, 163_812, 166_404, 194_424, 207_649, 221_297, 300_735, 305_618, 315_839, 344_285, 368_653, 356_392, 369_128],
    ref: { chapter: 4, table: '۴-۶ و ۴-۷', page: 11 } as Ref,
    note: 'TEFC ۳۵۰۰ و ۴۰۰۰ اسب در جدول نیست و با روند منحنی شکل ۴-۳ برون‌یابی شده است.',
  },
  /** 50 Hz (Iran) motors: ×1.15 */
  hz50Factor: 1.15,
  /** رابطه ۷: installed electro-pump = 1.2 (skid, coupling) × f1 × (pump + motor); f1 = 1.32 foreign, 1.1277 domestic */
  installFactor: 1.2, f1Foreign: 1.32, f1Domestic: 1.1277,
  /** رابطه ۳: driver power = hydraulic / (0.75 × 0.85) × 1.1 × temperature factor (1.05–1.10) */
  pumpEff: 0.75, driverEff: 0.85, apiFactor: 1.1, tempFactor: 1.075,
  /** جدول ۴-۱ و ۴-۸: big pump stations (>500 kW pumps) — share of each part in the total; the rotary equipment is 25.5 % */
  pumpStationSplit: { rotary: 25.5, fixed: 4.5, piping: 9, electrical: 12.5, instrument: 9, fireSafety: 4.5, construction: 33, em: 2 },
  pumpStationRef: { chapter: 4, table: '۴-۸', page: 13 } as Ref,
  /** جدول ۴-۹: corrections — hydraulic coupling +10–12 % of the electro-pump; VFD +30–35 %; rocky ground +3–5 % of construction */
  corrections: { hydraulicCouplingPct: [10, 12] as [number, number], vfdPct: [30, 35] as [number, number], rockyConstructionPct: [3, 5] as [number, number] },
}

/** gas compression (chapter 4, part 2) */
export const CH4_GAS = {
  /** رابطه ۹–۱۰: isentropic power P = k/(k-1)·p1·Q1·[(p2/p1)^((k-1)/k) − 1], k = 1.3 for methane; compressor eff. 0.7 */
  k: 1.3, compressorEff: 0.7, transmissionEff: 0.95, motorEff: 0.85, gtRatedFactor: 0.75,
  /** above 4 MW a gas turbine drives the compressor, at or below an electric motor */
  motorLimitMw: 4,
  /** جدول ۴-۱۱: centrifugal compressor (European) USD per kW by shaft power (MW), 2019 */
  compressorUsdPerKw: [[3.3, 502.4], [4, 467.0], [4.9, 432.3], [5.7, 408.2], [6.6, 386.1], [7.7, 364.1], [8.4, 352.3], [10, 329.7], [12.1, 306.6], [14.3, 287.8], [16, 275.8], [17.4, 267.1], [18.8, 259.4], [23.3, 239.1], [25, 232.7]] as [number, number][],
  compressorRef: { chapter: 4, table: '۴-۱۱', page: 18 } as Ref,
  /** رابطه ۱۱ (2012 basis; the table is 2019): C(1000$) = 7.9·hp^0.62, 200 ≤ hp ≤ 30000 */
  compressorFormula: { a: 7.9, b: 0.62 },
  /** جدول ۴-۱۲: industrial gas turbines USD per kW of rated power (2019) */
  turbineUsdPerKw: [[3.5, 1033.3], [3.6, 1109.6], [4.6, 962.1], [5.7, 835.5], [5.7, 829.0], [6.9, 810.1], [8.3, 672.0], [8.4, 705.2], [9.9, 661.3], [10.3, 650.5], [11.9, 654.5], [12.0, 600.2], [12.0, 664.1], [12.4, 625.8], [14.9, 589.6], [16.8, 573.8], [16.5, 600.0], [16.7, 589.0], [22.4, 573.5], [23.6, 587.3], [25.2, 496.1], [25.6, 529.5], [26.7, 500.0], [28.3, 490.1], [31.0, 481.0], [32.0, 449.0], [33.0, 467.5], [33.7, 442.6], [33.8, 435.0], [34.4, 433.8], [41.0, 416.3], [43.6, 439.7], [43.9, 495.5], [52.8, 450.9], [54.2, 458.2], [61.8, 431.1], [86.3, 360.0], [130.2, 302.1]] as [number, number][],
  turbineRef: { chapter: 4, table: '۴-۱۲', page: 20 } as Ref,
  /** رابطه ۱۵: installed compressor set = 1.32 × 1.2 × (compressor + driver) */
  installFactor: 1.2, logisticsFactor: 1.32,
  /** جدول ۴-۱۰ و ۴-۱۳: the station's split — rotary equipment 40 % of the total */
  stationSplit: { rotary: 40, fixed: 5, piping: 8, electrical: 6, instrument: 6, fireSafety: 5, construction: 24, em: 6 },
  stationRef: { chapter: 4, table: '۴-۱۳', page: 21 } as Ref,
  /** جدول ۴-۱۴: VFD +30–35 % of the electro-compressor; rocky +3–5 % of construction; sour gas +30–35 % of mechanical */
  corrections: { vfdPct: [30, 35] as [number, number], rockyConstructionPct: [3, 5] as [number, number], sourGasMechPct: [30, 35] as [number, number] },
}

// ===================================================================================================== chapter 1
/** فصل اول: احداث خطوط لوله دریا و خشکی — ویرایش ششم، مرداد ۱۴۰۴ (USD); pipe, fittings, valves only (no metering, SCADA, land) */
export const CH1 = {
  edition: { year: 1404, gregorian: 2025, currency: 'USD' as const },
  note: 'فقط لوله، اتصالات، شیرآلات و تجهیزات وابسته؛ میترینگ، اسکادا و تحصیل اراضی جدا هستند.',
  sizesIn: [6, 8, 10, 12, 14, 16, 18, 20, 22, 24, 26, 28, 30, 32, 34, 36, 38, 40, 42, 44, 46, 48],
  /** جدول ۱-۶: onshore, standard wall (STD), normal conditions — thousand USD per km: material, construction, E&M, test & commissioning, total */
  onshoreStdKusdPerKm: [
    [55, 21, 2, 1, 79], [82, 32, 3, 2, 119], [116, 46, 4, 3, 169], [143, 56, 5, 3, 207], [157, 61, 6, 3, 228], [180, 71, 7, 4, 261],
    [203, 80, 7, 4, 294], [226, 89, 8, 5, 328], [267, 105, 10, 6, 387], [292, 114, 11, 6, 423], [316, 124, 11, 7, 459], [341, 134, 12, 7, 495],
    [366, 143, 13, 8, 531], [391, 153, 14, 8, 566], [416, 163, 15, 9, 602], [440, 172, 16, 10, 638], [465, 182, 17, 10, 674], [490, 192, 18, 11, 710],
    [514, 201, 19, 11, 746], [539, 211, 20, 12, 782], [564, 221, 20, 12, 817], [588, 230, 21, 13, 853],
  ],
  /** جدول ۱-۷: onshore, extra strong (XS) */
  onshoreXsKusdPerKm: [
    [82, 32, 3, 2, 119], [125, 49, 5, 3, 181], [158, 62, 6, 3, 228], [188, 74, 7, 4, 273], [207, 81, 8, 5, 301], [238, 93, 9, 5, 345],
    [269, 105, 10, 6, 390], [300, 117, 11, 7, 434], [354, 139, 13, 8, 513], [387, 152, 14, 8, 561], [420, 164, 15, 9, 608], [453, 177, 16, 10, 656],
    [486, 190, 18, 11, 704], [519, 203, 19, 11, 752], [552, 216, 20, 12, 800], [584, 229, 21, 13, 847], [617, 242, 22, 13, 895], [650, 255, 24, 14, 943],
    [684, 267, 25, 15, 991], [717, 280, 26, 16, 1039], [749, 293, 27, 16, 1086], [782, 306, 28, 17, 1133],
  ],
  onshoreRef: { chapter: 1, table: '۱-۶ و ۱-۷', page: 8 } as Ref,
  /** جدول ۱-۸: heavier schedules, total thousand USD/km (6–18 in) */
  schedules: {
    sizesIn: [6, 8, 10, 12, 14, 16, 18],
    sch80: [119, 181, 269, 370, 443, 570, 713], sch100: [null, 213, 322, 448, 546, 689, 868],
    sch120: [151, 252, 372, 524, 630, 804, 1019], sch140: [null, 283, 434, 582, 711, 932, 1142],
  } as Record<string, (number | null)[]>,
  /** جدول ۱-۳: pipe steel API 5L X52 domestic, $/kg (6–20 in 1.4; 22–48 in 1.5); Chinese pipe 6–20 in about 30 % cheaper */
  pipeUsdPerKg: { small: 1.4, large: 1.5 },
}

/** offshore pipelines (chapter 1, part 2): total thousand USD/km by size and wall, normal conditions (جداول ۱-۱۳ تا ۱-۱۷) */
export const CH1_OFFSHORE = {
  walls: ['STD', 'XS', '17.5', '20.6', '28.8'] as const,
  totalKusdPerKm: {
    STD: [89.5, 134.8, 191.0, 233.9, 257.6, 295.4, 333.1, 371.1, 438.3, 478.9, 518.8, 559.5, 600.2, 640.8, 681.5, 721.4, 762.1, 802.7, 843.4, 884.1, 924.0, 964.6],
    XS: [134.8, 204.7, 258.2, 308.6, 340.2, 390.6, 440.8, 491.4, 580.7, 634.9, 688.0, 742.2, 796.4, 850.6, 904.9, 958.0, 1012.2, 1066.4, 1120.6, 1174.8, 1228.0, 1282.2],
    '17.5': [205.9, 275.3, 348.9, 418.3, 461.7, 531.0, 600.1, 669.8, 792.2, 866.8, 940.0, 1014.6, 1089.2, 1163.8, 1238.4, 1311.5, 1386.2, 1460.8, 1535.4, 1610.0, 1683.2, 1757.7],
    '20.6': [237.9, 319.7, 406.5, 488.3, 539.5, 621.4, 702.9, 785.0, 929.1, 1017.1, 1103.4, 1191.4, 1279.4, 1367.4, 1455.5, 1541.7, 1629.8, 1717.8, 1805.8, 1893.8, 1980.1, 2068.1],
    '28.8': [313.8, 428.1, 549.4, 663.6, 735.2, 849.5, 963.3, 1078.0, 1278.0, 1400.9, 1521.4, 1644.3, 1767.3, 1890.2, 2013.1, 2133.6, 2256.6, 2379.5, 2502.4, 2625.4, 2745.9, 2868.8],
  } as Record<string, number[]>,
  /** جدول ۱-۱۰: split — material 52 %, onshore works 4.5 %, offshore works 39 %, mob/demob 2.5 %, E&M 0.75 %, general services 0.75 % */
  split: { material: 52, onshoreWorks: 4.5, offshoreWorks: 39, mob: 2.5, em: 0.75, generalServices: 0.75 },
  ref: { chapter: 1, table: '۱-۱۳ تا ۱-۱۷', page: 15 } as Ref,
  /** جدول ۱-۱۸: short lines — 10–25 km up to +15 %, under 10 km up to +30 %; NACE +10 % (<22 in) / +25–30 % (≥22 in) of goods */
  corrections: { shortUnder25Pct: 15, shortUnder10Pct: 30, naceSmallPct: 10, naceLargePct: [25, 30] as [number, number] },
}
/** جدول ۱-۹: onshore corrections — NACE (as offshore), seamless +10 % of pipe, rocky ground up to +25 % of construction, internal epoxy $20/m² */
export const CH1_ONSHORE_CORRECTIONS = { seamlessPipePct: 10, rockyConstructionPct: 25, internalEpoxyUsdPerM2: 20, naceSmallPct: 10, naceLargePct: [25, 30] as [number, number] }

// ===================================================================================================== chapter 3
/**
 * فصل سوم: حفاری چاه‌های نفت و گاز در خشکی و دریا — ویرایش هفتم، مهر ۱۴۰۴ (USD). One well's cost comes from the rig:
 * total = rig daily rate × drilling days ÷ the rig-and-related-services share of the well's cost.
 */
export const CH3 = {
  edition: { year: 1404, gregorian: 2025, currency: 'USD' as const },
  note: 'فقط عملیات حفاری؛ خطوط جریانی و پایهٔ سکو جدا هستند. هزینهٔ استقرار اولیهٔ دکل دریایی (۲ تا ۳ میلیون یورو) جدا افزوده شود.',
  kinds: {
    onshoreDev: { label: 'چاه توسعه‌ای خشکی', rate: 26_000, share: 0.34, days: 160, daysRange: [80, 250], split: { material: 38, services: 19, rig: 34, logistics: 5, em: 4 }, ref: { chapter: 3, table: '۳-۳', page: 4 } as Ref },
    offshoreOilDev: { label: 'چاه توسعه‌ای نفتی دریا (فلات قاره)', rate: 95_000, share: 0.51, days: 100, daysRange: [50, 200], split: { material: 11, services: 28, rig: 51, logistics: 9, em: 1 }, ref: { chapter: 3, table: '۳-۱۱', page: 13 } as Ref },
    offshoreGasDev: { label: 'چاه توسعه‌ای گازی دریا (پارس جنوبی)', rate: 95_000, share: 0.27, days: 85, daysRange: [75, 95], split: { material: 34, services: 30, rig: 27, logistics: 6, em: 3 }, ref: { chapter: 3, table: '۳-۱۴', page: 17 } as Ref },
    offshoreGasAppraisal: { label: 'چاه توصیفی گازی دریا (پارس جنوبی)', rate: 95_000, share: 0.385, days: 130, daysRange: [120, 140], split: { material: 22, services: 29.5, rig: 38.5, logistics: 6.5, em: 3.5 }, ref: { chapter: 3, table: '۳-۱۵', page: 17 } as Ref },
    explorationOnshore: { label: 'چاه اکتشافی خشکی', rate: 26_000, share: 0.42, days: 300, daysRange: [230, 350], split: { material: 27.5, services: 27, rig: 42, logistics: 3.5, em: 0 }, ref: { chapter: 3, table: '۳-۱۶', page: 18 } as Ref },
    explorationOffshore: { label: 'چاه اکتشافی دریا', rate: 95_000, share: 0.55, days: 300, daysRange: [230, 350], split: { material: 16, services: 23, rig: 55, logistics: 5.5, em: 0 }, ref: { chapter: 3, table: '۳-۱۷', page: 19 } as Ref },
  },
  /** جدول ۳-۸: a few common corrections (percent of the named part) */
  corrections: [
    { key: 'hp10', label: 'کالای چاه‌های پرفشار بالای ۱۰ ksi', part: 'material', pct: 95 },
    { key: 'hp15', label: 'کالای چاه‌های پرفشار بالای ۱۵ ksi', part: 'material', pct: 230 },
    { key: 'cra', label: 'متریال CRA (شوری و اکسیژن بالا)', part: 'material', pct: 50 },
    { key: 'inconel', label: 'اینکونل (H2S بالا و فشار زیاد)', part: 'material', pct: 100 },
    { key: 'esp', label: 'پمپ درون‌چاهی (ESP)', part: 'material', pct: 15 },
    { key: 'rig2500', label: 'دکل ۲۵۰۰ اسب بخار', part: 'rig', pct: 10 },
    { key: 'directional', label: 'حفاری انحرافی', part: 'services', pct: 25 },
    { key: 'workover', label: 'چاه تعمیراتی', part: 'rigServices', pct: 20 },
  ],
  /** جدول ۳-۵ (نمونه): drilling days of a development well in NISOC fields */
  nisocFieldDays: [
    ['آغاجاری — آسماری', 2800, 125], ['آغاجاری — بنگستان', 2800, 180], ['اهواز — آسماری', 3200, 100], ['اهواز — بنگستان', 4500, 160],
    ['بی‌بی حکیمه — آسماری', 2300, 120], ['گچساران — آسماری', 2800, 110], ['گچساران — بنگستان', 2900, 160], ['مارون — آسماری', 3850, 140],
    ['مارون — بنگستان', 3950, 190], ['کرنج — آسماری', 3050, 150], ['پازنان — آسماری', 2700, 120], ['منصوری — آسماری', 2400, 90],
    ['رگ سفید — آسماری', 2800, 110], ['شادگان — آسماری', 3250, 130], ['کوپال — آسماری', 3800, 220], ['کارون — آسماری', 3900, 160],
  ] as [string, number, number][],
}

// ===================================================================================================== chapter 5
/** فصل پنجم: واحدهای فرآورش نفت خام و نمک‌زدایی — ویرایش اول، بهمن ۱۳۹۶ (USD) */
export const CH5 = {
  edition: { year: 1396, gregorian: 2018, currency: 'USD' as const },
  note: 'تجهیزات اصلی واحد و تأسیسات جانبی؛ مخازن ذخیره بیش از ظرفیت متعارف، خطوط انتقال و پست‌های برق جدا هستند.',
  /** جدول ۵-۸: sweet-crude processing unit, total thousand USD by capacity (bpd), separator pressure (psi), GOR (scf/bbl), export head */
  processing: {
    bpd: [25_000, 50_000, 75_000], psi: [700, 180, 75], gor: [2000, 4000, 6000, 8000],
    /** [bpd][psi][gor] */
    head50: [
      [[18_193, 19_529, 20_870, 22_235], [14_978, 16_314, 18_068, 20_734], [14_353, 16_002, 17_635, 19_995]],
      [[25_193, 27_899, 30_861, 36_702], [19_655, 23_527, 27_491, 31_733], [18_686, 22_982, 25_966, 30_514]],
      [[33_172, 37_124, 47_043, 56_860], [24_826, 31_528, 38_304, 45_214], [23_687, 29_531, 36_421, 42_035]],
    ],
    head100: [
      [[19_314, 20_651, 21_992, 23_356], [16_099, 17_435, 19_189, 21_856], [15_474, 17_123, 18_757, 21_116]],
      [[29_547, 32_253, 35_215, 41_057], [24_009, 27_881, 31_845, 36_087], [23_040, 27_336, 30_320, 34_868]],
      [[38_727, 42_679, 52_599, 62_416], [30_381, 37_084, 43_860, 50_769], [29_242, 35_087, 41_977, 47_590]],
    ],
    split: { vesselsFlaresRotary: 21, otherMech: 19, electrical: 7, instrument: 18, construction: 32, em: 3 },
    ref: { chapter: 5, table: '۵-۸', page: 11 } as Ref,
  },
}

/** desalting unit (two desalters at 50 % each, two crude heaters, one water heater): total thousand USD (جدول ۵-۱۳) */
export const CH5_DESALT = {
  bpd: [35_000, 40_000, 45_000, 50_000, 55_000],
  /** by API band: ≥31.5, 25–31.5, 15–25, ≤15 */
  apiBands: ['≥31.5', '25–31.5', '15–25', '≤15'],
  totalKusd: [
    [20_020, 22_700, 25_362, 28_010, 30_644], [20_823, 23_617, 26_394, 29_156, 31_905],
    [21_358, 24_228, 27_082, 29_920, 32_746], [22_026, 24_992, 27_941, 30_876, 33_796],
  ],
  split: { desalterHeaters: 24, otherMech: 29, electrical: 9, instrument: 16, construction: 20, em: 2 },
  ref: { chapter: 5, table: '۵-۱۳', page: 19 } as Ref,
}
/** central processing facility (CPF) for API > 31.5: total thousand USD (جداول ۵-۱۵، ۵-۲۳، ۵-۳۱) */
export const CH5_CPF = {
  bpd: [25_000, 50_000, 75_000], psi: [700, 180, 75], gor: [2000, 4000, 6000, 8000],
  head50: [
    [[23_624, 24_529, 25_438, 26_362], [21_446, 22_351, 23_539, 25_346], [21_022, 22_140, 23_246, 24_845]],
    [[38_753, 40_586, 42_593, 46_550], [35_001, 37_624, 40_310, 43_184], [34_345, 37_255, 39_277, 42_358]],
    [[54_271, 56_948, 63_667, 70_318], [48_617, 53_157, 57_747, 62_428], [47_845, 51_804, 56_472, 60_274]],
  ],
  head100: [
    [[24_384, 25_289, 26_197, 27_122], [22_206, 23_111, 24_299, 26_105], [21_782, 22_899, 24_006, 25_604]],
    [[41_703, 43_536, 45_543, 49_500], [37_951, 40_574, 43_259, 46_133], [37_295, 40_205, 42_227, 45_307]],
    [[58_034, 60_711, 67_431, 74_081], [52_380, 56_920, 61_511, 66_191], [51_608, 55_568, 60_235, 64_038]],
  ],
  /** heavier crude: the guide's own tables for 25–31.5 run about 2 % higher at 25 kbpd; the lower bands follow the desalting tables' trend */
  apiFactor: [1, 1.02, 1.035, 1.05],
  split: { vesselsDesalterHeatersRotary: 31, otherMech: 20, electrical: 8, instrument: 9, construction: 30, em: 2 },
  ref: { chapter: 5, table: '۵-۱۵ تا ۵-۳۸', page: 23 } as Ref,
  /** جدول ۵-۳۹: stripper +30–50 % of mechanical goods; NACE up to +15 % of mechanical; rocky ground up to +25 % of construction */
  corrections: { stripperMechPct: [30, 50] as [number, number], naceMechPct: 15, rockyConstructionPct: 25 },
}
