export interface SelfImprovementScanHistoryRecord {
  id: string;
  userId: string;
  sourceCommitSha: string;
  status: "healthy" | "proposals_ready" | "attention_required" | "failed";
  findingsScanned: number;
  proposalCount: number;
  startedAt: number;
  completedAt: number;
}

export interface SelfImprovementScanHistoryStore {
  create(record: SelfImprovementScanHistoryRecord): Promise<void>;
  list?(limit?: number): Promise<SelfImprovementScanHistoryRecord[]>;
}

/** User-scoped append-only history store. It never accepts a service-role key. */
export function createSupabaseSelfImprovementScanHistoryStore(
  config: { projectUrl: string; publishableKey: string; accessToken: string },
  fetchImpl: typeof fetch = fetch,
): SelfImprovementScanHistoryStore {
  const projectUrl = config.projectUrl.trim().replace(/\/$/, "");
  const publishableKey = config.publishableKey.trim();
  const accessToken = config.accessToken.trim();
  if (!/^https:\/\/[a-z0-9.-]+$/i.test(projectUrl) ||
      !publishableKey || publishableKey.length > 4096 ||
      !accessToken || accessToken.length > 8192) {
    throw new Error("Valid Supabase project, publishable key and verified user access token are required.");
  }
  const endpoint = projectUrl + "/rest/v1/jarvis_self_improvement_scan_runs";
  return {
    async list(limit = 20) {
      if (!Number.isInteger(limit) || limit < 1 || limit > 50) throw new Error("Scan history limit must be between 1 and 50.");
      const query = new URLSearchParams({
        select: "id,user_id,source_commit_sha,status,findings_scanned,proposal_count,started_at,completed_at",
        order: "created_at.desc",
        limit: String(limit),
      });
      const response = await fetchImpl(endpoint + "?" + query.toString(), {
        method: "GET",
        headers: { apikey: publishableKey, Authorization: "Bearer " + accessToken, Accept: "application/json" },
        signal: AbortSignal.timeout(8000),
      });
      if (!response.ok) throw new Error("Supabase scan history read failed (HTTP " + response.status + ").");
      const rows: unknown = await response.json();
      if (!Array.isArray(rows)) throw new Error("Supabase returned an invalid scan history response.");
      return rows.map((value): SelfImprovementScanHistoryRecord => {
        if (!value || typeof value !== "object") throw new Error("Invalid scan history row.");
        const row = value as Record<string, unknown>;
        const startedAt = Date.parse(String(row.started_at));
        const completedAt = Date.parse(String(row.completed_at));
        if (typeof row.id !== "string" || typeof row.user_id !== "string" ||
            typeof row.source_commit_sha !== "string" || !/^[a-f0-9]{40}$/i.test(row.source_commit_sha) ||
            !["healthy", "proposals_ready", "attention_required", "failed"].includes(String(row.status)) ||
            !Number.isInteger(row.findings_scanned) || Number(row.findings_scanned) < 0 ||
            !Number.isInteger(row.proposal_count) || Number(row.proposal_count) < 0 ||
            !Number.isFinite(startedAt) || !Number.isFinite(completedAt) || completedAt < startedAt) {
          throw new Error("Supabase returned an invalid scan history row.");
        }
        return {
          id: row.id, userId: row.user_id, sourceCommitSha: row.source_commit_sha,
          status: row.status as SelfImprovementScanHistoryRecord["status"],
          findingsScanned: Number(row.findings_scanned), proposalCount: Number(row.proposal_count),
          startedAt, completedAt,
        };
      });
    },
    async create(record) {
      if (!/^[0-9a-f-]{36}$/i.test(record.id) ||
          !/^[0-9a-f-]{36}$/i.test(record.userId) ||
          !/^[a-f0-9]{40}$/i.test(record.sourceCommitSha) ||
          !["healthy", "proposals_ready", "attention_required", "failed"].includes(record.status) ||
          !Number.isInteger(record.findingsScanned) || record.findingsScanned < 0 ||
          !Number.isInteger(record.proposalCount) || record.proposalCount < 0 ||
          !Number.isFinite(record.startedAt) || !Number.isFinite(record.completedAt) ||
          !Number.isFinite(new Date(record.startedAt).getTime()) ||
          !Number.isFinite(new Date(record.completedAt).getTime()) ||
          record.completedAt < record.startedAt) {
        throw new Error("Invalid self-improvement scan history record.");
      }
      const response = await fetchImpl(endpoint, {
        method: "POST",
        headers: {
          apikey: publishableKey,
          Authorization: "Bearer " + accessToken,
          Accept: "application/json",
          "Content-Type": "application/json",
          Prefer: "return=minimal",
        },
        body: JSON.stringify({
          id: record.id,
          user_id: record.userId,
          source_commit_sha: record.sourceCommitSha.toLowerCase(),
          status: record.status,
          findings_scanned: record.findingsScanned,
          proposal_count: record.proposalCount,
          started_at: new Date(record.startedAt).toISOString(),
          completed_at: new Date(record.completedAt).toISOString(),
        }),
        signal: AbortSignal.timeout(8000),
      });
      if (!response.ok) throw new Error("Supabase scan history persistence failed (HTTP " + response.status + ").");
    },
  };
}
