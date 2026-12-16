export const CERAMIC_PACKAGE_OPTIONS = [
  { key: "ceramic-3", label: "3-Year Ceramic Protection" },
  { key: "ceramic-6", label: "System X 6-Year Ceramic Coating" },
  { key: "ceramic-correction", label: "Correction + 6-Year Ceramic" },
] as const;

export type CeramicPackageKey =
  (typeof CERAMIC_PACKAGE_OPTIONS)[number]["key"];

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
    return CERAMIC_PACKAGE_OPTIONS.find(
      (option) => option.key === ceramicPackageKey,
    )?.key;
  }

  return SERVICE_TIER_QUOTE_PRESETS[tierId] ?? undefined;
}
