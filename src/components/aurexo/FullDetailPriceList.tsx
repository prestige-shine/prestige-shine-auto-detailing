import { formatPrice, getFullDetailPriceRows } from "@/lib/pricing";

type FullDetailPriceListProps = {
  compact?: boolean;
  showExamples?: boolean;
};

export function FullDetailPriceList({
  compact = false,
  showExamples = false,
}: FullDetailPriceListProps) {
  const rows = getFullDetailPriceRows();

  return (
    <dl className={compact ? "grid grid-cols-2 gap-2" : "divide-y divide-border"}>
      {rows.map(({ key, label, examples, price }) => (
        <div
          key={key}
          className={
            compact
              ? "rounded-lg border border-border bg-white px-2.5 py-2"
              : "grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3 py-2 first:pt-0"
          }
        >
          <div className={compact ? "" : "min-w-0"}>
            <dt
              className={
                compact
                  ? "text-[11px] font-semibold leading-tight text-ink"
                  : "text-xs font-semibold text-ink"
              }
            >
              {label}
            </dt>
            {showExamples && (
              <dd className="mt-0.5 text-[11px] leading-snug text-muted-foreground">{examples}</dd>
            )}
          </div>
          <dd
            className={
              compact
                ? "mt-1 text-xs font-bold text-ink"
                : "whitespace-nowrap text-xs font-bold text-ink"
            }
          >
            {formatPrice(price)} CAD
          </dd>
        </div>
      ))}
    </dl>
  );
}
