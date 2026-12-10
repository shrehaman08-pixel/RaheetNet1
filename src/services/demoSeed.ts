import type {
  Coordinates,
  HazardZone,
  RoadCorridor,
  SupplyCategory,
  Vehicle,
  Warehouse,
} from '../types/domain';

export const SUPPLY_WEIGHTS_KG: Record<SupplyCategory, number> = {
  water_liters: 1,
  food_kits: 4,
  medical_kits: 3,
  tarpaulins: 2.5,
  blankets: 1.5,
  baby_formula: 1,
};

export interface KnownLocation {
  id: string;
  name: string;
  coordinates: Coordinates;
  aliases: string[];
}

export const KNOWN_LOCATIONS: KnownLocation[] = [
  {
    id: 'loc-vizag',
    name: 'Visakhapatnam',
    coordinates: { lat: 17.6868, lng: 83.2185 },
    aliases: ['visakhapatnam', 'vizag', 'vishakhapatnam', 'विशाखापत्तनम', 'విశాఖపట్నం'],
  },
  {
    id: 'loc-kakinada',
    name: 'Kakinada',
    coordinates: { lat: 16.9891, lng: 82.2475 },
    aliases: ['kakinada', 'काकीनाडा', 'काकिनाडा', 'కాకినాడ'],
  },
  {
    id: 'loc-rajahmundry',
    name: 'Rajahmundry',
    coordinates: { lat: 17.0005, lng: 81.804 },
    aliases: ['rajahmundry', 'rajamahendravaram', 'राजमुंदरी', 'రాజమండ్రి', 'రాజమహేంద్రవరం'],
  },
  {
    id: 'loc-vijayawada',
    name: 'Vijayawada',
    coordinates: { lat: 16.5062, lng: 80.648 },
    aliases: ['vijayawada', 'विजयवाड़ा', 'విజయవాడ'],
  },
  {
    id: 'loc-machilipatnam',
    name: 'Machilipatnam',
    coordinates: { lat: 16.1875, lng: 81.1389 },
    aliases: ['machilipatnam', 'मछलीपट्टनम', 'మచిలీపట్నం'],
  },
  {
    id: 'loc-amalapuram',
    name: 'Amalapuram',
    coordinates: { lat: 16.5787, lng: 82.0061 },
    aliases: ['amalapuram', 'अमलापुरम', 'అమలాపురం'],
  },
  {
    id: 'loc-srikakulam',
    name: 'Srikakulam',
    coordinates: { lat: 18.2949, lng: 83.8938 },
    aliases: ['srikakulam', 'श्रीकाकुलम', 'శ్రీకాకుళం'],
  },
];

