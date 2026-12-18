import {
  CERAMIC_PACKAGE_OPTIONS,
  type CeramicPackageKey,
} from "./quote-presets.ts";

/**
 * PRICING CONFIGURATION
 * -----------------------------------------------------------
 * Single source of truth for every price shown on the website.
 * Business owners can update any number/label below without
 * touching application logic.
 */

export const VEHICLE_SIZES = [
  { key: "car", label: "Cars", examples: "Civic, Corolla, Elantra, Camry" },
  {
    key: "compact-suv",
    label: "Small SUVs / Crossovers",
    examples:
      "Mitsubishi RVR, Hyundai Kona, Kia Seltos, Kia Soul, Hyundai Venue, Nissan Kicks",
  },
  {
    key: "midsize-suv",
    label: "Regular / Mid-Size SUVs",
    examples:
      "Honda CR-V, Hyundai Tucson, Toyota RAV4, Kia Sportage, Nissan Rogue, Mazda CX-5, Hyundai Santa Fe",
  },
  {
    key: "large-suv",
    label: "Large / 3-Row SUVs",
    examples:
      "Honda Pilot, Toyota Highlander, Hyundai Palisade, Kia Telluride, Chevrolet Tahoe, GMC Yukon",
  },
  {
    key: "xl-suv",
    label: "XL SUVs",
    examples: "Chevrolet Suburban, GMC Yukon XL, Ford Expedition MAX",
  },
  {
    key: "small-mid-pickup",
    label: "Small / Mid-Size Pickup Trucks",
    examples:
      "Toyota Tacoma, Ford Ranger, GMC Canyon, Chevrolet Colorado, Nissan Frontier",
  },
  {
    key: "full-size-pickup",
    label: "Full-Size Pickup Trucks",
    examples:
      "Ford F-150, Ram 1500, GMC Sierra 1500, Chevrolet Silverado 1500, Toyota Tundra",
  },
  {
    key: "hd-truck",
    label: "Heavy-Duty Trucks",
    examples:
      "Ford F-250/F-350, Ram 2500/3500, GMC Sierra 2500/3500, Chevrolet Silverado 2500/3500",
  },
] as const;

export type VehicleSizeKey = (typeof VEHICLE_SIZES)[number]["key"];
type VehicleSizePriceTable = Record<VehicleSizeKey, number>;

const EXISTING_FULL_DETAIL_PRICES = {
  car: 200,
  "compact-suv": 225,
  "midsize-suv": 275,
  "large-suv": 300,
  "xl-suv": 350,
  "small-mid-pickup": 300,
  "full-size-pickup": 300,
  "hd-truck": 350,
} satisfies VehicleSizePriceTable;

const UPDATED_FULL_DETAIL_PRICES = {
  car: 200,
  "compact-suv": 225,
  "midsize-suv": 250,
  "large-suv": 300,
  "xl-suv": 350,
  "small-mid-pickup": 250,
  "full-size-pickup": 300,
  "hd-truck": 350,
} satisfies VehicleSizePriceTable;

const ceramicPackageStartingPrices = {
  "ceramic-prestige-protection": 1000,
  "ceramic-prestige-premium": 1200,
  "ceramic-prestige-elite": 1450,
} satisfies Record<CeramicPackageKey, number>;

const ceramicPackagesStartingAt = Math.min(
  ...Object.values(ceramicPackageStartingPrices),
);

