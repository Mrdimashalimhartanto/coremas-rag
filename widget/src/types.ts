export type WidgetPosition = "bottom-right" | "bottom-left";
export type WidgetTheme = "light" | "dark" | "auto";
export type ChatRole = "user" | "assistant" | "system";
export type ConfidenceFlag =
  | "GROUNDED"
  | "PARTIAL"
  | "NOT_FOUND"
  | "GREETING"
  | "SERVICE_LIST"
  | "COMING_SOON"
  | (string & {});

export interface Citation {
  chunk_id: string;
  doc_type: string;
  section_key: string;
  score: number;
}

/** Body untuk POST /api/v1/rag/mint/chat (lihat api/main.py -> ChatRequest). */
export interface ChatRequest {
  session_id: string;
  user_id?: string;
  question: string;
  module_filter?: string | null;
  service_code?: string;
}

/** Response dari POST /api/v1/rag/mint/chat (lihat api/main.py -> ChatResponse). */
export interface ChatResponse {
  answer: string;
  confidence_flag: ConfidenceFlag;
  citations: Citation[];
  /** Daftar pilihan (mis. nama service saat confidence_flag = SERVICE_LIST). */
  options?: string[] | null;
  /** Daftar pertanyaan yang disarankan oleh backend. */
  suggested_questions?: string[] | null;
}

/**
 * Flag non-retrieval (GREETING / SERVICE_LIST / COMING_SOON): balasan sistem tanpa
 * sitasi, bukan indikator keyakinan jawaban, sehingga badge confidence tidak ditampilkan.
 */
export function isConversationalFlag(flag?: string | null): boolean {
  const normalized = (flag ?? "").toUpperCase();
  return (
    normalized === "GREETING" ||
    normalized === "SERVICE_LIST" ||
    normalized === "COMING_SOON"
  );
}

/** Normalisasi daftar `options` dari response (trim, buang kosong/duplikat). */
export function normalizeServiceOptions(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of value) {
    const text =
      typeof item === "string" ? item.trim() : String(item ?? "").trim();
    if (!text || seen.has(text)) continue;
    seen.add(text);
    result.push(text);
  }
  return result;
}

/** Pertanyaan yang dikirim saat user memilih salah satu service pada SERVICE_LIST. */
export function buildServiceOptionQuestion(option: string): string {
  return `Jelaskan service ${option.trim()} di Core Emas`;
}

export interface ChatMessage {
  id: string;
  role: ChatRole;
  content: string;
  createdAt: number;
  citations?: Citation[];
  options?: string[];
  suggestedQuestions?: string[];
  confidenceFlag?: string;
  error?: boolean;
}

export interface WidgetConfig {
  /** Base URL API RAG, contoh: 'http://127.0.0.1:8100'. Kosong = origin halaman saat ini. */
  apiBaseUrl?: string;
  /** Path endpoint chat. Default: '/api/v1/rag/mint/chat'. */
  endpoint?: string;
  /** Path health check. Default: '/health'. */
  healthEndpoint?: string;
  /** service_code yang dikirim/dipakai untuk key session. Default: 'mint-service'. */
  serviceCode?: string;
  /** Filter modul: 'branch', 'handover', atau null/undefined untuk semua modul. */
  moduleFilter?: string | null;
  /** Identitas user untuk audit log. Default: 'widget-user'. */
  userId?: string;
  /** Session ID tetap. Kalau tidak diisi, dibuat & disimpan di localStorage (lihat persistSession). */
  sessionId?: string;
  /** Simpan session ID di localStorage agar percakapan berlanjut setelah reload. Default: true. */
  persistSession?: boolean;
  title?: string;
  subtitle?: string;
  welcomeMessage?: string;
  /**
   * Pertanyaan cepat yang tampil di bawah pesan sambutan. Klik salah satu untuk langsung
   * mengirimnya. Default mengikuti `moduleFilter` (branch / handover / semua modul).
   * Isi `[]` untuk menyembunyikan tanpa mematikan `showSuggestions`.
   */
  suggestedQuestions?: string[];
  /** Tampilkan pertanyaan cepat di bawah pesan sambutan. Default: true. */
  showSuggestions?: boolean;
  placeholder?: string;
  launcherLabel?: string;
  position?: WidgetPosition;
  /** Warna utama (CSS color). Default: '#0f766e'. */
  primaryColor?: string;
  theme?: WidgetTheme;
  zIndex?: number;
  width?: number;
  height?: number;
  openByDefault?: boolean;
  /** Tampilkan daftar sumber/citations di bawah jawaban asisten. Default: true. */
  showCitations?: boolean;
  requestTimeoutMs?: number;
  /** Header tambahan untuk request chat (mis. Authorization). */
  headers?: Record<string, string>;
  /** Auto-mount untuk mode script embed. Default: true. */
  autoMount?: boolean;
  onOpen?: () => void;
  onClose?: () => void;
  onMessage?: (message: ChatMessage) => void;
  onError?: (error: Error) => void;
}

