import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

// Website admins keep their lead permissions; management uses its own DB owner check.
// Fail closed on missing RPC, missing permission or network error. No client-side allowlist.
type OwnerDatabase = Omit<Database, "public"> & {
  public: Omit<Database["public"], "Functions"> & {
    Functions: Database["public"]["Functions"] & {
      management_has_access: { Args: Record<PropertyKey, never>; Returns: boolean };
    };
  };
};
export async function hasManagementAccess(client: SupabaseClient<Database>): Promise<boolean> {
  try {
    const db = client as unknown as SupabaseClient<OwnerDatabase>;
    const result = await db.rpc("management_has_access", {});
    return !result.error && result.data === true;
  } catch {
    return false;
  }
}
export async function requireManagementAccess(client: SupabaseClient<Database>): Promise<void> {
  if (!await hasManagementAccess(client)) throw new Error("Management owner access required.");
}
