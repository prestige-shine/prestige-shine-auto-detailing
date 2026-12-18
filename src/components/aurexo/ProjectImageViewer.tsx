import { useState, type ComponentProps, type TouchEvent } from "react";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import {
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";

export type ProjectViewerImage = {
  src: string;
  alt: string;
  thumbnailSrc?: string;
};

type ProjectImageViewerContentProps = {
  title: string;
  description: string;
  images: ProjectViewerImage[];
  activeIndex: number;
  onActiveIndexChange: (index: number) => void;
  onCloseAutoFocus?: ComponentProps<typeof DialogContent>["onCloseAutoFocus"];
};

export function ProjectImageViewerContent({
  title,
  description,
  images,
  activeIndex,
  onActiveIndexChange,
  onCloseAutoFocus,
}: ProjectImageViewerContentProps) {
  const [touchStartX, setTouchStartX] = useState<number | null>(null);
  const activeImage = images[activeIndex];

  if (!activeImage) {
    throw new Error("Project image viewer requires a selected image.");
  }

  const changeImage = (offset: number) => {
    if (images.length < 2) return;
    onActiveIndexChange(
      (activeIndex + offset + images.length) % images.length,
    );
  };

  const handleTouchStart = (event: TouchEvent<HTMLDivElement>) => {
    setTouchStartX(event.touches[0]?.clientX ?? null);
  };

  const handleTouchEnd = (event: TouchEvent<HTMLDivElement>) => {
    if (touchStartX === null) return;

    const touchEndX = event.changedTouches[0]?.clientX;
    if (touchEndX === undefined) {
      setTouchStartX(null);
      return;
    }

    const distance = touchStartX - touchEndX;
    if (Math.abs(distance) > 50) {
      changeImage(distance > 0 ? 1 : -1);
    }

    setTouchStartX(null);
  };

  return (
    <DialogContent
      onCloseAutoFocus={onCloseAutoFocus}
      onKeyDown={(event) => {
        if (images.length < 2) return;
        if (event.key === "ArrowLeft") {
          event.preventDefault();
          changeImage(-1);
        } else if (event.key === "ArrowRight") {
          event.preventDefault();
          changeImage(1);
        }
      }}
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
      className="fixed inset-0 left-0 top-0 z-[100] flex h-[100dvh] w-screen max-w-none translate-x-0 translate-y-0 pointer-events-none flex-col gap-0 overflow-hidden rounded-none border-none bg-black/95 p-0 text-white shadow-none duration-200 sm:rounded-none [&>button:last-child]:hidden"
    >
      <div className="pointer-events-auto flex items-center justify-between px-4 py-4 sm:px-6">
        <div className="min-w-0">
          <DialogTitle className="truncate text-sm font-medium text-white/80">
            {title}
          </DialogTitle>
          <DialogDescription className="mt-0.5 text-xs font-medium text-white/50">
            {description}
          </DialogDescription>
        </div>

        <DialogClose asChild>
          <button
            type="button"
            onClick={() => setTouchStartX(null)}
            className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-white/10 text-white transition hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white motion-reduce:transition-none"
            aria-label="Close gallery"
          >
            <X aria-hidden="true" className="h-5 w-5" />
          </button>
        </DialogClose>
      </div>

      <div
        className="pointer-events-none relative flex min-h-0 flex-1 items-center justify-center px-4 sm:px-16"
      >
        <img
          src={activeImage.src}
          alt={activeImage.alt}
          className="pointer-events-auto max-h-[75vh] max-w-[92vw] select-none object-contain sm:max-h-[78vh]"
          draggable={false}
        />

        {images.length > 1 && (
          <>
            <button
              type="button"
              onClick={() => changeImage(-1)}
              className="pointer-events-auto absolute left-2 grid h-11 w-11 place-items-center rounded-full bg-white/10 text-white transition hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white sm:left-5 motion-reduce:transition-none"
              aria-label="Previous photo"
            >
              <ChevronLeft aria-hidden="true" className="h-6 w-6" />
            </button>

            <button
              type="button"
              onClick={() => changeImage(1)}
              className="pointer-events-auto absolute right-2 grid h-11 w-11 place-items-center rounded-full bg-white/10 text-white transition hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white sm:right-5 motion-reduce:transition-none"
              aria-label="Next photo"
            >
              <ChevronRight aria-hidden="true" className="h-6 w-6" />
            </button>
          </>
        )}
      </div>

      <div
        className="pointer-events-none pb-3 text-center text-xs font-medium text-white/70"
        aria-live="polite"
      >
        {activeIndex + 1} / {images.length}
      </div>

      {images.length > 1 && (
        <div className="pointer-events-auto overflow-x-auto px-4 pb-5">
          <div className="mx-auto flex w-max gap-2">
            {images.map((image, index) => (
              <button
                key={`${image.src}-${index}`}
                type="button"
                onClick={() => onActiveIndexChange(index)}
                className={`overflow-hidden rounded-lg border-2 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white motion-reduce:transition-none ${
                  index === activeIndex
                    ? "border-white"
                    : "border-transparent opacity-60 hover:opacity-100"
                }`}
                aria-label={`View photo ${index + 1} of ${images.length}`}
                aria-pressed={index === activeIndex}
              >
                <img
                  src={image.thumbnailSrc ?? image.src}
                  alt=""
                  loading="lazy"
                  decoding="async"
                  className="h-14 w-20 object-cover sm:h-16 sm:w-24"
                />
              </button>
            ))}
          </div>
        </div>
      )}
    </DialogContent>
  );
}
