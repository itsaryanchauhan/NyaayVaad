import { describe, expect, it, vi } from "vitest";
import { PrismaCaseRepository } from "./case-repository";
import { hashIntakeProfile } from "@/domain/intake-review";
const profile = { issue:"Lease dispute",issueConfidence:.9,jurisdiction:"Delhi",jurisdictionConfidence:.9,facts:"Lease expired; rent accepted.",factsConfidence:.9,desiredOutcome:"Possession",desiredOutcomeConfidence:.9,completenessScore:.9,confirmedAt:new Date(),confirmedHash:"old" };
function fixture(status = "REPORT_COMPLETE") {
 const write=()=>({updateMany:vi.fn(async()=>({count:1}))});
 const tx={ $queryRaw:vi.fn(async()=>[{id:"case"}]),case:{findFirst:vi.fn(async()=>({id:"case",status,profile})),updateMany:vi.fn(async()=>({count:1}))},caseProfile:{...write(),findFirst:vi.fn(async()=>profile)},researchResult:write(),researchJob:write(),researchAttempt:write(),reportJob:write(),reportAttempt:write() };
 const repo=new PrismaCaseRepository({$transaction:async(work:(t:typeof tx)=>unknown)=>work(tx)} as never);return{tx,repo};
}
describe("atomic case revisions",()=>{
 it("reopens completed cases, clears confirmation and retires only current work",async()=>{
  const {tx,repo}=fixture();await repo.updateProfileAndStatusOwned("user","case",{...profile,facts:"Lease expired; notice was served yesterday."},"REPORT_COMPLETE",hashIntakeProfile(profile));
  expect(tx.case.updateMany).toHaveBeenCalledWith(expect.objectContaining({data:{status:"INTAKE"}}));
  expect(tx.caseProfile.updateMany).toHaveBeenCalledWith(expect.objectContaining({data:expect.objectContaining({confirmedAt:null,confirmedHash:null})}));
  expect(tx.researchResult.updateMany).toHaveBeenCalledWith({where:{caseId:"case",isCurrent:true},data:{isCurrent:false}});
  expect(tx.reportJob.updateMany).toHaveBeenCalledWith(expect.objectContaining({where:{caseId:"case",status:{in:["PENDING","RUNNING"]}},data:expect.objectContaining({status:"FAILED",leaseToken:null,errorCategory:"PROFILE_CHANGED"})}));
 });
 it("rejects a slow extraction based on an older profile before writing",async()=>{
  const{tx,repo}=fixture();await expect(repo.updateProfileAndStatusOwned("user","case",profile,"INTAKE","older-hash")).rejects.toMatchObject({code:"CASE_PROFILE_CONFLICT"});
  expect(tx.caseProfile.updateMany).not.toHaveBeenCalled();expect(tx.reportJob.updateMany).not.toHaveBeenCalled();
 });
 it("preserves running work on no-op extraction despite a stale caller status",async()=>{
  const{tx,repo}=fixture("RESEARCHING");await repo.updateProfileAndStatusOwned("user","case",profile,"INTAKE",hashIntakeProfile(profile));
  expect(tx.case.updateMany).toHaveBeenCalledWith(expect.objectContaining({data:{status:"RESEARCHING"}}));expect(tx.researchJob.updateMany).not.toHaveBeenCalled();
 });
});
