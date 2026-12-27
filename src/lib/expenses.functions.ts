import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { Database, Json } from "@/integrations/supabase/types";
import { managementEnabled } from "./management-gate";
import { expenseCategories } from "./expense-data";
import { paymentMethods } from "./billing.types";
import { shopLocal } from "./shop-time";

type RecordArgs = { p_id:string; p_date:string; p_category:string; p_vendor:string; p_description:string; p_amount:number; p_tax:number|null; p_method:string; p_reference:string|null; p_notes:string|null };
type ExpenseDB = Omit<Database,"public"> & { public: Omit<Database["public"],"Functions"> & { Functions: Database["public"]["Functions"] & {
  management_expense_month:{Args:{p_month:string};Returns:Json};
  management_record_expense:{Args:RecordArgs;Returns:string};
  management_void_expense:{Args:{p_id:string;p_reason:string};Returns:string};
}}};
type Context = {supabase:SupabaseClient<Database>;userId:string};
async function dbFor(context:Context) {
  if (!managementEnabled(process.env)) throw new Error("Expenses are only available in the isolated local preview.");
  const role = await context.supabase.rpc("has_role",{_user_id:context.userId,_role:"admin"});
  if (role.error || role.data !== true) throw new Error("Admin access required.");
  return context.supabase as unknown as SupabaseClient<ExpenseDB>;
}
const id = z.string().uuid();
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(v=>{
  const d = new Date(v+"T00:00:00Z");return Number.isFinite(+d)&&d.toISOString().slice(0,10)===v;
},"Invalid date");
const cents = z.number().int().min(0).max(100000000);
const total = z.number().int().min(0).max(100000000000000);
const nullable = (max:number)=>z.string().trim().max(max).nullable().transform(v=>v||null);
const row = z.object({
  id,expense_date:date,category:z.enum(expenseCategories),vendor:z.string(),description:z.string(),
  amount_cents:cents.positive(),tax_cents:cents.nullable(),method:z.enum(paymentMethods),
  reference:z.string().nullable(),notes:z.string().nullable(),created_at:z.string(),
  voided_at:z.string().nullable(),void_reason:z.string().nullable(),
});
const monthSchema = z.object({
  month:date,count:z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
  active_count:z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
  expense_cents:total,received_cents:total,
  categories:z.array(z.object({category:z.enum(expenseCategories),total_cents:total})).max(expenseCategories.length),
  rows:z.array(row).max(500),
});
const saved = z.object({
  id,expense_date:date,category:z.enum(expenseCategories),vendor:z.string().trim().min(1).max(200),
  description:z.string().trim().min(1).max(300),amount_cents:cents.positive(),tax_cents:cents.nullable(),
  method:z.enum(paymentMethods),reference:nullable(200),notes:nullable(2000),
}).refine(v=>v.tax_cents===null||v.tax_cents<=v.amount_cents,"Tax cannot exceed the recorded amount.");
function dbError(error:{code?:string;message?:string}|null) {
  if (!error) return;
  if(error.code==="42501") throw new Error("Admin access required.");
  if(error.code==="22023" && ["Enter a valid expense date not in the future","Expense request already used","Enter a correction reason","Expense not found or already voided","Invalid month"].includes(error.message??"")) throw new Error(error.message);
  throw new Error("Unable to complete expense request. Check the local setup and retry.");
}
export const managementExpenseMonth = createServerFn({method:"POST"}).middleware([requireSupabaseAuth])
  .inputValidator((value:unknown)=>z.object({month:date}).parse(value))
  .handler(async ({context,data})=>{
    const db=await dbFor(context);
    const result=await db.rpc("management_expense_month",{p_month:data.month});
    dbError(result.error);
    const parsed=monthSchema.safeParse(result.data);
    if(!parsed.success || parsed.data.rows.length!==Math.min(parsed.data.count,500) ||
      parsed.data.active_count>parsed.data.count ||
      parsed.data.categories.reduce((s,r)=>s+r.total_cents,0)!==parsed.data.expense_cents)
      throw new Error("Expense totals could not be verified. No totals are shown.");
    return parsed.data;
  });
export const recordManagementExpense = createServerFn({method:"POST"}).middleware([requireSupabaseAuth])
  .inputValidator((value:unknown)=>saved.parse(value))
  .handler(async ({context,data})=>{
    const db=await dbFor(context);
    const today=shopLocal(new Date()).slice(0,10);
    if(data.expense_date<"2000-01-01"||data.expense_date>today) throw new Error("Enter a valid expense date not in the future.");
    const r=await db.rpc("management_record_expense",{p_id:data.id,p_date:data.expense_date,p_category:data.category,
      p_vendor:data.vendor,p_description:data.description,p_amount:data.amount_cents,p_tax:data.tax_cents,
      p_method:data.method,p_reference:data.reference,p_notes:data.notes});
    dbError(r.error);if(r.data!==data.id) throw new Error("Expense save could not be verified.");return {id:r.data};
  });
export const voidManagementExpense = createServerFn({method:"POST"}).middleware([requireSupabaseAuth])
  .inputValidator((value:unknown)=>z.object({id,reason:z.string().trim().min(1).max(300)}).parse(value))
  .handler(async ({context,data})=>{
    const db=await dbFor(context);
    const r=await db.rpc("management_void_expense",{p_id:data.id,p_reason:data.reason});
    dbError(r.error);if(r.data!==data.id) throw new Error("Expense correction could not be verified.");return {id:r.data};
  });