export const DEMO_CORRIDORS: RoadCorridor[] = [
  {
    id: 'corr-nh16-coastal',
    name: 'NH-16 Coastal Highway (Visakhapatnam–Kakinada)',
    fromLocation: 'Visakhapatnam',
    toLocation: 'Kakinada',
    elevationProfile: 'coastal_low',
    waypoints: [
      { lat: 17.71, lng: 83.28 },
      { lat: 17.35, lng: 82.65 },
      { lat: 16.9891, lng: 82.2475 },
    ],
    baseDistanceKm: 142,
    baseDurationMinutes: 175,
  },
  {
    id: 'corr-raj-kak-lowland',
    name: 'SH-216 Direct Lowland Road (Rajahmundry–Kakinada)',
    fromLocation: 'Rajahmundry',
    toLocation: 'Kakinada',
    elevationProfile: 'coastal_low',
    waypoints: [
      { lat: 17.015, lng: 81.79 },
      { lat: 16.995, lng: 82.06 },
      { lat: 16.9891, lng: 82.2475 },
    ],
    baseDistanceKm: 56,
    baseDurationMinutes: 65,
  },
  {
    id: 'corr-inland-elevated',
    name: 'SH-40 Elevated Inland Bypass (Rajahmundry–Kakinada)',
    fromLocation: 'Rajahmundry',
    toLocation: 'Kakinada',
    elevationProfile: 'inland_elevated',
    waypoints: [
      { lat: 17.015, lng: 81.79 },
      { lat: 17.16, lng: 82.05 },
      { lat: 16.9891, lng: 82.2475 },
    ],
    baseDistanceKm: 74,
    baseDurationMinutes: 88,
  },
  {
    id: 'corr-godavari-bridge',
    name: 'Godavari River Causeway (Rajahmundry–Amalapuram)',
    fromLocation: 'Rajahmundry',
    toLocation: 'Amalapuram',
    elevationProfile: 'river_bridge',
    waypoints: [
      { lat: 17.015, lng: 81.79 },
      { lat: 16.79, lng: 81.91 },
      { lat: 16.5787, lng: 82.0061 },
    ],
    baseDistanceKm: 64,
    baseDurationMinutes: 82,
  },
  {
    id: 'corr-delta-coastal',
    name: 'NH-65 Delta Coastal Road (Vijayawada–Machilipatnam)',
    fromLocation: 'Vijayawada',
    toLocation: 'Machilipatnam',
    elevationProfile: 'coastal_low',
    waypoints: [
      { lat: 16.52, lng: 80.63 },
      { lat: 16.34, lng: 80.9 },
      { lat: 16.1875, lng: 81.1389 },
    ],
    baseDistanceKm: 72,
    baseDurationMinutes: 95,
  },
  {
    id: 'corr-inland-south',
    name: 'SH-10 Inland High Corridor (Vijayawada–Amalapuram)',
    fromLocation: 'Vijayawada',
    toLocation: 'Amalapuram',
    elevationProfile: 'inland_elevated',
    waypoints: [
      { lat: 16.52, lng: 80.63 },
      { lat: 16.65, lng: 81.32 },
      { lat: 16.5787, lng: 82.0061 },
    ],
    baseDistanceKm: 162,
    baseDurationMinutes: 195,
  },
  {
    id: 'corr-north-nh16',
    name: 'NH-16 North Ridge (Visakhapatnam–Srikakulam)',
    fromLocation: 'Visakhapatnam',
    toLocation: 'Srikakulam',
    elevationProfile: 'inland_elevated',
    waypoints: [
      { lat: 17.71, lng: 83.28 },
      { lat: 18.02, lng: 83.58 },
      { lat: 18.2949, lng: 83.8938 },
    ],
    baseDistanceKm: 108,
    baseDurationMinutes: 120,
  },
];

