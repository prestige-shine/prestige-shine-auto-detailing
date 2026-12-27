import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  managementEnquiryIntake,
  intakeManagementEnquiry,
  managementCustomerDetail,
} from "@/lib/management.functions";
import { vehicleLabel } from "@/lib/management.types";

const primary = "rounded-lg bg-ink text-white px-4 py-2 text-sm font-semibold disabled:opacity-50";
const field = "w-full rounded-lg border border-border bg-white px-3 py-2 text-sm";

export function EnquiryIntake({
  leadId,
  userId,
  openCustomer,
}: {
  leadId: string;
  userId: string;
  openCustomer: (id: string) => void;
}) {
  const load = useServerFn(managementEnquiryIntake);
  const save = useServerFn(intakeManagementEnquiry);
  const customerDetail = useServerFn(managementCustomerDetail);
  const qc = useQueryClient();
  const key = ["management", userId, "enquiry-intake", leadId];
  const q = useQuery({
    queryKey: key,
    queryFn: () => load({ data: { id: leadId } }),
    retry: false,
    refetchOnMount: "always",
  });
  const [customer, setCustomer] = useState("");
  const [vehicle, setVehicle] = useState("");
  const [type, setType] = useState<"individual" | "commercial">("individual");
  const [duplicate, setDuplicate] = useState(false);
  const detail = useQuery({
    queryKey: ["management", userId, "intake-customer", customer],
    queryFn: () => customerDetail({ data: { id: customer } }),
    enabled: !!customer && customer !== "new",
    retry: false,
  });
  const m = useMutation({
    mutationFn: () =>
      save({
        data: {
          lead_id: leadId,
          customer_id: customer === "new" ? null : customer,
          vehicle_id: vehicle && vehicle !== "add" ? vehicle : null,
          add_vehicle: vehicle === "add",
          confirm_duplicate: duplicate,
          contact_type: type,
        },
      }),
    onSuccess: async (r) => {
      await qc.invalidateQueries({ queryKey: ["management", userId] });
      openCustomer(r.customerId);
    },
    onError: () => {
      void q.refetch();
    },
  });
  if (q.isPending) return <p className="text-sm">Checking linked customer…</p>;
  if (q.isError || !q.data)
    return (
      <div className="rounded-xl bg-red-50 p-3 text-sm text-red-800" role="alert">
        Unable to check enquiry.{" "}
        <button className="underline" onClick={() => void q.refetch()}>
          Retry
        </button>
      </div>
    );
  const { lead, link, matches } = q.data;
  if (link)
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-slate-50 p-4">
        <p className="text-sm font-semibold">Already linked to a customer</p>
        <button className={primary} onClick={() => openCustomer(link.customer_id)}>
          Open customer
        </button>
      </div>
    );
  if (lead.status === "archived")
    return (
      <p className="text-sm text-muted-foreground">Archived enquiry — reopen it before linking.</p>
    );
  const canAdd = !!lead.vehicle_make?.trim() && !!lead.vehicle_model?.trim();
  const incomingVehicle = [
    lead.vehicle_year,
    lead.vehicle_make,
    lead.vehicle_model,
    lead.vehicle_color,
  ]
    .filter(Boolean)
    .join(" ");
  const existing = customer !== "" && customer !== "new";
  return (
    <section className="grid gap-3 rounded-2xl border border-sky-200 bg-sky-50 p-4">
      <h3 className="font-bold text-ink">Link to management</h3>
      <p className="text-xs text-muted-foreground">
        Review the website enquiry, then link it to the right customer. No appointment is booked
        automatically.
      </p>
      {matches.length > 0 && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm">
          <p className="font-semibold">Possible existing customers</p>
          <p className="text-xs">
            Pick the correct record below. Similar names or contact details can belong to different
            people.
          </p>
        </div>
      )}
      <label className="grid gap-1 text-xs font-semibold">
        Customer
        <select
          className={field}
          value={customer}
          disabled={m.isPending}
          onChange={(e) => {
            setCustomer(e.target.value);
            setDuplicate(false);
            setVehicle(e.target.value === "new" && canAdd ? "add" : "");
          }}
        >
          <option value="">Choose how to link</option>
          {matches.map((c) => (
            <option value={c.id} key={c.id}>
              {c.display_name} · {c.email || c.phone || "No contact"} · {c.id.slice(0, 8)}
            </option>
          ))}
          <option value="new">Create new customer from this enquiry</option>
        </select>
      </label>
      {customer === "new" && (
        <>
          <p className="text-sm break-words">
            {lead.full_name} · {lead.email} · {lead.phone}
          </p>
          <label className="grid gap-1 text-xs font-semibold">
            Account type
            <select
              className={field}
              value={type}
              disabled={m.isPending}
              onChange={(e) => setType(e.target.value as "individual" | "commercial")}
            >
              <option value="individual">Individual</option>
              <option value="commercial">Commercial</option>
            </select>
          </label>
          {matches.length > 0 && (
            <label className="flex items-start gap-2 text-xs">
              <input
                type="checkbox"
                checked={duplicate}
                onChange={(e) => setDuplicate(e.target.checked)}
                disabled={m.isPending}
              />{" "}
              I reviewed the matches and confirm this is a separate customer.
            </label>
          )}
        </>
      )}
      {existing && detail.isPending && <p className="text-sm">Loading customer vehicles…</p>}
      {existing && detail.isError && (
        <p role="alert" className="text-sm text-red-800">
          Unable to load customer details.{" "}
          <button className="underline" onClick={() => void detail.refetch()}>
            Retry
          </button>
        </p>
      )}
      {existing && detail.data && (
        <p className="text-sm break-words">
          Selected: {detail.data.customer.display_name} · {detail.data.customer.email} ·{" "}
          {detail.data.customer.phone}
        </p>
      )}
      {(customer === "new" || (existing && detail.data)) && (
        <label className="grid gap-1 text-xs font-semibold">
          Vehicle
          <select
            className={field}
            value={vehicle}
            disabled={m.isPending}
            onChange={(e) => setVehicle(e.target.value)}
          >
            <option value="">Link without vehicle</option>
            {existing &&
              detail.data?.vehicles.map((v) => (
                <option key={v.id} value={v.id}>
                  {vehicleLabel(v)} · {v.color || "Color unspecified"}
                </option>
              ))}
            {canAdd && <option value="add">Add new: {incomingVehicle}</option>}
          </select>
          {existing && vehicle === "add" && (
            <span className="text-amber-800">
              Check the existing vehicle list first to avoid duplicates.
            </span>
          )}
        </label>
      )}
      {m.isError && (
        <p role="alert" className="text-sm text-red-800">
          {m.error instanceof Error ? m.error.message : "Unable to link enquiry."}
        </p>
      )}
      {customer && (
        <button
          className={primary}
          disabled={
            m.isPending ||
            (customer === "new" && matches.length > 0 && !duplicate) ||
            (existing && (!detail.data || !!detail.data.customer.archived_at))
          }
          onClick={() => m.mutate()}
        >
          {m.isPending ? "Linking…" : "Link and open customer"}
        </button>
      )}
      <p className="text-xs text-muted-foreground">
        For a customer not shown in these matches, use Customers → Link enquiry instead. The
        original enquiry and requested date stay unchanged.
      </p>
    </section>
  );
}
