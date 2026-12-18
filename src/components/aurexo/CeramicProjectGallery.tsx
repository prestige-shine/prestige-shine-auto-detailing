import { useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowRight, Images } from "lucide-react";
import { Dialog, DialogTrigger } from "@/components/ui/dialog";
import { ProjectImageViewerContent } from "./ProjectImageViewer";

export type CeramicProjectPhoto = {
  sourceFilename: string;
  alt: string;
};

export type CeramicProject = {
  id: string;
  title: string;
  photos: CeramicProjectPhoto[];
};

const OPTIMIZED_PROJECT_IMAGE_PATH =
  "/images/ceramic-coating-projects/optimized/";

export const CERAMIC_PROJECTS: CeramicProject[] = [
  {
    id: "white-sedan",
    title: "White sedan",
    photos: [
      {
        sourceFilename: "IMG-20261217-WA0051.jpg",
        alt: "White sedan photographed inside a detailing bay.",
      },
    ],
  },
  {
    id: "black-dodge",
    title: "Black Dodge muscle car",
    photos: [
      {
        sourceFilename: "motion_photo_1305972929802441041.jpg",
        alt: "Black Dodge muscle car viewed from the rear and side.",
      },
      {
        sourceFilename: "motion_photo_2997620120013595627.jpg",
        alt: "Black Dodge muscle car viewed from behind.",
      },
    ],
  },
  {
    id: "orange-nissan",
    title: "Orange Nissan sedan",
    photos: [
      {
        sourceFilename: "motion_photo_1849075168622853626.jpg",
        alt: "Orange Nissan sedan viewed from the rear and side.",
      },
    ],
  },
  {
    id: "blue-gmc-pickup",
    title: "Blue GMC pickup",
    photos: [
      {
        sourceFilename: "motion_photo_7207065213974246252.jpg",
        alt: "Blue GMC pickup in an outdoor side view.",
      },
      {
        sourceFilename: "motion_photo_1977038885820033895.jpg",
        alt: "Close front-side view of a blue GMC pickup.",
      },
      {
        sourceFilename: "motion_photo_2781098369056260340.jpg",
        alt: "Blue GMC pickup photographed from the side in a detailing bay.",
      },
    ],
  },
  {
    id: "yellow-ram",
    title: "Yellow Ram pickup",
    photos: [
      {
        sourceFilename: "motion_photo_3952296770241046663.jpg",
        alt: "Yellow Ram pickup viewed from the side and rear.",
      },
    ],
  },
  {
    id: "black-suv",
    title: "Black SUV",
    photos: [
      {
        sourceFilename: "motion_photo_453462366964790119.jpg",
        alt: "Black SUV viewed from the rear and side.",
      },
    ],
  },
  {
    id: "white-ford-suv",
    title: "White Ford SUV",
    photos: [
      {
        sourceFilename: "motion_photo_4569515775535983591.jpg",
        alt: "White Ford SUV viewed from the front and side.",
      },
    ],
  },
  {
    id: "light-blue-crossover",
    title: "Light-blue crossover",
    photos: [
      {
        sourceFilename: "motion_photo_6983078089291590780.jpg",
        alt: "Light-blue crossover photographed from the front and side.",
      },
    ],
  },
  {
    id: "black-gmc-suv",
    title: "Black GMC SUV",
    photos: [
      {
        sourceFilename: "motion_photo_900607152802164219.jpg",
        alt: "Black GMC SUV viewed from the rear and side.",
      },
    ],
  },
];

const HOMEPAGE_PROJECT_IDS = ["black-dodge", "light-blue-crossover", "blue-gmc-pickup"];

export const CERAMIC_HOMEPAGE_PROJECTS = HOMEPAGE_PROJECT_IDS.map((id) =>
  CERAMIC_PROJECTS.find((project) => project.id === id),
).filter((project): project is CeramicProject => project !== undefined);

export function getResponsiveProjectImage(
  sourceFilename: string,
  maxEdge: 800 | 1800,
) {
  const extensionIndex = sourceFilename.lastIndexOf(".");
  const filename = sourceFilename.slice(0, extensionIndex);
  return `${OPTIMIZED_PROJECT_IMAGE_PATH}${filename}-${maxEdge}.jpg`;
}

export function CeramicProjectPhotoDialog({
  project,
  children,
}: {
  project: CeramicProject;
  children: ReactNode;
}) {
  const [activePhotoIndex, setActivePhotoIndex] = useState(0);

  return (
    <Dialog
      onOpenChange={(open) => {
        if (!open) {
          setActivePhotoIndex(0);
        }
      }}
    >
      <DialogTrigger asChild>{children}</DialogTrigger>

      <ProjectImageViewerContent
        title={project.title}
        description="Finished result"
        images={project.photos.map((photo) => ({
          src: getResponsiveProjectImage(photo.sourceFilename, 1800),
          thumbnailSrc: getResponsiveProjectImage(photo.sourceFilename, 800),
          alt: photo.alt,
        }))}
        activeIndex={activePhotoIndex}
        onActiveIndexChange={setActivePhotoIndex}
      />
    </Dialog>
  );
}

