import type { CeramicPackageKey } from "./quote-presets";

export const CHRISTMAS_CERAMIC_PROMOTION = {
  title: "Christmas Ceramic Coating Promotion",
  bookingDeadline: "December 31, 2026",
  installationWindow: "January or February 2027",
  depositAmount: 150,
  limitedAppointments: "Limited appointments available.",
  finalQuoteTerms: "Final quotes depend on vehicle size and paint condition.",
  warrantyTerms:
    "Warranty and guarantee claims are subject to applicable manufacturer terms, registration, and maintenance requirements.",
  credentials: "Prestige Shine is Gtechniq Accredited and System X Certified.",
  startingPrices: {
    "ceramic-prestige-protection": 950,
    "ceramic-prestige-premium": 1100,
    "ceramic-prestige-elite": 1250,
  } satisfies Record<CeramicPackageKey, number>,
  images: {
    overview:
      "/images/christmas-ceramic-promotion/prestige_ceramic_coating_packages.png",
    "ceramic-prestige-protection":
      "/images/christmas-ceramic-promotion/prestige_protection_auto_detailing_package.png",
    "ceramic-prestige-premium":
      "/images/christmas-ceramic-promotion/prestige_premium_ceramic_coating_ad.png",
    "ceramic-prestige-elite":
      "/images/christmas-ceramic-promotion/prestige_elite_automotive_detailing_poster.png",
  } satisfies Record<CeramicPackageKey | "overview", string>,
} as const;

export type ChristmasCeramicPromotionQuoteContext = {
  promotionName: string;
  serviceKey: CeramicPackageKey;
  promotionalStartingPrice: number;
  bookingDeadline: string;
  installationWindow: string;
  depositAmount: number;
};
