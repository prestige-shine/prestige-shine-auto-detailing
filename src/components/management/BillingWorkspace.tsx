import { useState, type ReactNode } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ArrowLeft, FilePlus, Plus, Printer, Search, X } from "lucide-react";
import { managementCustomers, managementCustomerDetail } from "@/lib/management.functions";
import {
  listBillingDocuments,
  getBillingDocument,
  saveBillingDocument,
  changeBillingStatus,
  convertBillingQuote,
  recordBillingPayment,
  reverseBillingPayment,
} from "@/lib/billing.functions";
import {
  type BillingDocument,
  type BillingInput,
  type DocumentStatus,
  type DocumentType,
  type PaymentMethod,
  paymentMethods,
} from "@/lib/billing.types";
import { billingTotals, cad, decimalCents, parseCents, parseTaxBps } from "@/lib/billing-money";
import { type Customer, type Vehicle, vehicleLabel } from "@/lib/management.types";
import { shopLocal } from "@/lib/shop-time";
import { ServicePresetPicker } from "./ServicePresetPicker";
import { insertPresetLine } from "@/lib/management-service-presets";

const card = "rounded-2xl border border-border bg-white p-4 sm:p-5";
const field =
  "w-full rounded-lg border border-border bg-white px-3 py-2 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-sky-500 disabled:opacity-60";
const primary =
  "inline-flex items-center justify-center gap-2 rounded-lg bg-ink px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-40";
const secondary =
  "inline-flex items-center justify-center gap-2 rounded-lg border border-border bg-white px-3 py-2 text-sm font-semibold text-ink disabled:opacity-40";
const danger = secondary + " text-red-700";
const title = "font-bold text-ink";
const methodNames: Record<PaymentMethod, string> = {
  cash: "Cash",
  e_transfer: "E-transfer",
  cheque: "Cheque",
  card: "Card",
  other: "Other",
};
const textStatus = (s: string) => s.replaceAll("_", " ");
const message = (e: unknown) =>
  e instanceof Error ? e.message : "Unable to complete this request.";