export interface ResolvedWidgetConfig {
  apiBaseUrl: string;
  endpoint: string;
  healthEndpoint: string;
  serviceCode: string;
  moduleFilter: string | null;
  userId: string;
  sessionId?: string;
  persistSession: boolean;
  title: string;
  subtitle: string;
  welcomeMessage: string;
  suggestedQuestions: string[];
  showSuggestions: boolean;
  placeholder: string;
  launcherLabel: string;
  position: WidgetPosition;
  primaryColor: string;
  theme: WidgetTheme;
  zIndex: number;
  width: number;
  height: number;
  openByDefault: boolean;
  showCitations: boolean;
  requestTimeoutMs: number;
  headers: Record<string, string>;
  autoMount: boolean;
  onOpen?: () => void;
  onClose?: () => void;
  onMessage?: (message: ChatMessage) => void;
  onError?: (error: Error) => void;
}

export const WIDGET_TAG = "core-emas-chat";

/** Batas aman jumlah pertanyaan cepat agar panel tetap rapi. */
export const MAX_SUGGESTED_QUESTIONS = 6;

/**
 * Timeout minimal request chat. Backend memanggil LLM dengan timeout 60 detik,
 * jadi frontend harus menunggu lebih lama agar tidak memutus request lebih awal.
 */
export const MIN_REQUEST_TIMEOUT_MS = 65000;

/**
 * Pertanyaan cepat bawaan per modul. Disusun dari dataset Golden QA / dokumentasi
 * Mint Service agar relevan dengan isi RAG.
 */
export const DEFAULT_SUGGESTED_QUESTIONS: Record<
  "all" | "branch" | "handover",
  readonly string[]
> = {
  all: [
    "Endpoint apa saja yang tersedia di BranchController?",
    "Bagaimana cara membuat branch draft?",
    "Bagaimana cara generate OTP untuk handover?",
    "Bagaimana cara membuat draft handover?",
  ],
  branch: [
    "Apa base path dan autentikasi Branch API?",
    "Bagaimana cara mengambil daftar branch?",
    "Bagaimana cara membuat branch draft?",
    "Apa saja status dan action pada branch draft?",
  ],
  handover: [
    "Endpoint apa saja yang tersedia di HandoverController?",
    "Bagaimana cara mengambil daftar handover?",
    "Bagaimana cara generate OTP untuk handover?",
    "Bagaimana cara membuat draft handover?",
  ],
};

/** Ambil pertanyaan cepat default sesuai `moduleFilter`. */
export function getDefaultSuggestedQuestions(
  moduleFilter?: string | null,
): string[] {
  const key =
    moduleFilter === "branch" || moduleFilter === "handover"
      ? moduleFilter
      : "all";
  return [...DEFAULT_SUGGESTED_QUESTIONS[key]];
}

/**
 * Normalisasi daftar pertanyaan cepat: trim, buang kosong/duplikat, dan batasi jumlahnya.
 * Menerima array string atau string dengan pemisah `|` / baris baru.
 */
export function normalizeSuggestedQuestions(
  value: unknown,
): string[] | undefined {
  if (value === undefined || value === null) return undefined;
  let raw: string[];
  if (Array.isArray(value)) {
    raw = value.map((item) =>
      typeof item === "string" ? item : String(item ?? ""),
    );
  } else if (typeof value === "string") {
    raw = value.split(/\r?\n|\|/);
  } else {
    return [];
  }

  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of raw) {
    const text = item.trim();
    if (!text || seen.has(text)) continue;
    seen.add(text);
    result.push(text);
    if (result.length >= MAX_SUGGESTED_QUESTIONS) break;
  }
  return result;
}

/**
 * Parse nilai string (atribut HTML / `data-suggested-questions`): JSON array
 * `["q1","q2"]` atau dipisah `|` / baris baru.
 */
export function parseSuggestedQuestions(value: string): string[] {
  const trimmed = value.trim();
  if (!trimmed) return [];
  if (trimmed.startsWith("[")) {
    try {
      const parsed: unknown = JSON.parse(trimmed);
      if (Array.isArray(parsed))
        return normalizeSuggestedQuestions(parsed) ?? [];
    } catch {
      /* bukan JSON valid: fallback ke pemisah */
    }
  }
  return normalizeSuggestedQuestions(trimmed) ?? [];
}

