interface ApiMetricsState {
  startedAt: string;
  totalRequests: number;
  errorResponses: number;
  statusBuckets: Record<string, number>;
}

const state: ApiMetricsState = {
  startedAt: new Date().toISOString(),
  totalRequests: 0,
  errorResponses: 0,
  statusBuckets: {},
};

export function recordHttpMetric(statusCode: number): void {
  state.totalRequests += 1;
  if (statusCode >= 400) {
    state.errorResponses += 1;
  }
  const bucket = `${Math.floor(statusCode / 100)}xx`;
  state.statusBuckets[bucket] = (state.statusBuckets[bucket] ?? 0) + 1;
}

export function getApiMetricsSnapshot(): ApiMetricsState & { uptimeSeconds: number } {
  return {
    startedAt: state.startedAt,
    uptimeSeconds: Math.floor(process.uptime()),
    totalRequests: state.totalRequests,
    errorResponses: state.errorResponses,
    statusBuckets: { ...state.statusBuckets },
  };
}
