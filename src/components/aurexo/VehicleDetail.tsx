import { useMemo, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  Share2,
  MessageCircle,
  Star,
  ChevronRight,
  Wrench,
  Car,
  Armchair,
  CheckCircle2,
  CircleDot,
  CloudRain,
  Droplets,
  FlaskConical,
  Layers,
  PaintRoller,
  SearchCheck,
  Shield,
  Sparkles,
  Sun,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { Vehicle } from "@/lib/aurexo-data";
import { vehicles as allVehicles, serviceLabel } from "@/lib/aurexo-data";
import { VehicleCard } from "./VehicleCard";
import { Reveal } from "./Reveal";
import { Dialog } from "@/components/ui/dialog";
import { ProjectImageViewerContent } from "./ProjectImageViewer";
import { buildWhatsAppHref, STUDIO_PHONE, STUDIO_TEL } from "@/lib/whatsapp";

// Before-gallery images
import chevelleBefore1 from "@/assets/projects/chevelle before 1.jpg";
import chevelleBefore2 from "@/assets/projects/chevelle before 2.jpg";
import chevelleBefore3 from "@/assets/projects/chevelle before 3.jpg";
import chevelleBefore4 from "@/assets/projects/chevelle before 4.jpg";
import chevelleBefore5 from "@/assets/projects/chevelle before 5.jpg";

import transAmBefore1 from "@/assets/projects/trans am before 1.jpg";
import transAmBefore2 from "@/assets/projects/trans am before 2.jpg";
import transAmBefore3 from "@/assets/projects/trans am before 3.jpg";
import transAmBefore4 from "@/assets/projects/trans am before 4.jpg";
import transAmBefore5 from "@/assets/projects/trans am before 5.jpg";

import c8Before1 from "@/assets/projects/c8 before 1.jpg";
import c8Before2 from "@/assets/projects/c8 before 2.jpg";
import c8Before3 from "@/assets/projects/c8 before 3.jpg";
import c8Before4 from "@/assets/projects/c8 before 4.jpg";
import c8Before5 from "@/assets/projects/c8 before 5.jpg";

import bmwBefore1 from "@/assets/projects/bmw before 1.jpg";
import bmwBefore2 from "@/assets/projects/bmw before 2.jpg";
import bmwBefore3 from "@/assets/projects/bmw before 3.jpg";

import belAirBefore1 from "@/assets/projects/bel air before 1.jpg";
import belAirBefore2 from "@/assets/projects/bel air before 2.jpg";

import hrvBefore1 from "@/assets/projects/hrv before 1.jpg";
import hrvBefore2 from "@/assets/projects/hrv before 2.jpg";
import hrvBefore3 from "@/assets/projects/hrv before 3.jpg";
import hrvBefore4 from "@/assets/projects/hrv before 4.jpg";
import hrvBefore5 from "@/assets/projects/hrv before 5.jpg";

import fordBefore1 from "@/assets/projects/ford before 1.jpg";
import fordBefore2 from "@/assets/projects/ford before 2.jpg";
import fordBefore3 from "@/assets/projects/ford before 3.jpg";
import fordBefore4 from "@/assets/projects/ford before 4.jpg";
import fordBefore5 from "@/assets/projects/ford before 5.jpg";

const BEFORE_GALLERIES: Record<string, string[]> = {
  "pontiac-trans-am-restoration-detail": [
    transAmBefore1,
    transAmBefore2,
    transAmBefore3,
    transAmBefore4,
    transAmBefore5,
  ],

  "corvette-c8-ceramic-coating": [
    c8Before1,
    c8Before2,
    c8Before3,
    c8Before4,
    c8Before5,
  ],

  "bmw-x5-full-detail": [
    bmwBefore1,
    bmwBefore2,
    bmwBefore3,
  ],

  "chevelle-ss-paint-correction": [
    chevelleBefore1,
    chevelleBefore2,
    chevelleBefore3,
    chevelleBefore4,
    chevelleBefore5,
  ],

  "chevrolet-bel-air-paint-correction": [
    belAirBefore1,
    belAirBefore2,
  ],

  "honda-hrv-ceramic-coating": [
    hrvBefore1,
    hrvBefore2,
    hrvBefore3,
    hrvBefore4,
    hrvBefore5,
  ],

  "ford-f150-platinum-full-detail": [
    fordBefore1,
    fordBefore2,
    fordBefore3,
    fordBefore4,
    fordBefore5,
  ],
};

const TIER_META: Record<
  Vehicle["fuel"],
  {
    tagline: string;
    includes: string[];
    recommendedFor: string;
    process: { step: string; body: string }[];
  }
> = {
  Ceramic: {
    tagline:
      "Nano-ceramic protection with multi-stage prep, deep gloss and hydrophobic performance.",
    includes: [
      "Foam bath + touchless pre-wash",
      "Iron & tar chemical decontamination",
      "Full clay-bar decontamination",
      "Machine polish (cut + refine)",
      "IPA panel wipe-down & inspection",
      "Ceramic base coat application",
      "Ceramic top coat",
      "Ceramic glass coating on windshield",
      "Trim & plastic ceramic sealant",
      "Wheel face ceramic coating",
    ],
    recommendedFor:
      "Owners keeping the vehicle long-term, new vehicles, and anyone wanting low-maintenance protection through Miramichi winters.",
    process: [
      {
        step: "Assessment",
        body: "Paint inspected and defects mapped under LED inspection lighting.",
      },
      {
        step: "Correction",
        body: "Machine polish to safely remove swirl marks and wash marring.",
      },
      {
        step: "Coating",
        body: "Coating applied panel-by-panel and levelled by hand.",
      },
    ],
  },

  Correction: {
    tagline:
      "Multi-stage paint correction that removes swirl marks, wash marring, and light scratches.",
    includes: [
      "Foam bath + touchless pre-wash",
      "Full clay-bar decontamination",
      "Paint depth gauge mapping",
      "Compound stage (cutting)",
      "Polish stage (refining)",
      "Finishing polish for jewel-like gloss",
      "IPA wipe-down inspection",
      "Protective sealant",
      "Trim dressing & rubber restoration",
      "Wheel face polish",
      "Photo-documented before/after",
    ],
    recommendedFor:
      "Enthusiasts, show cars, and vehicles where swirl-mark removal matters.",
    process: [
      {
        step: "Decon",
        body: "Iron, tar, and bonded contaminant removal before any polishing touches paint.",
      },
      {
        step: "Compound",
        body: "Machine polishing to level defects safely.",
      },
      {
        step: "Refine",
        body: "Progressive polishes to deliver a mirror-flat, jewel-like finish.",
      },
    ],
  },

  Interior: {
    tagline:
      "Full interior deep clean & extraction: pet hair, stains, odour, and grime handled at the fiber level.",
    includes: [
      "Full interior vacuum + air blowout",
      "Rubber-blade pet hair removal",
      "Hot-water carpet & upholstery extraction",
      "Enzymatic stain pre-treatment",
      "Headliner spot treatment",
      "Leather deep clean + conditioning",
      "Dashboard, console, and vent detailing",
      "Door jamb & sill cleaning",
      "Glass streak-free finish (interior)",
      "Trunk deep clean",
      "Fabric protection top-coat",
    ],
    recommendedFor:
      "Family vehicles, pet owners, and pre-sale reconditioning.",
    process: [
      {
        step: "Extraction",
        body: "Hot-water extraction pulls dirt out of carpet fibers, not just off the surface.",
      },
      {
        step: "Treatment",
        body: "Enzymatic treatments neutralize organic odours at their source.",
      },
      {
        step: "Protect",
        body: "Fabric guard + leather conditioner lock the finish in.",
      },
    ],
  },

  Express: {
    tagline:
      "Complete full detail: inside-and-out wash, decontamination, interior clean, and protection.",
    includes: [
      "Foam bath + touchless pre-wash",
      "Two-bucket contact wash",
      "Wheel face + tire deep clean",
      "Bug & tar spot removal",
      "Protective sealant",
      "Tire dressing",
      "Streak-free glass",
      "Door jamb wipe-down",
      "Full interior vacuum",
      "Dash & console wipe-down",
    ],
    recommendedFor:
      "Owners wanting a complete inside-and-out refresh and a factory-fresh presentation.",
    process: [
      {
        step: "Wash",
        body: "Two-bucket safe wash prevents wash marring — the #1 cause of swirl marks.",
      },
      {
        step: "Decon",
        body: "Bug and tar spot treatment lifts contamination without abrasive scrubbing.",
      },
      {
        step: "Protect",
        body: "Sealant tops the paint for easy-clean gloss.",
      },
    ],
  },
};

function resolveIncludedIcon(label: string): LucideIcon {
  const normalizedLabel = label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
  const matches = (...keywords: string[]) =>
    keywords.some((keyword) => {
      const normalizedKeyword = keyword
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, " ")
        .trim();

      return ` ${normalizedLabel} `.includes(` ${normalizedKeyword} `);
    });

  if (matches("fabric protection")) return Shield;
  if (matches("top coat", "uv", "cure", "sun")) return Sun;
  if (matches("protection", "protective", "shield", "ppf", "base coat")) {
    return Shield;
  }
  if (matches("foam", "pre-wash", "wash", "rinse")) return Droplets;
  if (matches("iron", "tar", "chemical", "fallout")) return FlaskConical;
  if (matches("clay", "decontam", "decontamination")) return Layers;
  if (matches("wheel", "rim", "tire", "alloy")) return CircleDot;
  if (
    matches(
      "polish",
      "cutting",
      "cut",
      "refine",
      "refining",
      "gloss",
      "swirl",
    )
  ) {
    return Sparkles;
  }
  if (matches("ipa", "wipe", "inspect", "check")) return SearchCheck;
  if (matches("glass", "windshield", "window", "rain")) return CloudRain;
  if (matches("trim", "plastic", "cladding", "sealant")) return PaintRoller;
  if (matches("interior", "vacuum", "carpet", "seat", "leather")) {
    return Armchair;
  }
  if (matches("engine", "bay", "mechanical")) return Wrench;

  return CheckCircle2;
}

