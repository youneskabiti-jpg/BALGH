import test from "node:test";
import assert from "node:assert/strict";
import {createPrivateIntake} from "./private-intake.mjs";
import {readBalghReportMode} from "./readiness.mjs";
const NOW="2026-12-11T20:00:00Z", notice="staging-v1", db="balgh_real_smoke";
function fixture(currentDb=db) {
  const rows=new Map(), calls=[];
  const store={async query(sql,args) {
    calls.push({sql,args});
    if (sql==="SELECT current_database() AS db") return {rows:[{db:currentDb}]};
    if (sql.startsWith("INSERT")) {
      const [public_ref, token_digest,category,description]=args;
      const row={public_ref,token_digest,category,description,status:"open",created_at:NOW,updated_at:NOW};
      rows.set(public_ref,row);return {rows:[row]};
    }
    const row=rows.get(args[0]);
    return {rows:row?.token_digest===args[1]?[row]:[]};
  }};
  return {api:createPrivateIntake({store,expectedDbName:db,noticeVersion:notice}),calls,rows};
}
const valid={category:"roads",description:"Synthetic example only",consent:true,noticeVersion:notice};

test("returns the private tracking code once, persists a digest, and reads only status and dates",async()=>{
 const {api,rows}=fixture(), r=await api.submit(valid);
 assert.match(r.reference,/^BLG-[0-9A-F]{24}$/);
 assert.match(r.trackingCode,/^[0-9a-f]{64}$/);
 assert.notEqual(rows.get(r.reference).token_digest,r.trackingCode);
 assert.deepEqual(Object.keys(await api.track(r.reference,r.trackingCode)).sort(),["createdAt","reference","status","updatedAt"]);
 assert.equal(await api.track(r.reference,"f".repeat(64)),null);
});
test("consent, location and photo scope fail closed before reading or writing DB",async()=>{
 const f=fixture();
 for (const input of [{...valid,consent:false},{...valid,noticeVersion:"older"},{...valid,latitude:0},{...valid,photo:"dummy"}]) await assert.rejects(f.api.submit(input),{status:400});
 assert.equal(f.calls.length,0);
});
test("never writes to a mismatched database; malformed tracking data does not query at all",async()=>{
 const f=fixture("demo");
 await assert.rejects(f.api.submit(valid),/mismatched database/);
 assert.equal(await f.api.track("BLG-1","anything"),null);
 assert.equal(f.calls.length,1);
});
test("real enablement fail-closed",()=>{
 assert.equal(readBalghReportMode({}).mode,"demo");
 assert.equal(readBalghReportMode({BALGH_REPORT_MODE:"real"}).enabled,false);
 assert.throws(()=>createPrivateIntake({store:{query(){}},expectedDbName:"demo",noticeVersion:notice}),/separate named store/);
});
