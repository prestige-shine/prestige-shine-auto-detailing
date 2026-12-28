import type { ManagementDatabase } from "./management.types";
import type { Json } from "@/integrations/supabase/types";

export type DocumentType = "quote" | "invoice";
export const docStatuses = ["draft", "issued", "accepted", "declined", "void"] as const;
export type DocumentStatus = (typeof docStatuses)[number];
export const paymentMethods = ["cash", "e_transfer", "cheque", "card", "other"] as const;
export type PaymentMethod = (typeof paymentMethods)[number];
export type BillingItem = { description: string; quantity: number; unit_cents: number; vehicle_id?: string; vehicle_label?: string };
export type BillingDocument = {
  id: string;
  document_type: DocumentType;
  document_number: string;
  customer_id: string;
  vehicle_id: string | null;
  source_quote_id: string | null;
  bill_to_name: string;
  bill_to_email: string | null;
  bill_to_phone: string | null;
  vehicle_label: string | null;
  line_vehicle_ids: string[];
  status: DocumentStatus;
  items: BillingItem[];
  discount_cents: number;
  tax_bps: number | null;
  subtotal_cents: number;
  tax_cents: number | null;
  total_cents: number | null;
  notes: string | null;
  issued_at: string | null;
  due_date: string | null;
  created_at: string;
  updated_at: string;
};
export type BillingPayment = {
  id: string;
  invoice_id: string;
  amount_cents: number;
  method: PaymentMethod;
  paid_on: string;
  reference: string | null;
  created_by: string;
  created_at: string;
  reversed_at: string | null;
  reversed_by: string | null;
  reversal_reason: string | null;
};
export type BillingInput = {
  id?: string;
  document_type: DocumentType;
  customer_id: string;
  vehicle_id: string | null;
  items: BillingItem[];
  discount_cents: number;
  tax_bps: number | null;
  notes: string | null;
  due_date: string | null;
};
export type PaymentSummary = { invoice_id: string; paid_cents: number; balance_cents: number };
type Fn<Args> = { Args: Args; Returns: string };
type ReadTable<Row> = { Row: Row; Insert: never; Update: never; Relationships: [] };
export type BillingDatabase = Omit<ManagementDatabase, "public"> & {
  public: Omit<ManagementDatabase["public"], "Tables" | "Functions"> & {
    Tables: ManagementDatabase["public"]["Tables"] & {
      management_documents: ReadTable<BillingDocument>;
      management_payments: ReadTable<BillingPayment>;
    };
    Functions: ManagementDatabase["public"]["Functions"] & {
      management_payment_summary: { Args: { p_ids: string[] }; Returns: PaymentSummary[] };
      management_save_document: Fn<{
        p_id: string | null;
        p_type: DocumentType;
        p_customer_id: string;
        p_vehicle_id: string | null;
        p_items: Json;
        p_discount_cents: number;
        p_tax_bps: number | null;
        p_notes: string | null;
        p_due_date: string | null;
      }>;
      management_transition_document: Fn<{ p_id: string; p_status: DocumentStatus }>;
      management_convert_quote: Fn<{ p_id: string }>;
      management_record_payment: Fn<{
        p_id: string;
        p_invoice_id: string;
        p_amount_cents: number;
        p_method: PaymentMethod;
        p_paid_on: string;
        p_reference: string | null;
      }>;
      management_reverse_payment: Fn<{ p_id: string; p_reason: string }>;
    };
  };
};