export function createSeedWarehouses(): Warehouse[] {
  return [
    {
      id: 'wh-vizag',
      name: 'Visakhapatnam Port Relief Hub',
      locationName: 'Visakhapatnam',
      coordinates: { lat: 17.71, lng: 83.28 },
      stock: {
        water_liters: {
          item: 'water_liters',
          totalUnits: 5000,
          reservedUnits: 0,
          weightKgPerUnit: 1,
        },
        food_kits: { item: 'food_kits', totalUnits: 800, reservedUnits: 0, weightKgPerUnit: 4 },
        medical_kits: {
          item: 'medical_kits',
          totalUnits: 400,
          reservedUnits: 0,
          weightKgPerUnit: 3,
        },
        tarpaulins: { item: 'tarpaulins', totalUnits: 500, reservedUnits: 0, weightKgPerUnit: 2.5 },
        blankets: { item: 'blankets', totalUnits: 600, reservedUnits: 0, weightKgPerUnit: 1.5 },
        baby_formula: {
          item: 'baby_formula',
          totalUnits: 250,
          reservedUnits: 0,
          weightKgPerUnit: 1,
        },
      },
    },
    {
      id: 'wh-rajahmundry',
      name: 'Rajahmundry Inland Depot',
      locationName: 'Rajahmundry',
      coordinates: { lat: 17.015, lng: 81.79 },
      stock: {
        water_liters: {
          item: 'water_liters',
          totalUnits: 6000,
          reservedUnits: 0,
          weightKgPerUnit: 1,
        },
        food_kits: { item: 'food_kits', totalUnits: 1000, reservedUnits: 0, weightKgPerUnit: 4 },
        medical_kits: {
          item: 'medical_kits',
          totalUnits: 350,
          reservedUnits: 0,
          weightKgPerUnit: 3,
        },
        tarpaulins: { item: 'tarpaulins', totalUnits: 600, reservedUnits: 0, weightKgPerUnit: 2.5 },
        blankets: { item: 'blankets', totalUnits: 700, reservedUnits: 0, weightKgPerUnit: 1.5 },
        baby_formula: {
          item: 'baby_formula',
          totalUnits: 300,
          reservedUnits: 0,
          weightKgPerUnit: 1,
        },
      },
    },
    {
      id: 'wh-vijayawada',
      name: 'Vijayawada Central Depot',
      locationName: 'Vijayawada',
      coordinates: { lat: 16.52, lng: 80.63 },
      stock: {
        water_liters: {
          item: 'water_liters',
          totalUnits: 8000,
          reservedUnits: 0,
          weightKgPerUnit: 1,
        },
        food_kits: { item: 'food_kits', totalUnits: 1200, reservedUnits: 0, weightKgPerUnit: 4 },
        medical_kits: {
          item: 'medical_kits',
          totalUnits: 500,
          reservedUnits: 0,
          weightKgPerUnit: 3,
        },
        tarpaulins: { item: 'tarpaulins', totalUnits: 800, reservedUnits: 0, weightKgPerUnit: 2.5 },
        blankets: { item: 'blankets', totalUnits: 900, reservedUnits: 0, weightKgPerUnit: 1.5 },
        baby_formula: {
          item: 'baby_formula',
          totalUnits: 400,
          reservedUnits: 0,
          weightKgPerUnit: 1,
        },
      },
    },
  ];
}

export function createSeedVehicles(): Vehicle[] {
  return [
    {
      id: 'veh-truck-1',
      callSign: 'TRUCK-ALPHA-1',
      type: 'truck',
      coordinates: { lat: 17.705, lng: 83.27 },
      locationName: 'Visakhapatnam Port Hub',
      capacityKg: 3500,
      maxWadingDepthCm: 35,
      maxWindToleranceKmh: 80,
      fuelPercent: 90,
      rangeKm: 420,
      status: 'available',
    },
    {
      id: 'veh-4x4-1',
      callSign: 'SUV-4X4-BRAVO',
      type: 'suv_4x4',
      coordinates: { lat: 17.01, lng: 81.81 },
      locationName: 'Rajahmundry Inland Depot',
      capacityKg: 1500,
      maxWadingDepthCm: 75,
      maxWindToleranceKmh: 105,
      fuelPercent: 92,
      rangeKm: 480,
      status: 'available',
    },
    {
      id: 'veh-amb-1',
      callSign: 'AMBULANCE-CHARLIE',
      type: 'ambulance',
      coordinates: { lat: 16.98, lng: 82.18 },
      locationName: 'Kakinada Forward Staging',
      capacityKg: 900,
      maxWadingDepthCm: 45,
      maxWindToleranceKmh: 90,
      fuelPercent: 80,
      rangeKm: 340,
      status: 'available',
    },
    {
      id: 'veh-truck-2',
      callSign: 'TRUCK-DELTA-2',
      type: 'truck',
      coordinates: { lat: 16.51, lng: 80.65 },
      locationName: 'Vijayawada Central Depot',
      capacityKg: 4000,
      maxWadingDepthCm: 35,
      maxWindToleranceKmh: 80,
      fuelPercent: 95,
      rangeKm: 500,
      status: 'available',
    },
    {
      id: 'veh-4x4-2',
      callSign: 'SUV-4X4-ECHO',
      type: 'suv_4x4',
      coordinates: { lat: 16.53, lng: 80.66 },
      locationName: 'Vijayawada Central Depot',
      capacityKg: 1600,
      maxWadingDepthCm: 75,
      maxWindToleranceKmh: 105,
      fuelPercent: 86,
      rangeKm: 460,
      status: 'available',
    },
  ];
}

