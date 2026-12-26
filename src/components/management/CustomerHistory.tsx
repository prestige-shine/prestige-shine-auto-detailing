import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { CalendarDays, ChevronLeft, ChevronRight, FileText, Plus } from "lucide-react";
import { customerHistory } from "@/lib/customer-history.functions";
import { vehicleLabel, type Vehicle, type Appointment } from "@/lib/management.types";
import type { DocumentType } from "@/lib/billing.types";
import { displayShopTime } from "@/lib/shop-time";
import { cad } from "@/lib/billing-money";

const secondary =
  "inline-flex items-center justify-center gap-2 rounded-lg border border-border bg-white px-3 py-2 text-sm font-semibold text-ink disabled:opacity-40";
const historyRow =
  "w-full flex flex-wrap justify-between items-center gap-2 text-left rounded-lg border border-border p-3 hover:border-sky-500 disabled:opacity-60";
function Pages({
  page,
  count,
  change,
}: {
  page: number;
  count: number;
  change: (n: number) => void;
}) {
  if (count <= 10) return null;
  return (
    <div className="flex items-center justify-between gap-2">
      <button
        className={secondary}
        disabled={page === 0}
        onClick={() => change(page - 1)}
        aria-label="Previous page"
      >
        <ChevronLeft size={14} />
      </button>
      <span className="text-xs text-muted-foreground">
        {page * 10 + 1}–{Math.min(count, (page + 1) * 10)} of {count}
      </span>
      <button
        className={secondary}
        disabled={(page + 1) * 10 >= count}
        onClick={() => change(page + 1)}
        aria-label="Next page"
      >
        <ChevronRight size={14} />
      </button>
    </div>
  );
}
export function CustomerHistory({
  userId,
  customerId,
  vehicles,
  disabled,
  editAppointment,
  openDocument,
  newDocument,
}: {
  userId: string;
  customerId: string;
  vehicles: Vehicle[];
  disabled: boolean;
  editAppointment: (a: Appointment) => void;
  openDocument: (id: string) => void;
  newDocument: (type: DocumentType, vehicleId?: string) => void;
}) {
  const [vehicle, setVehicle] = useState("");
  const [appointmentPage, setAppointmentPage] = useState(0);
  const [documentPage, setDocumentPage] = useState(0);
  const load = useServerFn(customerHistory);
  const q = useQuery({
    queryKey: ["management", userId, "history", customerId, vehicle, appointmentPage, documentPage],
    queryFn: () =>
      load({ data: { customerId, vehicleId: vehicle || null, appointmentPage, documentPage } }),
    retry: false,
    refetchOnMount: "always",
  });
  const d = q.data;
  return (
    <section className="border-t border-border pt-4 grid gap-4">
      <div className="flex flex-wrap gap-2 items-center justify-between">
        <h3 className="font-bold text-ink text-lg">Customer history</h3>
        <label className="text-xs font-semibold grid gap-1">
          Filter by vehicle
          <select
            className="rounded-lg border border-border bg-white px-3 py-2 text-sm"
            value={vehicle}
            onChange={(e) => {
              setVehicle(e.target.value);
              setAppointmentPage(0);
              setDocumentPage(0);
            }}
            disabled={disabled}
          >
            <option value="">All vehicles</option>
            {vehicles.map((v) => (
              <option value={v.id} key={v.id}>
                {vehicleLabel(v)}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="flex flex-wrap gap-2">
        <button
          className={secondary}
          disabled={disabled}
          onClick={() => newDocument("quote", vehicle || undefined)}
        >
          <Plus size={14} /> New quote
        </button>
        <button
          className={secondary}
          disabled={disabled}
          onClick={() => newDocument("invoice", vehicle || undefined)}
        >
          <Plus size={14} /> New invoice
        </button>
      </div>
      {q.isError ? (
        <div role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">
          {q.error instanceof Error ? q.error.message : "Unable to load history."}{" "}
          <button className="underline" onClick={() => void q.refetch()}>
            Retry
          </button>
        </div>
      ) : q.isPending || !d ? (
        <p className="text-sm text-muted-foreground">Loading history…</p>
      ) : (
        <>
          <div className="grid gap-2">
            <h4 className="font-semibold flex gap-2 items-center">
              <CalendarDays size={16} /> Appointments ({d.appointmentCount})
            </h4>
            {!d.appointments.length && (
              <p className="text-sm text-muted-foreground">No appointments for this selection.</p>
            )}
            {d.appointments.map((a) => (
              <button
                key={a.id}
                className={historyRow}
                disabled={disabled}
                onClick={() => editAppointment(a)}
              >
                <div className="min-w-0">
                  <p className="font-semibold text-sm break-words">{a.service_summary}</p>
                  <p className="text-xs break-words text-muted-foreground">
                    {a.vehicle_name} · {displayShopTime(a.starts_at)}
                  </p>
                </div>
                <span
                  className={
                    "text-xs font-semibold capitalize " +
                    (a.status === "completed" ? "text-emerald-800" : "text-muted-foreground")
                  }
                >
                  {a.status.replaceAll("_", " ")}
                </span>
              </button>
            ))}
            <Pages page={appointmentPage} count={d.appointmentCount} change={setAppointmentPage} />
          </div>
          <div className="grid gap-2">
            <h4 className="font-semibold flex gap-2 items-center">
              <FileText size={16} /> Quotes & invoices ({d.documentCount})
            </h4>
            {!d.documents.length && (
              <p className="text-sm text-muted-foreground">No documents for this selection.</p>
            )}
            {d.documents.map((doc) => (
              <button
                key={doc.id}
                className={historyRow}
                disabled={disabled}
                onClick={() => openDocument(doc.id)}
              >
                <div className="min-w-0">
                  <p className="text-sm font-semibold break-words">{doc.document_number}</p>
                  <p className="text-xs text-muted-foreground break-words">
                    {doc.vehicle_label || "No vehicle specified"} ·{" "}
                    {displayShopTime(doc.created_at)}
                  </p>
                </div>
                <div className="text-right">
                  <p className="font-semibold tabular-nums text-sm">{cad(doc.total_cents)}</p>
                  <p className="text-xs capitalize text-muted-foreground">
                    {doc.status}
                    {doc.document_type === "invoice" && doc.status === "issued"
                      ? " · View payment details"
                      : ""}
                  </p>
                </div>
              </button>
            ))}
            <Pages page={documentPage} count={d.documentCount} change={setDocumentPage} />
          </div>
        </>
      )}
      <p className="text-xs text-muted-foreground">
        Shows recorded appointments, including cancellations, and all document statuses. Open an
        invoice for its current payment balance. Completed appointments are identified by their
        recorded status.
      </p>
    </section>
  );
}
