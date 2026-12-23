import {
  ArrowRight,
  ChevronDown,
  FileText,
  Layers,
  Loader2,
  MessageCircle,
  RotateCcw,
  SearchX,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  X,
} from "lucide-react";
import * as React from "react";
import { useEffect, useMemo, useRef, useState } from "react";

import { CoreEmasChatClient } from "./client";
import { MarkdownContent } from "./components/markdown";
import { Badge } from "./components/ui/badge";
import { Button } from "./components/ui/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "./components/ui/collapsible";
import { Input } from "./components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "./components/ui/select";
import { cn } from "./lib/utils";
import {
  MIN_REQUEST_TIMEOUT_MS,
  createId,
  isConversationalFlag,
  normalizeServiceOptions,
  resolveWidgetConfig,
  type ChatMessage,
  type Citation,
  type ResolvedWidgetConfig,
  type WidgetConfig,
} from "./types";

const MODULE_OPTIONS: Array<{ value: string; label: string }> = [
  { value: "all", label: "Semua modul" },
  { value: "branch", label: "Branch" },
  { value: "handover", label: "Handover" },
];

interface CoreEmasService {
  name: string;
  code: string;
  active: boolean;
}

const CORE_EMAS_SERVICES: CoreEmasService[] = [
  { name: "Adapter", code: "adapter", active: false },
  { name: "Asset Wholesale", code: "asset-wholesale", active: false },
  { name: "Auth", code: "auth", active: false },
  { name: "Document", code: "document", active: false },
  { name: "Installment", code: "installment", active: false },
  { name: "Mail", code: "mail", active: false },
  { name: "Mint", code: "mint", active: true },
  { name: "Parameter", code: "parameter", active: false },
  { name: "Payment", code: "payment", active: false },
  { name: "Pawn", code: "pawn", active: false },
  { name: "Stock", code: "stock", active: false },
  { name: "Direct-Sales", code: "direct-sales", active: false },
];

const QUICK_QUESTIONS: string[] = [
  "Endpoint apa saja yang tersedia di BranchController?",
  "Bagaimana cara membuat branch draft?",
  "Bagaimana cara generate OTP untuk handover?",
  "Apa saja service API di Core Emas?",
];

function sessionStorageKey(config: ResolvedWidgetConfig): string {
  return `core-emas:session:${config.serviceCode}`;
}

function resolveSession(config: ResolvedWidgetConfig): string {
  if (config.sessionId) return config.sessionId;
  if (typeof window === "undefined") return createId("web");

  if (config.persistSession) {
    try {
      const stored = window.localStorage.getItem(sessionStorageKey(config));
      if (stored) return stored;
    } catch {
      /* localStorage bisa diblokir; abaikan */
    }
  }

  const created = createId("web");
  if (config.persistSession) {
    try {
      window.localStorage.setItem(sessionStorageKey(config), created);
    } catch {
      /* ignore */
    }
  }
  return created;
}

function buildWelcomeMessages(config: ResolvedWidgetConfig): ChatMessage[] {
  if (!config.welcomeMessage) return [];
  return [
    {
      id: createId("msg"),
      role: "assistant",
      content: config.welcomeMessage,
      createdAt: Date.now(),
    },
  ];
}

function ConfidenceBadge({ flag }: { flag: string }) {
  const normalized = flag.toUpperCase();
  // GREETING / SERVICE_LIST bukan indikator keyakinan jawaban.
  if (isConversationalFlag(normalized)) return null;
  if (normalized === "GROUNDED") {
    return (
      <Badge variant="success">
        <ShieldCheck />
        {flag}
      </Badge>
    );
  }
  if (normalized === "PARTIAL") {
    return (
      <Badge variant="warning">
        <ShieldAlert />
        {flag}
      </Badge>
    );
  }
  if (normalized === "NOT_FOUND") {
    return (
      <Badge variant="danger">
        <SearchX />
        {flag}
      </Badge>
    );
  }
  return <Badge variant="secondary">{flag}</Badge>;
}