export const DEFAULT_WIDGET_CONFIG: ResolvedWidgetConfig = {
  apiBaseUrl: "",
  endpoint: "/api/v1/rag/mint/chat",
  healthEndpoint: "/health",
  serviceCode: "mint-service",
  moduleFilter: null,
  userId: "widget-user",
  persistSession: true,
  title: "Core Emas Assistant",
  subtitle: "Asisten dokumentasi Mint Service",
  welcomeMessage:
    "Selamat datang. Silakan pilih layanan API Core Emas yang ingin Anda tanyakan.",
  suggestedQuestions: getDefaultSuggestedQuestions(null),
  showSuggestions: true,
  placeholder: "Tulis pertanyaan...",
  launcherLabel: "Buka chat Core Emas Assistant",
  position: "bottom-right",
  primaryColor: "#0f766e",
  theme: "light",
  zIndex: 2147483000,
  width: 380,
  height: 560,
  openByDefault: false,
  showCitations: true,
  // Respons RAG bisa memanggil LLM (kerap 30–60 detik), jadi beri ruang 2 menit.
  requestTimeoutMs: 120000,
  headers: {},
  autoMount: true,
};

function stripUndefined<T extends object>(obj: T): Partial<T> {
  const out: Partial<T> = {};
  for (const key of Object.keys(obj) as (keyof T)[]) {
    if (obj[key] !== undefined) out[key] = obj[key];
  }
  return out;
}

function normalizeBaseUrl(value: string): string {
  return value.trim().replace(/\/+$/, "");
}

function normalizePath(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return "/";
  return trimmed.startsWith("/") ? trimmed : `/${trimmed}`;
}

function normalizePositiveInt(value: number, fallback: number): number {
  if (!Number.isFinite(value) || value <= 0) return fallback;
  return Math.round(value);
}

/**
 * Gabungkan konfigurasi user dengan default (dan opsional base config).
 * Key yang bernilai `undefined` tidak menimpa nilai sebelumnya.
 */
export function resolveWidgetConfig(
  partial?: WidgetConfig,
  base?: ResolvedWidgetConfig,
): ResolvedWidgetConfig {
  const merged: ResolvedWidgetConfig = {
    ...DEFAULT_WIDGET_CONFIG,
    ...(base ?? {}),
    ...(partial ? stripUndefined(partial) : {}),
  };

  const partialHasSuggestions = partial?.suggestedQuestions !== undefined;
  const moduleChanged = !base || merged.moduleFilter !== base.moduleFilter;
  const suggestedQuestions = partialHasSuggestions
    ? (normalizeSuggestedQuestions(partial?.suggestedQuestions) ?? [])
    : moduleChanged
      ? getDefaultSuggestedQuestions(merged.moduleFilter)
      : [
          ...(base?.suggestedQuestions ??
            getDefaultSuggestedQuestions(merged.moduleFilter)),
        ];

  return {
    ...merged,
    suggestedQuestions,
    apiBaseUrl: normalizeBaseUrl(merged.apiBaseUrl ?? ""),
    endpoint: normalizePath(merged.endpoint),
    healthEndpoint: normalizePath(merged.healthEndpoint),
    moduleFilter:
      merged.moduleFilter === undefined || merged.moduleFilter === null
        ? null
        : String(merged.moduleFilter),
    userId: merged.userId || DEFAULT_WIDGET_CONFIG.userId,
    headers: { ...(merged.headers ?? {}) },
    width: normalizePositiveInt(merged.width, DEFAULT_WIDGET_CONFIG.width),
    height: normalizePositiveInt(merged.height, DEFAULT_WIDGET_CONFIG.height),
    requestTimeoutMs: Math.max(
      MIN_REQUEST_TIMEOUT_MS,
      normalizePositiveInt(
        merged.requestTimeoutMs,
        DEFAULT_WIDGET_CONFIG.requestTimeoutMs,
      ),
    ),
  };
}

export function buildUrl(apiBaseUrl: string, path: string): string {
  const base = normalizeBaseUrl(apiBaseUrl);
  return `${base}${normalizePath(path)}`;
}

export function createId(prefix = "ce"): string {
  const cryptoObj =
    typeof globalThis !== "undefined" ? globalThis.crypto : undefined;
  const random =
    cryptoObj && "randomUUID" in cryptoObj
      ? cryptoObj.randomUUID()
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}-${random}`;
}
