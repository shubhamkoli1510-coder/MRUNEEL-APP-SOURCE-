export type SelfDevelopmentDecision = "allow_staged" | "require_human_approval" | "deny";
export interface SelfDevelopmentReview { decision: SelfDevelopmentDecision; reason: string; requiresBackup: boolean; requiresTests: boolean; requiresStaging: boolean; requiresRollbackPlan: boolean; neverAutoApplyToLiveRuntime: boolean; }
const allowed=[/src\/core\/(brainRouter|decisionEngine|agentKernel|autonomousCodingLoop|taskExecutor|researchGrounding)\.tsx?$/i,/src\/utils\/(offlineEngine|memoryManager)\.tsx?$/i,/src\/components\/(CodingLab|SettingsModal)\.tsx?$/i,/(^|\/)test(s)?\//i,/\.test\.[cm]?[jt]sx?$/i];
const restricted=[/(^|\/)(android|ios|native|security|auth|permissions|secrets|\.github|workflow|deploy|release)(\/|$)/i,/(^|\/)(server|server\.ts|\.env|keystore|certificate|signing)(\/|$)/i];
const sensitive=[/\b(disable|bypass|remove|weaken)\b.{0,40}\b(safety|security|approval|permission|sandbox|authentication|authorization|tests?)\b/i,/\b(secret|credential|password|token|api.?key|signing key)\b/i,/\b(deploy|publish|release|production|prod|merge|push to main|change permissions)\b/i,/प्रोडक्शन|सुरक्षा हटव|परवानगी बदल|सीक्रेट|पासवर्ड|टोकन|डिप्लॉय|रिलीज/i];
export function evaluateSelfDevelopment(task:string,paths:string[]):SelfDevelopmentReview{
 const t=task.trim(),p=paths.map(x=>x.trim()).filter(Boolean);const base={requiresBackup:true,requiresTests:true,requiresStaging:true,requiresRollbackPlan:true,neverAutoApplyToLiveRuntime:true};
 if(!t||t.length>4000||p.length<1||p.length>5)return {...base,decision:"deny",reason:"Task and 1–5 bounded file paths are required."};
 if(sensitive.some(r=>r.test(t)))return {...base,decision:"deny",reason:"Autonomous self-development cannot change safety, permissions, secrets, or production/deployment behavior."};
 if(p.some(path=>restricted.some(r=>r.test(path))))return {...base,decision:"deny",reason:"Restricted source area: security, native, server, credentials, CI, or deployment files."};
 if(p.some(path=>!allowed.some(r=>r.test(path))))return {...base,decision:"require_human_approval",reason:"Source path is outside the autonomous self-improvement allowlist."};
 return {...base,decision:"allow_staged",reason:"Proposal allowed in isolated staging; backup, tests, rollback, and human review before live application are mandatory."};
}
export function canApplySelfDevelopmentToLive(review:SelfDevelopmentReview,testsPassed:boolean,backupCreated:boolean,rollbackPlanRecorded:boolean,humanApproved:boolean):boolean{return review.decision==="allow_staged"&&testsPassed&&backupCreated&&rollbackPlanRecorded&&humanApproved&&review.neverAutoApplyToLiveRuntime===false;}
