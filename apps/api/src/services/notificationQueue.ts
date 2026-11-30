import crypto from 'node:crypto';

export type NotificationChannel = 'EMAIL' | 'SMS';
export type NotificationStatus = 'SENT' | 'DEAD_LETTER';

export interface SandboxNotificationJob {
  id: string;
  channel: NotificationChannel;
  recipient: string;
  subject?: string;
  body: string;
  idempotencyKey: string;
  attempts: number;
  maxAttempts: number;
  status: NotificationStatus;
  lastError?: string;
  sandboxProvider: 'SMTP_SANDBOX_MOCK' | 'SMS_SANDBOX_MOCK';
  createdAt: string;
  sentAt?: string;
}

const jobs: SandboxNotificationJob[] = [];
const idempotencyIndex = new Map<string, SandboxNotificationJob>();

export function clearNotificationQueue(): void {
  jobs.length = 0;
  idempotencyIndex.clear();
}

export function listNotificationJobs(): SandboxNotificationJob[] {
  return [...jobs];
}

export function dispatchSandboxNotification(params: {
  channel: NotificationChannel;
  recipient: string;
  subject?: string;
  body: string;
  idempotencyKey: string;
  maxAttempts?: number;
  simulateFailures?: number;
}): { job: SandboxNotificationJob; deduplicated: boolean } {
  const existing = idempotencyIndex.get(params.idempotencyKey);
  if (existing) {
    return { job: existing, deduplicated: true };
  }

  const maxAttempts = params.maxAttempts ?? 3;
  let remainingSimulatedFailures = params.simulateFailures ?? 0;
  let attempts = 0;
  let lastError: string | undefined;
  let delivered = false;

  while (attempts < maxAttempts) {
    attempts += 1;
    if (remainingSimulatedFailures > 0) {
      remainingSimulatedFailures -= 1;
      lastError = `Simulated transient ${params.channel} gateway timeout (attempt ${attempts})`;
      continue;
    }
    delivered = true;
    lastError = undefined;
    break;
  }

  const job: SandboxNotificationJob = {
    id: `ntf-${crypto.randomUUID().slice(0, 8)}`,
    channel: params.channel,
    recipient: params.recipient,
    subject: params.subject,
    body: params.body,
    idempotencyKey: params.idempotencyKey,
    attempts,
    maxAttempts,
    status: delivered ? 'SENT' : 'DEAD_LETTER',
    lastError,
    sandboxProvider:
      params.channel === 'EMAIL' ? 'SMTP_SANDBOX_MOCK' : 'SMS_SANDBOX_MOCK',
    createdAt: new Date().toISOString(),
    sentAt: delivered ? new Date().toISOString() : undefined,
  };

  jobs.unshift(job);
  idempotencyIndex.set(params.idempotencyKey, job);
  return { job, deduplicated: false };
}

export function retryDeadLetterNotification(jobId: string): SandboxNotificationJob | null {
  const job = jobs.find((j) => j.id === jobId);
  if (!job) return null;
  if (job.status === 'SENT') return job;

  job.attempts += 1;
  job.status = 'SENT';
  job.lastError = undefined;
  job.sentAt = new Date().toISOString();
  return job;
}
