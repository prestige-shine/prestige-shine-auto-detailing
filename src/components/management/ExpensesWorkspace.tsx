import { useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Download, Plus, RefreshCw } from "lucide-react";
import { managementExpenseMonth, recordManagementExpense, voidManagementExpense } from "@/lib/expenses.functions";
import { expenseCategories, expenseCategoryNames, expenseMethodNames, expenseCsv, type ExpenseCategory, type ExpenseMethod, type ExpenseRow } from "@/lib/expense-data";
import { cad, parseCents } from "@/lib/billing-money";
import { shopLocal } from "@/lib/shop-time";

const panel="rounded-2xl border border-border bg-white p-4 sm:p-5";
const field="w-full rounded-lg border border-border bg-white px-3 py-2 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-sky-500 disabled:opacity-50";
const primary="inline-flex items-center justify-center gap-2 rounded-lg bg-ink px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50";
const secondary="inline-flex items-center justify-center gap-2 rounded-lg border border-border bg-white px-3 py-2 text-sm font-semibold text-ink disabled:opacity-50";
function Field({label,children}:{label:string;children:ReactNode}) {
  return <label className="grid gap-1 text-xs font-semibold text-ink/80">{label}{children}</label>;
}
function ErrorLine({error}:{error:unknown}) {
  return error?<p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{error instanceof Error?error.message:"Unable to complete request."}</p>:null;
}
function ExpenseForm({userId,close,done}:{userId:string;close:()=>void;done:(month:string)=>void}) {
  const save=useServerFn(recordManagementExpense),qc=useQueryClient();
  const today=shopLocal(new Date()).slice(0,10);
  const [id]=useState(()=>crypto.randomUUID());
  const [date,setDate]=useState(today),[category,setCategory]=useState<ExpenseCategory|"">("");
  const [vendor,setVendor]=useState(""),[description,setDescription]=useState("");
  const [amount,setAmount]=useState(""),[tax,setTax]=useState("");
  const [method,setMethod]=useState<ExpenseMethod|"">(""),[reference,setReference]=useState(""),[notes,setNotes]=useState("");
  const m=useMutation({
    mutationFn:()=>{
      if(!category||!method) throw new Error("Choose the category and payment method.");
      const amount_cents=parseCents(amount),tax_cents=tax.trim()?parseCents(tax):null;
      if(amount_cents<=0) throw new Error("Enter an amount greater than zero.");
      if(tax_cents!==null&&tax_cents>amount_cents) throw new Error("Tax included cannot exceed the total expense.");
      return save({data:{id,expense_date:date,category,vendor,description,amount_cents,tax_cents,method,reference:reference||null,notes:notes||null}});
    },
    onSuccess:async()=>{await qc.invalidateQueries({queryKey:["expenses",userId]});done(date.slice(0,7));},
  });
  return <form className={panel+" grid gap-4"} onSubmit={e=>{e.preventDefault();if(!m.isPending)m.mutate();}}>
    <h3 className="font-bold text-ink">Record expense paid</h3>
    <p className="text-xs text-muted-foreground">Only enter an actual payment already made. This does not transfer money.</p>
    <fieldset disabled={m.isPending} className="grid gap-3 sm:grid-cols-2">
      <Field label="Date paid"><input className={field} type="date" value={date} min="2000-01-01" max={today} required onChange={e=>setDate(e.target.value)}/></Field>
      <Field label="Category"><select className={field} value={category} required onChange={e=>setCategory(e.target.value as ExpenseCategory|"")}><option value="">Choose category</option>{expenseCategories.map(c=><option key={c} value={c}>{expenseCategoryNames[c]}</option>)}</select></Field>
      <Field label="Vendor / payee"><input className={field} value={vendor} maxLength={200} required onChange={e=>setVendor(e.target.value)}/></Field>
      <Field label="Description"><input className={field} value={description} maxLength={300} required onChange={e=>setDescription(e.target.value)}/></Field>
      <Field label="Total paid (CAD, including any tax)"><input className={field} inputMode="decimal" value={amount} placeholder="0.00" required onChange={e=>setAmount(e.target.value)}/></Field>
      <Field label="Tax included (optional, CAD)"><input className={field} inputMode="decimal" value={tax} placeholder="Leave blank if unknown" onChange={e=>setTax(e.target.value)}/></Field>
      <Field label="Payment method"><select className={field} value={method} required onChange={e=>setMethod(e.target.value as ExpenseMethod|"")}><option value="">Choose method</option>{Object.entries(expenseMethodNames).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></Field>
      <Field label="Receipt / reference (optional)"><input className={field} value={reference} maxLength={200} onChange={e=>setReference(e.target.value)}/></Field>
      <div className="sm:col-span-2"><Field label="Private notes (optional)"><textarea className={field} rows={2} maxLength={2000} value={notes} onChange={e=>setNotes(e.target.value)}/></Field></div>
    </fieldset>
    <ErrorLine error={m.error}/>
    <div className="flex flex-wrap gap-2"><button className={primary} type="submit" disabled={m.isPending}>{m.isPending?"Saving…":"Save expense"}</button><button type="button" className={secondary} disabled={m.isPending} onClick={close}>Cancel</button></div>
  </form>;
}
function exportCsv(rows:ExpenseRow[],month:string) {
  const blob=new Blob(["\ufeff",expenseCsv(rows)],{type:"text/csv;charset=utf-8"});
  const url=URL.createObjectURL(blob);
  const a=document.createElement("a");a.href=url;a.download=`Prestige-Shine-LOCAL-TEST-Expenses-${month}.csv`;
  document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
export function ExpensesWorkspace({userId}:{userId:string}) {
  const nowMonth=shopLocal(new Date()).slice(0,7);
  const [month,setMonth]=useState(nowMonth),[adding,setAdding]=useState(false);
  const [confirm,setConfirm]=useState<ExpenseRow>(),[reason,setReason]=useState("");
  const load=useServerFn(managementExpenseMonth),voidEntry=useServerFn(voidManagementExpense),qc=useQueryClient();
  const q=useQuery({queryKey:["expenses",userId,month],queryFn:()=>load({data:{month:month+"-01"}}),retry:false,refetchOnMount:"always",refetchOnWindowFocus:true});
  const v=useMutation({mutationFn:()=>voidEntry({data:{id:confirm!.id,reason}}),onSuccess:async()=>{await qc.invalidateQueries({queryKey:["expenses",userId]});setConfirm(undefined);setReason("");}});
  const d=q.data;
  return <section className="grid gap-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div><h2 className="text-2xl font-bold text-ink">Expenses</h2><p className="text-sm text-muted-foreground">Local test records · CAD · Recorded payments only</p></div>
      <button className={primary} disabled={adding||!!confirm} onClick={()=>setAdding(true)}><Plus size={16}/> New expense</button>
    </div>
    <div className="flex flex-wrap gap-2 items-end">
      <Field label="Month"><input className={field} type="month" min="2000-01" max={nowMonth} value={month} disabled={adding||!!confirm} onChange={e=>{if(/^\d{4}-\d{2}$/.test(e.target.value)&&e.target.value<=nowMonth&&e.target.value>="2000-01")setMonth(e.target.value);}}/></Field>
      <button className={secondary} disabled={q.isFetching} onClick={()=>void q.refetch()}><RefreshCw size={15}/> Refresh</button>
      <button className={secondary} disabled={!d||q.isError||q.isFetching||d.count>d.rows.length} onClick={()=>{if(d)exportCsv(d.rows,month);}}><Download size={15}/> Export CSV</button>
    </div>
    {adding&&<ExpenseForm userId={userId} close={()=>setAdding(false)} done={m=>{setMonth(m);setAdding(false);}}/>}
    <ErrorLine error={q.error}/>
    {q.isPending?<p className={panel}>Loading monthly expenses…</p>:d&&!q.isError&&<>
      <div className="grid gap-3 sm:grid-cols-3">
        {[
          ["Received from invoices",cad(d.received_cents)],
          ["Recorded expenses",cad(d.expense_cents)],
          ["Recorded difference",cad(d.received_cents-d.expense_cents)],
        ].map(([label,value])=><div key={label} className={panel}><p className="text-sm text-muted-foreground">{label}</p><p className="text-2xl tabular-nums font-bold text-ink">{value}</p></div>)}
      </div>
      <p className="text-xs text-muted-foreground">Difference is invoice payments received minus recorded expenses paid, not profit or a tax calculation. It excludes unrecorded activity, unpaid bills and non-invoice income.</p>
      {!!d.categories.length&&<section className={panel+" grid gap-2"}><h3 className="font-bold">Expenses by category</h3>{d.categories.map(c=><div key={c.category} className="flex justify-between gap-3 text-sm"><span>{expenseCategoryNames[c.category]}</span><span className="font-semibold tabular-nums">{cad(c.total_cents)}</span></div>)}</section>}
      <section className={panel+" grid gap-3"}>
        <div className="flex flex-wrap justify-between gap-2"><h3 className="font-bold">Expense records</h3><span className="text-xs text-muted-foreground">{d.active_count} active · {d.count-d.active_count} voided</span></div>
        {d.count>d.rows.length&&<p role="alert" className="text-sm text-amber-800">Only the latest 500 records are displayed. Totals include all records; export is disabled to avoid an incomplete CSV.</p>}
        {d.rows.length===0&&<p className="text-sm text-muted-foreground">No expense records this month.</p>}
        {d.rows.map(r=><div key={r.id} className="rounded-xl border border-border p-3 grid gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]">
          <div className="min-w-0 break-words"><p className="font-semibold">{r.description}</p><p className="text-xs text-muted-foreground">{r.expense_date} · {expenseCategoryNames[r.category]}</p><p className="text-sm">{r.vendor}</p></div>
          <div className="min-w-0 break-words text-sm"><p>{expenseMethodNames[r.method]}{r.reference?" · "+r.reference:""}</p><p className="text-xs text-muted-foreground">Tax included: {r.tax_cents===null?"Not recorded":cad(r.tax_cents)}</p>{r.notes&&<p className="text-xs whitespace-pre-wrap">{r.notes}</p>}{r.voided_at&&<p className="text-red-700 text-xs">Voided: {r.void_reason}</p>}</div>
          <div className="grid gap-2 justify-items-start sm:justify-items-end"><p className={"font-bold tabular-nums "+(r.voided_at?"line-through text-muted-foreground":"")}>{cad(r.amount_cents)}</p>{!r.voided_at&&<button className={secondary+" text-red-700"} disabled={adding||!!confirm} onClick={()=>{setConfirm(r);setReason("");v.reset();}}>Void</button>}</div>
          {confirm?.id===r.id&&<form className="sm:col-span-3 grid gap-2 rounded-lg bg-amber-50 p-3" onSubmit={e=>{e.preventDefault();if(!v.isPending)v.mutate();}}><p className="font-semibold text-sm">Void this expense? The original remains in history and is excluded from totals.</p><Field label="Reason"><input className={field} value={reason} maxLength={300} required disabled={v.isPending} onChange={e=>setReason(e.target.value)}/></Field><ErrorLine error={v.error}/><div className="flex gap-2"><button className={primary} type="submit" disabled={v.isPending||!reason.trim()}>Confirm void</button><button className={secondary} type="button" disabled={v.isPending} onClick={()=>setConfirm(undefined)}>Cancel</button></div></form>}
        </div>)}
      </section>
      <p className="text-xs text-muted-foreground">CSV includes recorded and voided rows, tax amounts as entered, references and correction reasons. Private notes are excluded.</p>
    </>}
  </section>;
}
