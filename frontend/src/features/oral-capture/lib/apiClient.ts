import type {
  OralPhotoRead,
  PhotoSessionRead,
  PoseKey,
  TokenResponse,
  UserRead,
} from "../types";

export type AuthTokenProvider = () => string | null;

export interface ApiClientOptions {
  /**
   * Override API base URL.
   * Pass `""` (empty string) to use same-origin relative URLs (e.g. behind a Next.js/Nginx proxy).
   * When omitted (`undefined`), falls back to NEXT_PUBLIC_API_BASE_URL or http://127.0.0.1:8000.
   */
  apiBaseUrl?: string;
  /** Set true when the host app authenticates via HttpOnly session cookies instead of Bearer JWT. */
  useCookieAuth?: boolean;
}

export class ApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

const DEFAULT_API_BASE = "http://127.0.0.1:8000";

export function getApiBaseUrl(override?: string): string {
  if (override !== undefined) {
    const trimmed = override.trim();
    return trimmed === "/" ? "" : trimmed.replace(/\/+$/, "");
  }
  const envValue = process.env.NEXT_PUBLIC_API_BASE_URL;
  // Explicit empty string or "/" means same-origin relative proxying.
  if (envValue !== undefined) {
    const trimmed = envValue.trim();
    return trimmed === "/" ? "" : trimmed.replace(/\/+$/, "");
  }
  return DEFAULT_API_BASE;
}

function localizeApiError(rawDetail: string, status: number): string {
  const lower = rawDetail.toLowerCase();
  if (lower.includes("already exists")) {
    return "البريد الإلكتروني ده متسجّل قبل كده. جرّب تسجّل دخول.";
  }
  if (lower.includes("invalid email or password")) {
    return "البريد الإلكتروني أو كلمة السر غلط. راجعهم وجرّب تاني.";
  }
  if (lower.includes("unsupported") || lower.includes("not a valid readable")) {
    return "الملف ده مش صورة سليمة. اختار صورة بصيغة JPEG أو PNG أو WebP.";
  }
  if (status === 413 || lower.includes("exceeds maximum allowed size")) {
    return "حجم الصورة كبير قوي. اختار صورة أقل من 10 ميجا.";
  }
  if (status === 429) {
    return "بعتّ طلبات كتير ورا بعض. استنى دقيقة وجرّب تاني.";
  }
  if (lower.includes("after a session has been submitted")) {
    return "الجلسة دي اتبعتت خلاص ومينفعش تعدّل فيها.";
  }
  if (lower.includes("missing required poses")) {
    return "لسه في زوايا مطلوبة متصورتش. كمّل كل الـ 5 صور الأول.";
  }
  if (status === 401) {
    return "جلسة الدخول خلصت. سجّل دخولك تاني.";
  }
  if (status === 403) {
    return "مش مسموح لك تفتح البيانات دي.";
  }
  return rawDetail || `حصلت مشكلة في الطلب (كود ${status}).`;
}

async function parseErrorDetail(response: Response): Promise<string> {
  try {
    const data = (await response.json()) as { detail?: unknown };
    if (typeof data.detail === "string") {
      return localizeApiError(data.detail, response.status);
    }
    if (Array.isArray(data.detail) && data.detail.length > 0) {
      const first = data.detail[0] as { msg?: string };
      if (first?.msg) return localizeApiError(first.msg, response.status);
    }
  } catch {
    // Fall back to HTTP status text when response is not JSON.
  }
  return localizeApiError(response.statusText, response.status);
}

export function createOralCaptureApiClient(
  getAuthToken: AuthTokenProvider,
  options: ApiClientOptions = {}
) {
  const baseUrl = getApiBaseUrl(options.apiBaseUrl);
  const credentials: RequestCredentials = options.useCookieAuth ? "include" : "same-origin";

  async function requestJson<T>(path: string, init: RequestInit = {}): Promise<T> {
    const headers = new Headers(init.headers);
    const token = getAuthToken();
    if (token) {
      headers.set("Authorization", `Bearer ${token}`);
    }

    const response = await fetch(`${baseUrl}${path}`, {
      ...init,
      headers,
      credentials,
      cache: "no-store",
    });

    if (!response.ok) {
      throw new ApiError(await parseErrorDetail(response), response.status);
    }

    if (response.status === 204) {
      return undefined as T;
    }

    return (await response.json()) as T;
  }

  return {
    async register(payload: {
      email: string;
      full_name: string;
      password: string;
    }): Promise<UserRead> {
      return requestJson<UserRead>("/api/v1/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
    },

    async login(email: string, password: string): Promise<TokenResponse> {
      const formBody = new URLSearchParams({
        username: email.trim(),
        password,
      });
      return requestJson<TokenResponse>("/api/v1/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: formBody.toString(),
      });
    },

    async getMe(): Promise<UserRead> {
      return requestJson<UserRead>("/api/v1/auth/me");
    },

    async createOrResumeSession(options?: {
      notes?: string;
      force_new?: boolean;
    }): Promise<PhotoSessionRead> {
      return requestJson<PhotoSessionRead>("/api/v1/sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(options ?? {}),
      });
    },

    async listMySessions(): Promise<PhotoSessionRead[]> {
      return requestJson<PhotoSessionRead[]>("/api/v1/sessions/me");
    },

    async uploadPhoto(
      sessionId: string,
      poseKey: PoseKey,
      file: Blob,
      filename = `${poseKey}.jpg`
    ): Promise<OralPhotoRead> {
      const formData = new FormData();
      formData.append("pose_key", poseKey);
      formData.append("file", file, filename);

      return requestJson<OralPhotoRead>(`/api/v1/sessions/${sessionId}/photos`, {
        method: "POST",
        body: formData,
      });
    },

    async deletePhoto(photoId: string): Promise<void> {
      await requestJson<void>(`/api/v1/photos/${photoId}`, {
        method: "DELETE",
      });
    },

    async submitSession(sessionId: string): Promise<PhotoSessionRead> {
      return requestJson<PhotoSessionRead>(`/api/v1/sessions/${sessionId}/submit`, {
        method: "POST",
      });
    },

    async fetchProtectedPhotoBlobUrl(photoId: string): Promise<string> {
      const token = getAuthToken();
      const headers = new Headers();
      if (token) {
        headers.set("Authorization", `Bearer ${token}`);
      }

      const response = await fetch(`${baseUrl}/api/v1/photos/${photoId}/file`, {
        method: "GET",
        headers,
        credentials,
        cache: "no-store",
      });

      if (!response.ok) {
        throw new ApiError(await parseErrorDetail(response), response.status);
      }

      const blob = await response.blob();
      return URL.createObjectURL(blob);
    },
  };
}

export type OralCaptureApiClient = ReturnType<typeof createOralCaptureApiClient>;