export const PRICING_CONFIG = {
  currency: "$",

  /** Full Detail — switch on the Moncton calendar date in effect. */
  fullDetail: {
    effectiveDate: "2027-01-01",
    timezone: "America/Moncton",
    beforeEffectiveDate: EXISTING_FULL_DETAIL_PRICES,
    onOrAfterEffectiveDate: UPDATED_FULL_DETAIL_PRICES,
  },

  /** Preserve the existing estimator amounts for these separate services. */
  unchangedDetailServices: EXISTING_FULL_DETAIL_PRICES,

  /** Full Detail + Paint Enhancement combo — starting price by vehicle size. */
  combo: {
    car: 450,
    "compact-suv": 475,
    "midsize-suv": 550,
    "large-suv": 600,
    "xl-suv": 700,
    "small-mid-pickup": 600,
    "full-size-pickup": 600,
    "hd-truck": 700,
  } satisfies VehicleSizePriceTable,

  /** Flat starting prices for correction services. */
  paintEnhancement: 300,
  paintCorrection2Step: 600,
  paintCorrectionAdvanced: 900,
  ceramicPackagesStartingAt,
  ceramicPackageStartingPrices,

  /** Optional add-on services. */
addOns: {
  "engine-bay": 89,
  headlight: 59,
  "leather-conditioning": 79,
  "ceramic-wheel-coating": 149,
},

  /** Each reported vehicle-condition issue adds this much. */
  conditionSurcharge: 25,
  heavyConditions: ["Heavy Pet Hair", "Smoke Odor", "Mold or Mildew", "Heavy Dirt or Mud"],
  heavyConditionSurcharge: 35,

  /** Upper end of the estimate range as a multiple of the starting price. */
  rangeUpperMultiplier: 1.25,

  /** Standard disclaimers used across the site. */
  notes: {
    fullDetail:
      "All prices are starting prices. Final quotations depend on vehicle size and condition. Excessive pet hair, staining, heavy soiling, or unusually neglected vehicles may cost more.",
    startingPrices:
      "All prices are starting prices. Final quotations depend on vehicle size and condition.",
    correction:
      "Paint enhancement and correction pricing depends on vehicle size and paint condition. An in-person inspection or photo assessment may be required before a final quote is confirmed.",
    estimate:
      "All prices are starting prices. Final quotations depend on vehicle size and condition. Final pricing is confirmed after reviewing any additional factors that may affect the scope of work.",
    ceramic:
      "Ceramic coating packages are custom quotes. Final pricing depends on the selected package, vehicle size, paint condition, and preparation required. Warranty and guarantee claims are subject to applicable manufacturer terms, registration, and maintenance requirements.",
  },
} as const;

function getMonctonCalendarDate(date: Date) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: PRICING_CONFIG.fullDetail.timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const year = parts.find((part) => part.type === "year")?.value;
  const month = parts.find((part) => part.type === "month")?.value;
  const day = parts.find((part) => part.type === "day")?.value;

  if (!year || !month || !day) {
    throw new Error("Could not determine the current date in America/Moncton.");
  }

  return `${year}-${month}-${day}`;
}

export function getFullDetailStartingPrices(now = new Date()) {
  const currentDate = getMonctonCalendarDate(now);
  return currentDate >= PRICING_CONFIG.fullDetail.effectiveDate
    ? PRICING_CONFIG.fullDetail.onOrAfterEffectiveDate
    : PRICING_CONFIG.fullDetail.beforeEffectiveDate;
}

export function getFullDetailStartingPrice(now = new Date()) {
  return Math.min(...Object.values(getFullDetailStartingPrices(now)));
}

export function getFullDetailPriceRows(now = new Date()) {
  const prices = getFullDetailStartingPrices(now);
  return VEHICLE_SIZES.map(({ key, label, examples }) => ({
    key,
    label,
    examples,
    price: prices[key],
  }));
}

export function getFullDetailPriceSummary(now = new Date()) {
  return getFullDetailPriceRows(now)
    .map(
      ({ label, price }) => `${label} from ${formatPrice(price)} CAD`,
    )
    .join("; ");
}

const LEGACY_CERAMIC_SERVICE_KEYS = [
  "ceramic-3",
  "ceramic-6",
  "ceramic-correction",
] as const;

const CERAMIC_SERVICE_KEYS = new Set<string>([
  ...CERAMIC_PACKAGE_OPTIONS.map((option) => option.key),
  ...LEGACY_CERAMIC_SERVICE_KEYS,
]);

export function getCeramicPackageStartingPrice(key?: string) {
  const option = CERAMIC_PACKAGE_OPTIONS.find(
    (packageOption) => packageOption.key === key,
  );

  return option
    ? PRICING_CONFIG.ceramicPackageStartingPrices[option.key]
    : PRICING_CONFIG.ceramicPackagesStartingAt;
}

/** Starting price used by the estimator, keyed by service option. */
function servicePrice(
  key: string,
  size: VehicleSizeKey,
  fullDetailPrices: VehicleSizePriceTable,
): number | null {
  const c = PRICING_CONFIG;
  if (CERAMIC_SERVICE_KEYS.has(key)) return null;

  switch (key) {
    case "full":
      return fullDetailPrices[size];
    case "interior":
    case "exterior":
    case "maintenance":
      return c.unchangedDetailServices[size];
    case "combo":
      return c.combo[size];
    case "paint-enhancement":
      return c.paintEnhancement;
    case "paint-correction":
      return c.paintCorrection2Step;
    case "paint-correction-advanced":
      return c.paintCorrectionAdvanced;
    default:
      return c.addOns[key as keyof typeof c.addOns] ?? null;
  }
}

export type EstimateInput = {
  /** Optional — when unknown we show a range covering every vehicle size. */
  vehicleSize?: VehicleSizeKey | null;
  services: string[];
  addons?: string[];
  conditions: string[];
};

