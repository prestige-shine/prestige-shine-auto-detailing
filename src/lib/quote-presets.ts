export const CERAMIC_PACKAGE_OPTIONS = [
  {
    key: "ceramic-prestige-protection",
    label: "Prestige Protection",
    product: "Gtechniq Crystal Serum Light + EXO",
    protection: "Up to 5 years of protection",
    registration: undefined,
    flagship: false,
  },
  {
    key: "ceramic-prestige-premium",
    label: "Prestige Premium",
    product: "System X Pro+",
    protection: "6-year warranty",
    registration: "Eligible for CARFAX registration",
    flagship: false,
  },
  {
    key: "ceramic-prestige-elite",
    label: "Prestige Elite",
    product: "Gtechniq Crystal Serum Ultra + EXO",
    protection: "9-year manufacturer guarantee",
    registration: undefined,
    flagship: true,
  },
] as const;

export type CeramicPackageKey =
  (typeof CERAMIC_PACKAGE_OPTIONS)[number]["key"];

const LEGACY_CERAMIC_QUOTE_KEYS = new Set([
  "ceramic-3",
  "ceramic-6",
  "ceramic-correction",
]);

export const SERVICE_TIER_QUOTE_PRESETS: Readonly<
  Record<string, string | null>
> = {
  interior: "interior",
  exterior: "exterior",
  packages: "full",
  ceramic: null,
  "paint-protection": "combo",
  "paint-correction": "paint-correction",
};

export function getServiceQuotePresetKey(
  tierId: string,
  ceramicPackageKey?: string,
): string | undefined {
  if (tierId === "ceramic") {
    const currentPackage = CERAMIC_PACKAGE_OPTIONS.find(
      (option) => option.key === ceramicPackageKey,
    );

    if (currentPackage) return currentPackage.key;
    if (ceramicPackageKey && LEGACY_CERAMIC_QUOTE_KEYS.has(ceramicPackageKey)) {
      return ceramicPackageKey;
    }

    return undefined;
  }

  return SERVICE_TIER_QUOTE_PRESETS[tierId] ?? undefined;
}
