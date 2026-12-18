import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useLeadDialog } from "@/contexts/LeadDialogContext";
import {
  Brush,
  Camera,
  Check,
  Armchair,
  Clock3,
  Droplets,
  Paintbrush,
  Shield,
  ShieldCheck,
  Sparkles,
  Plus,
  Minus,
  Car,
  Layers,
  Gem,
  Wind,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import { PageHeader } from "@/components/aurexo/PageHeader";
import { Reveal } from "@/components/aurexo/Reveal";
import { CeramicProjectPreview } from "@/components/aurexo/CeramicProjectGallery";
import { FullDetailPriceList } from "@/components/aurexo/FullDetailPriceList";
import { CertificationCards } from "@/components/aurexo/CertificationCards";
import baAfter1 from "@/assets/ba-after-1.jpg";
import baAfter3 from "@/assets/ba-after-3.jpg";
import bmwX5 from "@/assets/bmwx5.jpg";
import audiQ5 from "@/assets/audi_q5.jpg";
import pontiacTransAm from "@/assets/pontiac_trans_am.jpg";
import camaro from "@/assets/camaro.jpg";
import {
  Carousel,
  CarouselContent,
  CarouselItem,
  CarouselNext,
  CarouselPrevious,
} from "@/components/ui/carousel";
import {
  CERAMIC_PACKAGE_OPTIONS,
  getServiceQuotePresetKey,
  type CeramicPackageKey,
} from "@/lib/quote-presets";
import {
  formatPrice,
  getCeramicPackageStartingPrice,
  PRICING_CONFIG,
} from "@/lib/pricing";

type IncludedTreatment = {
  icon: LucideIcon;
  title: string;
  description: string;
};

const treatment = (
  icon: LucideIcon,
  title: string,
  description: string,
): IncludedTreatment => ({ icon, title, description });

const tiers = [
  {
    id: "interior",
    icon: Armchair,
    name: "Interior Detailing",
    pricing: "Priced by vehicle size.",
    duration: "Est. 2–5 hours",
    idealFor:
      "Work trucks, family vehicles, pet owners, pre-sale preparation, post-winter resets",
    image: baAfter1,
    blurb:
      "A cabin-focused reset for the salt, sand, spills, and pet hair that build up through a Miramichi winter.",
    description:
      "Your interior is the part of the vehicle you actually live in. Prestige Shine removes the salt, sand, spills, and pet hair that build up through a Miramichi winter, helping restore the cabin to a clean, refreshed condition. Every panel is carefully cleaned by hand. No blow-and-go service and no simply covering up dirt with heavy dressings.",
    included: [
      treatment(Wind, "Cabin vacuum", "Seats, carpets, trunk and crevices."),
      treatment(
        Droplets,
        "Fabric extraction",
        "Hot-water extraction of carpets and fabric upholstery.",
      ),
      treatment(
        Sparkles,
        "Steam cleaning",
        "Vents, seams and hard-to-reach trim.",
      ),
      treatment(
        Armchair,
        "Leather care",
        "Cleaned and conditioned with pH-balanced products.",
      ),
      treatment(
        ShieldCheck,
        "Interior surfaces",
        "Dashboard, console, and door cards detailed with UV-protective treatment.",
      ),
      treatment(Brush, "Pet hair and salt", "Pet hair and salt stain removal."),
      treatment(Sparkles, "Odour treatment", "Odour neutralising treatment."),
      treatment(Check, "Interior glass", "Streak-free interior glass."),
    ],
  },
  {
    id: "exterior",
    icon: Droplets,
    name: "Exterior Detailing",
    pricing: "Priced by vehicle size.",
    duration: "Est. 2–4 hours",
    idealFor:
      "Daily drivers, seasonal refreshes, vehicles being prepped for sale or protection",
    image: bmwX5,
    blurb:
      "A decontamination-focused clean that goes beyond a wash and finishes with a gloss enhancement.",
    description:
      "A proper exterior detail is more than a wash. Prestige Shine chemically and mechanically decontaminates the paint to leave the surface thoroughly clean, then safely enhances the gloss using rinseless-safe techniques, clean wash media, and controlled pressure designed to minimise the risk of introducing new scratches or marring.",
    included: [
      treatment(
        Droplets,
        "Pre-soak and hand wash",
        "Foam pre-soak and safe two-bucket contact wash.",
      ),
      treatment(
        Sparkles,
        "Surface decontamination",
        "Iron fallout, tar and bug removal.",
      ),
      treatment(
        Brush,
        "Clay bar treatment",
        "Paint and glass decontamination.",
      ),
      treatment(
        Car,
        "Wheels and wheel wells",
        "Wheel faces, barrels and wheel wells deep cleaned.",
      ),
      treatment(
        Paintbrush,
        "Gloss enhancement",
        "Gloss-enhancing polish or spray sealant.",
      ),
      treatment(Car, "Door jambs", "Cleaned and dried."),
      treatment(
        Shield,
        "Trim and tires",
        "Dressed with a satin, non-greasy finish.",
      ),
      treatment(Gem, "Exterior glass", "Polished streak-free."),
    ],
  },
  {
    id: "packages",
    icon: Layers,
    name: "Full Detailing",
    pricing: () => (
      <>
        <FullDetailPriceList />
        <p className="mt-3 text-xs font-normal leading-relaxed text-muted-foreground">
          {PRICING_CONFIG.notes.startingPrices}
        </p>
      </>
    ),
    duration: "Est. 4 hours – 1 day",
    idealFor: "Owners who want one complete inside-and-out transformation",
    image: baAfter3,
    blurb:
      "A complete interior and exterior detail in one appointment, with the final quote confirmed before work begins.",
    description:
      "A Full Detail combines complete interior and exterior work in a single appointment. Every vehicle is personally inspected and quality-controlled by Kevin, and the final quote is confirmed before any work starts.",
    included: [
      treatment(
        Car,
        "Complete interior and exterior detail",
        "Interior clean plus exterior wash, decontamination and protection.",
      ),
      treatment(
        Droplets,
        "Interior extraction",
        "Hot-water extraction and deeper interior restoration where needed.",
      ),
      treatment(
        Layers,
        "Optional Full Detail + Paint Enhancement combo",
        "Cars from $450 up to $700 for XL SUVs and HD trucks.",
      ),
      treatment(Car, "Door jambs", "Door jamb detailing included."),
      treatment(
        Shield,
        "Wheels, tires and trim",
        "Restored on every package.",
      ),
      treatment(Camera, "Photo documentation", "Finished vehicle photos."),
    ],
  },
  {
    id: "ceramic",
    icon: Shield,
    name: "Ceramic Coating",
    pricing: `Package starting prices: ${CERAMIC_PACKAGE_OPTIONS.map(
      (option) =>
        `${option.label} ${formatPrice(getCeramicPackageStartingPrice(option.key))} CAD`,
    ).join("; ")}. These are custom quotes, not fixed-price estimates.`,
    duration: "Est. 1–3 days",
    idealFor:
      "New vehicles, high-value cars, owners who want long-term, low-maintenance protection",
    image: audiQ5,
    blurb:
      "Choose from three custom-quoted packages featuring Gtechniq Crystal Serum Light + EXO, System X Pro+, or Gtechniq Crystal Serum Ultra + EXO.",
    description:
      "Kevin will review the vehicle's paint condition and preparation needs before confirming a custom quote for the selected package. Product performance and any warranty or guarantee are governed by the applicable manufacturer terms.",
    included: [
      treatment(
        Droplets,
        "Chemical and clay decontamination",
        "Full chemical and clay decontamination.",
      ),
      treatment(
        Paintbrush,
        "Machine polish",
        "Removes marring before coating.",
      ),
      treatment(
        Sparkles,
        "IPA panel wipe",
        "Strips polishing oils before coating.",
      ),
      treatment(
        ShieldCheck,
        "Coating application",
        "Applied panel by panel and levelled by hand.",
      ),
      treatment(
        Wrench,
        "Wheel, glass and trim coating",
        "Available as additional coating work.",
      ),
      treatment(
        Clock3,
        "Controlled curing",
        "Cure time before vehicle release.",
      ),
      treatment(
        Check,
        "Aftercare guidance",
        "Guidance for maintaining the coating.",
      ),
    ],
  },
  {
    id: "paint-protection",
    icon: Gem,
    name: "Full Detail + Paint Enhancement",
    pricing:
      "Cars from $450; compact SUVs from $475; mid-size SUVs from $550; large / 3-row SUVs from $600; XL SUVs from $700; pickup trucks from $600; large / HD trucks from $700.",
    duration: "Est. 4 hours – 1 day",
    idealFor:
      "Owners who want a complete detail plus noticeably improved gloss in one visit",
    image: pontiacTransAm,
    blurb:
      "A one-visit option for owners who want a full detail alongside improved gloss and reduced light swirling.",
    description:
      "Prestige Shine's most popular combination: a complete Full Detail paired with a 1-step paint enhancement that lifts gloss and reduces light swirling in the same appointment.",
    included: [
      treatment(
        Car,
        "Full Detail",
        "Complete interior and exterior service.",
      ),
      treatment(
        Droplets,
        "Paint decontamination",
        "Full chemical and clay decontamination before polishing.",
      ),
      treatment(
        Paintbrush,
        "1-step paint enhancement",
        "Machine enhancement for added gloss and clarity.",
      ),
      treatment(
        Sparkles,
        "Light defect reduction",
        "Reduces light swirls and haze.",
      ),
      treatment(
        ShieldCheck,
        "Paint protection",
        "Applied to lock in the finish.",
      ),
      treatment(
        Wrench,
        "Wheels, tires and trim",
        "Restored as part of the service.",
      ),
      treatment(
        Check,
        "Maintenance guidance",
        "Wash guidance tailored to your vehicle.",
      ),
    ],
  },
  {
    id: "paint-correction",
    icon: Car,
    name: "Paint Correction",
    pricing:
      "1-Step Paint Enhancement from $300; 2-Step Paint Correction from $600; Advanced / Multi-Stage Paint Correction from $900.",
    duration: "Est. 1–3 days",
    idealFor: "Swirled, dull, oxidised or previously poorly-washed paint",
    image: camaro,
    blurb:
      "A staged machine-polishing service for swirled, dull, oxidised, or previously poorly-washed paint.",
    description:
      "Paint correction is where some of the biggest transformations happen. Kevin measures paint thickness, assesses the condition of the panels, and machine polishes in stages to reduce or remove swirls, wash marring, and oxidation rather than simply filling them in. Under direct light, the difference can be striking: sharper reflections, richer colour, and a clearer, more refined finish.",
    included: [
      treatment(
        Camera,
        "Paint depth and test spot",
        "Paint-depth measurement and test-spot panel work.",
      ),
      treatment(
        Paintbrush,
        "Compounding",
        "Compounding stage to remove defects.",
      ),
      treatment(
        Sparkles,
        "Refining polish",
        "Refining polish for a hologram-free finish.",
      ),
      treatment(
        Brush,
        "Paint defect reduction",
        "Targets swirls, wash marring and oxidation.",
      ),
      treatment(
        Layers,
        "Correction stages",
        "Single-stage or multi-stage correction to suit the paint.",
      ),
      treatment(
        Wrench,
        "Chrome and trim",
        "Brightwork polished by hand.",
      ),
      treatment(
        ShieldCheck,
        "Paint protection",
        "Applied to lock in the corrected finish.",
      ),
      treatment(
        Camera,
        "Photo documentation",
        "Before-and-after photo documentation.",
      ),
    ],
  },
];

const addons = [
  {
    key: "headlight",
    name: "Headlight Restoration",
    price: "$59",
    desc: "Polish and UV-seal oxidised headlight lenses to improve clarity and help protect against future oxidation.",
  },
  {
    key: "engine-bay",
    name: "Engine Bay Detail",
    price: "$89",
    desc: "Degrease, rinse and dress accessible engine bay plastics and components.",
  },
  {
    key: "leather-conditioning",
    name: "Leather Conditioning",
    price: "$79",
    desc: "Clean and condition leather seating and trim surfaces with pH-balanced products; does not include repair, dye or odour restoration.",
  },
  {
    key: "ceramic-wheel-coating",
    name: "Ceramic Wheel Coating",
    price: "$149",
    desc: "Ceramic coating applied to the accessible faces of all four wheels for brake-dust resistance and easier cleaning. Wheels are cleaned in place; barrel coating and wheel removal are not included.",
  },
];

export const Route = createFileRoute("/services")({
  head: () => ({
    meta: [
      { title: "Detailing Services: Prestige Shine Auto Detailing" },
      {
        name: "description",
        content:
          "Professional interior and exterior detailing, full detail packages, paint enhancement, ceramic coating and paint correction in Miramichi, NB.",
      },
      {
        property: "og:title",
        content: "Our Six Services: Prestige Shine Auto Detailing",
      },
      {
        property: "og:description",
        content:
          "Explore Prestige Shine's six detailing services in Miramichi, NB, with clear service details, included work, and pricing information.",
      },
    ],
    links: [
      {
        rel: "canonical",
        href: "https://prestigeshineautodetailing.ca/services",
      },
    ],
  }),
  component: Services,
});

function Services() {
  const [active, setActive] = useState(tiers[0].id);
  const [selectedAddons, setSelectedAddons] = useState<string[]>([]);
  const [selectedCeramicPackage, setSelectedCeramicPackage] =
    useState<CeramicPackageKey | null>(null);
  const [detailsExpanded, setDetailsExpanded] = useState(false);
  const { open } = useLeadDialog();

  const tier = tiers.find((t) => t.id === active)!;
  const quotePresetKey = getServiceQuotePresetKey(
    tier.id,
    selectedCeramicPackage ?? undefined,
  );
  const toggleAddon = (key: string) => {
    setSelectedAddons((current) =>
      current.includes(key)
        ? current.filter((item) => item !== key)
        : [...current, key],
    );
  };

  const selectService = (id: string) => {
    if (id !== active) {
      setActive(id);
      setDetailsExpanded(false);
    }
  };

  const toggleServiceDetails = () => {
    setDetailsExpanded((current) => !current);
  };

  return (
    <main className="overflow-x-hidden">
      <PageHeader
        eyebrow="Services"
        title="Professional Auto Detailing Services in Miramichi, NB"
        subtitle="Six core services plus a menu of precision add-ons. Every vehicle is personally inspected and quality-controlled by Kevin at Prestige Shine Auto Detailing in Miramichi, NB. By Appointment Only, with drop-off at Kevin's dedicated detailing and coating shop."
      />

      {/* Swipeable service selector */}
      <section className="mx-auto max-w-6xl px-4 py-10">
        <div className="mb-5 flex items-end justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-wide text-brand">
              Choose a service
            </p>
            <h2 className="mt-1 text-2xl font-bold text-ink">
              Select a service to get an estimate
            </h2>
          </div>
          <p className="hidden text-xs text-muted-foreground sm:block">
            Drag, swipe, or use arrows to move
          </p>
        </div>

        <Carousel
          opts={{ align: "start", loop: true }}
          className="w-full"
        >
          <CarouselContent className="-ml-4">
            {tiers.map((t) => {
              const TIcon = t.icon;
              const isActive = active === t.id;

              return (
                <CarouselItem
                  key={t.id}
                  className="pl-4 basis-[82%] sm:basis-2/3 lg:basis-1/2"
                >
                  <Reveal>
                    <button
                      type="button"
                      onClick={() => selectService(t.id)}
                      className={`group relative block w-full overflow-hidden rounded-3xl border text-left transition ${
                        isActive
                          ? "border-brand shadow-xl"
                          : "border-border hover:border-ink/40 hover:shadow-lg"
                      }`}
                    >
                      <div className="relative aspect-[4/3] overflow-hidden">
                        <img
                          src={t.image}
                          alt={t.name}
                          loading="lazy"
                          className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
                        />

                        <div className="absolute inset-0 bg-gradient-to-t from-ink/85 via-ink/25 to-transparent" />

                        <div className="absolute inset-x-0 bottom-0 p-5 text-white">
                          <div className="flex items-center gap-2">
                            <span className="grid h-9 w-9 place-items-center rounded-full bg-brand text-white">
                              <TIcon className="h-4 w-4" />
                            </span>
                          </div>

                          <h3 className="mt-3 text-lg font-extrabold leading-tight">
                            {t.name}
                          </h3>
                        </div>

                        {isActive && (
                          <span className="absolute right-3 top-3 rounded-full bg-brand px-2 py-0.5 text-[11px] font-bold text-white">
                            Selected
                          </span>
                        )}
                      </div>
                    </button>
                  </Reveal>
                </CarouselItem>
              );
            })}
          </CarouselContent>

          <CarouselPrevious className="hidden sm:flex -left-2 bg-white/90 shadow-md" />
          <CarouselNext className="hidden sm:flex -right-2 bg-white/90 shadow-md" />
        </Carousel>
      </section>

      {/* Selected service actions */}
      <section className="mx-auto max-w-6xl px-4 pb-6">
        <Reveal>
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-border bg-white p-5 sm:px-7">
            <p className="font-semibold text-ink">
              Selected service: <span className="text-brand">{tier.name}</span>
            </p>
            {tier.id === "ceramic" && (
              <fieldset className="w-full">
                <legend className="mb-2 text-sm font-bold text-ink">
                  Choose a ceramic coating package
                </legend>
                <div className="grid gap-3 sm:grid-cols-3">
                  {CERAMIC_PACKAGE_OPTIONS.map((option) => (
                    <label
                      key={option.key}
                      className={`relative flex cursor-pointer flex-col items-start gap-2 rounded-xl border p-4 text-left text-sm transition ${
                        selectedCeramicPackage === option.key
                          ? "border-brand bg-brand/5 shadow-sm"
                          : "border-border bg-white hover:border-brand/50"
                      }`}
                    >
                      {option.flagship && (
                        <span className="absolute right-3 top-3 rounded-full bg-brand px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">
                          Flagship
                        </span>
                      )}
                      <span className="flex items-center gap-2 pr-16">
                        <input
                          type="radio"
                          name="ceramic-package"
                          value={option.key}
                          checked={selectedCeramicPackage === option.key}
                          onChange={() =>
                            setSelectedCeramicPackage(option.key)
                          }
                        />
                        <span className="font-bold text-ink">
                          {option.label}
                        </span>
                      </span>
                      <span className="text-xs font-medium text-muted-foreground">
                        {option.product}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {option.protection}
                      </span>
                      {option.registration && (
                        <span className="text-xs text-muted-foreground">
                          {option.registration}
                        </span>
                      )}
                      <span className="mt-1 text-sm font-extrabold text-ink">
                        Starting at{" "}
                        {formatPrice(
                          getCeramicPackageStartingPrice(option.key),
                        )}{" "}
                        CAD
                      </span>
                    </label>
                  ))}
                </div>
                <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
                  Warranty and guarantee claims are subject to applicable
                  manufacturer terms, registration, and maintenance
                  requirements.
                </p>
              </fieldset>
            )}
            <div className="flex flex-wrap gap-3">
              <a
                href="https://wa.me/15062514451?text=Hi%20Prestige Shine%2C%20I%27d%20like%20to%20book%20a%20detailing%20appointment."
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-2 rounded-xl bg-brand px-6 py-3 text-sm font-bold text-white"
              >
                Book by WhatsApp
              </a>

              <button
                type="button"
                disabled={!quotePresetKey}
                onClick={() => {
                  if (!quotePresetKey) return;
                  open({
                    serviceKey: quotePresetKey,
                    addonKeys: selectedAddons,
                  });
                }}
                className="inline-flex items-center gap-2 rounded-xl border border-border bg-white px-6 py-3 text-sm font-semibold text-ink transition hover:border-ink disabled:cursor-not-allowed disabled:opacity-50"
              >
                Get an estimate
              </button>
            </div>
          </div>
        </Reveal>
      </section>

      <section
        aria-labelledby="service-details-heading"
        className="mx-auto max-w-6xl px-4 pb-12"
      >
        <div className="mb-6 max-w-3xl">
          <p className="text-xs font-bold uppercase tracking-wide text-brand">
            Details for the selected service
          </p>
          <h2
            id="service-details-heading"
            className="mt-2 text-2xl font-bold text-ink sm:text-3xl"
          >
            Service details
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
            Review what's included, typical timing, and pricing for the
            selected service. Final quotes are confirmed based on vehicle size
            and condition.
          </p>
        </div>

        <div className="grid gap-5">
          {[tier].map((service) => {
            return (
              <article
                key={service.id}
                className="rounded-3xl border border-border bg-white p-5 shadow-sm sm:p-8"
              >
                <h3 className="text-xl font-extrabold text-ink">
                  {service.name}
                </h3>

                <p className="mt-2 text-sm font-medium text-muted-foreground">
                  {service.duration}
                </p>

                <div className="mt-3 break-words text-sm font-semibold text-ink">
                  {typeof service.pricing === "function"
                    ? service.pricing()
                    : service.pricing}
                </div>

                <p className="mt-4 text-sm leading-relaxed text-muted-foreground md:hidden">
                  {service.blurb}
                </p>

                <button
                  type="button"
                  aria-expanded={detailsExpanded}
                  aria-controls={`service-details-${service.id}`}
                  onClick={toggleServiceDetails}
                  className="mt-4 flex min-h-11 w-full items-center justify-between rounded-xl border border-border px-4 py-2 text-sm font-semibold text-ink transition hover:border-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                >
                  <span>
                    {detailsExpanded ? "Hide details" : "View full details"}
                  </span>
                  {detailsExpanded ? (
                    <Minus aria-hidden="true" className="h-4 w-4" />
                  ) : (
                    <Plus aria-hidden="true" className="h-4 w-4" />
                  )}
                </button>

                <div
                  id={`service-details-${service.id}`}
                  className={
                    detailsExpanded
                      ? "mt-5 border-t border-border pt-5"
                      : "hidden"
                  }
                >
                  <p className="text-sm leading-relaxed text-muted-foreground">
                    {service.description}
                  </p>

                  <h4 className="mt-5 text-sm font-bold uppercase tracking-wide text-ink">
                    Ideal for
                  </h4>
                  <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                    {service.idealFor}
                  </p>

                  <h4 className="mt-5 text-sm font-bold uppercase tracking-wide text-ink">
                    Included in this service
                  </h4>
                  <ul className="mt-3 grid gap-2 sm:grid-cols-2">
                    {service.included.map(
                      ({ icon: TreatmentIcon, title, description }) => (
                        <li
                          key={title}
                          className="flex min-w-0 items-start gap-2 rounded-xl border border-border bg-white p-3 text-sm leading-snug"
                        >
                          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-brand/10 text-brand">
                            <TreatmentIcon
                              aria-hidden="true"
                              className="h-4 w-4"
                            />
                          </span>
                          <span className="min-w-0">
                            <span className="block font-semibold text-ink">
                              {title}
                            </span>
                            <span className="mt-0.5 block text-xs leading-relaxed text-muted-foreground">
                              {description}
                            </span>
                          </span>
                        </li>
                      ),
                    )}
                  </ul>
                  <div className="mt-5 flex sm:justify-end">
                    <a
                      href={`https://wa.me/15062514451?text=${encodeURIComponent(
                        `Hi Prestige Shine, I'd like to book ${service.name}. Please let me know the available appointments.`,
                      )}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex min-h-12 w-full items-center justify-center rounded-xl bg-brand px-6 py-3 text-sm font-bold text-white transition hover:bg-brand-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand sm:w-auto"
                    >
                      Book This Service →
                    </a>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {tier.id === "ceramic" && <CeramicProjectPreview compact />}

      {/* Ceramic coating certifications */}
      <section className="mx-auto max-w-6xl px-4 pb-12">
        <Reveal>
          <div className="rounded-3xl border border-border bg-white p-6 sm:p-10">
            <p className="text-xs font-bold uppercase tracking-wide text-brand">
              Ceramic Coating Credentials
            </p>
            <h2 className="mt-2 text-2xl font-bold text-ink">
              Official Certifications
            </h2>
            <div className="mt-5">
              <CertificationCards />
            </div>
          </div>
        </Reveal>
      </section>

      {/* Add-ons */}
      <section className="mx-auto max-w-6xl px-4 pb-16 pt-6">
        <p className="text-xs font-bold uppercase tracking-wide text-brand">
          Enhance your detail
        </p>

        <h2 className="mt-1 text-2xl font-bold text-ink">
          Add-on services
        </h2>

        <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {addons.map((a) => {
            const isSelected = selectedAddons.includes(a.key);

            return (
              <Reveal key={a.key}>
                <button
                  type="button"
                  onClick={() => toggleAddon(a.key)}
                  className={`w-full rounded-2xl border p-5 text-left transition ${
                    isSelected
                      ? "border-brand bg-brand/5 ring-2 ring-brand/20"
                      : "border-border bg-white hover:border-brand/40"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-bold text-ink">{a.name}</h3>

                    <span className="shrink-0 rounded-full bg-brand/15 px-3 py-1 text-xs font-bold text-ink">
                      {a.price}
                    </span>
                  </div>

                  <p className="mt-2 text-sm text-muted-foreground">
                    {a.desc}
                  </p>

                  <div className="mt-3 flex items-center gap-1 text-xs font-semibold text-brand">
                    {isSelected ? (
                      <>
                        <Check className="h-3 w-3" />
                        Added
                      </>
                    ) : (
                      <>
                        <Plus className="h-3 w-3" />
                        Add to any service
                      </>
                    )}
                  </div>
                </button>
              </Reveal>
            );
          })}
        </div>
      </section>
    </main>
  );
}