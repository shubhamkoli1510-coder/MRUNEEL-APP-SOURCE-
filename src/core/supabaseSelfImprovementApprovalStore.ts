import type {
  SelfImprovementApprovalRecord,
  SelfImprovementApprovalStore,
} from "./selfImprovementApprovalChallenge";

export interface SupabaseApprovalStoreConfig {
  projectUrl: string;
  publishableKey: string;
  accessToken: string;
}

interface ApprovalRow {
  id: string;
  user_id: string;
  phase: "dependency_bootstrap" | "test_execution";
  source_commit_sha: string;
  dependency_plan_hash: string;
  execution_plan_hash: string;
  token_hash: string;
  expires_at: string;
  consumed_at: string | null;
  spend_consent_minor_units: number | string;
}

function toRecord(row: ApprovalRow): SelfImprovementApprovalRecord {
  return {
    id: row.id,
    userId: row.user_id,
    phase: row.phase,
    sourceCommitSha: row.source_commit_sha,
    dependencyPlanHash: row.dependency_plan_hash,
    executionPlanHash: row.execution_plan_hash,
    tokenHash: row.token_hash,
    expiresAt: Date.parse(row.expires_at),
    consumedAt: row.consumed_at === null ? null : Date.parse(row.consumed_at),
    spendConsentMinorUnits: Number(row.spend_consent_minor_units),
  };
}

/**
 * User-scoped Supabase REST store. All reads/writes use the verified user's
 * access token and publishable key, so table RLS remains the authorization
 * boundary. No service-role or secret key is accepted or required.
 */
export function createSupabaseSelfImprovementApprovalStore(
  config: SupabaseApprovalStoreConfig,
  fetchImpl: typeof fetch = fetch,
): SelfImprovementApprovalStore {
  const projectUrl = config.projectUrl.trim().replace(/\/$/, "");
  const publishableKey = config.publishableKey.trim();
  const accessToken = config.accessToken.trim();
  if (!/^https:\/\/[a-z0-9.-]+$/i.test(projectUrl) ||
      !publishableKey || publishableKey.length > 4096 ||
      !accessToken || accessToken.length > 8192) {
    throw new Error("Valid Supabase project, publishable key and verified user access token are required.");
  }

  const endpoint = `${projectUrl}/rest/v1/jarvis_self_improvement_approval_challenges`;
  const headers = {
    apikey: publishableKey,
    Authorization: `Bearer ${accessToken}`,
    Accept: "application/json",
    "Content-Type": "application/json",
  };

  async function request(url: string, method: "POST" | "PATCH", body: unknown): Promise<ApprovalRow[]> {
    const response = await fetchImpl(url, {
      method,
      headers: { ...headers, Prefer: "return=representation" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) {
      // Do not return response bodies: they may contain provider internals.
      throw new Error(`Supabase approval persistence failed (HTTP ${response.status}).`);
    }
    const payload: unknown = await response.json();
    if (!Array.isArray(payload)) throw new Error("Supabase approval persistence returned an invalid response.");
    return payload as ApprovalRow[];
  }

  return {
    async create(record) {
      const rows = await request(endpoint, "POST", {
        id: record.id,
        user_id: record.userId,
        phase: record.phase,
        source_commit_sha: record.sourceCommitSha,
        dependency_plan_hash: record.dependencyPlanHash,
        execution_plan_hash: record.executionPlanHash,
        token_hash: record.tokenHash,
        expires_at: new Date(record.expiresAt).toISOString(),
        consumed_at: null,
        spend_consent_minor_units: record.spendConsentMinorUnits,
      });
      if (rows.length !== 1 || rows[0].id !== record.id) {
        throw new Error("Supabase did not confirm the approval challenge insert.");
      }
    },

    async consumePending(input) {
      const filters = new URLSearchParams({
        id: `eq.${input.id}`,
        user_id: `eq.${input.userId}`,
        token_hash: `eq.${input.tokenHash}`,
        phase: `eq.${input.phase}`,
        source_commit_sha: `eq.${input.sourceCommitSha}`,
        dependency_plan_hash: `eq.${input.dependencyPlanHash}`,
        execution_plan_hash: `eq.${input.executionPlanHash}`,
        consumed_at: "is.null",
        expires_at: `gt.${new Date(input.now).toISOString()}`,
      });
      const rows = await request(`${endpoint}?${filters.toString()}`, "PATCH", {
        consumed_at: new Date(input.now).toISOString(),
      });
      if (rows.length === 0) return null;
      if (rows.length !== 1) throw new Error("Supabase approval consume returned multiple records.");
      const record = toRecord(rows[0]);
      if (record.id !== input.id || record.userId !== input.userId ||
          record.tokenHash !== input.tokenHash || record.phase !== input.phase ||
          record.sourceCommitSha !== input.sourceCommitSha ||
          record.dependencyPlanHash !== input.dependencyPlanHash ||
          record.executionPlanHash !== input.executionPlanHash || record.consumedAt !== input.now) {
        throw new Error("Supabase approval consume returned a mismatched record.");
      }
      return record;
    },
  };
}