function CitationsCollapsible({ citations }: { citations: Citation[] }) {
  const [open, setOpen] = useState(false);

  return (
    <Collapsible
      open={open}
      onOpenChange={setOpen}
      className="mt-2 border-t border-border/70 pt-2"
    >
      <CollapsibleTrigger asChild>
        <button
          type="button"
          className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-md px-1 py-0.5 text-left text-[11.5px] font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span className="inline-flex items-center gap-1.5">
            <FileText className="h-3.5 w-3.5" />
            Sumber ({citations.length})
          </span>
          <ChevronDown
            className={cn(
              "h-3.5 w-3.5 transition-transform duration-150",
              open && "rotate-180",
            )}
          />
        </button>
      </CollapsibleTrigger>
      <CollapsibleContent>
        <ul className="mt-1.5 space-y-1">
          {citations.map((citation, index) => (
            <li
              key={citation.chunk_id || `${citation.section_key}-${index}`}
              className="rounded-lg border border-border/70 bg-background/60 px-2 py-1.5 text-[11px] leading-snug"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="rounded bg-secondary px-1.5 py-0.5 font-mono text-[9.5px] font-semibold uppercase tracking-wide text-secondary-foreground">
                  {citation.doc_type}
                </span>
                <span className="flex-none font-mono text-[10px] text-muted-foreground">
                  skor{" "}
                  {typeof citation.score === "number"
                    ? citation.score.toFixed(2)
                    : "-"}
                </span>
              </div>
              <div className="mt-1 break-all font-medium text-foreground/85">
                {citation.section_key}
              </div>
            </li>
          ))}
        </ul>
      </CollapsibleContent>
    </Collapsible>
  );
}

/** Daftar service yang bisa dipilih saat backend mengembalikan SERVICE_LIST. */
function ServiceOptions({
  options,
  onPick,
  disabled,
}: {
  options: string[];
  onPick: (option: string) => void;
  disabled: boolean;
}) {
  return (
    <div
      className="ce-service-options mt-2.5 border-t border-border/70 pt-2.5"
      role="group"
      aria-label="Daftar service Core Emas"
    >
      <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold text-muted-foreground">
        <Layers className="h-3.5 w-3.5" />
        Pilih service
      </div>
      <div className="grid grid-cols-2 gap-1.5">
        {options.map((option) => (
          <button
            key={option}
            type="button"
            title={option}
            disabled={disabled}
            onClick={() => onPick(option)}
            className="group flex w-full cursor-pointer items-center justify-between gap-1.5 rounded-lg border border-border bg-background px-2.5 py-1.5 text-left text-[11.5px] font-medium leading-snug text-foreground shadow-sm transition-all hover:-translate-y-px hover:border-primary/60 hover:bg-accent hover:text-accent-foreground hover:shadow focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50"
          >
            <span className="min-w-0 truncate">{option}</span>
            <ArrowRight className="h-3 w-3 flex-none text-muted-foreground transition-all group-hover:translate-x-0.5 group-hover:text-primary" />
          </button>
        ))}
      </div>
    </div>
  );
}

/** Daftar saran pertanyaan lanjutan dari backend. */
function SuggestedQuestions({
  questions,
  onPick,
  disabled,
}: {
  questions: string[];
  onPick: (question: string) => void;
  disabled: boolean;
}) {
  return (
    <div
      className="ce-suggested-questions mt-2.5 border-t border-border/70 pt-2.5"
      role="group"
      aria-label="Saran pertanyaan lanjutan"
    >
      <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold text-muted-foreground">
        <Sparkles className="h-3.5 w-3.5" />
        Pertanyaan terkait:
      </div>
      <div className="flex flex-col gap-1.5">
        {questions.map((question) => (
          <button
            key={question}
            type="button"
            title={question}
            disabled={disabled}
            onClick={() => onPick(question)}
            className="group flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg border border-border bg-background px-2.5 py-1.5 text-left text-[11.5px] font-medium leading-snug text-foreground shadow-sm transition-all hover:-translate-y-px hover:border-primary/60 hover:bg-accent hover:text-accent-foreground hover:shadow focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50"
          >
            <span className="min-w-0 wrap-anywhere">{question}</span>
            <ArrowRight className="h-3 w-3 flex-none text-muted-foreground transition-all group-hover:translate-x-0.5 group-hover:text-primary" />
          </button>
        ))}
      </div>
    </div>
  );
}