type GalleryType = "before" | "finished";

export function VehicleDetail({ vehicle }: { vehicle: Vehicle }) {
  const meta = TIER_META[vehicle.fuel];
  const service = serviceLabel(vehicle);
  const [shareToast, setShareToast] = useState<string | null>(null);

  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [lightboxType, setLightboxType] =
    useState<GalleryType>("finished");
  const lastLightboxTriggerRef = useRef<HTMLButtonElement | null>(null);

  const gallery = vehicle.gallery ?? [];
  const beforeGallery = BEFORE_GALLERIES[vehicle.id] ?? [];

  const activeGallery =
    lightboxType === "before" ? beforeGallery : gallery;

  const whatsHref = useMemo(
    () =>
      buildWhatsAppHref({
        vehicleClass: vehicle.body,
        serviceTier: `${service} | ${vehicle.title}`,
        notes: `Interested in work like this project: ${vehicle.title} (${vehicle.brand}, ${vehicle.year}).`,
        source: `project-${vehicle.id}`,
      }),
    [vehicle, service],
  );

  const related = allVehicles.filter((x) => x.id !== vehicle.id).slice(0, 6);

  const showToast = (msg: string) => {
    setShareToast(msg);
    window.setTimeout(() => setShareToast(null), 2400);
  };

  const handleShare = async () => {
    const url = typeof window !== "undefined" ? window.location.href : "";

    try {
      if (typeof navigator !== "undefined" && (navigator as any).share) {
        await (navigator as any).share({
          title: vehicle.title,
          url,
        });
      } else if (
        typeof navigator !== "undefined" &&
        navigator.clipboard
      ) {
        await navigator.clipboard.writeText(url);
        showToast("Link copied to clipboard");
      }
    } catch {
      /* user cancelled */
    }
  };

  const openLightbox = (
    index: number,
    type: GalleryType,
    trigger: HTMLButtonElement,
  ) => {
    lastLightboxTriggerRef.current = trigger;
    setLightboxType(type);
    setLightboxIndex(index);
  };

  return (
    <main className="overflow-x-hidden">
      <section className="mx-auto max-w-6xl px-4 pt-8">
        <nav className="flex items-center gap-1 text-xs text-muted-foreground">
          <Link to="/" className="hover:text-ink">
            Home
          </Link>

          <ChevronRight className="h-3 w-3" />

          <Link to="/buy" className="hover:text-ink">
            Recent Work
          </Link>

          <ChevronRight className="h-3 w-3" />

          <span className="truncate text-ink">{vehicle.title}</span>
        </nav>
      </section>

      {/* Primary project image */}
      <section className="mx-auto max-w-6xl px-4 pt-4">
        <Reveal>
          <div className="relative overflow-hidden rounded-2xl border border-border bg-white">
            <img
              src={vehicle.img}
              alt={vehicle.title}
              className="aspect-[16/9] w-full object-cover"
            />
          </div>
        </Reveal>
      </section>

      <section className="mx-auto grid max-w-6xl gap-8 px-4 py-8 lg:grid-cols-[1fr_360px]">
        <div>
          <Reveal>
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-brand">
                {service}
              </p>

              <h1 className="mt-2 text-2xl font-bold text-ink sm:text-3xl">
                {vehicle.title}
              </h1>

              <p className="mt-2 text-sm text-muted-foreground">
                {vehicle.summary ?? meta.tagline}
              </p>

              <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3">
                <Spec
                  icon={<Car className="h-4 w-4" />}
                  label="Vehicle"
                  value={`${vehicle.brand} · ${vehicle.year}`}
                />

                <Spec
                  icon={<Wrench className="h-4 w-4" />}
                  label="Service Performed"
                  value={service}
                />

                <Spec
                  icon={<Star className="h-4 w-4" />}
                  label="Vehicle Class"
                  value={vehicle.body}
                />
              </div>
            </div>
          </Reveal>

          {/* Before gallery */}
          {beforeGallery.length > 0 && (
            <Reveal>
              <section className="mt-8">
                <div className="mb-3 flex items-end justify-between gap-4">
                  <div>
                    <p className="text-xs font-bold uppercase tracking-wider text-brand">
                      Project Photos
                    </p>

                    <h2 className="mt-1 text-lg font-bold text-ink">
                      Before
                    </h2>

                    <p className="mt-1 text-xs text-muted-foreground">
                      See the vehicle condition before the work was completed. Click any photo to view it full screen.
                    </p>
                  </div>

                  <p className="shrink-0 text-xs text-muted-foreground">
                    {beforeGallery.length} photos
                  </p>
                </div>

                <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 lg:grid-cols-5">
                  {beforeGallery.map((image, index) => (
                    <button
                      key={`${vehicle.id}-before-${index}`}
                      type="button"
                      onClick={(event) =>
                        openLightbox(index, "before", event.currentTarget)
                      }
                      className="group relative overflow-hidden rounded-xl border border-border bg-white text-left focus:outline-none focus:ring-2 focus:ring-brand focus:ring-offset-2"
                      aria-label={`View ${vehicle.title} before photo ${index + 1}`}
                    >
                      <img
                        src={image}
                        alt={`${vehicle.title} | before ${index + 1}`}
                        loading="lazy"
                        className="aspect-[4/3] w-full object-cover transition duration-300 group-hover:scale-105"
                      />

                      <span className="absolute inset-0 bg-black/0 transition group-hover:bg-black/10" />

                      {index === 0 && (
                        <span className="absolute bottom-1.5 left-1.5 rounded-md bg-black/70 px-1.5 py-0.5 text-[9px] font-semibold text-white">
                          View
                        </span>
                      )}
                    </button>
                  ))}
                </div>
              </section>
            </Reveal>
          )}

          {/* Finished-result gallery */}
          {gallery.length > 0 && (
            <Reveal>
              <section className="mt-8">
                <div className="mb-3 flex items-end justify-between gap-4">
                  <div>
                    <p className="text-xs font-bold uppercase tracking-wider text-brand">
                      Project Photos
                    </p>

                    <h2 className="mt-1 text-lg font-bold text-ink">
                      Finished result
                    </h2>

                    <p className="mt-1 text-xs text-muted-foreground">
                      See the finished vehicle after the work was completed. Click any photo to view it full screen.
                    </p>
                  </div>

                  <p className="shrink-0 text-xs text-muted-foreground">
                    {gallery.length} photos
                  </p>
                </div>

                <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 lg:grid-cols-5">
                  {gallery.map((image, index) => (
                    <button
                      key={`${vehicle.id}-gallery-${index}`}
                      type="button"
                      onClick={(event) =>
                        openLightbox(index, "finished", event.currentTarget)
                      }
                      className="group relative overflow-hidden rounded-xl border border-border bg-white text-left focus:outline-none focus:ring-2 focus:ring-brand focus:ring-offset-2"
                      aria-label={`View ${vehicle.title} finished result photo ${index + 1}`}
                    >
                      <img
                        src={image}
                        alt={`${vehicle.title} | finished result ${index + 1}`}
                        loading="lazy"
                        className="aspect-[3/2] w-full object-cover transition duration-300 group-hover:scale-105 sm:aspect-[4/3]"
                      />

                      <span className="absolute inset-0 bg-black/0 transition group-hover:bg-black/10" />

                      {index === 0 && (
                        <span className="absolute bottom-1.5 left-1.5 rounded-md bg-black/70 px-1.5 py-0.5 text-[9px] font-semibold text-white">
                          View
                        </span>
                      )}
                    </button>
                  ))}
                </div>
              </section>
            </Reveal>
          )}

          <Reveal>
            <div className="mt-6 rounded-2xl border border-border bg-white p-5">
              <p className="text-xs font-bold uppercase tracking-wider text-brand">
                Recommended for
              </p>

              <p className="mt-2 text-sm text-ink">
                {meta.recommendedFor}
              </p>
            </div>
          </Reveal>

          <Reveal>
            <div className="mt-8 rounded-[18px] border border-slate-200 bg-slate-50 p-4 sm:p-5">
              <h2 className="mb-4 text-xl font-bold tracking-tight text-slate-900">
                What's included
              </h2>

              <div className="grid grid-cols-2 gap-2.5 sm:gap-3.5">
                {meta.includes.map((item) => {
                  const IncludedIcon = resolveIncludedIcon(item);

                  return (
                    <div
                      key={item}
                      className="flex flex-col items-start gap-2.5 rounded-[14px] border border-slate-200 bg-white p-3 sm:flex-row sm:items-center sm:gap-3 sm:p-3.5"
                    >
                      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-[10px] bg-blue-50 text-blue-600">
                        <IncludedIcon
                          size={18}
                          strokeWidth={1.8}
                          aria-hidden="true"
                        />
                      </span>

                      <p className="text-[13px] font-semibold leading-snug text-slate-900 sm:text-[14.5px]">
                        {item}
                      </p>
                    </div>
                  );
                })}
              </div>
            </div>
          </Reveal>

          <div className="mt-8">
            <Reveal>
              <h2 className="text-lg font-bold text-ink">
                Our 3-step process
              </h2>
            </Reveal>

            <ol className="mt-3 grid gap-3 sm:grid-cols-3">
              {meta.process.map((p, i) => (
                <Reveal key={p.step} delay={i * 0.05}>
                  <li className="h-full rounded-2xl border border-border bg-white p-4">
                    <p className="text-xs font-bold uppercase tracking-wider text-brand">
                      Step {i + 1}
                    </p>

                    <p className="mt-1 text-sm font-bold text-ink">
                      {p.step}
                    </p>

                    <p className="mt-1 text-xs text-muted-foreground">
                      {p.body}
                    </p>
                  </li>
                </Reveal>
              ))}
            </ol>
          </div>
        </div>

        <aside className="lg:sticky lg:top-24 lg:self-start">
          <Reveal>
            <div className="rounded-2xl border border-border bg-white p-5 shadow-sm">
              <p className="text-xs font-bold uppercase tracking-wider text-brand">
                Book work like this
              </p>

              <p className="mt-1 text-xs text-muted-foreground">
                Ask about work like this for your vehicle. Pricing is confirmed
                after a free assessment.
              </p>

              <a
                href={whatsHref}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-full bg-brand py-3 text-sm font-bold text-white"
              >
                <MessageCircle className="h-4 w-4" />
                Book on WhatsApp
              </a>

              <a
                href={`tel:${STUDIO_TEL}`}
                className="mt-2 inline-flex w-full items-center justify-center gap-2 rounded-full border border-ink py-3 text-sm font-semibold text-ink"
              >
                Call {STUDIO_PHONE}
              </a>

              <button
                type="button"
                onClick={handleShare}
                className="mt-2 inline-flex w-full items-center justify-center gap-2 rounded-full border border-border py-2 text-xs font-semibold text-ink hover:border-ink"
              >
                <Share2 className="h-3.5 w-3.5" />
                Share this project
              </button>

              <div className="mt-5 border-t border-border pt-4 text-xs text-muted-foreground">
                <p className="font-semibold text-ink">
                  Free vehicle assessment
                </p>

                <p className="mt-1">
                  Kevin inspects paint condition and interior, then provides an
                  estimate at no charge.
                </p>

                <Link
                  to="/sell"
                  className="mt-2 inline-block font-semibold text-brand"
                >
                  Book free assessment →
                </Link>
              </div>
            </div>
          </Reveal>
        </aside>
      </section>

      <section className="mx-auto max-w-6xl px-4 pb-16">
        <Reveal>
          <div>
            <h2 className="text-xl font-bold text-ink sm:text-2xl">
              More completed projects
            </h2>

            <p className="mt-1 text-sm text-muted-foreground">
              Other detailing work completed by Prestige Shine Auto Detailing in
              Miramichi.
            </p>
          </div>
        </Reveal>

        <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {related.map((v) => (
            <Reveal key={v.id}>
              <VehicleCard v={v} />
            </Reveal>
          ))}
        </div>
      </section>

      <Dialog
        open={lightboxIndex !== null}
        onOpenChange={(open) => {
          if (!open) setLightboxIndex(null);
        }}
      >
        {activeGallery.length > 0 && (
          <ProjectImageViewerContent
            title={vehicle.title}
            description={
              lightboxType === "before" ? "Before" : "Finished result"
            }
            images={activeGallery.map((image, index) => ({
              src: image,
              alt: `${vehicle.title} — ${
                lightboxType === "before" ? "before" : "finished result"
              } ${index + 1}`,
            }))}
            activeIndex={lightboxIndex ?? 0}
            onActiveIndexChange={setLightboxIndex}
            onCloseAutoFocus={(event) => {
              event.preventDefault();
              lastLightboxTriggerRef.current?.focus();
            }}
          />
        )}
      </Dialog>

      {shareToast && (
        <div className="fixed bottom-8 left-1/2 z-50 -translate-x-1/2 rounded-full bg-ink px-4 py-2 text-xs font-semibold text-white shadow-lg">
          {shareToast}
        </div>
      )}
    </main>
  );
}

function Spec({
  icon,
  label,
  value,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
}) {
  return (
    <div className="rounded-xl border border-border bg-white p-3">
      <div className="flex items-center gap-2 text-brand">
        {icon}
      </div>

      <p className="mt-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
        {label}
      </p>

      <p className="text-sm font-bold text-ink">{value}</p>
    </div>
  );
}