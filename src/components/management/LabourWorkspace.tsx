import { useState, type ReactNode } from "react";
import { useMutation,useQuery,useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Plus, RefreshCw } from "lucide-react";
import { managementLabourMonth,managementLabourJobs,saveManagementStaff,assignManagementLabour,payManagementLabour,voidManagementLabour,type StaffMember,type LabourAssignment } from "@/lib/labour.functions";
import { cad,parseCents } from "@/lib/billing-money";
import { paymentMethods,type PaymentMethod } from "@/lib/billing.types";
import { expenseMethodNames } from "@/lib/expense-data";
import { shopLocal,displayShopTime } from "@/lib/shop-time";

const panel="rounded-2xl border border-border bg-white p-4 sm:p-5";
const field="w-full rounded-lg border border-border bg-white px-3 py-2 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-sky-500";
const primary="inline-flex items-center justify-center gap-2 rounded-lg bg-ink px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50";
const secondary="inline-flex items-center justify-center gap-2 rounded-lg border border-border bg-white px-3 py-2 text-sm font-semibold text-ink disabled:opacity-50";
function Field({label,children}:{label:string;children:ReactNode}){return <label className="grid gap-1 text-xs font-semibold text-ink/80">{label}{children}</label>;}
function ErrorLine({error}:{error:unknown}){return error?<p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{error instanceof Error?error.message:"Request failed."}</p>:null;}
function Actions({busy,close,label}:{busy:boolean;close:()=>void;label:string}){return <div className="flex flex-wrap gap-2"><button className={primary} type="submit" disabled={busy}>{busy?"Saving…":label}</button><button className={secondary} type="button" disabled={busy} onClick={close}>Cancel</button></div>;}
function useRefresh(userId:string){
 const qc=useQueryClient();
 return async()=>{await Promise.all([qc.invalidateQueries({queryKey:["labour",userId]}),qc.invalidateQueries({queryKey:["expenses",userId]})]);};
}
function StaffForm({userId,member,close}:{userId:string;member?:StaffMember;close:()=>void}){
 const save=useServerFn(saveManagementStaff),refresh=useRefresh(userId);
 const [id]=useState(()=>member?.id??crypto.randomUUID()),[name,setName]=useState(member?.display_name??""),[active,setActive]=useState(member?.active??true);
 const m=useMutation({mutationFn:()=>save({data:{id,name,active,expected:member?.updated_at??null}}),onSuccess:async()=>{await refresh();close();}});
 return <form className={panel+" grid gap-3"} onSubmit={e=>{e.preventDefault();if(!m.isPending)m.mutate();}}>
 <h3 className="font-bold">{member?"Edit staff record":"New staff member"}</h3>
 <fieldset disabled={m.isPending} className="grid gap-3">
 <Field label="Staff / helper name"><input required className={field} maxLength={120} value={name} onChange={e=>setName(e.target.value)} placeholder="Helper Preview"/></Field>
 <label className="flex gap-2 items-center text-sm"><input type="checkbox" checked={active} onChange={e=>setActive(e.target.checked)}/> Active (available for new assignments)</label>
 </fieldset><p className="text-xs text-muted-foreground">Internal record only. This does not create a login or set up payroll.</p>
 <ErrorLine error={m.error}/><Actions busy={m.isPending} close={close} label="Save staff member"/>
 </form>;
}
function AssignmentForm({userId,staff,month,close,done}:{userId:string;staff:StaffMember[];month:string;close:()=>void;done:(month:string)=>void}){
 const save=useServerFn(assignManagementLabour),load=useServerFn(managementLabourJobs),refresh=useRefresh(userId);
 const [id]=useState(()=>crypto.randomUUID()),[person,setPerson]=useState(""),[date,setDate]=useState(()=>shopLocal(new Date()).startsWith(month)?shopLocal(new Date()).slice(0,10):month+"-01");
 const [appointment,setAppointment]=useState(""),[description,setDescription]=useState(""),[agreed,setAgreed]=useState("");
 const jq=useQuery({queryKey:["labour",userId,"jobs",date],queryFn:()=>load({data:{date}}),enabled:/^\d{4}-\d{2}-\d{2}$/.test(date),retry:false});
 const m=useMutation({mutationFn:()=>save({data:{id,staff_id:person,date,appointment_id:appointment||null,description,agreed_cents:agreed.trim()?parseCents(agreed):null}}),onSuccess:async()=>{await refresh();done(date.slice(0,7));}});
 return <form className={panel+" grid gap-3"} onSubmit={e=>{e.preventDefault();if(!m.isPending)m.mutate();}}>
 <h3 className="font-bold">Assign work</h3>
 <fieldset disabled={m.isPending} className="grid gap-3 sm:grid-cols-2">
 <Field label="Staff member"><select required className={field} value={person} onChange={e=>setPerson(e.target.value)}><option value="">Choose staff member</option>{staff.filter(s=>s.active).map(s=><option key={s.id} value={s.id}>{s.display_name}</option>)}</select></Field>
 <Field label="Work date"><input type="date" required min="2000-01-01" max="2100-12-31" className={field} value={date} onChange={e=>{setDate(e.target.value);setAppointment("");}}/></Field>
 <div className="sm:col-span-2"><Field label="Related appointment (optional)"><select className={field} disabled={jq.isFetching||jq.isError} value={appointment} onChange={e=>setAppointment(e.target.value)}><option value="">Daily shop work / no individual appointment</option>{(jq.data??[]).map(j=><option key={j.id} value={j.id}>{displayShopTime(j.starts_at)} · {j.label}</option>)}</select></Field>
 {jq.isFetching&&<p className="text-xs text-muted-foreground mt-1">Loading jobs…</p>}{jq.isError&&<ErrorLine error={jq.error}/>}</div>
 <Field label="Work description"><input required maxLength={300} className={field} value={description} onChange={e=>setDescription(e.target.value)} placeholder="Full detail, tractor assistance, shop cleanup"/></Field>
 <Field label="Agreed amount (CAD, optional)"><input inputMode="decimal" className={field} value={agreed} onChange={e=>setAgreed(e.target.value)} placeholder="Leave blank if not agreed"/></Field>
 </fieldset><p className="text-xs text-muted-foreground">Assigning work does not book another vehicle or create an expense. Record the actual payment separately when paid.</p>
 <ErrorLine error={m.error}/><Actions busy={m.isPending} close={close} label="Save assignment"/>
 </form>;
}
function PaymentForm({userId,row,close}:{userId:string;row:LabourAssignment;close:()=>void}){
 const save=useServerFn(payManagementLabour),refresh=useRefresh(userId),today=shopLocal(new Date()).slice(0,10);
 const [id]=useState(()=>crypto.randomUUID()),[date,setDate]=useState(today),[amount,setAmount]=useState(""),[method,setMethod]=useState<PaymentMethod|"">(""),[reference,setReference]=useState(""),[checked,setChecked]=useState(false);
 const m=useMutation({mutationFn:()=>{if(!method||!checked)throw new Error("Choose a method and confirm the payment.");return save({data:{id,assignment_id:row.id,date,amount_cents:parseCents(amount),method,reference:reference||null}});},onSuccess:async()=>{await refresh();close();}});
 return <form className="grid gap-3 rounded-lg bg-slate-50 p-3" onSubmit={e=>{e.preventDefault();if(!m.isPending)m.mutate();}}>
 <h4 className="font-semibold">Record payment already made</h4>
 <fieldset disabled={m.isPending} className="grid gap-3 sm:grid-cols-2">
 <Field label="Date paid"><input type="date" required min="2000-01-01" max={today} className={field} value={date} onChange={e=>setDate(e.target.value)}/></Field>
 <Field label="Amount paid (CAD)"><input required inputMode="decimal" className={field} value={amount} onChange={e=>setAmount(e.target.value)} placeholder="100.00"/></Field>
 <Field label="Payment method"><select required className={field} value={method} onChange={e=>setMethod(e.target.value as PaymentMethod|"")}><option value="">Choose method</option>{paymentMethods.map(p=><option key={p} value={p}>{expenseMethodNames[p]}</option>)}</select></Field>
 <Field label="Reference (optional)"><input maxLength={200} className={field} value={reference} onChange={e=>setReference(e.target.value)}/></Field>
 </fieldset>
 <label className="flex items-start gap-2 text-sm"><input type="checkbox" required checked={checked} disabled={m.isPending} onChange={e=>setChecked(e.target.checked)}/> This money was paid and has not already been entered in Expenses. Save it once as a helper payment.</label>
 <ErrorLine error={m.error}/><Actions busy={m.isPending} close={close} label="Save payment"/>
 </form>;
}
function VoidForm({userId,row,close}:{userId:string;row:LabourAssignment;close:()=>void}){
 const save=useServerFn(voidManagementLabour),refresh=useRefresh(userId),[reason,setReason]=useState("");
 const m=useMutation({mutationFn:()=>save({data:{id:row.id,reason}}),onSuccess:async()=>{await refresh();close();}});
 return <form className="grid gap-3 rounded-lg bg-amber-50 p-3" onSubmit={e=>{e.preventDefault();if(!m.isPending)m.mutate();}}>
 <p className="font-semibold text-sm">Void assignment? Its original record stays in history.</p>
 <Field label="Correction reason"><input required maxLength={300} className={field} disabled={m.isPending} value={reason} onChange={e=>setReason(e.target.value)}/></Field>
 <ErrorLine error={m.error}/><Actions busy={m.isPending} close={close} label="Confirm void"/>
 </form>;
}
export function LabourWorkspace({userId}:{userId:string}){
 const [month,setMonth]=useState(shopLocal(new Date()).slice(0,7));
 const [editor,setEditor]=useState<"staff"|"assign"|null>(null),[member,setMember]=useState<StaffMember>(),[action,setAction]=useState<{id:string;type:"pay"|"void"}>();
 const load=useServerFn(managementLabourMonth);
 const q=useQuery({queryKey:["labour",userId,month],queryFn:()=>load({data:{month:month+"-01"}}),retry:false,refetchOnMount:"always",refetchOnWindowFocus:true});
 const d=q.data,busy=!!editor||!!action;
 function close(){setEditor(null);setMember(undefined);setAction(undefined);}
 return <section className="grid gap-4">
 <header className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-2xl font-bold text-ink">Staff & labour</h2><p className="text-sm text-muted-foreground">Local test records · CAD</p></div><div className="flex flex-wrap gap-2"><button className={secondary} disabled={busy} onClick={()=>{setMember(undefined);setEditor("staff");}}><Plus size={16}/> New staff</button><button className={primary} disabled={busy||!d?.staff.some(s=>s.active)} onClick={()=>setEditor("assign")}><Plus size={16}/> Assign work</button></div></header>
 <div className="flex flex-wrap gap-2 items-end"><Field label="Work month"><input type="month" className={field} min="2000-01" max="2100-12" value={month} disabled={busy} onChange={e=>{if(/^\d{4}-\d{2}$/.test(e.target.value)&&e.target.value>="2000-01"&&e.target.value<="2100-12")setMonth(e.target.value);}}/></Field><button className={secondary} disabled={q.isFetching||busy} onClick={()=>void q.refetch()}><RefreshCw size={15}/> Refresh</button></div>
 {editor==="staff"&&<StaffForm userId={userId} member={member} close={close}/>}
 {editor==="assign"&&d&&<AssignmentForm userId={userId} month={month} staff={d.staff} close={close} done={m=>{setMonth(m);close();}}/>}
 <ErrorLine error={q.error}/>
 {q.isPending?<p className={panel}>Loading staff and assignments…</p>:d&&!q.isError&&<>
 <div className="grid gap-3 sm:grid-cols-3">{[["Active work entries",String(d.active_count)],["Agreed amounts",cad(d.agreed_cents)],["Paid against this work",cad(d.paid_cents)]].map(([label,value])=><div className={panel} key={label}><p className="text-sm text-muted-foreground">{label}</p><p className="text-2xl font-bold tabular-nums">{value}</p></div>)}</div>
 <p className="text-xs text-muted-foreground">Totals group assignments by work date, including payments made later. {d.unpriced_count} active assignments have no agreed amount. Payments count in Expenses by payment date, once only. Not a payroll or profit report.</p>
 <section className={panel+" grid gap-2"}><h3 className="font-bold">Staff roster</h3>
 {!d.staff.length&&<p className="text-sm text-muted-foreground">Add your first fictional helper to start.</p>}
 {d.staff_count>d.staff.length&&<p role="alert" className="text-sm text-amber-700">First 200 staff shown. Additional records are not listed.</p>}
 {d.staff.map(s=><div key={s.id} className="flex flex-wrap justify-between gap-2 items-center border-b border-border last:border-0 py-2"><div><p className="font-medium">{s.display_name}</p><p className="text-xs text-muted-foreground">{s.active?"Active":"Inactive"}</p></div><button className={secondary} disabled={busy} onClick={()=>{setMember(s);setEditor("staff");}}>Edit</button></div>)}
 </section>
 <section className={panel+" grid gap-3"}><div className="flex justify-between gap-2"><h3 className="font-bold">Work assignments</h3><span className="text-xs text-muted-foreground">{d.count} records</span></div>
 {d.count>d.rows.length&&<p role="alert" className="text-sm text-amber-800">Only the latest 500 assignments are shown; summary includes all.</p>}
 {!d.rows.length&&<p className="text-sm text-muted-foreground">No work recorded this month.</p>}
 {d.rows.map(r=><article key={r.id} className="rounded-xl border border-border p-3 grid gap-3">
 <div className="flex flex-wrap justify-between gap-3"><div className="min-w-0 break-words"><h4 className="font-semibold">{r.staff_name} · {r.work_date}</h4><p className="text-sm">{r.description}</p><p className="text-xs text-muted-foreground">{r.job_label??"Daily shop work"}</p>{r.voided_at&&<p className="text-xs text-red-700">Voided: {r.void_reason}</p>}</div><div className="text-sm"><p>Agreed: <b>{cad(r.agreed_cents)}</b></p><p>Paid: <b>{cad(r.paid_cents)}</b> ({r.payment_count})</p></div></div>
 {!r.voided_at&&<div className="flex flex-wrap items-center gap-2"><button className={secondary} disabled={busy} onClick={()=>setAction({id:r.id,type:"pay"})}>Record payment</button><button className={secondary+" text-red-700"} disabled={busy||r.payment_count>0} onClick={()=>setAction({id:r.id,type:"void"})}>Void work</button>{r.payment_count>0&&<span className="text-xs text-muted-foreground">Correct linked payments in Expenses.</span>}</div>}
 {action?.id===r.id&&action.type==="pay"&&<PaymentForm userId={userId} row={r} close={close}/>}
 {action?.id===r.id&&action.type==="void"&&<VoidForm userId={userId} row={r} close={close}/>}
 </article>)}
 </section></>}
 </section>;
}