function ProjectCard({
  project,
  compact = false,
  matchHomepageTypography = false,
}: {
  project: CeramicProject;
  compact?: boolean;
  matchHomepageTypography?: boolean;
}) {
  return (
    <article
      data-ceramic-project-card
      className="min-w-0 overflow-hidden rounded-2xl border border-border bg-white shadow-sm transition hover:-translate-y-0.5 hover:shadow-lg motion-reduce:transition-none"
    >
      <CeramicProjectPhotoDialog project={project}>
        <button
          type="button"
          aria-label={`View photos of ${project.title}`}
          className="group block w-full text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand"
        >
          <span
            className={`relative block overflow-hidden ${
              compact ? "aspect-[16/10]" : "aspect-[4/3]"
            }`}
          >
            <img
              src={getResponsiveProjectImage(project.photos[0].sourceFilename, 800)}
              srcSet={`${getResponsiveProjectImage(project.photos[0].sourceFilename, 800)} 800w, ${getResponsiveProjectImage(project.photos[0].sourceFilename, 1800)} 1800w`}
              sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw"
              alt={project.photos[0].alt}
              loading="lazy"
              decoding="async"
              className="h-full w-full object-cover"
            />
            {project.photos.length > 1 && (
              <span className="absolute bottom-3 left-3 inline-flex items-center gap-1 rounded-full bg-ink/85 px-2.5 py-1 text-xs font-semibold text-white">
                <Images aria-hidden="true" className="h-3.5 w-3.5" />
                {project.photos.length} views
              </span>
            )}
          </span>
          <span className="flex flex-wrap items-center justify-start gap-x-3 gap-y-1 px-4 py-3">
            <span
              className={`min-w-0 text-ink ${
                matchHomepageTypography
                  ? "text-sm font-bold"
                  : "font-semibold"
              }`}
            >
              {project.title}
            </span>
            <span
              className={`shrink-0 text-muted-foreground ${
                matchHomepageTypography ? "text-xs" : "text-xs font-medium"
              }`}
            >
              View photos
            </span>
          </span>
        </button>
      </CeramicProjectPhotoDialog>
    </article>
  );
}

export function CeramicProjectGrid() {
  return (
    <div className="grid grid-cols-1 items-start gap-5 sm:grid-cols-2 lg:grid-cols-3">
      {CERAMIC_PROJECTS.map((project) => (
        <ProjectCard key={project.id} project={project} />
      ))}
    </div>
  );
}

export function CeramicProjectPreview({ compact = false }: { compact?: boolean }) {
  return (
    <section
      aria-labelledby={compact ? "ceramic-preview-service-heading" : "ceramic-preview-home-heading"}
      className={`mx-auto max-w-6xl px-4 ${compact ? "pb-12 pt-4" : "py-12"}`}
    >
      <div
        className={
          compact
            ? "flex flex-col justify-between gap-4 sm:flex-row sm:items-end"
            : "flex items-baseline justify-between gap-4"
        }
      >
        <div className="max-w-2xl">
          <p className="text-xs font-bold uppercase tracking-wide text-brand">
            Ceramic Coating Projects
          </p>
          <h2
            id={compact ? "ceramic-preview-service-heading" : "ceramic-preview-home-heading"}
            className={`mt-2 font-bold text-ink ${compact ? "text-xl sm:text-2xl" : "text-2xl sm:text-3xl"}`}
          >
            A closer look at selected vehicles
          </h2>
          {!compact && (
            <p className="mt-2 text-sm text-muted-foreground">
              Browse project photos with alternate views grouped together.
            </p>
          )}
        </div>
        <Link
          to="/ceramic-coating/gallery"
          className={
            compact
              ? "inline-flex min-h-11 shrink-0 items-center gap-2 self-start rounded-xl bg-brand px-4 py-2 text-sm font-semibold text-white transition hover:bg-brand-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 motion-reduce:transition-none sm:self-auto"
              : "inline-flex shrink-0 items-center gap-1 text-sm font-medium text-ink"
          }
        >
          View All Projects <ArrowRight aria-hidden="true" className="h-4 w-4" />
        </Link>
      </div>

      <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
        {CERAMIC_HOMEPAGE_PROJECTS.map((project) => (
          <ProjectCard
            key={project.id}
            project={project}
            compact={compact}
            matchHomepageTypography={!compact}
          />
        ))}
      </div>
    </section>
  );
}
