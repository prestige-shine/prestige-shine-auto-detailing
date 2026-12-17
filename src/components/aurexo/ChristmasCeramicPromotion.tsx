import {
  ArrowRight,
  Calendar,
  Clock3,
  ExternalLink,
  ShieldCheck,
  Star,
} from "lucide-react";
import { useLeadDialog } from "@/contexts/LeadDialogContext";
import { Reveal } from "@/components/aurexo/Reveal";
import { vehicles } from "@/lib/aurexo-data";
import { CERAMIC_PACKAGE_OPTIONS } from "@/lib/quote-presets";
import {
  CHRISTMAS_CERAMIC_PROMOTION,
  type ChristmasCeramicPromotionQuoteContext,
} from "@/lib/christmas-ceramic-promotion";
import { formatPrice, getCeramicPackageStartingPrice } from "@/lib/pricing";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

const CERAMIC_PROJECT_IDS = new Set([
  "audi-q5-ceramic-coating",
  "toyota-rav4-ceramic-coating",
  "corvette-c8-ceramic-coating",
]);
const CERAMIC_PROJECTS = vehicles.filter((vehicle) =>
  CERAMIC_PROJECT_IDS.has(vehicle.id),
);
const GOOGLE_REVIEWS_URL =
  "https://www.google.com/maps/search/?api=1&query=Prestige%20Shine%20Auto%20Detailing%20Miramichi&query_place_id=ChIJYeXTLRf1oUwREAfbF-oZjrE";

