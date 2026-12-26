import {
  getCeramicPackageStartingPrice,
  getFullDetailStartingPrices,
  PRICING_CONFIG,
  VEHICLE_SIZES,
  type VehicleSizeKey,
} from "./pricing.ts";
import { CERAMIC_PACKAGE_OPTIONS } from "./quote-presets.ts";

export const SERVICE_PRESETS = [
  { key: "full", label: "Full detail", group: "Detailing", kind: "size" },
  { key: "combo", label: "Full detail + paint enhancement", group: "Detailing", kind: "size" },
  { key: "interior", label: "Interior detail", group: "Detailing", kind: "custom" },
  { key: "exterior", label: "Exterior detail", group: "Detailing", kind: "custom" },
  { key: "maintenance", label: "Maintenance detail", group: "Detailing", kind: "custom" },
  {
    key: "paint-enhancement",
    label: "1-step paint enhancement",
    group: "Paint correction",
    kind: "starting",
  },
  {
    key: "paint-correction",
    label: "2-step paint correction",
    group: "Paint correction",
    kind: "starting",
  },
  {
    key: "paint-correction-advanced",
    label: "Advanced / multi-stage paint correction",
    group: "Paint correction",
    kind: "starting",
  },
  ...CERAMIC_PACKAGE_OPTIONS.map((p) => ({
    key: p.key,
    label: p.label + " — " + p.product,
    group: "Ceramic coatings",
    kind: "custom-ceramic" as const,
  })),
  { key: "engine-bay", label: "Engine bay detail", group: "Add-ons", kind: "starting" },
  { key: "headlight", label: "Headlight restoration", group: "Add-ons", kind: "starting" },
  {
    key: "leather-conditioning",
    label: "Leather conditioning",
    group: "Add-ons",
    kind: "starting",
  },
  {
    key: "ceramic-wheel-coating",
    label: "Ceramic wheel coating",
    group: "Add-ons",
    kind: "starting",
  },
  { key: "tractor", label: "Tractor detailing", group: "Commercial / fleet", kind: "custom" },
  {
    key: "fleet",
    label: "Commercial / fleet detailing",
    group: "Commercial / fleet",
    kind: "custom",
  },
] as const;

export function validPriceDate(value: string) {
  const d = new Date(value + "T12:00:00Z");
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(+d) &&
    d.toISOString().slice(0, 10) === value
  );
}
export function servicePreset(key: string, size: VehicleSizeKey | "", priceDate: string) {
  const option = SERVICE_PRESETS.find((p) => p.key === key);
  if (!option) return null;
  const vehicle = VEHICLE_SIZES.find((v) => v.key === size);
  let price: number | null = null;
  let description: string = option.label;
  if (option.kind === "size") {
    if (!vehicle || (key === "full" && !validPriceDate(priceDate))) return null;
    price =
      key === "full"
        ? getFullDetailStartingPrices(new Date(priceDate + "T12:00:00Z"))[vehicle.key]
        : PRICING_CONFIG.combo[vehicle.key];
    description += " — " + vehicle.label;
  } else if (option.kind === "custom-ceramic") {
    price = getCeramicPackageStartingPrice(option.key);
  } else if (option.kind === "starting") {
    if (key === "paint-enhancement") price = PRICING_CONFIG.paintEnhancement;
    else if (key === "paint-correction") price = PRICING_CONFIG.paintCorrection2Step;
    else if (key === "paint-correction-advanced") price = PRICING_CONFIG.paintCorrectionAdvanced;
    else price = PRICING_CONFIG.addOns[key as keyof typeof PRICING_CONFIG.addOns] ?? null;
  }
  // Custom quotes may show a reference, but must never silently fill a binding price.
  const custom = option.kind === "custom" || option.kind === "custom-ceramic";
  return {
    description,
    referenceCents: price === null ? null : Math.round(price * 100),
    unitPrice: custom || price === null ? "" : price.toFixed(2),
    custom,
  };
}

export type PresetEditorLine = {
  key: number;
  description: string;
  quantity: string;
  price: string;
};
export function insertPresetLine(
  lines: PresetEditorLine[],
  nextKey: number,
  description: string,
  price: string,
) {
  const blank = lines.findIndex(
    (x) => !x.description.trim() && !x.price.trim() && x.quantity === "1",
  );
  if (blank >= 0)
    return {
      lines: lines.map((x, i) => (i === blank ? { ...x, description, price } : x)),
      nextKey,
    };
  if (lines.length >= 50) return { lines, nextKey };
  return {
    lines: [...lines, { key: nextKey, description, price, quantity: "1" }],
    nextKey: nextKey + 1,
  };
}