export function createSeedHazards(): HazardZone[] {
  const now = new Date().toISOString();
  return [
    {
      id: 'haz-cyclone-nh16-surge',
      name: 'Cyclone Vayu-26 Coastal Storm Surge (Tuni–Kakinada)',
      center: { lat: 17.35, lng: 82.65 },
      radiusKm: 20,
      severity: 'extreme',
      hazardType: 'flood',
      floodDepthCm: 62,
      windSpeedKmh: 92,
      blockedCorridors: ['corr-nh16-coastal'],
      description:
        'Storm surge and 62 cm tidal flooding along NH-16 Coastal Highway between Visakhapatnam and Kakinada; 92 km/h crosswinds.',
      active: true,
      updatedAt: now,
    },
    {
      id: 'haz-samalkot-lowland-flood',
      name: 'Samalkot Canal Overflow (SH-216 Lowland Road)',
      center: { lat: 16.995, lng: 82.06 },
      radiusKm: 10,
      severity: 'severe',
      hazardType: 'flood',
      floodDepthCm: 54,
      windSpeedKmh: 86,
      blockedCorridors: ['corr-raj-kak-lowland'],
      description:
        'Canal breach submerged SH-216 Direct Lowland Road with 54 cm rushing water and 86 km/h gusts.',
      active: true,
      updatedAt: now,
    },
    {
      id: 'haz-delta-squall',
      name: 'Machilipatnam Delta Squall Band',
      center: { lat: 16.28, lng: 80.98 },
      radiusKm: 14,
      severity: 'moderate',
      hazardType: 'cyclone_wind',
      floodDepthCm: 22,
      windSpeedKmh: 68,
      blockedCorridors: [],
      description:
        'Moderate cyclone rainband with 22 cm standing water and 68 km/h gusts near Machilipatnam.',
      active: true,
      updatedAt: now,
    },
  ];
}

export interface DemoSosPreset {
  id: string;
  label: string;
  language: 'en' | 'hi' | 'te';
  text: string;
  expectedOutcome: string;
}

export const DEMO_SOS_PRESETS: DemoSosPreset[] = [
  {
    id: 'preset-en-veto-replan',
    label: 'EN: Kakinada Cyclone (Veto -> Re-plan)',
    language: 'en',
    text: 'Urgent SOS from Kakinada shelter: 85 people including 12 infants and 18 elderly stranded by flooding. Need 300 liters water, 60 food kits, and 25 medical kits immediately.',
    expectedOutcome:
      'Coastal NH-16 vetoed by Safety Guardian; re-planned via Elevated Inland Bypass.',
  },
  {
    id: 'preset-hi-high-risk',
    label: 'HI: Machilipatnam (High-Risk Human Gate)',
    language: 'hi',
    text: 'मछलीपट्टनम में बाढ़ से 60 लोग फंसे हैं जिनमें बुजुर्ग और घायल शामिल हैं। तुरंत 200 लीटर पानी, 50 खाने के पैकेट और 20 मेडिकल किट भेजें।',
    expectedOutcome: 'Moderate squall sets riskLevel=high; awaits signed-in Coordinator approval.',
  },
  {
    id: 'preset-te-auto-dispatch',
    label: 'TE: Srikakulam Relief (Low-Risk Auto-Dispatch)',
    language: 'te',
    text: 'శ్రీకాకుళం శిబిరంలో 40 మందికి తక్షణమే 150 లీటర్ల నీరు, 30 ఆహార కిట్లు మరియు 20 దుప్పట్లు పంపండి.',
    expectedOutcome: 'Clear inland north ridge corridor; low-risk auto-dispatched immediately.',
  },
];
