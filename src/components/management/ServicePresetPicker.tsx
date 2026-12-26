import { useState } from "react";
import { Plus } from "lucide-react";
import { SERVICE_PRESETS, servicePreset } from "@/lib/management-service-presets";
import { VEHICLE_SIZES, type VehicleSizeKey } from "@/lib/pricing";
import { shopLocal } from "@/lib/shop-time";
import { cad } from "@/lib/billing-money";
const field = "w-full rounded-lg border border-border bg-white px-3 py-2 text-sm text-ink";
export function ServicePresetPicker({
  add,
  disabled,
}: {
  add: (description: string, price: string) => void;
  disabled: boolean;
}) {
  const [key, setKey] = useState("");
  const [size, setSize] = useState<VehicleSizeKey | "">("");
  const [priceDate, setPriceDate] = useState(() => shopLocal(new Date()).slice(0, 10));
  const [notice, setNotice] = useState("");
  const selected = SERVICE_PRESETS.find((p) => p.key === key);
  const preset = servicePreset(key, size, priceDate);
  const groups = [...new Set(SERVICE_PRESETS.map((p) => p.group))];
  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 grid gap-3">
      <h4 className="font-semibold text-sm text-ink">Service price list</h4>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1 text-xs font-semibold">
          Service
          <select
            className={field}
            value={key}
            onChange={(e) => {
              setKey(e.target.value);
              setNotice("");
            }}
            disabled={disabled}
          >
            <option value="">Choose a service</option>
            {groups.map((group) => (
              <optgroup key={group} label={group}>
                {SERVICE_PRESETS.filter((p) => p.group === group).map((p) => (
                  <option key={p.key} value={p.key}>
                    {p.label}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </label>
        {selected?.kind === "size" && (
          <label className="grid gap-1 text-xs font-semibold">
            Vehicle size (confirm)
            <select
              className={field}
              value={size}
              onChange={(e) => {
                setSize(e.target.value as VehicleSizeKey | "");
                setNotice("");
              }}
              disabled={disabled}
            >
              <option value="">Choose size</option>
              {VEHICLE_SIZES.map((v) => (
                <option key={v.key} value={v.key}>
                  {v.label}
                </option>
              ))}
            </select>
          </label>
        )}
        {selected?.key === "full" && (
          <label className="grid gap-1 text-xs font-semibold">
            Price list date
            <input
              type="date"
              className={field}
              value={priceDate}
              onChange={(e) => {
                setPriceDate(e.target.value);
                setNotice("");
              }}
              disabled={disabled}
            />
          </label>
        )}
      </div>
      {selected && (
        <div className="flex flex-wrap gap-3 items-center justify-between">
          <div className="text-sm">
            {!preset ? (
              <p className="text-muted-foreground">
                Choose vehicle size and a valid price list date.
              </p>
            ) : (
              <>
                {preset.referenceCents !== null && (
                  <p className="font-semibold">Starting price: {cad(preset.referenceCents)}</p>
                )}
                <p className="text-xs text-muted-foreground">
                  {preset.custom
                    ? "Enter the agreed custom price on the line item."
                    : "Starting price is editable. Confirm actual vehicle condition and scope."}
                </p>
              </>
            )}
          </div>
          <button
            type="button"
            className="inline-flex gap-2 items-center rounded-lg bg-ink px-3 py-2 text-sm font-semibold text-white disabled:opacity-40"
            disabled={!preset || disabled}
            onClick={() => {
              if (!preset) return;
              add(preset.description, preset.unitPrice);
              setNotice(preset.description + " added.");
              setKey("");
              setSize("");
            }}
          >
            <Plus size={15} /> Add service
          </button>
        </div>
      )}
      {notice && (
        <p role="status" className="text-sm text-emerald-800">
          {notice}
        </p>
      )}
      <p className="text-xs text-muted-foreground">
        Standard website starting prices only. Special promotions, condition surcharges, commercial
        contracts and tax must be confirmed separately. Full detail uses the price list in effect on
        the selected date.
      </p>
    </div>
  );
}