function MessageItem({
  message,
  showCitations,
  onPickOption,
  onPickQuestion,
  disabled,
}: {
  message: ChatMessage;
  showCitations: boolean;
  onPickOption: (option: string) => void;
  onPickQuestion: (question: string) => void;
  disabled: boolean;
}) {
  const isUser = message.role === "user";
  const hasConfidenceBadge =
    Boolean(message.confidenceFlag) &&
    !isConversationalFlag(message.confidenceFlag);
  const options = message.options ?? [];
  const suggestedQuestions = message.suggestedQuestions ?? [];

  return (
    <div
      className={cn(
        "flex max-w-full",
        isUser ? "justify-end" : "justify-start",
      )}
    >
      <div
        className={cn(
          "max-w-[88%] rounded-2xl px-3 py-2 text-[13px] leading-relaxed [overflow-wrap:anywhere]",
          isUser
            ? "whitespace-pre-wrap rounded-br-md bg-primary text-primary-foreground"
            : "rounded-bl-md bg-muted text-foreground",
          message.error && "ce-error-bubble border",
        )}
      >
        {isUser || message.error ? (
          <span>{message.content}</span>
        ) : (
          <>
            <MarkdownContent text={message.content} />
            {hasConfidenceBadge && message.confidenceFlag && (
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                <ConfidenceBadge flag={message.confidenceFlag} />
              </div>
            )}
            {options.length > 0 && (
              <ServiceOptions
                options={options}
                onPick={onPickOption}
                disabled={disabled}
              />
            )}
            {suggestedQuestions.length > 0 && (
              <SuggestedQuestions
                questions={suggestedQuestions}
                onPick={onPickQuestion}
                disabled={disabled}
              />
            )}
            {showCitations &&
              message.citations &&
              message.citations.length > 0 && (
                <CitationsCollapsible citations={message.citations} />
              )}
          </>
        )}
      </div>
    </div>
  );
}

function TypingIndicator() {
  return (
    <div className="flex justify-start">
      <div
        className="inline-flex items-center gap-1 rounded-2xl rounded-bl-md bg-muted px-3.5 py-3"
        aria-label="Mengetik"
      >
        {[0, 150, 300].map((delay) => (
          <span
            key={delay}
            className="h-1.5 w-1.5 animate-bounce rounded-full bg-muted-foreground"
            style={{ animationDelay: `${delay}ms` }}
          />
        ))}
      </div>
    </div>
  );
}