export function ChristmasCeramicPromotion() {
  const { open } = useLeadDialog();

  const requestPackageQuote = (serviceKey: (typeof CERAMIC_PACKAGE_OPTIONS)[number]["key"]) => {
    const promotion: ChristmasCeramicPromotionQuoteContext = {
      promotionName: CHRISTMAS_CERAMIC_PROMOTION.title,
      serviceKey,
      promotionalStartingPrice: CHRISTMAS_CERAMIC_PROMOTION.startingPrices[serviceKey],
      bookingDeadline: CHRISTMAS_CERAMIC_PROMOTION.bookingDeadline,
      installationWindow: CHRISTMAS_CERAMIC_PROMOTION.installationWindow,
      depositAmount: CHRISTMAS_CERAMIC_PROMOTION.depositAmount,
    };

    open({ serviceKey, promotion });
  };

  return (
    <section
      aria-labelledby="christmas-ceramic-promotion-heading"
      className="relative overflow-hidden border-y border-white/10 bg-ink py-8 text-white sm:py-16"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,rgba(0,102,255,0.18),transparent_55%)]"
      />

      <div className="relative mx-auto max-w-6xl px-4">
        <div className="md:hidden">
          <Reveal className="mb-4 motion-reduce:!transform-none">
            <img
              src={CHRISTMAS_CERAMIC_PROMOTION.images.overview}
              alt="Overview of the Prestige Protection, Prestige Premium, and Prestige Elite ceramic coating packages"
              width={1122}
              height={1402}
              className="block h-auto w-full rounded-xl object-contain"
            />
          </Reveal>

          <Reveal delay={0.05} className="text-center motion-reduce:!transform-none">
            <p className="inline-flex items-center gap-2 rounded-full border border-brand/40 bg-brand/10 px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-white">
              <ShieldCheck aria-hidden="true" className="h-4 w-4 text-brand" />
              Limited-Time Christmas Offer.
            </p>
            <h2 className="mt-3 text-2xl font-extrabold tracking-tight">
              Christmas Ceramic Coating Promotion
            </h2>
            <p className="mt-2 text-xs leading-relaxed text-white/70">
              Premium protection packages at limited-time promotional prices.
            </p>
          </Reveal>

          <div className="mt-5 space-y-3">
            {CERAMIC_PACKAGE_OPTIONS.map((packageOption, index) => {
              const regularPrice = getCeramicPackageStartingPrice(packageOption.key);
              const promotionalPrice =
                CHRISTMAS_CERAMIC_PROMOTION.startingPrices[packageOption.key];
              const savings = regularPrice - promotionalPrice;

              return (
                <Reveal
                  key={packageOption.key}
                  delay={index * 0.05}
                  className="motion-reduce:!transform-none"
                >
                <article className="grid min-w-0 grid-cols-[68px_minmax(0,1fr)] gap-3 rounded-2xl border border-white/10 bg-white/[0.04] p-3 shadow-lg shadow-black/20">
                  <img
                    src={CHRISTMAS_CERAMIC_PROMOTION.images[packageOption.key]}
                    alt={`${packageOption.label}: ${packageOption.product}`}
                    width={1122}
                    height={1402}
                    loading="lazy"
                    className="block h-auto w-[68px] self-start rounded-lg bg-black object-contain"
                  />

                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <h3 className="text-sm font-extrabold leading-tight text-white">
                        {packageOption.label}
                      </h3>
                      <span className="rounded-full border border-brand/30 bg-brand/10 px-2 py-0.5 text-[9px] font-bold uppercase tracking-wide text-white/80">
                        {packageOption.flagship
                          ? "Flagship · Christmas offer"
                          : "Christmas offer"}
                      </span>
                    </div>

                    <div className="mt-1 flex flex-wrap items-baseline gap-x-2 gap-y-1">
                      <p className="text-[10px] font-semibold text-white/55">
                        Regular{" "}
                        <span className="line-through">
                          {formatPrice(regularPrice)} CAD
                        </span>
                      </p>
                      <p className="text-[11px] font-semibold text-white/65">
                        Now{" "}
                        <span className="text-sm font-extrabold text-white">
                          {formatPrice(promotionalPrice)} CAD
                        </span>
                      </p>
                      <span className="rounded-full bg-brand/15 px-2 py-0.5 text-[10px] font-bold text-white">
                        Save {formatPrice(savings)} CAD
                      </span>
                    </div>
                    <p className="mt-1 text-xs font-semibold leading-snug text-white">
                      {packageOption.product}
                    </p>
                    <p className="mt-1 text-[11px] leading-snug text-white/70">
                      {packageOption.protection}
                      {packageOption.registration ? ` · ${packageOption.registration}` : ""}
                    </p>

                    <button
                      type="button"
                      onClick={() => requestPackageQuote(packageOption.key)}
                      className="mt-3 inline-flex min-h-11 w-full items-center justify-center gap-1.5 rounded-lg bg-brand px-2 py-2 text-xs font-bold text-white transition hover:bg-brand/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 focus-visible:ring-offset-ink"
                    >
                      Request a Quote
                      <ArrowRight aria-hidden="true" className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </article>
              </Reveal>
              );
            })}
          </div>

          <Reveal
            delay={0.15}
            className="mt-4 rounded-2xl border border-white/10 bg-white/[0.04] p-3 motion-reduce:!transform-none"
          >
            <div className="grid grid-cols-2 gap-3">
              <div className="flex items-start gap-2">
                <Calendar aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-brand" />
                <p className="text-[11px] leading-snug text-white/80">
                  <span className="block font-bold text-white">
                    Book by {CHRISTMAS_CERAMIC_PROMOTION.bookingDeadline}
                  </span>
                  Installations in {CHRISTMAS_CERAMIC_PROMOTION.installationWindow}
                </p>
              </div>
              <div className="flex items-start gap-2">
                <ShieldCheck aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-brand" />
                <p className="text-[11px] leading-snug text-white/80">
                  <span className="block font-bold text-white">
                    {formatPrice(CHRISTMAS_CERAMIC_PROMOTION.depositAmount)} CAD deposit
                  </span>
                  Secures the appointment and applies to the final balance
                </p>
              </div>
            </div>
            <p className="mt-3 text-[11px] font-semibold leading-snug text-white/80">
              {CHRISTMAS_CERAMIC_PROMOTION.limitedAppointments}{" "}
              {CHRISTMAS_CERAMIC_PROMOTION.finalQuoteTerms}
            </p>
            <p className="mt-2 text-[10px] leading-relaxed text-white/55">
              {CHRISTMAS_CERAMIC_PROMOTION.warrantyTerms}
            </p>
            <p className="mt-2 text-[10px] font-semibold leading-relaxed text-white/70">
              {CHRISTMAS_CERAMIC_PROMOTION.credentials}
            </p>
          </Reveal>
        </div>

        <div className="hidden md:block">
          <div className="grid items-center gap-8 lg:grid-cols-[1.1fr_0.9fr] lg:gap-12">
            <Reveal className="motion-reduce:!transform-none">
              <p className="inline-flex items-center gap-2 rounded-full border border-brand/40 bg-brand/10 px-3 py-1 text-xs font-bold uppercase tracking-wider text-white">
                <ShieldCheck aria-hidden="true" className="h-4 w-4 text-brand" />
                Limited-Time Christmas Offer.
              </p>
              <h2
                id="christmas-ceramic-promotion-heading"
                className="mt-4 text-3xl font-extrabold tracking-tight sm:text-4xl"
              >
                Christmas Ceramic Coating Promotion
              </h2>
              <p className="mt-3 max-w-2xl text-sm leading-relaxed text-white/75 sm:text-base">
                Choose from three professional ceramic coating packages at limited-time
                promotional prices. Request a quote to confirm pricing for your vehicle.
              </p>

              <div className="mt-6 grid gap-3 sm:grid-cols-2">
                <div className="rounded-2xl border border-white/10 bg-white/5 p-4">
                  <Calendar aria-hidden="true" className="h-5 w-5 text-brand" />
                  <p className="mt-2 text-xs font-semibold uppercase tracking-wide text-white/55">
                    Booking deadline
                  </p>
                  <p className="mt-1 text-sm font-bold">
                    By {CHRISTMAS_CERAMIC_PROMOTION.bookingDeadline}
                  </p>
                </div>
                <div className="rounded-2xl border border-white/10 bg-white/5 p-4">
                  <Clock3 aria-hidden="true" className="h-5 w-5 text-brand" />
                  <p className="mt-2 text-xs font-semibold uppercase tracking-wide text-white/55">
                    Installation window
                  </p>
                  <p className="mt-1 text-sm font-bold">
                    {CHRISTMAS_CERAMIC_PROMOTION.installationWindow}
                  </p>
                </div>
              </div>

              <p className="mt-4 text-sm font-semibold text-white">
                {CHRISTMAS_CERAMIC_PROMOTION.limitedAppointments}
              </p>
              <p className="mt-2 max-w-2xl text-sm leading-relaxed text-white/70">
                A {formatPrice(CHRISTMAS_CERAMIC_PROMOTION.depositAmount)} CAD deposit secures the
                appointment and is applied to the final balance. Deposits are handled through the
                existing business process; no online payment is taken here.
              </p>
              <p className="mt-2 max-w-2xl text-xs leading-relaxed text-white/55">
                {CHRISTMAS_CERAMIC_PROMOTION.finalQuoteTerms}{" "}
                {CHRISTMAS_CERAMIC_PROMOTION.warrantyTerms}
              </p>
              <p className="mt-3 text-xs font-semibold text-white/75">
                {CHRISTMAS_CERAMIC_PROMOTION.credentials}
              </p>
            </Reveal>

            <Reveal
              delay={0.05}
              className="mx-auto w-full max-w-[420px] motion-reduce:!transform-none"
            >
              <figure className="overflow-hidden rounded-3xl border border-white/10 bg-black/40 p-2 shadow-2xl shadow-black/30">
                <img
                  src={CHRISTMAS_CERAMIC_PROMOTION.images.overview}
                  alt="Overview of the Prestige Protection, Prestige Premium, and Prestige Elite ceramic coating packages"
                  width={1122}
                  height={1402}
                  className="block h-auto w-full rounded-2xl object-contain"
                />
              </figure>
            </Reveal>
          </div>

          <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:mx-auto lg:mt-8 lg:max-w-5xl lg:grid-cols-3">
            {CERAMIC_PACKAGE_OPTIONS.map((packageOption, index) => {
              const regularPrice = getCeramicPackageStartingPrice(packageOption.key);
              const promotionalPrice =
                CHRISTMAS_CERAMIC_PROMOTION.startingPrices[packageOption.key];
              const savings = regularPrice - promotionalPrice;

              return (
                <Reveal
                  key={packageOption.key}
                  delay={index * 0.05}
                  className="motion-reduce:!transform-none"
                >
                <article className="flex min-w-0 flex-col overflow-hidden rounded-3xl border border-white/10 bg-white/[0.04] shadow-xl shadow-black/20 lg:h-full">
                  <div className="p-5 pb-4 lg:p-4 lg:pb-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h3 className="text-xl font-extrabold text-white lg:text-lg">
                          {packageOption.label}
                        </h3>
                        <p className="mt-1 text-xs font-semibold uppercase tracking-wide text-white/55">
                          {packageOption.flagship ? "Flagship package" : "Ceramic coating"}
                        </p>
                      </div>
                      <div className="shrink-0 rounded-xl border border-brand/40 bg-brand/10 px-3 py-2 text-right lg:px-2 lg:py-1.5">
                        <p className="text-[10px] font-bold uppercase tracking-wide text-white/60">
                          Christmas offer
                        </p>
                        <p className="text-[10px] font-semibold text-white/60">
                          Regular{" "}
                          <span className="line-through">
                            {formatPrice(regularPrice)} CAD
                          </span>
                        </p>
                        <p className="mt-0.5 text-lg font-extrabold text-white">
                          {formatPrice(promotionalPrice)}{" "}
                          CAD
                        </p>
                        <p className="text-[10px] font-bold text-white/80">
                          Save {formatPrice(savings)} CAD
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="bg-black lg:flex lg:h-72 lg:items-center lg:justify-center">
                    <img
                      src={CHRISTMAS_CERAMIC_PROMOTION.images[packageOption.key]}
                      alt={`${packageOption.label}: ${packageOption.product}`}
                      width={1122}
                      height={1402}
                      loading="lazy"
                      className="block h-auto w-full bg-black object-contain lg:h-full lg:w-full"
                    />
                  </div>

                  <div className="flex flex-1 flex-col p-5 lg:p-4">
                    <p className="font-bold text-white">{packageOption.product}</p>
                    <p className="mt-2 text-sm text-white/75">{packageOption.protection}</p>
                    {packageOption.registration && (
                      <p className="mt-1 text-sm text-white/75">{packageOption.registration}</p>
                    )}
                    <button
                      type="button"
                      onClick={() => requestPackageQuote(packageOption.key)}
                      className="mt-5 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-brand px-5 py-3 text-sm font-bold text-white transition hover:bg-brand/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 focus-visible:ring-offset-ink lg:mt-4"
                    >
                      Request a Quote
                      <ArrowRight aria-hidden="true" className="h-4 w-4" />
                    </button>
                  </div>
                </article>
              </Reveal>
              );
            })}
          </div>
        </div>

        <section
          aria-labelledby="ceramic-trust-heading"
          className="mt-8 rounded-2xl border border-white/10 bg-white/[0.04] p-4 sm:mt-10 sm:p-6"
        >
          <h3
            id="ceramic-trust-heading"
            className="text-center text-lg font-extrabold text-white sm:text-xl"
          >
            Trusted Ceramic Coating Care
          </h3>

          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            <div className="flex items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-3 text-center text-sm font-bold text-white">
              <ShieldCheck aria-hidden="true" className="h-5 w-5 shrink-0 text-brand" />
              Gtechniq Accredited installer
            </div>
            <div className="flex items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-3 text-center text-sm font-bold text-white">
              <ShieldCheck aria-hidden="true" className="h-5 w-5 shrink-0 text-brand" />
              System X Certified installer
            </div>
            <a
              href={GOOGLE_REVIEWS_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="flex flex-col items-center justify-center gap-1 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-3 text-center text-sm font-bold text-white transition hover:border-brand/50"
            >
              <span className="flex gap-0.5 text-brand" aria-label="5 stars">
                {Array.from({ length: 5 }, (_, index) => (
                  <Star
                    key={index}
                    aria-hidden="true"
                    className="h-4 w-4 fill-current"
                  />
                ))}
              </span>
              120+ 5-star Google reviews
              <span className="inline-flex items-center gap-1 text-xs font-medium text-white/65">
                Read reviews <ExternalLink aria-hidden="true" className="h-3 w-3" />
              </span>
            </a>
          </div>

          <div className="mt-4 grid grid-cols-3 gap-2 sm:gap-4">
            {CERAMIC_PROJECTS.map((project) => {
              const image = project.gallery?.[0] ?? project.img;
              const caption = project.title
                .replace(": Ceramic Coating", "")
                .replace("Chevrolet ", "");
              const imageAlt = `${project.title} completed project photograph`;

              return (
                <Dialog key={project.id}>
                  <figure className="min-w-0 overflow-hidden rounded-xl">
                    <DialogTrigger asChild>
                      <button
                        type="button"
                        aria-label={`View larger photo: ${caption}`}
                        className="group block w-full cursor-zoom-in rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 focus-visible:ring-offset-ink"
                      >
                        <img
                          src={image}
                          alt={imageAlt}
                          loading="lazy"
                          className="aspect-[4/3] w-full object-cover transition-transform duration-200 group-hover:scale-[1.03] motion-reduce:transition-none"
                        />
                      </button>
                    </DialogTrigger>
                    <figcaption className="mt-1 truncate text-center text-[10px] font-semibold text-white/70 sm:text-xs">
                      {caption}
                    </figcaption>
                  </figure>

                  <DialogContent className="max-h-[calc(100dvh-2rem)] w-[calc(100vw-2rem)] max-w-5xl overflow-y-auto border-white/15 bg-black p-4 pt-12 text-white sm:p-6 sm:pt-12">
                    <DialogHeader className="pr-10 text-left">
                      <DialogTitle className="text-white">{caption}</DialogTitle>
                      <DialogDescription className="text-white/70">
                        Ceramic coating project photo
                      </DialogDescription>
                    </DialogHeader>
                    <img
                      src={image}
                      alt={imageAlt}
                      className="mx-auto max-h-[calc(100dvh-10rem)] max-w-full object-contain"
                    />
                  </DialogContent>
                </Dialog>
              );
            })}
          </div>
        </section>
      </div>
    </section>
  );
}
