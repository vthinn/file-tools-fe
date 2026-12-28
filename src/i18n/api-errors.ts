import type { Locale } from './locale';
import { translateMessage } from './messages';
import { mediaErrors } from '../features/media/contract';

type ApiError = { error?: string; errorCode?: string; errorParams?: Record<string, unknown> };

export class ApiFailure extends Error {
  constructor(readonly body: ApiError) {
    super(body.error);
  }
}

export type Issue = string | ApiError | ApiFailure;

export async function readApiJson<T>(response: Response): Promise<T> {
  if (!response.ok) {
    const body: ApiError | null = await response.json().catch(() => null);
    throw new ApiFailure({
      error: typeof body?.error === 'string' ? body.error : undefined,
      errorCode: typeof body?.errorCode === 'string' ? body.errorCode : undefined,
      errorParams: body?.errorParams,
    });
  }
  return response.json();
}

export function captureIssue(reason: unknown, fallback: string): Issue {
  if (reason instanceof ApiFailure) return reason;
  if (reason instanceof TypeError || reason instanceof SyntaxError) return fallback;
  return reason instanceof Error && reason.message ? reason.message : fallback;
}

const messages = {
  INVITE_INVALID: ['Mã mời không hợp lệ, đã hết hạn hoặc đã hết lượt dùng.', 'The invite code is invalid, expired or has no uses left.'],
  INVITE_REQUIRED: ['Hãy nhập mã mời để mở phiên beta.', 'Enter an invite code to start a beta session.'],
  INVITE_WRONG_ORIGIN: ['Hãy nhập mã mời trên trang Xưởng Tệp.', 'Enter the invite code on MediaKit.'],
  INVITE_RETRY_INVALID: ['Mã thử lại không hợp lệ.', 'The retry token is invalid.'],
  INVITE_RATE_LIMITED: ['Đã vượt số lần nhập mã. Hãy thử lại sau một phút.', 'Too many invite attempts. Try again in one minute.'],
  SESSION_WRONG_ORIGIN: ['Không thể tạo phiên từ trang khác.', 'Start a session from MediaKit.'],
  JOB_FINISHED: ['Job đã kết thúc.', 'This job has already finished.'],
} satisfies Record<string, [string, string]>;

const videoInputErrors = {
  VIDEO_FORMAT: mediaErrors.format,
  VIDEO_LIMITS: mediaErrors.limits,
} as const;

const generic: Record<string, [string, string]> = {
  BAD_REQUEST: ['Yêu cầu không hợp lệ.', 'Invalid request.'],
  SESSION_REQUIRED: ['Phiên chưa được xác thực.', 'The session could not be verified.'],
  FORBIDDEN: ['Phiên này không có quyền thực hiện thao tác.', 'This session does not have permission for this action.'],
  NOT_FOUND: ['Không tìm thấy job hoặc tệp.', 'Job or file not found.'],
  CONFLICT: ['Yêu cầu xung đột với trạng thái hiện tại.', 'The request conflicts with the current state.'],
  EXPIRED: ['Tệp đã hết hạn.', 'The file has expired.'],
  UPLOAD_TIMEOUT: ['Upload quá thời gian cho phép.', 'The upload timed out.'],
  PAYLOAD_TOO_LARGE: ['Tệp vượt giới hạn dung lượng.', 'The file exceeds the size limit.'],
  INVALID_FILE: ['Tệp không hợp lệ.', 'The file is invalid.'],
  INVALID_URL: ['Liên kết không hợp lệ.', 'The video link is invalid.'],
  SOURCE_BLOCKED: ['Nguồn video chưa được hỗ trợ.', 'This video source is unsupported.'],
  RATE_LIMITED: ['Quá nhiều yêu cầu. Hãy thử lại sau.', 'Too many requests. Try again later.'],
  SERVICE_UNAVAILABLE: ['Dịch vụ xử lý tạm thời không khả dụng. Hãy thử lại.', 'Processing is temporarily unavailable. Try again.'],
  JOB_FAILED: ['Không thể xử lý tệp.', 'Could not process the file.'],
  RESULT_UNAVAILABLE: ['Kết quả chưa sẵn sàng để tải.', 'The result is not available for download.'],
};

function numericParam(params: ApiError['errorParams'], name: string) {
  const value = params?.[name];
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? value : null;
}

export function translateIssue(locale: Locale, issue: Issue): string {
  const body = issue instanceof ApiFailure ? issue.body : typeof issue === 'string' ? { error: issue } : issue;
  const { error, errorCode: code, errorParams } = body;
  const fallback = locale === 'vi' ? 'Không thể hoàn tất yêu cầu. Hãy thử lại.' : 'Could not complete the request. Try again.';

  if (locale === 'vi' && error) return error;
  if (code && Object.hasOwn(messages, code)) return messages[code as keyof typeof messages][locale === 'vi' ? 0 : 1];

  if (code && Object.hasOwn(videoInputErrors, code)) {
    const message = translateMessage(locale, videoInputErrors[code as keyof typeof videoInputErrors]);
    const clip = numericParam(errorParams, 'clipIndex');
    return clip ? `Clip ${clip} — ${message}` : message;
  }
  const limitMinutes = numericParam(errorParams, 'limitMinutes');
  if (code === 'VIDEO_MERGE_DURATION' && limitMinutes) {
    return locale === 'vi' ? `Tổng thời lượng ghép vượt quá ${limitMinutes} phút.`
      : `The combined video duration exceeds ${limitMinutes} minutes.`;
  }

  const limit = numericParam(errorParams, 'limit');
  if (code === 'QUOTA_ACTIVE_LIMIT' && limit) {
    return locale === 'vi' ? `Phiên này đã có ${limit} job đang hoạt động.` : `This session already has ${limit} active jobs. Wait for one to finish.`;
  }
  if (code === 'QUOTA_HOURLY_LIMIT' && limit) {
    return locale === 'vi' ? `Phiên này đã dùng ${limit} lượt gửi trong một giờ.` : `This session has reached its limit of ${limit} uploads per hour.`;
  }
  const publishedMB = errorParams?.limitMB;
  const limitMB = typeof publishedMB === 'number' && Number.isFinite(publishedMB) && publishedMB > 0 && publishedMB <= Number.MAX_SAFE_INTEGER ? publishedMB : null;
  if ((code === 'FILE_TOO_LARGE' || code === 'VIDEO_TOO_LARGE') && limitMB) {
    return locale === 'vi' ? `Tệp vượt giới hạn ${limitMB} MB.` : `The file exceeds the ${limitMB} MB limit.`;
  }
  const translated = error ? translateMessage(locale, error) : '';
  if (translated && translated !== error) return translated;
  return code && Object.hasOwn(generic, code) ? generic[code][locale === 'vi' ? 0 : 1] : fallback;
}
