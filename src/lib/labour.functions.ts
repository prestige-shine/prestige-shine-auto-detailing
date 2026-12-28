import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { Database, Json } from "@/integrations/supabase/types";
import { managementEnabled } from "./management-gate";
import { paymentMethods } from "./billing.types";

type StaffArgs={p_id:string;p_name:string;p_active:boolean;p_expected:string|null};
type AssignmentArgs={p_id:string;p_staff:string;p_date:string;p_appointment:string|null;p_description:string;p_agreed:number|null};
type PaymentArgs={p_id:string;p_assignment:string;p_date:string;p_amount:number;p_method:string;p_reference:string|null};
type LabourDB=Omit<Database,"public">&{public:Omit<Database["public"],"Functions">&{Functions:Database["public"]["Functions"]&{
  management_save_staff:{Args:StaffArgs;Returns:string};
  management_assign_labour:{Args:AssignmentArgs;Returns:string};
  management_pay_labour:{Args:PaymentArgs;Returns:string};
  management_void_labour:{Args:{p_id:string;p_reason:string};Returns:string};
  management_labour_month:{Args:{p_month:string};Returns:Json};
  management_labour_jobs:{Args:{p_date:string};Returns:Json};
}}};
async function dbFor(context:{supabase:SupabaseClient<Database>;userId:string}){
  if(!managementEnabled(process.env)) throw new Error("Staff is available only in the isolated local preview.");
  const role=await context.supabase.rpc("has_role",{_user_id:context.userId,_role:"admin"});
  if(role.error||role.data!==true) throw new Error("Admin access required.");
  return context.supabase as unknown as SupabaseClient<LabourDB>;
}
const id=z.string().uuid();
const date=z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(v=>{
  const d=new Date(v+"T00:00:00Z");return Number.isFinite(+d)&&d.toISOString().slice(0,10)===v&&v>="2000-01-01"&&v<="2100-12-31";
},"Invalid date.");
const money=z.number().int().min(0).max(100000000);
const sum=z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
const staff=z.object({id,display_name:z.string(),active:z.boolean(),updated_at:z.string()});
const assignment=z.object({id,staff_id:id,staff_name:z.string(),work_date:date,appointment_id:id.nullable(),job_label:z.string().nullable(),
  description:z.string(),agreed_cents:money.nullable(),created_at:z.string(),voided_at:z.string().nullable(),void_reason:z.string().nullable(),
  paid_cents:sum,payment_count:sum});
const month=z.object({month:date,staff_count:sum,staff:z.array(staff).max(200),count:sum,active_count:sum,
 agreed_cents:sum,paid_cents:sum,unpriced_count:sum,rows:z.array(assignment).max(500)});
const jobs=z.array(z.object({id,starts_at:z.string(),label:z.string()})).max(200);
const messageAllowlist=["Enter a staff name","Staff request already used","Staff record changed; refresh and try again","That staff name already exists; use the existing record or a distinct label",
"Invalid work assignment","Assignment request already used","Choose an active staff member","Choose an active job on the work date","Invalid labour payment","Work assignment is missing or voided",
"Payment request already used","Enter a correction reason","Correct linked payments in Expenses before voiding this assignment","Invalid work date","Too many jobs for this date; choose a different date","Invalid month"];
function dbError(error:{code?:string;message?:string}|null){
 if(!error)return;
 if(error.code==="42501")throw new Error("Admin access required.");
 if(error.code==="22023"&&messageAllowlist.includes(error.message??""))throw new Error(error.message);
 throw new Error("Unable to complete staff request. Check the local setup and retry.");
}
function confirmId(actual:string|null,expected:string){if(actual!==expected)throw new Error("Save could not be verified.");return {id:expected};}
export const managementLabourMonth=createServerFn({method:"POST"}).middleware([requireSupabaseAuth])
 .inputValidator((v:unknown)=>z.object({month:date}).parse(v))
 .handler(async({context,data})=>{
 const db=await dbFor(context),r=await db.rpc("management_labour_month",{p_month:data.month});dbError(r.error);
 const p=month.safeParse(r.data);
 if(!p.success||p.data.staff.length!==Math.min(p.data.staff_count,200)||p.data.rows.length!==Math.min(p.data.count,500)||p.data.active_count>p.data.count||p.data.unpriced_count>p.data.active_count)
  throw new Error("Staff totals could not be verified.");
 return p.data;
 });
export const managementLabourJobs=createServerFn({method:"POST"}).middleware([requireSupabaseAuth])
 .inputValidator((v:unknown)=>z.object({date}).parse(v))
 .handler(async({context,data})=>{
 const db=await dbFor(context),r=await db.rpc("management_labour_jobs",{p_date:data.date});dbError(r.error);return jobs.parse(r.data);
 });
export const saveManagementStaff=createServerFn({method:"POST"}).middleware([requireSupabaseAuth])
 .inputValidator((v:unknown)=>z.object({id,name:z.string().trim().min(1).max(120),active:z.boolean(),expected:z.string().max(100).nullable()}).parse(v))
 .handler(async({context,data})=>{
 const db=await dbFor(context),r=await db.rpc("management_save_staff",{p_id:data.id,p_name:data.name,p_active:data.active,p_expected:data.expected});dbError(r.error);return confirmId(r.data,data.id);
 });
export const assignManagementLabour=createServerFn({method:"POST"}).middleware([requireSupabaseAuth])
 .inputValidator((v:unknown)=>z.object({id,staff_id:id,date,appointment_id:id.nullable(),description:z.string().trim().min(1).max(300),agreed_cents:money.nullable()}).parse(v))
 .handler(async({context,data})=>{
 const db=await dbFor(context),r=await db.rpc("management_assign_labour",{p_id:data.id,p_staff:data.staff_id,p_date:data.date,p_appointment:data.appointment_id,p_description:data.description,p_agreed:data.agreed_cents});dbError(r.error);return confirmId(r.data,data.id);
 });
export const payManagementLabour=createServerFn({method:"POST"}).middleware([requireSupabaseAuth])
 .inputValidator((v:unknown)=>z.object({id,assignment_id:id,date,amount_cents:money.positive(),method:z.enum(paymentMethods),reference:z.string().trim().max(200).nullable()}).parse(v))
 .handler(async({context,data})=>{
 const db=await dbFor(context),r=await db.rpc("management_pay_labour",{p_id:data.id,p_assignment:data.assignment_id,p_date:data.date,p_amount:data.amount_cents,p_method:data.method,p_reference:data.reference});dbError(r.error);return confirmId(r.data,data.id);
 });
export const voidManagementLabour=createServerFn({method:"POST"}).middleware([requireSupabaseAuth])
 .inputValidator((v:unknown)=>z.object({id,reason:z.string().trim().min(1).max(300)}).parse(v))
 .handler(async({context,data})=>{
 const db=await dbFor(context),r=await db.rpc("management_void_labour",{p_id:data.id,p_reason:data.reason});dbError(r.error);return confirmId(r.data,data.id);
 });
export type StaffMember=z.infer<typeof staff>;
export type LabourAssignment=z.infer<typeof assignment>;
