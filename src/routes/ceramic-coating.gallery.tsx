import { createFileRoute } from "@tanstack/react-router";
import { useLeadDialog } from "@/contexts/LeadDialogContext";
import { CeramicProjectGrid } from "@/components/aurexo/CeramicProjectGallery";
import { PageHeader } from "@/components/aurexo/PageHeader";

export const Route = createFileRoute("/ceramic-coating/gallery")({
  head: () => ({
    meta: [
      {
        title: "Ceramic Coating Project Gallery | Prestige Shine Auto Detailing",
      },
      {
        name: "description",
        content:
          "Explore vehicle photos grouped into ceramic coating projects by Prestige Shine Auto Detailing in Miramichi, New Brunswick.",
      },
    ],
    links: [
      {
        rel: "canonical",
        href: "https://prestigeshineautodetailing.ca/ceramic-coating/gallery",
      },
    ],
  }),
  component: CeramicCoatingGallery,
});

function CeramicCoatingGallery() {
  const { open } = useLeadDialog();

  return (
    <main>
      <PageHeader
        eyebrow="Ceramic Coating"
        title="Ceramic Coating Project Gallery"
        subtitle="Browse vehicle photos grouped by project, with alternate views kept together. Captions describe visible vehicle details without adding unverified specifications."
      />

      <section className="mx-auto max-w-6xl px-4 py-10 sm:py-14">
        <div className="mb-7 max-w-3xl">
          <p className="text-sm leading-relaxed text-muted-foreground">
            Select a photo to view it larger. For projects with multiple photos, use the on-screen
            controls or arrow keys to browse each view.
          </p>
        </div>

        <CeramicProjectGrid />

        <div className="mt-12 rounded-3xl bg-ink px-6 py-8 text-center text-white sm:px-10">
          <h2 className="text-2xl font-bold sm:text-3xl">Interested in a ceramic coating quote?</h2>
          <p className="mx-auto mt-2 max-w-2xl text-sm text-white/70">
            Share your vehicle details and the team can help you choose the right next step.
          </p>
          <button
            type="button"
            onClick={() => open()}
            className="mt-5 inline-flex min-h-11 items-center justify-center rounded-xl bg-brand px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 focus-visible:ring-offset-ink motion-reduce:transition-none"
          >
            Request a Ceramic Quote
          </button>
        </div>
      </section>
    </main>
  );
}
