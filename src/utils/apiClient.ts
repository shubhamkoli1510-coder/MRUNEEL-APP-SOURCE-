// Resilient JSON API client for Render's free-tier cold starts and transient provider errors.
export async function postApiJson(url: string, body: unknown): Promise<any> {
  let lastError: unknown;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(attempt === 0 ? 90_000 : 45_000),
        body: JSON.stringify(body),
      });
      const raw = await response.text();
      let data: any;
      try {
        data = raw ? JSON.parse(raw) : {};
      } catch {
        throw new Error('The AI server is starting or returned an unreadable response.');
      }
      if (!response.ok) {
        const error = Object.assign(
          new Error(data.details || data.error || `AI server returned HTTP ${response.status}`),
          { retryable: response.status >= 500 },
        );
        if (attempt === 0 && response.status >= 500) {
          lastError = error;
          await new Promise(resolve => setTimeout(resolve, 1200));
          continue;
        }
        throw error;
      }
      return data;
    } catch (error) {
      lastError = error;
      if (attempt === 0 && (error as { retryable?: boolean } | null)?.retryable !== false) {
        await new Promise(resolve => setTimeout(resolve, 1200));
        continue;
      }
      throw error;
    }
  }
  throw lastError instanceof Error ? lastError : new Error('AI server is unavailable.');
}