export type EstimateResult = {
  vehicleSizeLabel: string;
  serviceLabel: string;
  requiresCustomQuote: boolean;
  isRange: boolean;
  low: number;
  high: number;
  breakdown: { label: string; amount: number }[];
};

const SERVICE_LABELS: Record<string, string> = {
  full: "Full Detail",
  interior: "Interior Detail",
  exterior: "Exterior Detail",
  maintenance: "Maintenance Detail",
  combo: "Full Detail + Paint Enhancement",
  "paint-enhancement": "1-Step Paint Enhancement",
  "paint-correction": "2-Step Paint Correction",
  "paint-correction-advanced": "Advanced / Multi-Stage Paint Correction",
  "ceramic-prestige-protection": "Prestige Protection",
  "ceramic-prestige-premium": "Prestige Premium",
  "ceramic-prestige-elite": "Prestige Elite",
  "ceramic-3": "3-Year Ceramic Protection",
  "ceramic-6": "System X 6-Year Ceramic Coating",
  "ceramic-correction": "Correction + 6-Year Ceramic",
  "engine-bay": "Engine Bay Detail",
  headlight: "Headlight Restoration",
  other: "Custom request",
};

export function serviceLabel(key: string) {
  return SERVICE_LABELS[key] ?? key;
}

function totalForSize(
  services: string[],
  size: VehicleSizeKey,
  fullDetailPrices: VehicleSizePriceTable,
) {
  // The combo already contains the full detail and a 1-step enhancement.
  const hasCombo = services.includes("combo");
  const counted = services.filter((s) => {
    if (hasCombo && (s === "full" || s === "interior" || s === "exterior" || s === "maintenance" || s === "paint-enhancement")) return false;
    if (services.includes("full") && (s === "interior" || s === "exterior" || s === "maintenance")) return false;
    if (services.includes("ceramic-correction") && (s === "ceramic-6" || s === "ceramic-3")) return false;
    return true;
  });
  let sum = 0;
  for (const s of counted) {
    sum += servicePrice(s, size, fullDetailPrices) ?? 0;
  }
  return sum;
}

export function calculateEstimate(
  input: EstimateInput,
  now = new Date(),
): EstimateResult {
  const cfg = PRICING_CONFIG;
  const fullDetailPrices = getFullDetailStartingPrices(now);
  const sizes: VehicleSizeKey[] = input.vehicleSize
    ? [input.vehicleSize]
    : (VEHICLE_SIZES.map((v) => v.key) as VehicleSizeKey[]);

  const totals = sizes.map((s) =>
    totalForSize(input.services, s, fullDetailPrices),
  );
  const baseLow = Math.min(...totals);
  const baseHigh = Math.max(...totals);

  let conditionTotal = 0;
  for (const c of input.conditions) {
    conditionTotal += (cfg.heavyConditions as readonly string[]).includes(c)
      ? cfg.heavyConditionSurcharge
      : cfg.conditionSurcharge;
  }

const addonTotal = (input.addons ?? []).reduce(
  (sum, key) => sum + (cfg.addOns[key as keyof typeof cfg.addOns] ?? 0),
  0,
);

const low = baseLow + addonTotal + conditionTotal;
const high =
  Math.round(baseHigh * cfg.rangeUpperMultiplier) +
  addonTotal +
  conditionTotal;

  const priced = input.services.filter(
    (s) =>
      servicePrice(s, sizes[0], fullDetailPrices) !== null ||
      CERAMIC_SERVICE_KEYS.has(s),
  );
  const serviceLabelText = priced.length
    ? priced.map(serviceLabel).join(" + ")
    : "Custom request";

 const breakdown = [
  { label: `${serviceLabelText} — starting base`, amount: baseLow },

  ...(input.addons ?? []).map((key) => ({
    label: serviceLabel(key),
    amount: cfg.addOns[key as keyof typeof cfg.addOns] ?? 0,
  })),

  ...(conditionTotal
    ? [
        {
          label: `Vehicle condition (${input.conditions.length} noted)`,
          amount: conditionTotal,
        },
      ]
    : []),
];

  return {
    vehicleSizeLabel: input.vehicleSize
      ? VEHICLE_SIZES.find((v) => v.key === input.vehicleSize)!.label
      : "All vehicle sizes",
    serviceLabel: serviceLabelText,
    requiresCustomQuote: input.services.some((s) =>
      CERAMIC_SERVICE_KEYS.has(s),
    ),
    isRange: !input.vehicleSize || high > low,
    low,
    high,
    breakdown,
  };
}

export function formatPrice(n: number) {
  return `${PRICING_CONFIG.currency}${n.toLocaleString()}`;
}
