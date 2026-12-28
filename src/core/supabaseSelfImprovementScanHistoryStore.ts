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
    async create(record) {
      if (!/^[0-9a-f-]{36}$/i.test(record.userId) ||
          !/^[a-f0-9]{40}$/i.test(record.sourceCommitSha) ||
          !Number.isInteger(record.findingsScanned) || record.findingsScanned < 0 ||
          !Number.isInteger(record.proposalCount) || record.proposalCount < 0 ||
          !Number.isFinite(record.startedAt) || !Number.isFinite(record.completedAt) ||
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
