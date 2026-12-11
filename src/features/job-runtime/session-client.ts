import { readApiJson } from '../../i18n/api-errors';
import { SESSION_ACTIVE_LIMIT, SESSION_HOURLY_LIMIT } from './session-limits';

export const sessionHint = `Mỗi phiên có tối đa ${SESSION_ACTIVE_LIMIT} job đang tải lên, chờ hoặc chạy, và ${SESSION_HOURLY_LIMIT} lượt gửi trong một giờ.`;

let inFlight: Promise<void> | undefined;

async function start() {
  const response = await fetch('/api/session', { method: 'POST', cache: 'no-store' });
  await readApiJson(response);
}

export function ensureJobSession() {
  if (!inFlight) {
    const opening = navigator.locks ? navigator.locks.request('xuong-tep-session', start) : start();
    inFlight = opening.finally(() => { inFlight = undefined; });
  }
  return inFlight;
}
