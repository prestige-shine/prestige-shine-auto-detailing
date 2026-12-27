import type { Database } from "@/integrations/supabase/types";

type RecordFields = { id: string; created_at: string; updated_at: string };
export type CustomerFields = {
  display_name: string;
  contact_type: "individual" | "commercial";
  email: string | null;
  phone: string | null;
  notes: string | null;
};
export type Customer = RecordFields & CustomerFields & { archived_at: string | null };
export type VehicleFields = {
  customer_id: string;
  make: string;
  model: string;
  model_year: number | null;
  color: string | null;
  category: string | null;
  notes: string | null;
};
export type Vehicle = RecordFields & VehicleFields & { archived_at: string | null };
export const appointmentStatuses = [
  "scheduled",
  "confirmed",
  "in_progress",
  "completed",
  "cancelled",
  "no_show",
] as const;
export type AppointmentStatus = (typeof appointmentStatuses)[number];
export type AppointmentFields = {
  customer_id: string;
  vehicle_id: string;
  service_summary: string;
  starts_at: string;
  ends_at: string;
  notes: string | null;
  status: AppointmentStatus;
  manual_overlap_requested?: boolean;
};
export type Appointment = RecordFields & AppointmentFields & { manual_overlap_approved: boolean };
export type LeadLinkFields = { lead_id: string; customer_id: string; vehicle_id: string | null };
export type LeadLink = RecordFields & LeadLinkFields;
export type CustomerMatch = Pick<
  Customer,
  "id" | "display_name" | "email" | "phone" | "created_at"
> & {
  name_match: boolean;
  email_match: boolean;
  phone_match: boolean;
};
type Table<Row, Insert> = { Row: Row; Insert: Insert; Update: Partial<Insert>; Relationships: [] };
export type ManagementDatabase = Omit<Database, "public"> & {
  public: Omit<Database["public"], "Tables" | "Functions"> & {
    Functions: Database["public"]["Functions"] & {
      management_create_manual_enquiry: { Args: { p_id: string; p: import("@/integrations/supabase/types").Json }; Returns: string };
      management_intake_enquiry: {
        Args: {
          p_lead: string;
          p_customer: string | null;
          p_vehicle: string | null;
          p_add_vehicle: boolean;
          p_confirm_duplicate: boolean;
          p_contact_type: "individual" | "commercial";
        };
        Returns: string;
      };
      management_customer_matches: {
        Args: {
          p_name: string;
          p_email: string | null;
          p_phone: string | null;
          p_exclude: string | null;
        };
        Returns: CustomerMatch[];
      };
    };
    Tables: Database["public"]["Tables"] & {
      customers: Table<Customer, CustomerFields>;
      vehicles: Table<Vehicle, VehicleFields>;
      appointments: Table<Appointment, AppointmentFields>;
      lead_customer_links: Table<LeadLink, LeadLinkFields>;
    };
  };
};
export type CalendarEntry = Appointment & { customer_name: string; vehicle_name: string };
export function vehicleLabel(v: Pick<Vehicle, "make" | "model" | "model_year">) {
  return [v.model_year, v.make, v.model].filter(Boolean).join(" ");
}
