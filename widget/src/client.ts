import {
  MIN_REQUEST_TIMEOUT_MS,
  buildUrl,
  type ChatRequest,
  type ChatResponse,
  type ResolvedWidgetConfig,
} from './types';

export class CoreEmasApiError extends Error {
  status?: number;

  constructor(message: string, status?: number) {
    super(message);
    this.name = 'CoreEmasApiError';
    this.status = status;
  }
}

export interface SendOptions {
  sessionId: string;
  userId?: string;
  /** Kode service Core Emas (mis. 'mint', 'asset-wholesale'); opsional. */
  serviceCode?: string;
  /** Override timeout request (ms). Dibulatkan minimal MIN_REQUEST_TIMEOUT_MS. */
  timeoutMs?: number;
  signal?: AbortSignal;
}

/** HTTP client tipis untuk API RAG Core Emas. Tanpa dependency eksternal. */
export class CoreEmasChatClient {
  private readonly config: ResolvedWidgetConfig;

  constructor(config: ResolvedWidgetConfig) {
    this.config = config;
  }

  updateConfig(config: ResolvedWidgetConfig): void {
    Object.assign(this.config, config);
  }

  get chatUrl(): string {
    return buildUrl(this.config.apiBaseUrl, this.config.endpoint);
  }

  async send(question: string, options: SendOptions): Promise<ChatResponse> {
    const payload: ChatRequest = {
      session_id: options.sessionId,
      user_id: options.userId ?? this.config.userId,
      question,
      module_filter: this.config.moduleFilter ?? null,
    };
    if (options.serviceCode) {
      payload.service_code = options.serviceCode;
    }

    return this.request<ChatResponse>(this.chatUrl, {
      method: 'POST',
      body: JSON.stringify(payload),
      signal: options.signal,
      timeoutMs: options.timeoutMs,
    });
  }

  async health(signal?: AbortSignal): Promise<{ status: string; service?: string }> {
    return this.request<{ status: string; service?: string }>(
      buildUrl(this.config.apiBaseUrl, this.config.healthEndpoint),
      { method: 'GET', signal },
    );
  }

  private async request<T>(
    url: string,
    init: {
      method: string;
      body?: string;
      signal?: AbortSignal;
      timeoutMs?: number;
    },
  ): Promise<T> {
    const controller = new AbortController();
    let timedOut = false;
    const timeoutMs = Math.max(
      MIN_REQUEST_TIMEOUT_MS,
      init.timeoutMs ?? this.config.requestTimeoutMs,
    );
    const timeout = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);
    const onExternalAbort = () => controller.abort();
    init.signal?.addEventListener('abort', onExternalAbort);

    try {
      const response = await fetch(url, {
        method: init.method,
        headers: {
          Accept: 'application/json',
          ...(init.body ? { 'Content-Type': 'application/json' } : {}),
          ...this.config.headers,
        },
        body: init.body,
        signal: controller.signal,
      });

      if (!response.ok) {
        let detail = '';
        try {
          const raw = (await response.text()).slice(0, 1000);
          try {
            const parsed = JSON.parse(raw) as {
              detail?: string | { message?: string; error?: string };
              message?: string;
            };
            if (typeof parsed.detail === 'string') {
              detail = parsed.detail;
            } else if (parsed.detail && typeof parsed.detail === 'object') {
              detail = parsed.detail.message || parsed.detail.error || '';
            } else if (typeof parsed.message === 'string') {
              detail = parsed.message;
            } else {
              detail = raw.slice(0, 300);
            }
          } catch {
            detail = raw.slice(0, 300);
          }
        } catch {
          /* ignore */
        }
        throw new CoreEmasApiError(
          detail
            ? `Permintaan ke server RAG gagal (HTTP ${response.status}): ${detail}`
            : `Permintaan ke server RAG gagal (HTTP ${response.status})`,
          response.status,
        );
      }

      const data = (await response.json()) as T;
      if (!data || typeof data !== 'object') {
        throw new CoreEmasApiError('Format response server RAG tidak dikenali.');
      }
      return data;
    } catch (error) {
      if (error instanceof CoreEmasApiError) throw error;
      if ((error as Error)?.name === 'AbortError') {
        if (timedOut) {
          const seconds = Math.round(timeoutMs / 1000);
          throw new CoreEmasApiError(
            `Permintaan melewati batas waktu (${seconds} detik). Server RAG sedang lambat atau tidak merespons — coba kirim ulang pertanyaan.`,
          );
        }
        throw new CoreEmasApiError('Permintaan dibatalkan.');
      }
      throw new CoreEmasApiError(
        `Gagal menghubungi server RAG di ${url}. Cek apiBaseUrl, server, dan CORS.`,
      );
    } finally {
      clearTimeout(timeout);
      init.signal?.removeEventListener('abort', onExternalAbort);
    }
  }
}