function GuidedDiscovery({
  onPickService,
  disabled,
}: {
  onPickService: (service: CoreEmasService) => void;
  disabled: boolean;
}) {
  return (
    <div
      className="ce-guided-discovery flex w-full flex-col gap-2.5 self-start"
      role="group"
      aria-label="Pilihan awal pencarian"
    >
      <section aria-label="Pilih service API Core Emas">
        <div className="mb-1 flex items-center gap-1 text-[11px] font-semibold text-slate-500">
          <Layers className="h-3 w-3" />
          Pilih service API Core Emas:
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          {CORE_EMAS_SERVICES.map((service) => (
            <button
              key={service.code}
              type="button"
              title={service.name}
              disabled={disabled}
              onClick={() => onPickService(service)}
              className={cn(
                "group flex min-w-0 w-full cursor-pointer items-center justify-between gap-1.5 rounded-lg border px-2.5 py-1.5 text-left text-[11px] font-medium leading-snug transition-colors focus-visible:outline-none focus-visible:ring-2 disabled:pointer-events-none disabled:opacity-50",
                service.active
                  ? "border-emerald-600 bg-emerald-50/70 text-emerald-800 hover:bg-emerald-100 focus-visible:ring-emerald-600"
                  : "border-slate-200 bg-white text-slate-600 hover:border-emerald-400 hover:bg-emerald-50/60 hover:text-emerald-800 focus-visible:ring-emerald-500",
              )}
            >
              <span className="min-w-0 flex-1 truncate">{service.name}</span>
              {service.active ? (
                <span className="flex-none rounded-full bg-emerald-600 px-1.5 py-0.5 text-[9px] font-semibold leading-none text-white">
                  Aktif
                </span>
              ) : (
                <ArrowRight className="h-3 w-3 flex-none text-slate-400 transition-all group-hover:translate-x-0.5 group-hover:text-emerald-600" />
              )}
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}

export interface ShadcnChatWidgetProps extends WidgetConfig {
  /** Kontrol panel dari luar: true = buka, false = tutup. */
  open?: boolean;
  /** Status awal panel saat uncontrolled. Default mengikuti `openByDefault`. */
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  onModuleFilterChange?: (moduleFilter: string | null) => void;
  className?: string;
  style?: React.CSSProperties;
}

/**
 * Widget chat Core Emas berbasis React + Tailwind + shadcn/ui.
 *
 * Menampilkan jawaban RAG (Markdown), badge confidence (`GROUNDED` / `PARTIAL` /
 * `NOT_FOUND`), citations yang bisa di-collapse, pertanyaan cepat, dan dropdown
 * `module_filter` (Semua modul / Branch / Handover).
 */
export function ShadcnChatWidget(props: ShadcnChatWidgetProps) {
  const {
    open: openProp,
    defaultOpen,
    onOpenChange,
    onModuleFilterChange,
    className,
    style,
    ...configProps
  } = props;

  const [moduleFilter, setModuleFilter] = useState<string | null>(
    configProps.moduleFilter ?? null,
  );
  const prevModuleFilterProp = useRef(configProps.moduleFilter);
  useEffect(() => {
    if (prevModuleFilterProp.current !== configProps.moduleFilter) {
      prevModuleFilterProp.current = configProps.moduleFilter;
      setModuleFilter(configProps.moduleFilter ?? null);
    }
  }, [configProps.moduleFilter]);

  const resolved = useMemo(
    () => resolveWidgetConfig({ ...configProps, moduleFilter }),
    [configProps, moduleFilter],
  );
  const client = useMemo(() => new CoreEmasChatClient(resolved), [resolved]);

  const [messages, setMessages] = useState<ChatMessage[]>(() =>
    buildWelcomeMessages(resolved),
  );
  const prevWelcome = useRef(resolved.welcomeMessage);
  useEffect(() => {
    if (prevWelcome.current === resolved.welcomeMessage) return;
    prevWelcome.current = resolved.welcomeMessage;
    setMessages((prev) => {
      if (
        prev.length === 0 ||
        (prev.length === 1 && prev[0]!.role === "assistant")
      ) {
        return buildWelcomeMessages(resolved);
      }
      return prev;
    });
  }, [resolved]);

  const [sessionId, setSessionId] = useState(() => resolveSession(resolved));
  const prevSessionKey = useRef({
    sessionId: resolved.sessionId,
    serviceCode: resolved.serviceCode,
    persistSession: resolved.persistSession,
  });
  useEffect(() => {
    const prev = prevSessionKey.current;
    if (
      prev.sessionId !== resolved.sessionId ||
      prev.serviceCode !== resolved.serviceCode ||
      prev.persistSession !== resolved.persistSession
    ) {
      prevSessionKey.current = {
        sessionId: resolved.sessionId,
        serviceCode: resolved.serviceCode,
        persistSession: resolved.persistSession,
      };
      setSessionId(resolveSession(resolved));
    }
  }, [resolved]);

  const [uncontrolledOpen, setUncontrolledOpen] = useState(
    defaultOpen ?? resolved.openByDefault ?? false,
  );
  const isOpen = openProp ?? uncontrolledOpen;
  const isOpenRef = useRef(isOpen);
  isOpenRef.current = isOpen;

  const setOpen = (next: boolean) => {
    if (openProp === undefined) setUncontrolledOpen(next);
    if (next !== isOpen) onOpenChange?.(next);
  };

  const prevOpen = useRef(isOpen);
  useEffect(() => {
    if (prevOpen.current === isOpen) return;
    prevOpen.current = isOpen;
    if (isOpen) {
      setUnread(false);
      resolved.onOpen?.();
      if (typeof window !== "undefined") {
        window.setTimeout(() => inputRef.current?.focus(), 60);
      }
    } else {
      resolved.onClose?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  const [input, setInput] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [unread, setUnread] = useState(false);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const messagesRef = useRef<HTMLDivElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const scrollToBottom = () => {
    const el = messagesRef.current;
    if (!el) return;
    if (typeof requestAnimationFrame === "function") {
      requestAnimationFrame(() => {
        el.scrollTop = el.scrollHeight;
      });
    } else {
      el.scrollTop = el.scrollHeight;
    }
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages, isSending]);

  const emitMessage = (message: ChatMessage) => {
    resolved.onMessage?.(message);
  };

  const sendMessage = async (rawText: string, serviceCode?: string) => {
    const question = rawText.trim();
    if (!question || isSending) return;

    setInput("");
    const userMessage: ChatMessage = {
      id: createId("msg"),
      role: "user",
      content: question,
      createdAt: Date.now(),
    };
    setMessages((prev) => [...prev, userMessage]);
    emitMessage(userMessage);
    setIsSending(true);

    const controller = new AbortController();
    abortRef.current = controller;
    // Minimal 65000 ms (65 detik): backend punya timeout LLM 60 detik.
    const timeoutMs = Math.max(
      MIN_REQUEST_TIMEOUT_MS,
      resolved.requestTimeoutMs,
    );

    try {
      const response = await client.send(question, {
        sessionId,
        userId: resolved.userId,
        ...(serviceCode ? { serviceCode } : {}),
        timeoutMs,
        signal: controller.signal,
      });

      const assistantMessage: ChatMessage = {
        id: createId("msg"),
        role: "assistant",
        content: response.answer ?? "",
        createdAt: Date.now(),
        citations: response.citations ?? [],
        options: normalizeServiceOptions(response.options),
        suggestedQuestions: response.suggested_questions ?? [],
        confidenceFlag: response.confidence_flag,
      };
      setMessages((prev) => [...prev, assistantMessage]);
      emitMessage(assistantMessage);
      if (!isOpenRef.current) setUnread(true);
    } catch (error) {
      if (controller.signal.aborted) return;
      const err = error instanceof Error ? error : new Error(String(error));
      const errorMessage: ChatMessage = {
        id: createId("msg"),
        role: "assistant",
        content: err.message,
        createdAt: Date.now(),
        error: true,
      };
      setMessages((prev) => [...prev, errorMessage]);
      resolved.onError?.(err);
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
        setIsSending(false);
      }
    }
  };

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void sendMessage(input);
  };

  const handlePickQuestion = (question: string) => {
    if (isSending) return;
    inputRef.current?.focus();
    void sendMessage(question);
  };

  const handlePickService = (service: CoreEmasService) => {
    if (isSending) return;
    inputRef.current?.focus();
    const question = service.active
      ? `Apa fungsi utama dan daftar modul di service ${service.name} Core Emas?`
      : `Jelaskan service ${service.name} di Core Emas`;
    void sendMessage(question, service.code);
  };

  const handlePickOption = (option: string) => {
    if (isSending) return;
    inputRef.current?.focus();
    void sendMessage(
      `Jelaskan service ${option} di Core Emas`,
      option.toLowerCase().replace(/\s+/g, "-"),
    );
  };

  const handleModuleChange = (value: string) => {
    const next = value === "all" ? null : value;
    setModuleFilter(next);
    onModuleFilterChange?.(next);
  };

  const resetConversation = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setIsSending(false);
    setInput("");
    setMessages(buildWelcomeMessages(resolved));
    if (!resolved.sessionId) {
      if (resolved.persistSession && typeof window !== "undefined") {
        try {
          window.localStorage.removeItem(sessionStorageKey(resolved));
        } catch {
          /* ignore */
        }
      }
      setSessionId(resolveSession(resolved));
    }
    if (typeof window !== "undefined") {
      window.setTimeout(() => inputRef.current?.focus(), 30);
    }
  };

  const showGuidedDiscovery = messages.length === 1 && !isSending;
  const moduleValue = resolved.moduleFilter ?? "all";
  const launcherLabel = isOpen ? "Tutup chat" : resolved.launcherLabel;

  return (
    <div
      className={cn("ce-shadcn-widget ce-shadcn-root", className)}
      data-position={resolved.position}
      data-theme={resolved.theme}
      style={
        {
          zIndex: resolved.zIndex,
          "--primary": resolved.primaryColor,
          "--ring": resolved.primaryColor,
          "--ce-w": `${resolved.width}px`,
          "--ce-h": `${resolved.height}px`,
          ...style,
        } as React.CSSProperties
      }
    >
      {isOpen && (
        <section
          className="ce-shadcn-panel flex flex-col overflow-hidden rounded-2xl border border-border bg-background text-foreground shadow-2xl"
          role="dialog"
          aria-modal="false"
          aria-label={resolved.title}
        >
          <header className="ce-shadcn-header flex flex-none items-center justify-between gap-3 px-4 py-3.5">
            <div className="flex min-w-0 items-center gap-2.5">
              <div className="grid h-9 w-9 flex-none place-items-center rounded-xl bg-white/20 text-[13px] font-bold tracking-wide">
                CE
              </div>
              <div className="min-w-0">
                <div className="truncate text-sm font-bold leading-tight">
                  {resolved.title}
                </div>
                {resolved.subtitle && (
                  <div className="truncate text-xs text-white/85">
                    {resolved.subtitle}
                  </div>
                )}
              </div>
            </div>
            <div className="flex flex-none items-center gap-1">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={resetConversation}
                title="Reset percakapan"
                aria-label="Reset percakapan"
                className="h-8 w-8 rounded-lg text-white hover:bg-white/20 hover:text-white"
              >
                <RotateCcw />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={() => setOpen(false)}
                title="Tutup"
                aria-label="Tutup chat"
                className="h-8 w-8 rounded-lg text-white hover:bg-white/20 hover:text-white"
              >
                <X />
              </Button>
            </div>
          </header>

          <div className="flex flex-none items-center justify-between gap-2 border-b border-border bg-muted/40 px-4 py-2">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              Modul
            </span>
            <Select value={moduleValue} onValueChange={handleModuleChange}>
              <SelectTrigger
                aria-label="Filter modul"
                className="h-7 w-[160px] rounded-lg bg-background px-2.5 py-1 text-xs shadow-none"
              >
                <SelectValue placeholder="Semua modul" />
              </SelectTrigger>
              <SelectContent>
                {MODULE_OPTIONS.map((option) => (
                  <SelectItem
                    key={option.value}
                    value={option.value}
                    className="text-xs"
                  >
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div
            ref={messagesRef}
            className="ce-shadcn-messages flex flex-1 flex-col gap-2.5 overflow-y-auto bg-background px-4 py-4"
            role="log"
            aria-live="polite"
            aria-relevant="additions"
          >
            {messages.map((message) => (
              <MessageItem
                key={message.id}
                message={message}
                showCitations={resolved.showCitations}
                onPickOption={handlePickOption}
                onPickQuestion={handlePickQuestion}
                disabled={isSending}
              />
            ))}
            {isSending && <TypingIndicator />}
            {showGuidedDiscovery && (
              <GuidedDiscovery
                onPickService={handlePickService}
                disabled={isSending}
              />
            )}
          </div>

          <form
            className="flex flex-none items-center gap-2 border-t border-border bg-card px-3 py-3"
            onSubmit={handleSubmit}
            autoComplete="off"
          >
            <Input
              ref={inputRef}
              name="question"
              value={input}
              onChange={(event) => setInput(event.target.value)}
              placeholder={resolved.placeholder}
              aria-label="Pertanyaan"
              enterKeyHint="send"
              aria-busy={isSending}
              className="h-10 rounded-xl border-border bg-background text-sm focus-visible:ring-2"
            />
            <Button
              type="submit"
              size="icon"
              disabled={isSending || !input.trim()}
              aria-label="Kirim pertanyaan"
              title="Kirim"
              className="h-10 w-10 flex-none rounded-xl"
            >
              {isSending ? <Loader2 className="animate-spin" /> : <Send />}
            </Button>
          </form>
          <div className="flex-none bg-card pb-2 text-center text-[10.5px] text-muted-foreground">
            Powered by Core Emas RAG
          </div>
        </section>
      )}

      <button
        type="button"
        className={cn(
          "relative grid h-14 w-14 cursor-pointer place-items-center rounded-full transition-all duration-150 hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
          isOpen
            ? "border border-border bg-card text-foreground shadow-lg"
            : "bg-primary text-primary-foreground shadow-lg",
        )}
        aria-label={launcherLabel}
        title={launcherLabel}
        aria-expanded={isOpen}
        onClick={() => setOpen(!isOpen)}
      >
        {isOpen ? (
          <ChevronDown className="h-6 w-6" />
        ) : (
          <MessageCircle className="h-6 w-6" />
        )}
        {unread && !isOpen && (
          <span className="absolute -right-0.5 -top-0.5 h-3 w-3 rounded-full border-2 border-background bg-red-500" />
        )}
      </button>
    </div>
  );
}

export default ShadcnChatWidget;
