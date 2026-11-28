export type SelfDevelopmentLoopStatus = "continue_repair" | "ready_for_review" | "stop";
export interface SelfDevelopmentLoopInput {
  task: string;
  policyAllowed: boolean;
  testsPassed: boolean;
  validationAttempts: number;
  repairAttempts: number;
  maxValidationAttempts?: number;
  maxRepairAttempts?: number;
  hasUnresolvedErrors: boolean;
}
export interface SelfDevelopmentLoopDecision {
  status: SelfDevelopmentLoopStatus;
  nextAction: "prepare_review" | "propose_repair" | "stop";
  validationAttemptsRemaining: number;
  repairAttemptsRemaining: number;
  liveApplyEnabled: false;
  reason: string;
}
const integer=(n:number)=>Number.isInteger(n)&&n>=0;
export function evaluateSelfDevelopmentLoop(input:SelfDevelopmentLoopInput):SelfDevelopmentLoopDecision {
 const maxV=input.maxValidationAttempts??3,maxR=input.maxRepairAttempts??2;
 const base={validationAttemptsRemaining:Math.max(0,maxV-input.validationAttempts),repairAttemptsRemaining:Math.max(0,maxR-input.repairAttempts),liveApplyEnabled:false as const};
 if(!input.task.trim()||!input.policyAllowed||!integer(input.validationAttempts)||!integer(input.repairAttempts)||!integer(maxV)||!integer(maxR)||input.validationAttempts>maxV||input.repairAttempts>maxR){
  return {...base,status:"stop",nextAction:"stop",reason:"Task is invalid, policy denied, or an attempt budget is exceeded."};
 }
 if(input.testsPassed&&!input.hasUnresolvedErrors)return {...base,status:"ready_for_review",nextAction:"prepare_review",reason:"Validation passed. Prepare a human-reviewed proposal; do not apply to live."};
 if(!input.hasUnresolvedErrors)return {...base,status:"stop",nextAction:"stop",reason:"No unresolved errors remain, but validation has not passed. Stop rather than guess."};
 if(input.validationAttempts>=maxV||input.repairAttempts>=maxR)return {...base,status:"stop",nextAction:"stop",reason:"Bounded validation or repair budget exhausted. Escalate to human review."};
 return {...base,status:"continue_repair",nextAction:"propose_repair",reason:"A repair proposal may be prepared within the remaining bounded attempts; it must be revalidated in the isolated sandbox."};
}
