import { useState, type FormEvent, type ReactNode } from "react";
import { FinanceWorkspace } from "./FinanceWorkspace";
import { AvailabilityWorkspace } from "./AvailabilityWorkspace";
import { LabourWorkspace } from "./LabourWorkspace";
import { ExpensesWorkspace } from "./ExpensesWorkspace";
import { BillingWorkspace } from "./BillingWorkspace";
import { OverviewWorkspace } from "./OverviewWorkspace";
import { CustomerHistory } from "./CustomerHistory";
import type { DocumentType } from "@/lib/billing.types";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  ChartNoAxesCombined,
  CalendarDays,
  CalendarCheck,
  LayoutDashboard,
  Car,
  ChevronLeft,
  ChevronRight,
  FileText,
  Plus,
  Search,
  Users,
  Wallet,
} from "lucide-react";
import {
  managementCustomers,
  managementCustomerDetail,
  saveManagementCustomer,
  saveManagementVehicle,
  linkManagementEnquiry,
  managementCalendar,
  saveManagementAppointment,
} from "@/lib/management.functions";
import {
  appointmentStatuses,
  vehicleLabel,
  type Customer,
  type CustomerMatch,
  type Vehicle,
  type Appointment,
  type CalendarEntry,
  type AppointmentStatus,
} from "@/lib/management.types";
import { displayShopTime, shiftShopDate, shopLocal } from "@/lib/shop-time";

const panel = "rounded-2xl border border-border bg-white p-4 sm:p-5";
const field =
  "w-full rounded-lg border border-border bg-white px-3 py-2 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-sky-500";
const primary =
  "inline-flex items-center justify-center gap-2 rounded-lg bg-ink px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50";
const secondary =
  "inline-flex items-center justify-center gap-2 rounded-lg border border-border bg-white px-3 py-2 text-sm font-semibold text-ink disabled:opacity-40";
