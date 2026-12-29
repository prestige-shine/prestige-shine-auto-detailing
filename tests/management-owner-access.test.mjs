import test from "node:test";
import assert from "node:assert/strict";
import { hasManagementAccess, requireManagementAccess } from "../src/lib/management-access.ts";
test("management requires the database owner permission, not website admin",async()=>{
 const mock={rpc:async(name,args)=>{assert.equal(name,"management_has_access");assert.deepEqual(args,{});return {data:true,error:null}}};
 assert.equal(await hasManagementAccess(mock),true);
 await requireManagementAccess(mock);
 const websiteAdmin={rpc:async()=>({data:false,error:null})};
 assert.equal(await hasManagementAccess(websiteAdmin),false);
 await assert.rejects(()=>requireManagementAccess(websiteAdmin),/Management owner access/);
});
test("missing RPC, network failure, null and malformed permission are denied",async()=>{
 for(const mock of [
  {rpc:async()=>({data:null,error:{code:"PGRST202"}})},
  {rpc:async()=>({data:null,error:null})},
  {rpc:async()=>({data:"true",error:null})},
  {rpc:async()=>{throw new Error("network")}}
 ]) {
  assert.equal(await hasManagementAccess(mock),false);
  await assert.rejects(()=>requireManagementAccess(mock));
 }
});