function ErrorLine({ error }: { error: unknown }) {
  return error ? (
    <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">
      {message(error)}
    </p>
  ) : null;
}
function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="grid gap-1 text-xs font-semibold text-ink/80">
      {label}
      {children}
    </label>
  );
}
function DateText({ value }: { value: string }) {
  return <>{new Date(value).toLocaleDateString("en-CA", { timeZone: "America/Moncton" })}</>;
}
function Totals({
  subtotal,
  discount,
  tax,
  total,
  rate,
}: {
  subtotal: number;
  discount: number;
  tax: number | null;
  total: number | null;
  rate: number | null;
}) {
  return (
    <dl className="ml-auto w-full max-w-xs grid gap-2 text-sm tabular-nums">
      <div className="flex justify-between">
        <dt>Subtotal</dt>
        <dd>{cad(subtotal)}</dd>
      </div>
      <div className="flex justify-between">
        <dt>Discount</dt>
        <dd>−{cad(discount)}</dd>
      </div>
      <div className="flex justify-between">
        <dt>Tax {rate === null ? "(not selected)" : `(${rate / 100}%)`}</dt>
        <dd>{cad(tax)}</dd>
      </div>
      <div className="flex justify-between border-t border-border pt-2 font-bold text-lg">
        <dt>Total (CAD)</dt>
        <dd>{cad(total)}</dd>
      </div>
    </dl>
  );
}
function CustomerPicker({
  userId,
  choose,
  cancel,
}: {
  userId: string;
  choose: (customer: Customer) => void;
  cancel: () => void;
}) {
  const list = useServerFn(managementCustomers);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);
  const q = useQuery({
    queryKey: ["management", userId, "customers", search, page],
    queryFn: () => list({ data: { search, page } }),
    retry: false,
  });
  return (
    <section className={card + " grid gap-3"}>
      <div className="flex justify-between gap-2">
        <h3 className="text-lg font-bold">Choose customer</h3>
        <button className={secondary} onClick={cancel}>
          Cancel
        </button>
      </div>
      <Field label="Customer name">
        <input
          className={field}
          placeholder="Search by name"
          maxLength={200}
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(0);
          }}
        />
      </Field>
      <ErrorLine error={q.error} />
      {q.isPending ? (
        <p className="text-sm">Loading customers…</p>
      ) : (
        q.data && (
          <>
            {!q.data.rows.length && (
              <p className="text-sm text-muted-foreground">
                No customer found. Create their profile in Customers first.
              </p>
            )}
            {q.data.rows.map((c) => (
              <button
                key={c.id}
                className={secondary + " justify-start text-left"}
                onClick={() => choose(c)}
              >
                {c.display_name} {c.contact_type === "commercial" ? "· Commercial" : ""}
              </button>
            ))}
            <div className="flex justify-between">
              <button
                className={secondary}
                disabled={page === 0}
                onClick={() => setPage((p) => p - 1)}
              >
                Previous
              </button>
              <button
                className={secondary}
                disabled={(page + 1) * 25 >= q.data.count}
                onClick={() => setPage((p) => p + 1)}
              >
                Next
              </button>
            </div>
          </>
        )
      )}
    </section>
  );
}
type EditorItem = { key: number; description: string; quantity: string; price: string };
function DocumentEditor({
  userId,
  customerId,
  type,
  doc,
  initialVehicle,
  cancel,
  saved,
}: {
  userId: string;
  customerId: string;
  type: DocumentType;
  doc?: BillingDocument;
  initialVehicle?: string;
  cancel: () => void;
  saved: (id: string) => void;
}) {
  const detail = useServerFn(managementCustomerDetail);
  const save = useServerFn(saveBillingDocument);
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["management", userId, "detail", customerId],
    queryFn: () => detail({ data: { id: customerId } }),
    retry: false,
  });
  const [vehicle, setVehicle] = useState(doc ? (doc.vehicle_id ?? "") : (initialVehicle ?? ""));
  const [items, setItems] = useState<EditorItem[]>(
    doc?.items.map((x, i) => ({
      key: i,
      description: x.description,
      quantity: String(x.quantity),
      price: decimalCents(x.unit_cents),
    })) ?? [{ key: 0, description: "", quantity: "1", price: "" }],
  );
  const [nextKey, setNextKey] = useState(items.length);
  const [discount, setDiscount] = useState(doc ? decimalCents(doc.discount_cents) : "0.00");
  const [tax, setTax] = useState(
    doc?.tax_bps === undefined || doc.tax_bps === null ? "" : String(doc.tax_bps / 100),
  );
  const [due, setDue] = useState(doc?.due_date ?? "");
  const [notes, setNotes] = useState(doc?.notes ?? "");
  const locked = !!doc?.source_quote_id;
  const [formError, setFormError] = useState<unknown>(null);
  function values(): BillingInput {
    const lines = items.map((i) => ({
      description: i.description.trim(),
      quantity: Number(i.quantity),
      unit_cents: parseCents(i.price),
    }));
    const disc = parseCents(discount);
    const rate = parseTaxBps(tax);
    billingTotals(lines, disc, rate);
    return {
      id: doc?.id,
      document_type: type,
      customer_id: customerId,
      vehicle_id: vehicle || null,
      items: lines,
      discount_cents: disc,
      tax_bps: rate,
      notes: notes.trim() || null,
      due_date: due || null,
    };
  }
  let preview: null | ReturnType<typeof billingTotals> = null;
  try {
    const v = values();
    preview = billingTotals(v.items, v.discount_cents, v.tax_bps);
  } catch {}
  const m = useMutation({
    mutationFn: (data: BillingInput) => save({ data }),
    onSuccess: async (r) => {
      await Promise.all([qc.invalidateQueries({ queryKey: ["billing", userId] }), qc.invalidateQueries({ queryKey: ["management", userId, "history"] })]);
      saved(r.id);
    },
  });
  function patch(key: number, change: Partial<EditorItem>) {
    setItems((xs) => xs.map((x) => (x.key === key ? { ...x, ...change } : x)));
  }
  const vehicles: Vehicle[] = q.data?.vehicles ?? [];
  return (
    <form
      className={card + " grid gap-4"}
      onSubmit={(e) => {
        e.preventDefault();
        if (m.isPending) return;
        try {
          setFormError(null);
          m.mutate(values());
        } catch (e) {
          setFormError(e);
        }
      }}
    >
      <h2 className="text-xl font-bold">{doc ? `Edit ${doc.document_number}` : `New ${type}`}</h2>
      <ErrorLine error={q.error} />
      {q.data ? (
        <p className="text-sm">
          <strong>Customer:</strong> {locked ? doc?.bill_to_name : q.data.customer.display_name}
        </p>
      ) : (
        <p className="text-sm">Loading customer…</p>
      )}
      {locked ? (
        <p className="rounded-lg bg-slate-50 p-3 text-sm">
          The accepted quote prices and vehicle are preserved. You can change the due date and
          terms.
        </p>
      ) : null}
      <Field label="Vehicle (optional)">
        <select
          className={field}
          value={vehicle}
          onChange={(e) => setVehicle(e.target.value)}
          disabled={locked || !q.data}
        >
          <option value="">No vehicle selected</option>
          {vehicles.map((v) => (
            <option key={v.id} value={v.id}>
              {vehicleLabel(v)}
            </option>
          ))}
          {locked && vehicle && !vehicles.some((v) => v.id === vehicle) && (
            <option value={vehicle}>{doc?.vehicle_label ?? "Quoted vehicle"}</option>
          )}
        </select>
      </Field>
      <div className="grid gap-2">
        <div className="flex justify-between items-center">
          <h3 className={title}>Services and products</h3>
          {!locked && (
            <button
              type="button"
              className={secondary}
              disabled={items.length >= 50}
              onClick={() => {
                setItems((xs) => [
                  ...xs,
                  { key: nextKey, description: "", quantity: "1", price: "" },
                ]);
                setNextKey((k) => k + 1);
              }}
            >
              <Plus size={16} /> Add line
            </button>
          )}
        </div>
        {!locked && (
          <ServicePresetPicker
            disabled={
              m.isPending ||
              (items.length >= 50 &&
                !items.some((x) => !x.description.trim() && !x.price.trim() && x.quantity === "1"))
            }
            add={(description, price) => {
              const result = insertPresetLine(items, nextKey, description, price);
              setItems(result.lines);
              setNextKey(result.nextKey);
            }}
          />
        )}
        {items.map((item, i) => (
          <div
            key={item.key}
            className="grid gap-2 rounded-xl border border-border p-3 sm:grid-cols-[minmax(0,2fr)_80px_125px_40px] items-end"
          >
            <Field label={`Service / item ${i + 1}`}>
              <input
                className={field}
                required
                maxLength={300}
                value={item.description}
                disabled={locked}
                onChange={(e) => patch(item.key, { description: e.target.value })}
                placeholder="Paint correction, ceramic coating…"
              />
            </Field>
            <Field label="Qty">
              <input
                className={field}
                type="number"
                required
                min={1}
                max={1000}
                step={1}
                value={item.quantity}
                disabled={locked}
                onChange={(e) => patch(item.key, { quantity: e.target.value })}
              />
            </Field>
            <Field label="Unit price ($)">
              <input
                className={field}
                inputMode="decimal"
                required
                value={item.price}
                disabled={locked}
                onChange={(e) => patch(item.key, { price: e.target.value })}
                placeholder="0.00"
              />
            </Field>
            {!locked && (
              <button
                disabled={items.length === 1}
                className={secondary + " px-2"}
                type="button"
                aria-label={`Remove line ${i + 1}`}
                onClick={() => setItems((xs) => xs.filter((x) => x.key !== item.key))}
              >
                <X size={16} />
              </button>
            )}
          </div>
        ))}
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Discount ($)">
          <input
            className={field}
            inputMode="decimal"
            required
            disabled={locked}
            value={discount}
            onChange={(e) => setDiscount(e.target.value)}
          />
        </Field>
        <Field label="Tax rate (%)">
          <input
            className={field}
            inputMode="decimal"
            disabled={locked}
            value={tax}
            placeholder="Choose explicitly"
            onChange={(e) => setTax(e.target.value)}
          />
        </Field>
        <Field label={type === "quote" ? "Valid until (optional)" : "Due date (optional)"}>
          <input
            className={field}
            type="date"
            value={due}
            onChange={(e) => setDue(e.target.value)}
          />
        </Field>
      </div>
      <p className="text-xs text-muted-foreground">
        Tax is deliberately unset for a new draft. Enter the applicable rate, or 0 only if no tax
        applies. Confirm before marking issued.
      </p>
      <Field label="Customer-facing terms / notes">
        <textarea
          className={field}
          rows={3}
          maxLength={10000}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
        />
      </Field>
      {preview ? (
        <Totals
          subtotal={preview.subtotal}
          discount={parseCents(discount)}
          tax={preview.taxAmount}
          total={preview.total}
          rate={parseTaxBps(tax)}
        />
      ) : (
        <p className="text-sm text-muted-foreground text-right">
          Complete valid line items to see the total.
        </p>
      )}
      <ErrorLine error={formError ?? m.error} />
      <div className="flex flex-wrap gap-2">
        <button type="submit" className={primary} disabled={!q.data || m.isPending}>
          {m.isPending ? "Saving…" : "Save draft"}
        </button>
        <button type="button" className={secondary} disabled={m.isPending} onClick={cancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}
function PaymentForm({
  userId,
  id,
  balance,
  cancel,
  done,
}: {
  userId: string;
  id: string;
  balance: number;
  cancel: () => void;
  done: () => void;
}) {
  const record = useServerFn(recordBillingPayment);
  const qc = useQueryClient();
  const [amount, setAmount] = useState(decimalCents(balance));
  const [method, setMethod] = useState<PaymentMethod>("e_transfer");
  const [day, setDay] = useState(shopLocal(new Date()).slice(0, 10));
  const [reference, setReference] = useState("");
  const [requestId] = useState(() => crypto.randomUUID());
  const [err, setErr] = useState<unknown>(null);
  const m = useMutation({
    mutationFn: (cents: number) =>
      record({
        data: {
          id: requestId,
          invoice_id: id,
          amount_cents: cents,
          method,
          paid_on: day,
          reference: reference.trim() || null,
        },
      }),
    onSuccess: async () => {
      await Promise.all([qc.invalidateQueries({ queryKey: ["billing", userId] }), qc.invalidateQueries({ queryKey: ["management", userId, "history"] })]);
      done();
    },
  });
  return (
    <form
      className="grid gap-3 rounded-xl border border-border p-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (m.isPending) return;
        try {
          const cents = parseCents(amount);
          if (cents <= 0 || cents > balance)
            throw new Error("Enter an amount greater than zero and no more than the balance.");
          setErr(null);
          m.mutate(cents);
        } catch (e) {
          setErr(e);
        }
      }}
    >
      <h3 className={title}>Record payment received</h3>
      <p className="text-xs text-muted-foreground">
        For money already received. This does not charge the customer.
      </p>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Received ($)">
          <input
            className={field}
            value={amount}
            inputMode="decimal"
            required
            onChange={(e) => setAmount(e.target.value)}
          />
        </Field>
        <Field label="Method">
          <select
            className={field}
            value={method}
            onChange={(e) => setMethod(e.target.value as PaymentMethod)}
          >
            {paymentMethods.map((x) => (
              <option value={x} key={x}>
                {methodNames[x]}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Received on">
          <input
            className={field}
            type="date"
            max={shopLocal(new Date()).slice(0, 10)}
            required
            value={day}
            onChange={(e) => setDay(e.target.value)}
          />
        </Field>
      </div>
      <Field label="Reference (optional)">
        <input
          className={field}
          value={reference}
          maxLength={300}
          onChange={(e) => setReference(e.target.value)}
          placeholder="Cheque or e-transfer reference"
        />
      </Field>
      <ErrorLine error={err ?? m.error} />
      <div className="flex gap-2">
        <button className={primary} type="submit" disabled={m.isPending}>
          {m.isPending ? "Saving…" : "Record payment"}
        </button>
        <button className={secondary} type="button" disabled={m.isPending} onClick={cancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}
function DocumentDetail({
  userId,
  id,
  edit,
  open,
  back,
  backLabel = "Documents",
}: {
  userId: string;
  id: string;
  edit: (doc: BillingDocument) => void;
  open: (id: string) => void;
  back: () => void;
  backLabel?: string;
}) {
  const fetch = useServerFn(getBillingDocument);
  const change = useServerFn(changeBillingStatus);
  const convert = useServerFn(convertBillingQuote);
  const reverse = useServerFn(reverseBillingPayment);
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["billing", userId, "detail", id],
    queryFn: () => fetch({ data: { id } }),
    retry: false,
  });
  const [paying, setPaying] = useState(false);
  const m = useMutation({
    mutationFn: (status: DocumentStatus) => change({ data: { id, status } }),
    onSuccess: () => Promise.all([qc.invalidateQueries({ queryKey: ["billing", userId] }), qc.invalidateQueries({ queryKey: ["management", userId, "history"] })]),
  });
  const c = useMutation({
    mutationFn: () => convert({ data: { id } }),
    onSuccess: async (r) => {
      await Promise.all([qc.invalidateQueries({ queryKey: ["billing", userId] }), qc.invalidateQueries({ queryKey: ["management", userId, "history"] })]);
      open(r.id);
    },
  });
  const r = useMutation({
    mutationFn: (input: { id: string; reason: string }) => reverse({ data: input }),
    onSuccess: () => Promise.all([qc.invalidateQueries({ queryKey: ["billing", userId] }), qc.invalidateQueries({ queryKey: ["management", userId, "history"] })]),
  });
  const busy = m.isPending || c.isPending || r.isPending || paying;
  if (q.isPending) return <p className={card}>Loading document…</p>;
  if (!q.data)
    return (
      <div className={card + " grid gap-3"} role="status">
        <ErrorLine error={q.error} />
        <button className={secondary} onClick={back}>
          Back
        </button>
      </div>
    );
  const { doc, payments, paid, balance } = q.data;
  function transition(status: DocumentStatus) {
    if (
      window.confirm(
        `Mark this ${doc.document_type} as ${status}? This does not send it to the customer.`,
      )
    )
      m.mutate(status);
  }
  const isInvoice = doc.document_type === "invoice";
  const displayStatus =
    isInvoice && doc.status === "issued" && balance === 0
      ? "paid"
      : isInvoice && doc.status === "issued" && paid > 0
        ? "partially paid"
        : doc.status;
  return (
    <section className={card + " grid gap-4"}>
      <div className="flex flex-wrap justify-between gap-2 print:hidden">
        <button className={secondary} onClick={back}>
          <ArrowLeft size={16} /> {backLabel}
        </button>
        <button className={secondary} disabled={busy} onClick={() => window.print()}>
          <Printer size={16} /> Print / PDF
        </button>
      </div>
      <div className="billing-printable grid gap-5">
        <style>{`@media print { body * { visibility:hidden!important; } .billing-printable,.billing-printable * { visibility:visible!important; } .billing-printable { position:absolute; left:0; top:0; width:100%; padding:20px; color:#000; background:#fff; } .billing-printable tr { break-inside:avoid; } .billing-printable { font-size:12pt; } }`}</style>
        <div className="border-b border-border pb-4 flex flex-wrap justify-between gap-4">
          <div>
            <p className="text-xs font-semibold text-ink/70">Prestige Shine Auto Detailing</p>
            <h2 className="text-2xl font-bold capitalize">
              {doc.document_type} {doc.document_number}
            </h2>
            <p className="text-xs text-red-700 font-bold">
              LOCAL TEST DOCUMENT — NOT FOR CUSTOMER USE
            </p>
          </div>
          <div className="text-right text-sm">
            <p className="font-bold capitalize">{displayStatus}</p>
            <p>
              {doc.issued_at ? "Issued " : "Created "}
              <DateText value={doc.issued_at ?? doc.created_at} />
            </p>
            {doc.due_date && (
              <p>
                {isInvoice ? "Due" : "Valid until"} {doc.due_date}
              </p>
            )}
          </div>
        </div>
        <div className="grid sm:grid-cols-2 gap-3 text-sm">
          <div>
            <p className="text-xs text-muted-foreground">Bill to</p>
            <p className="font-semibold break-words">{doc.bill_to_name}</p>
            <p className="break-words">{doc.bill_to_email}</p>
            <p>{doc.bill_to_phone}</p>
          </div>
          {doc.vehicle_label && (
            <div>
              <p className="text-xs text-muted-foreground">Vehicle</p>
              <p>{doc.vehicle_label}</p>
            </div>
          )}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="border-b border-border text-xs text-muted-foreground">
              <tr>
                <th className="py-2">Service / item</th>
                <th className="px-2 text-right">Qty</th>
                <th className="px-2 text-right">Unit</th>
                <th className="text-right">Amount</th>
              </tr>
            </thead>
            <tbody>
              {doc.items.map((x, i) => (
                <tr key={i} className="border-b border-border">
                  <td className="py-3 break-words">{x.description}</td>
                  <td className="px-2 text-right">{x.quantity}</td>
                  <td className="px-2 text-right">{cad(x.unit_cents)}</td>
                  <td className="text-right">{cad(x.quantity * x.unit_cents)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Totals
          subtotal={doc.subtotal_cents}
          discount={doc.discount_cents}
          tax={doc.tax_cents}
          total={doc.total_cents}
          rate={doc.tax_bps}
        />
        {isInvoice && doc.status === "issued" && (
          <div className="ml-auto w-full max-w-xs grid gap-2 text-sm tabular-nums">
            <div className="flex justify-between">
              <span>Received</span>
              <span>{cad(paid)}</span>
            </div>
            <div className="flex justify-between font-bold border-t border-border pt-2">
              <span>Balance due</span>
              <span>{cad(balance)}</span>
            </div>
          </div>
        )}
        {doc.notes && (
          <div className="text-sm">
            <p className="font-semibold">Terms / notes</p>
            <p className="whitespace-pre-wrap break-words">{doc.notes}</p>
          </div>
        )}
      </div>
      <ErrorLine error={q.error ?? m.error ?? c.error ?? r.error} />
      <div className="flex flex-wrap gap-2 border-t border-border pt-4">
        {doc.status === "draft" && (
          <>
            <button className={secondary} disabled={busy} onClick={() => edit(doc)}>
              Edit draft
            </button>
            <button
              className={primary}
              disabled={busy || doc.tax_bps === null}
              onClick={() => transition("issued")}
            >
              Mark issued
            </button>
          </>
        )}
        {!isInvoice && doc.status === "issued" && (
          <>
            <button className={primary} disabled={busy} onClick={() => transition("accepted")}>
              Mark accepted
            </button>
            <button className={secondary} disabled={busy} onClick={() => transition("declined")}>
              Mark declined
            </button>
          </>
        )}
        {!isInvoice && doc.status === "accepted" && (
          <button className={primary} disabled={busy} onClick={() => c.mutate()}>
            Convert to invoice
          </button>
        )}
        {doc.status !== "void" && (
          <button className={danger} disabled={busy || paid > 0} onClick={() => transition("void")}>
            Void document
          </button>
        )}
      </div>
      {doc.status === "draft" && doc.tax_bps === null && (
        <p className="text-xs text-amber-800">Select a tax rate in Edit draft before issuing.</p>
      )}
      {isInvoice && (
        <div className="grid gap-3 border-t border-border pt-4">
          <div className="flex justify-between flex-wrap gap-2 items-center">
            <h3 className={title}>Payment history</h3>
            {doc.status === "issued" && balance !== null && balance > 0 && (
              <button className={primary} disabled={busy} onClick={() => setPaying(true)}>
                <Plus size={16} /> Record payment
              </button>
            )}
          </div>
          {paying && balance !== null && (
            <PaymentForm
              userId={userId}
              id={id}
              balance={balance}
              cancel={() => setPaying(false)}
              done={() => setPaying(false)}
            />
          )}
          {!payments.length && (
            <p className="text-sm text-muted-foreground">No payments recorded.</p>
          )}
          {payments.map((p) => (
            <div
              key={p.id}
              className="rounded-lg border border-border p-3 flex flex-wrap gap-2 items-center justify-between text-sm"
            >
              <div>
                <p className="font-semibold">
                  {cad(p.amount_cents)} · {methodNames[p.method]}
                </p>
                <p className="text-xs text-muted-foreground">
                  {p.paid_on}
                  {p.reference ? " · " + p.reference : ""}
                </p>
                {p.reversed_at && (
                  <p className="text-xs text-red-700">Reversed: {p.reversal_reason}</p>
                )}
              </div>
              {!p.reversed_at && doc.status === "issued" && (
                <button
                  className={danger}
                  disabled={busy}
                  onClick={() => {
                    const reason = window.prompt(
                      "Reason for reversing this payment record (does not refund money):",
                    );
                    if (reason?.trim()) r.mutate({ id: p.id, reason: reason.trim() });
                  }}
                >
                  Reverse record
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
export function BillingWorkspace({
  userId,
  initialDocument,
  initialCreate,
  returnToCustomer,
}: {
  userId: string;
  initialDocument?: string;
  initialCreate?: { type: DocumentType; customerId: string; vehicleId?: string };
  returnToCustomer?: () => void;
}) {
  const list = useServerFn(listBillingDocuments);
  const [kind, setKind] = useState<"all" | DocumentType>("all");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState<string | undefined>(initialDocument);
  const [creating, setCreating] = useState<DocumentType | undefined>(initialCreate?.type);
  const [customerId, setCustomerId] = useState<string | undefined>(initialCreate?.customerId);
  const [creatingVehicle, setCreatingVehicle] = useState<string | undefined>(
    initialCreate?.vehicleId,
  );
  const [editing, setEditing] = useState<BillingDocument>();
  const q = useQuery({
    queryKey: ["billing", userId, "list", kind, search, page],
    queryFn: () => list({ data: { kind, search, page } }),
    retry: false,
    enabled: !selected && !creating && !editing,
  });
  function back() {
    setSelected(undefined);
    setCreating(undefined);
    setCustomerId(undefined);
    setCreatingVehicle(undefined);
    setEditing(undefined);
  }
  function open(id: string) {
    back();
    setSelected(id);
  }
  if (editing)
    return (
      <DocumentEditor
        key={editing.id}
        userId={userId}
        customerId={editing.customer_id}
        type={editing.document_type}
        doc={editing}
        cancel={() => setEditing(undefined)}
        saved={open}
      />
    );
  if (creating)
    return customerId ? (
      <DocumentEditor
        userId={userId}
        customerId={customerId}
        initialVehicle={creatingVehicle}
        type={creating}
        cancel={returnToCustomer ?? back}
        saved={open}
      />
    ) : (
      <CustomerPicker
        userId={userId}
        choose={(c) => setCustomerId(c.id)}
        cancel={returnToCustomer ?? back}
      />
    );
  if (selected)
    return (
      <DocumentDetail
        key={selected}
        userId={userId}
        id={selected}
        edit={setEditing}
        open={open}
        back={returnToCustomer ?? back}
        backLabel={returnToCustomer ? "Customer history" : "Documents"}
      />
    );
  return (
    <div className={card + " grid gap-4"}>
      <div className="flex flex-wrap justify-between gap-3 items-center">
        <div>
          <h2 className="text-xl font-bold">Quotes & invoices</h2>
          <p className="text-sm text-muted-foreground">
            Draft quotes, make invoices, and record payments received.
          </p>
        </div>
        <div className="flex gap-2">
          <button className={primary} onClick={() => setCreating("quote")}>
            <FilePlus size={16} /> New quote
          </button>
          <button className={secondary} onClick={() => setCreating("invoice")}>
            <Plus size={16} /> New invoice
          </button>
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <label className="relative grow">
          <Search size={16} className="absolute left-3 top-3 text-muted-foreground" />
          <input
            className={field + " pl-9"}
            aria-label="Search by customer name"
            placeholder="Search customer name"
            maxLength={200}
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(0);
            }}
          />
        </label>
        <select
          aria-label="Document type"
          className="rounded-lg border border-border px-3 text-sm"
          value={kind}
          onChange={(e) => {
            setKind(e.target.value as typeof kind);
            setPage(0);
          }}
        >
          <option value="all">All documents</option>
          <option value="quote">Quotes</option>
          <option value="invoice">Invoices</option>
        </select>
      </div>
      <ErrorLine error={q.error} />
      {q.isPending ? (
        <p className="text-sm">Loading documents…</p>
      ) : (
        q.data && (
          <>
            <p className="text-xs text-muted-foreground">{q.data.count} documents</p>
            {!q.data.rows.length && (
              <p className="py-8 text-center text-sm text-muted-foreground">
                No documents yet. Create a quote or invoice to begin.
              </p>
            )}
            {q.data.rows.map((d) => (
              <button
                key={d.id}
                className="grid gap-2 sm:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_100px_110px] text-left rounded-xl border border-border p-3 hover:border-sky-500"
                onClick={() => open(d.id)}
              >
                <div>
                  <p className="font-semibold">{d.document_number}</p>
                  <p className="text-xs capitalize text-muted-foreground">
                    {d.document_type} · <DateText value={d.created_at} />
                  </p>
                </div>
                <div className="break-words text-sm">
                  {d.bill_to_name}
                  <p className="text-xs text-muted-foreground">{d.vehicle_label}</p>
                </div>
                <span className="text-sm capitalize">{textStatus(d.listStatus)}</span>
                <span className="text-sm font-semibold tabular-nums sm:text-right">
                  {cad(d.total_cents)}
                </span>
              </button>
            ))}
            <div className="flex justify-between">
              <button
                className={secondary}
                disabled={page === 0}
                onClick={() => setPage((p) => p - 1)}
              >
                Previous
              </button>
              <button
                className={secondary}
                disabled={(page + 1) * 25 >= q.data.count}
                onClick={() => setPage((p) => p + 1)}
              >
                Next
              </button>
            </div>
          </>
        )
      )}
    </div>
  );
}