const heading = "font-bold text-ink";
type Enquiry = { id: string; full_name: string; created_at: string };
function errorText(e: unknown) {
  return e instanceof Error ? e.message : "Unable to complete this request. Try again.";
}
function ErrorLine({ error }: { error: unknown }) {
  return error ? (
    <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">
      {errorText(error)}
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
function FormActions({
  busy,
  close,
  label = "Save",
}: {
  busy: boolean;
  close: () => void;
  label?: string;
}) {
  return (
    <div className="flex flex-wrap gap-2">
      <button className={primary} disabled={busy} type="submit">
        {busy ? "Saving…" : label}
      </button>
      <button className={secondary} disabled={busy} type="button" onClick={close}>
        Cancel
      </button>
    </div>
  );
}
function CustomerForm({
  customer,
  userId,
  close,
  saved,
}: {
  customer?: Customer;
  userId: string;
  close: () => void;
  saved: (id: string) => void;
}) {
  const save = useServerFn(saveManagementCustomer);
  const qc = useQueryClient();
  const [name, setName] = useState(customer?.display_name ?? "");
  const [type, setType] = useState<Customer["contact_type"]>(
    customer?.contact_type ?? "individual",
  );
  const [email, setEmail] = useState(customer?.email ?? "");
  const [phone, setPhone] = useState(customer?.phone ?? "");
  const [notes, setNotes] = useState(customer?.notes ?? "");
  const [matches, setMatches] = useState<CustomerMatch[]>([]);
  const m = useMutation({
    mutationFn: (confirmed: boolean) =>
      save({
        data: {
          id: customer?.id,
          display_name: name,
          contact_type: type,
          email,
          phone,
          notes,
          confirm_duplicate: confirmed,
        },
      }),
    onSuccess: async (r) => {
      if (!r.saved) {
        setMatches(r.matches);
        return;
      }
      await qc.invalidateQueries({ queryKey: ["management", userId] });
      saved(r.id);
    },
  });
  return (
    <form
      className="grid gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (!m.isPending) m.mutate(false);
      }}
    >
      <h3 className={heading}>{customer ? "Edit customer" : "New customer"}</h3>
      <fieldset disabled={m.isPending} className="grid gap-3">
        <Field label="Customer or company name">
          <input
            className={field}
            required
            maxLength={200}
            value={name}
            onChange={(e) => {
              setMatches([]);
              setName(e.target.value);
            }}
          />
        </Field>
        <Field label="Account type">
          <select
            className={field}
            value={type}
            onChange={(e) => setType(e.target.value as Customer["contact_type"])}
          >
            <option value="individual">Individual</option>
            <option value="commercial">Commercial / fleet</option>
          </select>
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Email">
            <input
              className={field}
              type="email"
              maxLength={320}
              value={email}
              onChange={(e) => {
                setMatches([]);
                setEmail(e.target.value);
              }}
            />
          </Field>
          <Field label="Phone">
            <input
              className={field}
              type="tel"
              maxLength={64}
              value={phone}
              onChange={(e) => {
                setMatches([]);
                setPhone(e.target.value);
              }}
            />
          </Field>
        </div>
        <Field label="Private notes">
          <textarea
            className={field}
            rows={3}
            maxLength={10000}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
        </Field>
      </fieldset>
      <ErrorLine error={m.error} />
      {matches.length > 0 && (
        <section
          role="alert"
          className="grid gap-3 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950"
        >
          <p className="font-bold">Possible duplicate customer</p>
          <p>
            Review these existing active records before saving. People can legitimately share a name
            or contact details.
          </p>
          {matches.map((match) => (
            <div
              key={match.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-white p-2"
            >
              <div className="min-w-0 break-words">
                <p className="font-semibold">{match.display_name}</p>
                <p>
                  {[match.email, match.phone].filter(Boolean).join(" · ") || "No contact details"}
                </p>
                <p className="text-xs">
                  Record {match.id.slice(-8)} · {displayShopTime(match.created_at)} · Matches:{" "}
                  {[
                    match.name_match && "name",
                    match.email_match && "email",
                    match.phone_match && "phone",
                  ]
                    .filter(Boolean)
                    .join(", ")}
                </p>
              </div>
              {!customer && (
                <button
                  type="button"
                  className={secondary}
                  disabled={m.isPending}
                  onClick={() => saved(match.id)}
                >
                  Use existing
                </button>
              )}
            </div>
          ))}
          <p className="text-xs">Up to 10 matches shown. No records are merged or removed.</p>
          <button
            type="button"
            disabled={m.isPending}
            className={secondary}
            onClick={() => m.mutate(true)}
          >
            {customer ? "Save changes anyway" : "Save as separate customer"}
          </button>
        </section>
      )}
      <FormActions busy={m.isPending} close={close} />
    </form>
  );
}
function VehicleForm({
  vehicle,
  customerId,
  userId,
  close,
}: {
  vehicle?: Vehicle;
  customerId: string;
  userId: string;
  close: () => void;
}) {
  const save = useServerFn(saveManagementVehicle);
  const qc = useQueryClient();
  const [make, setMake] = useState(vehicle?.make ?? "");
  const [model, setModel] = useState(vehicle?.model ?? "");
  const [year, setYear] = useState(vehicle?.model_year?.toString() ?? "");
  const [color, setColor] = useState(vehicle?.color ?? "");
  const [category, setCategory] = useState(vehicle?.category ?? "");
  const [notes, setNotes] = useState(vehicle?.notes ?? "");
  const m = useMutation({
    mutationFn: () =>
      save({
        data: {
          id: vehicle?.id,
          customer_id: customerId,
          make,
          model,
          model_year: year ? Number(year) : null,
          color,
          category,
          notes,
        },
      }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["management", userId] });
      close();
    },
  });
  return (
    <form
      className="grid gap-3 border-t border-border pt-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (!m.isPending) m.mutate();
      }}
    >
      <h3 className={heading}>{vehicle ? "Edit vehicle" : "Add vehicle"}</h3>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Make">
          <input
            className={field}
            required
            maxLength={100}
            value={make}
            onChange={(e) => setMake(e.target.value)}
          />
        </Field>
        <Field label="Model">
          <input
            className={field}
            required
            maxLength={100}
            value={model}
            onChange={(e) => setModel(e.target.value)}
          />
        </Field>
        <Field label="Model year">
          <input
            className={field}
            type="number"
            min={1900}
            max={2100}
            step={1}
            value={year}
            onChange={(e) => setYear(e.target.value)}
          />
        </Field>
        <Field label="Colour">
          <input
            className={field}
            maxLength={80}
            value={color}
            onChange={(e) => setColor(e.target.value)}
          />
        </Field>
      </div>
      <Field label="Vehicle category">
        <input
          className={field}
          maxLength={100}
          placeholder="e.g. Mid-size SUV, HD pickup, tractor"
          value={category}
          onChange={(e) => setCategory(e.target.value)}
        />
      </Field>
      <Field label="Private vehicle notes">
        <textarea
          rows={2}
          className={field}
          maxLength={10000}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
        />
      </Field>
      <ErrorLine error={m.error} />
      <FormActions busy={m.isPending} close={close} />
    </form>
  );
}
function BookingForm({
  appointment,
  vehicles,
  customerId,
  userId,
  close,
  saved,
}: {
  appointment?: Appointment;
  vehicles: Vehicle[];
  customerId: string;
  userId: string;
  close: () => void;
  saved: (day: string) => void;
}) {
  const save = useServerFn(saveManagementAppointment);
  const qc = useQueryClient();
  const day = shopLocal(new Date()).slice(0, 10);
  const [vehicle, setVehicle] = useState(appointment?.vehicle_id ?? vehicles[0]?.id ?? "");
  const [service, setService] = useState(appointment?.service_summary ?? "");
  const [start, setStart] = useState(
    appointment ? shopLocal(appointment.starts_at) : day + "T09:00",
  );
  const [end, setEnd] = useState(appointment ? shopLocal(appointment.ends_at) : day + "T12:00");
  const [status, setStatus] = useState<AppointmentStatus>(appointment?.status ?? "scheduled");
  const [notes, setNotes] = useState(appointment?.notes ?? "");
  const [allowOverlap, setAllowOverlap] = useState(false);
  const m = useMutation({
    mutationFn: () =>
      save({
        data: {
          id: appointment?.id,
          customer_id: customerId,
          vehicle_id: vehicle,
          service_summary: service,
          starts_local: start,
          ends_local: end,
          status,
          manual_overlap_requested: allowOverlap,
          notes,
        },
      }),
    onError: () => setAllowOverlap(false),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["management", userId] });
      saved(start.slice(0, 10));
    },
  });
  function submit(e: FormEvent) {
    e.preventDefault();
    if (m.isPending) return;
    if (
      (status === "cancelled" || status === "no_show") &&
      status !== appointment?.status &&
      !window.confirm("Release this reservation from the calendar?")
    )
      return;
    if (allowOverlap && !window.confirm("Approve overlapping jobs for DIFFERENT vehicles? Confirm that you have enough help and capacity. This does not open the date on the website.")) return;
    m.mutate();
  }
  return (
    <form className="grid gap-3 border-t border-border pt-4" onSubmit={submit}>
      <h3 className={heading}>{appointment ? "Edit appointment" : "Book appointment"}</h3>
      <Field label="Vehicle">
        <select
          className={field}
          required
          value={vehicle}
          onChange={(e) => { setVehicle(e.target.value); setAllowOverlap(false); }}
        >
          <option value="">Select vehicle</option>
          {vehicles.map((v) => (
            <option key={v.id} value={v.id}>
              {vehicleLabel(v)}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Service">
        <input
          className={field}
          required
          maxLength={300}
          placeholder="e.g. Paint correction and ceramic coating"
          value={service}
          onChange={(e) => setService(e.target.value)}
        />
      </Field>
      <p className="text-xs text-muted-foreground">
        Enter reserved working time in Miramichi (Atlantic time), not just drop-off time. New or
        moved bookings must fit saved availability. Your first reserved job closes the entire date on the website; you may manually add more vehicles.
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Starts">
          <input
            className={field}
            type="datetime-local"
            required
            value={start}
            onChange={(e) => {
              const next = e.target.value;
              // If the appointment was a single day, keep its end date aligned
              // when the owner changes the start date; explicit multi-day jobs are preserved.
              if (next && start && end && start.slice(0, 10) === end.slice(0, 10) &&
                  next.slice(0, 10) !== start.slice(0, 10))
                setEnd(next.slice(0, 10) + end.slice(10));
              setStart(next);
              setAllowOverlap(false);
            }}
          />
        </Field>
        <Field label="Ends">
          <input
            className={field}
            type="datetime-local"
            required
            value={end}
            onChange={(e) => { setEnd(e.target.value); setAllowOverlap(false); }}
          />
        </Field>
      </div>
      <Field label="Status">
        <select
          className={field}
          value={status}
          onChange={(e) => { setStatus(e.target.value as AppointmentStatus); setAllowOverlap(false); }}
        >
          {appointmentStatuses.map((s) => (
            <option key={s} value={s}>
              {s.replaceAll("_", " ")}
            </option>
          ))}
        </select>
      </Field>
      {appointment?.manual_overlap_approved && (
        <p className="text-xs font-medium text-amber-800">This appointment has a recorded manual overlap approval. Rescheduling an overlap requires a new approval.</p>
      )}
      {status !== "cancelled" && status !== "no_show" && (
        <label className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950">
          <input type="checkbox" className="mt-1" checked={allowOverlap}
            onChange={(e) => setAllowOverlap(e.target.checked)} />
          <span>
            <strong>Allow this appointment to overlap another vehicle</strong>
            <span className="block text-xs mt-1">Administrator only. Check only after reviewing your workload and helper availability. A second booking for the same vehicle is still blocked.</span>
          </span>
        </label>
      )}
      <Field label="Private booking notes">
        <textarea
          rows={2}
          className={field}
          maxLength={10000}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
        />
      </Field>
      <ErrorLine error={m.error} />
      <FormActions busy={m.isPending} close={close} label="Save appointment" />
    </form>
  );
}
function EnquiryLinkForm({
  customerId,
  userId,
  vehicles,
  enquiries,
  linked,
  close,
}: {
  customerId: string;
  userId: string;
  vehicles: Vehicle[];
  enquiries: Enquiry[];
  linked: string[];
  close: () => void;
}) {
  const link = useServerFn(linkManagementEnquiry);
  const qc = useQueryClient();
  const [lead, setLead] = useState("");
  const [vehicle, setVehicle] = useState("");
  const m = useMutation({
    mutationFn: () =>
      link({ data: { lead_id: lead, customer_id: customerId, vehicle_id: vehicle || null } }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["management", userId] });
      close();
    },
  });
  return (
    <form
      className="grid gap-3 border-t border-border pt-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (!m.isPending) m.mutate();
      }}
    >
      <h3 className={heading}>Link existing enquiry</h3>
      <Field label="Review and select the correct enquiry">
        <select className={field} required value={lead} onChange={(e) => setLead(e.target.value)}>
          <option value="">Choose enquiry</option>
          {enquiries
            .filter((x) => !linked.includes(x.id))
            .map((x) => (
              <option key={x.id} value={x.id}>
                {x.full_name} — {displayShopTime(x.created_at)}
              </option>
            ))}
        </select>
      </Field>
      <Field label="Vehicle (optional)">
        <select className={field} value={vehicle} onChange={(e) => setVehicle(e.target.value)}>
          <option value="">No vehicle yet</option>
          {vehicles.map((v) => (
            <option key={v.id} value={v.id}>
              {vehicleLabel(v)}
            </option>
          ))}
        </select>
      </Field>
      <ErrorLine error={m.error} />
      <FormActions busy={m.isPending} close={close} label="Link enquiry" />
    </form>
  );
}
type Editor = "customer" | "vehicle" | "booking" | "link" | null;
function CustomerDetail({
  id,
  userId,
  enquiries,
  appointment,
  onBooked,
  onOpenDocument,
  onNewDocument,
}: {
  id: string;
  userId: string;
  enquiries: Enquiry[];
  appointment?: CalendarEntry;
  onBooked: (day: string) => void;
  onOpenDocument: (id: string) => void;
  onNewDocument: (customerId: string, type: DocumentType, vehicleId?: string) => void;
}) {
  const fetchDetail = useServerFn(managementCustomerDetail);
  const detail = useQuery({
    queryKey: ["management", userId, "detail", id],
    queryFn: () => fetchDetail({ data: { id } }),
    retry: false,
  });
  const [editor, setEditor] = useState<Editor>(appointment ? "booking" : null);
  const [editingVehicle, setEditingVehicle] = useState<Vehicle>();
  const [editingAppointment, setEditingAppointment] = useState<Appointment | undefined>(
    appointment,
  );
  const close = () => setEditor(null);
  if (detail.isPending) return <p className={panel}>Loading customer…</p>;
  if (!detail.data) return <ErrorLine error={detail.error} />;
  const { customer, vehicles, links } = detail.data;
  return (
    <section className={panel + " grid gap-5"}>
      <ErrorLine error={detail.error} />
      <div className="flex flex-wrap justify-between items-start gap-2">
        <div className="min-w-0">
          <h2 className="text-xl font-bold break-words text-ink">{customer.display_name}</h2>
          <p className="text-sm text-muted-foreground">
            {customer.contact_type === "commercial" ? "Commercial / fleet" : "Individual"}
          </p>
        </div>
        <button
          className={secondary}
          disabled={editor !== null}
          onClick={() => setEditor("customer")}
        >
          Edit customer
        </button>
      </div>
      {editor === "customer" ? (
        <CustomerForm customer={customer} userId={userId} close={close} saved={close} />
      ) : (
        <div className="grid gap-2 text-sm break-words">
          {customer.phone && <p>{customer.phone}</p>}
          {customer.email && <p>{customer.email}</p>}
          {customer.notes && (
            <p className="whitespace-pre-wrap rounded-lg bg-slate-50 p-3">{customer.notes}</p>
          )}
          {!customer.phone && !customer.email && (
            <p className="text-muted-foreground">No contact details saved.</p>
          )}
        </div>
      )}
      <div className="border-t border-border pt-4 grid gap-3">
        <div className="flex justify-between gap-2 items-center">
          <h3 className={heading + " flex items-center gap-2"}>
            <Car size={18} /> Vehicles
          </h3>
          <button
            className={secondary}
            disabled={editor !== null}
            onClick={() => {
              setEditingVehicle(undefined);
              setEditor("vehicle");
            }}
          >
            {" "}
            <Plus size={15} /> Add
          </button>
        </div>
        {vehicles.length === 0 && (
          <p className="text-sm text-muted-foreground">Add a vehicle before booking a job.</p>
        )}
        {vehicles.map((v) => (
          <div
            key={v.id}
            className="flex flex-wrap justify-between items-center gap-2 rounded-lg border border-border p-3"
          >
            <div className="min-w-0">
              <p className="font-semibold text-sm break-words">{vehicleLabel(v)}</p>
              <p className="text-xs text-muted-foreground">
                {[v.color, v.category].filter(Boolean).join(" · ")}
              </p>
              {v.notes && <p className="text-xs whitespace-pre-wrap break-words">{v.notes}</p>}
            </div>
            <button
              className={secondary}
              disabled={editor !== null}
              onClick={() => {
                setEditingVehicle(v);
                setEditor("vehicle");
              }}
            >
              Edit
            </button>
          </div>
        ))}
        {editor === "vehicle" && (
          <VehicleForm vehicle={editingVehicle} customerId={id} userId={userId} close={close} />
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        <button
          className={primary}
          disabled={!vehicles.length || editor !== null}
          onClick={() => {
            setEditingAppointment(undefined);
            setEditor("booking");
          }}
        >
          <CalendarDays size={16} /> Book appointment
        </button>
        <button className={secondary} disabled={editor !== null} onClick={() => setEditor("link")}>
          Link enquiry
        </button>
      </div>
      {editor === "booking" && (
        <BookingForm
          appointment={editingAppointment}
          vehicles={vehicles}
          customerId={id}
          userId={userId}
          close={close}
          saved={onBooked}
        />
      )}
      {editor === "link" && (
        <EnquiryLinkForm
          customerId={id}
          userId={userId}
          vehicles={vehicles}
          enquiries={enquiries}
          linked={links.map((l) => l.lead_id)}
          close={close}
        />
      )}
      <CustomerHistory
        userId={userId}
        customerId={id}
        vehicles={vehicles}
        disabled={editor !== null || !!customer.archived_at}
        editAppointment={(a) => {
          setEditingAppointment(a);
          setEditor("booking");
        }}
        openDocument={onOpenDocument}
        newDocument={(type, vehicleId) => onNewDocument(id, type, vehicleId)}
      />
      <div className="border-t border-border pt-4">
        <h3 className={heading}>Linked enquiries ({links.length})</h3>
        {links.length === 0 ? (
          <p className="text-sm text-muted-foreground mt-1">No enquiries linked.</p>
        ) : (
          <ul className="mt-2 grid gap-1 text-sm">
            {links.map((l) => (
              <li key={l.id}>
                {enquiries.find((x) => x.id === l.lead_id)?.full_name ?? "Existing enquiry"} ·{" "}
                {displayShopTime(l.created_at)}
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
function Schedule({
  userId,
  day,
  setDay,
  edit,
  add,
}: {
  userId: string;
  day: string;
  setDay: (day: string) => void;
  edit: (row: CalendarEntry) => void;
  add: () => void;
}) {
  const list = useServerFn(managementCalendar);
  const q = useQuery({
    queryKey: ["management", userId, "calendar", day],
    queryFn: () => list({ data: { day } }),
    retry: false,
  });
  return (
    <section className={panel + " grid gap-4"}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-ink">7-day schedule</h2>
          <p className="text-xs text-muted-foreground">
            Atlantic time · Additional vehicles may be booked with manual approval
          </p>
        </div>
        <button className={primary} onClick={add}>
          <Plus size={16} /> Book from customer
        </button>
      </div>
      <div className="flex flex-wrap items-end gap-2">
        <button
          className={secondary}
          aria-label="Previous seven days"
          onClick={() => setDay(shiftShopDate(day, -7))}
        >
          <ChevronLeft size={18} />
        </button>
        <Field label="Week starts">
          <input
            className={field}
            type="date"
            value={day}
            onChange={(e) => {
              if (e.target.value) setDay(e.target.value);
            }}
          />
        </Field>
        <button
          className={secondary}
          aria-label="Next seven days"
          onClick={() => setDay(shiftShopDate(day, 7))}
        >
          <ChevronRight size={18} />
        </button>
        <button className={secondary} onClick={() => setDay(shopLocal(new Date()).slice(0, 10))}>
          Today
        </button>
      </div>
      <ErrorLine error={q.error} />
      {q.isPending ? (
        <p className="text-sm">Loading schedule…</p>
      ) : (
        q.data && (
          <div className="grid gap-2">
            {q.data.truncated && (
              <p className="text-sm text-amber-800">First 500 appointments displayed.</p>
            )}
            {q.data.rows.length === 0 && (
              <p className="py-10 text-center text-sm text-muted-foreground">
                No appointments in this date range.
              </p>
            )}
            {q.data.rows.map((a) => (
              <button
                key={a.id}
                className="grid gap-2 sm:grid-cols-[1.2fr_1.5fr_1fr] border border-border rounded-xl p-4 text-left hover:border-sky-500"
                onClick={() => edit(a)}
              >
                <div>
                  <p className="font-semibold text-sm">{displayShopTime(a.starts_at)}</p>
                  <p className="text-xs text-muted-foreground">to {displayShopTime(a.ends_at)}</p>
                </div>
                <div>
                  <p className="font-semibold text-sm break-words">
                    {a.customer_name} · {a.vehicle_name}
                  </p>
                  <p className="text-xs break-words">{a.service_summary}</p>
                  {a.manual_overlap_approved && <p className="text-xs text-amber-800">Manual overlap approved</p>}
                </div>
                <p className="text-xs font-semibold capitalize text-ink/70">
                  {a.status.replaceAll("_", " ")}
                </p>
              </button>
            ))}
          </div>
        )
      )}
    </section>
  );
}
export function ManagementWorkspace({
  userId,
  enquiries,
  initialCustomer,
  enquiryAlert,
  openEnquiries,
}: {
  userId: string;
  enquiries: Enquiry[];
  initialCustomer?: string;
  enquiryAlert?: string;
  openEnquiries?: () => void;
}) {
  const list = useServerFn(managementCustomers);
  const [mode, setMode] = useState<
    "overview" | "customers" | "calendar" | "billing" | "expenses" | "availability" | "labour" | "finance"
  >(initialCustomer ? "customers" : "overview");
  const [billingDocument, setBillingDocument] = useState<string>();
  const [billingCreate, setBillingCreate] = useState<{
    type: DocumentType;
    customerId: string;
    vehicleId?: string;
  }>();
  const [billingFromCustomer, setBillingFromCustomer] = useState(false);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState<string | undefined>(initialCustomer);
  const [creating, setCreating] = useState(false);
  const [appointment, setAppointment] = useState<CalendarEntry>();
  const [day, setDay] = useState(shopLocal(new Date()).slice(0, 10));
  const q = useQuery({
    queryKey: ["management", userId, "customers", search, page],
    queryFn: () => list({ data: { search, page } }),
    enabled: mode === "customers",
    retry: false,
  });
  function select(id: string) {
    setSelected(id);
    setAppointment(undefined);
    setCreating(false);
  }
  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap gap-2" aria-label="Management sections">
        <button
          className={mode === "overview" ? primary : secondary}
          aria-pressed={mode === "overview"}
          onClick={() => setMode("overview")}
        >
          <LayoutDashboard size={16} /> Overview
        </button>
        <button
          className={mode === "customers" ? primary : secondary}
          aria-pressed={mode === "customers"}
          onClick={() => setMode("customers")}
        >
          <Users size={16} /> Customers
        </button>
        <button
          className={mode === "calendar" ? primary : secondary}
          aria-pressed={mode === "calendar"}
          onClick={() => setMode("calendar")}
        >
          <CalendarDays size={16} /> Schedule
        </button>
        <button
          className={mode === "availability" ? primary : secondary}
          aria-pressed={mode === "availability"}
          onClick={() => setMode("availability")}
        >
          <CalendarCheck size={16} /> Availability
        </button>
        <button
          className={mode === "billing" ? primary : secondary}
          aria-pressed={mode === "billing"}
          onClick={() => {
            setBillingDocument(undefined);
            setBillingCreate(undefined);
            setBillingFromCustomer(false);
            setMode("billing");
          }}
        >
          <FileText size={16} /> Quotes & invoices
        </button>
        <button
          className={mode === "expenses" ? primary : secondary}
          aria-pressed={mode === "expenses"}
          onClick={() => setMode("expenses")}
        >
          <Wallet size={16} /> Expenses
        </button>
        <button className={mode === "finance" ? primary : secondary} aria-pressed={mode === "finance"} onClick={() => setMode("finance")}>
          <ChartNoAxesCombined size={16} /> Financial reports
        </button>
        <button className={mode === "labour" ? primary : secondary} aria-pressed={mode === "labour"} onClick={() => setMode("labour")}>
          <Users size={16} /> Staff &amp; labour
        </button>
      </div>
      {mode === "overview" ? (
        <>
          {openEnquiries && (
            <section className={panel + " flex flex-wrap items-center justify-between gap-3"}>
              <div>
                <h2 className="font-bold text-ink">{enquiryAlert}</h2>
                <p className="text-xs text-muted-foreground">
                  Review requests before confirming a job.
                </p>
              </div>
              <button className={primary} onClick={openEnquiries}>
                Review enquiries
              </button>
            </section>
          )}
          <OverviewWorkspace
            userId={userId}
            openDocument={(id) => {
              setBillingDocument(id);
              setBillingCreate(undefined);
              setBillingFromCustomer(false);
              setMode("billing");
            }}
            openBilling={() => {
              setBillingDocument(undefined);
              setBillingCreate(undefined);
              setBillingFromCustomer(false);
              setMode("billing");
            }}
            openSchedule={(date) => {
              setDay(date ?? shopLocal(new Date()).slice(0, 10));
              setMode("calendar");
            }}
          />
        </>
      ) : mode === "billing" ? (
        <BillingWorkspace
          userId={userId}
          initialDocument={billingDocument}
          initialCreate={billingCreate}
          returnToCustomer={
            billingFromCustomer
              ? () => {
                  setBillingCreate(undefined);
                  setBillingDocument(undefined);
                  setBillingFromCustomer(false);
                  setMode("customers");
                }
              : undefined
          }
        />
      ) : mode === "availability" ? (
        <AvailabilityWorkspace userId={userId} />
      ) : mode === "expenses" ? (
        <ExpensesWorkspace userId={userId} />
      ) : mode === "finance" ? (
        <FinanceWorkspace userId={userId}
          openDocument={(id) => { setBillingDocument(id); setBillingCreate(undefined); setBillingFromCustomer(false); setMode("billing"); }}
          openBilling={() => { setBillingDocument(undefined); setBillingCreate(undefined); setBillingFromCustomer(false); setMode("billing"); }}
        />
      ) : mode === "labour" ? (
        <LabourWorkspace userId={userId} />
      ) : mode === "calendar" ? (
        <Schedule
          userId={userId}
          day={day}
          setDay={setDay}
          add={() => {
            setMode("customers");
            setAppointment(undefined);
          }}
          edit={(a) => {
            setCreating(false);
            setSelected(a.customer_id);
            setAppointment(a);
            setMode("customers");
          }}
        />
      ) : (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)] items-start">
          <section className={panel + " grid gap-3"}>
            <div className="flex justify-between items-center gap-2">
              <h2 className="text-xl font-bold text-ink">Customers</h2>
              <button
                className={primary}
                onClick={() => {
                  setCreating(true);
                  setSelected(undefined);
                  setAppointment(undefined);
                }}
              >
                <Plus size={16} /> New
              </button>
            </div>
            <label className="relative">
              <Search size={16} className="absolute left-3 top-3 text-muted-foreground" />
              <input
                className={field + " pl-9"}
                aria-label="Search by customer name"
                placeholder="Search by name"
                maxLength={200}
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(0);
                }}
              />
            </label>
            <ErrorLine error={q.error} />
            {q.isPending ? (
              <p className="text-sm">Loading customers…</p>
            ) : (
              q.data && (
                <>
                  <p className="text-xs text-muted-foreground">{q.data.count} customers</p>
                  {q.data.rows.length === 0 && (
                    <p className="py-8 text-sm text-muted-foreground">No customers found.</p>
                  )}
                  {q.data.rows.map((c) => (
                    <button
                      key={c.id}
                      aria-pressed={selected === c.id}
                      onClick={() => select(c.id)}
                      className={
                        "text-left rounded-lg border p-3 break-words " +
                        (selected === c.id
                          ? "border-sky-500 bg-sky-50"
                          : "border-border hover:bg-slate-50")
                      }
                    >
                      <p className="font-semibold text-sm">{c.display_name}</p>
                      <p className="text-xs text-muted-foreground">
                        {c.phone ||
                          c.email ||
                          (c.contact_type === "commercial" ? "Commercial" : "Individual")}
                      </p>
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
          {creating ? (
            <section className={panel}>
              <CustomerForm userId={userId} close={() => setCreating(false)} saved={select} />
            </section>
          ) : selected ? (
            <CustomerDetail
              key={selected + (appointment?.id ?? "")}
              id={selected}
              userId={userId}
              enquiries={enquiries}
              appointment={appointment}
              onOpenDocument={(id) => {
                setBillingDocument(id);
                setBillingCreate(undefined);
                setBillingFromCustomer(true);
                setAppointment(undefined);
                setMode("billing");
              }}
              onNewDocument={(customerId, type, vehicleId) => {
                setBillingDocument(undefined);
                setBillingCreate({ customerId, type, vehicleId });
                setBillingFromCustomer(true);
                setAppointment(undefined);
                setMode("billing");
              }}
              onBooked={(d) => {
                setDay(d);
                setAppointment(undefined);
                setMode("calendar");
              }}
            />
          ) : (
            <div className={panel + " py-12 text-center text-sm text-muted-foreground"}>
              Select a customer to view their vehicles, link enquiries, or book a job.
            </div>
          )}
        </div>
      )}
    </div>
  );
}
