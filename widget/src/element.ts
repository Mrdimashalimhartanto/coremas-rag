import { CoreEmasChatClient } from "./client";
import styles from "./styles.css?inline";
import {
  WIDGET_TAG,
  createId,
  isConversationalFlag,
  normalizeServiceOptions,
  normalizeSuggestedQuestions,
  parseSuggestedQuestions,
  resolveWidgetConfig,
  type ChatMessage,
  type Citation,
  type ResolvedWidgetConfig,
  type WidgetConfig,
} from "./types";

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

export const WIDGET_VERSION =
  typeof __WIDGET_VERSION__ !== "undefined" ? __WIDGET_VERSION__ : "0.0.0";

const BaseElement: typeof HTMLElement =
  typeof HTMLElement !== "undefined"
    ? HTMLElement
    : (class {} as unknown as typeof HTMLElement);

const OBSERVED_ATTRIBUTES = [
  "api-base-url",
  "endpoint",
  "health-endpoint",
  "service-code",
  "module-filter",
  "user-id",
  "session-id",
  "persist-session",
  "title",
  "subtitle",
  "welcome-message",
  "suggested-questions",
  "show-suggestions",
  "placeholder",
  "launcher-label",
  "position",
  "primary-color",
  "theme",
  "z-index",
  "width",
  "height",
  "open-by-default",
  "show-citations",
  "request-timeout-ms",
] as const;

type ObservedAttribute = (typeof OBSERVED_ATTRIBUTES)[number];

interface TemplateRefs {
  root: HTMLElement;
  panel: HTMLElement;
  title: HTMLElement;
  subtitle: HTMLElement;
  messages: HTMLElement;
  form: HTMLFormElement;
  input: HTMLInputElement;
  send: HTMLButtonElement;
  close: HTMLButtonElement;
  launcher: HTMLButtonElement;
  unread: HTMLElement;
}

function parseBooleanAttr(
  value: string | null,
  defaultValue: boolean,
): boolean {
  if (value === null) return defaultValue;
  const normalized = value.trim().toLowerCase();
  if (
    normalized === "" ||
    normalized === "true" ||
    normalized === "1" ||
    normalized === "yes"
  ) {
    return true;
  }
  if (normalized === "false" || normalized === "0" || normalized === "no") {
    return false;
  }
  return defaultValue;
}

function parseNumberAttr(value: string | null): number | undefined {
  if (value === null || value.trim() === "") return undefined;
  const n = Number(value);
  return Number.isFinite(n) ? n : undefined;
}

const TEMPLATE = `
<style>${styles}</style>
<div class="ce-root" data-open="false">
  <section class="ce-panel" part="panel" role="dialog" aria-modal="false" aria-label="Core Emas Assistant" hidden>
    <header class="ce-header" part="header">
      <div class="ce-brand">
        <div class="ce-avatar" aria-hidden="true">CE</div>
        <div class="ce-heading">
          <div class="ce-title"></div>
          <div class="ce-subtitle"></div>
        </div>
      </div>
      <button type="button" class="ce-icon-btn ce-close" aria-label="Tutup chat" title="Tutup">
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true">
          <path d="M6 6l12 12M18 6L6 18" />
        </svg>
      </button>
    </header>
    <div class="ce-messages" part="messages" role="log" aria-live="polite" aria-relevant="additions"></div>
    <form class="ce-form" part="form" autocomplete="off">
      <input class="ce-input" type="text" name="question" enterkeyhint="send" aria-label="Pertanyaan" />
      <button type="submit" class="ce-send" aria-label="Kirim pertanyaan" title="Kirim">
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M22 2L11 13" />
          <path d="M22 2l-7 20-4-9-9-4 20-7z" />
        </svg>
      </button>
    </form>
    <div class="ce-footer">Powered by Core Emas RAG</div>
  </section>
  <button type="button" class="ce-launcher" aria-label="Buka chat" aria-expanded="false">
    <svg class="ce-icon-chat" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" />
    </svg>
    <svg class="ce-icon-close" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true">
      <path d="M6 9l6 6 6-6" />
    </svg>
    <span class="ce-unread" hidden></span>
  </button>
</div>
`;

export class CoreEmasChatElement extends BaseElement {
  static get observedAttributes(): readonly ObservedAttribute[] {
    return OBSERVED_ATTRIBUTES;
  }

  private readonly shadow: ShadowRoot;
  private readonly refs: TemplateRefs;

  private _config: ResolvedWidgetConfig = resolveWidgetConfig();
  private client: CoreEmasChatClient = new CoreEmasChatClient(this._config);
  private pendingConfig: WidgetConfig | undefined;

  private messages: ChatMessage[] = [];
  private sessionId = "";
  private isOpen = false;
  private isSending = false;
  private unread = false;
  private initialized = false;

  constructor() {
    super();
    this.shadow = this.attachShadow({ mode: "open" });
    const host = document.createElement("div");
    host.innerHTML = TEMPLATE;
    while (host.firstChild) {
      this.shadow.appendChild(host.firstChild);
    }
    this.refs = {
      root: this.query(".ce-root"),
      panel: this.query(".ce-panel"),
      title: this.query(".ce-title"),
      subtitle: this.query(".ce-subtitle"),
      messages: this.query(".ce-messages"),
      form: this.query(".ce-form"),
      input: this.query(".ce-input"),
      send: this.query(".ce-send"),
      close: this.query(".ce-close"),
      launcher: this.query(".ce-launcher"),
      unread: this.query(".ce-unread"),
    };

    this.refs.launcher.addEventListener("click", () => this.toggle());
    this.refs.close.addEventListener("click", () => this.close());
    this.refs.form.addEventListener("submit", (event) => {
      event.preventDefault();
      void this.submitCurrentInput();
    });
    this.refs.input.addEventListener("input", () => this.updateComposerState());
    this.shadow.addEventListener("keydown", (event) => {
      if ((event as KeyboardEvent).key === "Escape" && this.isOpen) {
        this.close();
      }
    });
  }

  // ---------------------------------------------------------------------------
  // Public API
  // ---------------------------------------------------------------------------

  get config(): ResolvedWidgetConfig {
    return this._config;
  }

  set config(value: WidgetConfig) {
    this.setConfig(value);
  }

  get session(): string {
    return this.sessionId;
  }

  get chatMessages(): readonly ChatMessage[] {
    return this.messages;
  }

  setConfig(partial: WidgetConfig): void {
    if (!this.initialized) {
      this.pendingConfig = { ...(this.pendingConfig ?? {}), ...partial };
      this._config = resolveWidgetConfig(partial, this._config);
      this.client.updateConfig(this._config);
      return;
    }

    const prev = this._config;
    this._config = resolveWidgetConfig(partial, this._config);
    this.client.updateConfig(this._config);

    const sessionAffecting =
      partial.sessionId !== undefined ||
      partial.serviceCode !== undefined ||
      partial.moduleFilter !== undefined ||
      partial.persistSession !== undefined;
    if (sessionAffecting) {
      this.sessionId = this.resolveSessionId();
    }

    this.applyConfig();

    if (partial.suggestedQuestions !== undefined) {
      // Pertanyaan cepat bisa dikosongkan untuk menyembunyikan daftar.
      this.renderMessages();
    } else if (
      partial.showSuggestions !== undefined ||
      partial.moduleFilter !== undefined
    ) {
      // Default pertanyaan cepat mengikuti moduleFilter.
      this.renderMessages();
    }

    if (
      partial.welcomeMessage !== undefined &&
      (this.messages.length === 0 ||
        (this.messages.length === 1 && this.messages[0]!.role === "assistant"))
    ) {
      this.messages = [];
      this.ensureWelcome();
      this.renderMessages();
    }

    if (partial.title !== undefined && prev.title !== this._config.title) {
      this.refs.panel.setAttribute("aria-label", this._config.title);
    }

    if (partial.openByDefault === true && !this.isOpen) this.open();
    if (partial.openByDefault === false && this.isOpen) this.close();
  }

  open(): void {
    if (!this.initialized) {
      this.pendingConfig = {
        ...(this.pendingConfig ?? {}),
        openByDefault: true,
      };
      return;
    }
    if (this.isOpen) return;
    this.isOpen = true;
    this.unread = false;
    this.refs.panel.hidden = false;
    this.refs.root.dataset.open = "true";
    this.refs.launcher.setAttribute("aria-expanded", "true");
    this.updateUnread();
    this.scrollToBottom();
    this._config.onOpen?.();
    this.dispatchEvent(
      new CustomEvent("core-emas:open", { bubbles: true, composed: true }),
    );
    if (typeof window !== "undefined") {
      window.setTimeout(() => this.refs.input.focus(), 60);
    }
  }

  close(): void {
    if (!this.initialized || !this.isOpen) return;
    this.isOpen = false;
    this.refs.panel.hidden = true;
    this.refs.root.dataset.open = "false";
    this.refs.launcher.setAttribute("aria-expanded", "false");
    this._config.onClose?.();
    this.dispatchEvent(
      new CustomEvent("core-emas:close", { bubbles: true, composed: true }),
    );
  }

  toggle(): void {
    if (this.isOpen) this.close();
    else this.open();
  }

  identify(userId: string): void {
    this.setConfig({ userId });
  }

  reset(): void {
    this.messages = [];
    if (!this._config.sessionId) {
      this.clearStoredSession();
      this.sessionId = this.resolveSessionId();
    }
    this.ensureWelcome();
    this.renderMessages();
    this.dispatchEvent(
      new CustomEvent("core-emas:reset", { bubbles: true, composed: true }),
    );
  }

  async sendMessage(text: string, serviceCode?: string): Promise<void> {
    await this.sendQuestion(text, serviceCode);
  }

  destroy(): void {
    this.remove();
  }

  // ---------------------------------------------------------------------------
  // Lifecycle
  // ---------------------------------------------------------------------------

  connectedCallback(): void {
    if (this.initialized) return;

    const attributeConfig = this.readAttributes();
    let config = resolveWidgetConfig(attributeConfig);
    if (this.pendingConfig) {
      config = resolveWidgetConfig(this.pendingConfig, config);
    }
    this._config = config;
    this.client = new CoreEmasChatClient(this._config);
    this.sessionId = this.resolveSessionId();
    this.initialized = true;

    this.applyConfig();
    this.ensureWelcome();
    this.renderMessages();
    this.updateComposerState();
    this.updateUnread();

    if (this._config.openByDefault) this.open();
  }

  disconnectedCallback(): void {
    // Biarkan status terbuka; elemen bisa dipindah DOM. Semua listener ada di shadow root sendiri.
  }

  attributeChangedCallback(
    name: ObservedAttribute,
    oldValue: string | null,
    newValue: string | null,
  ): void {
    if (oldValue === newValue || !this.initialized) return;
    const patch = this.parseAttribute(name, newValue);
    if (patch) this.setConfig(patch);
  }

  // ---------------------------------------------------------------------------
  // Config helpers
  // ---------------------------------------------------------------------------

  private parseAttribute(
    name: ObservedAttribute,
    value: string | null,
  ): WidgetConfig | undefined {
    switch (name) {
      case "api-base-url":
        return { apiBaseUrl: value ?? "" };
      case "endpoint":
        return value ? { endpoint: value } : undefined;
      case "health-endpoint":
        return value ? { healthEndpoint: value } : undefined;
      case "service-code":
        return value ? { serviceCode: value } : undefined;
      case "module-filter": {
        const trimmed = (value ?? "").trim();
        return {
          moduleFilter:
            trimmed === "" || trimmed.toLowerCase() === "all" ? null : trimmed,
        };
      }
      case "user-id":
        return value ? { userId: value } : undefined;
      case "session-id":
        return { sessionId: value ? value : undefined };
      case "persist-session":
        return { persistSession: parseBooleanAttr(value, true) };
      case "title":
        return value !== null ? { title: value } : undefined;
      case "subtitle":
        return value !== null ? { subtitle: value } : undefined;
      case "welcome-message":
        return value !== null ? { welcomeMessage: value } : undefined;
      case "suggested-questions":
        return value !== null
          ? { suggestedQuestions: parseSuggestedQuestions(value) }
          : undefined;
      case "show-suggestions":
        return { showSuggestions: parseBooleanAttr(value, true) };
      case "placeholder":
        return value ? { placeholder: value } : undefined;
      case "launcher-label":
        return value ? { launcherLabel: value } : undefined;
      case "position": {
        const pos = (value ?? "").trim();
        if (pos === "bottom-right" || pos === "bottom-left")
          return { position: pos };
        return undefined;
      }
      case "primary-color":
        return value ? { primaryColor: value } : undefined;
      case "theme": {
        const theme = (value ?? "").trim();
        if (theme === "light" || theme === "dark" || theme === "auto")
          return { theme };
        return undefined;
      }
      case "z-index": {
        const n = parseNumberAttr(value);
        return n !== undefined ? { zIndex: n } : undefined;
      }
      case "width": {
        const n = parseNumberAttr(value);
        return n !== undefined ? { width: n } : undefined;
      }
      case "height": {
        const n = parseNumberAttr(value);
        return n !== undefined ? { height: n } : undefined;
      }
      case "open-by-default":
        return { openByDefault: parseBooleanAttr(value, false) };
      case "show-citations":
        return { showCitations: parseBooleanAttr(value, true) };
      case "request-timeout-ms": {
        const n = parseNumberAttr(value);
        return n !== undefined ? { requestTimeoutMs: n } : undefined;
      }
      default:
        return undefined;
    }
  }

  private readAttributes(): WidgetConfig {
    const result: WidgetConfig = {};
    for (const name of OBSERVED_ATTRIBUTES) {
      if (!this.hasAttribute(name)) continue;
      const patch = this.parseAttribute(name, this.getAttribute(name));
      if (patch) Object.assign(result, patch);
    }
    return result;
  }

  private applyConfig(): void {
    const cfg = this._config;
    this.style.setProperty("--ce-primary", cfg.primaryColor);
    this.style.setProperty("--ce-z", String(cfg.zIndex));
    this.style.setProperty("--ce-width", `${cfg.width}px`);
    this.style.setProperty("--ce-height", `${cfg.height}px`);
    this.dataset.position = cfg.position;
    this.dataset.theme = cfg.theme;

    this.refs.title.textContent = cfg.title;
    this.refs.subtitle.textContent = cfg.subtitle;
    this.refs.subtitle.hidden = !cfg.subtitle;
    this.refs.input.placeholder = cfg.placeholder;
    this.refs.launcher.setAttribute("aria-label", cfg.launcherLabel);
    this.refs.launcher.title = cfg.launcherLabel;
    this.refs.panel.setAttribute("aria-label", cfg.title);
  }

  // ---------------------------------------------------------------------------
  // Session
  // ---------------------------------------------------------------------------

  private storageKey(): string {
    return `core-emas:session:${this._config.serviceCode}`;
  }

  private resolveSessionId(): string {
    if (this._config.sessionId) return this._config.sessionId;

    if (this._config.persistSession) {
      try {
        const stored = window.localStorage.getItem(this.storageKey());
        if (stored) return stored;
      } catch {
        /* localStorage bisa diblokir; abaikan */
      }
    }

    const created = createId("web");
    if (this._config.persistSession) {
      try {
        window.localStorage.setItem(this.storageKey(), created);
      } catch {
        /* ignore */
      }
    }
    return created;
  }

  private clearStoredSession(): void {
    if (!this._config.persistSession) return;
    try {
      window.localStorage.removeItem(this.storageKey());
    } catch {
      /* ignore */
    }
  }

  // ---------------------------------------------------------------------------
  // Sending messages
  // ---------------------------------------------------------------------------

  private async submitCurrentInput(): Promise<void> {
    const value = this.refs.input.value;
    if (!value.trim() || this.isSending) return;
    this.refs.input.value = "";
    this.updateComposerState();
    await this.sendQuestion(value);
  }

  private async sendQuestion(
    rawText: string,
    serviceCode?: string,
  ): Promise<void> {
    const question = rawText.trim();
    if (!question || this.isSending) return;

    const userMessage: ChatMessage = {
      id: createId("msg"),
      role: "user",
      content: question,
      createdAt: Date.now(),
    };
    this.messages.push(userMessage);
    this.emitMessage(userMessage);

    this.isSending = true;
    this.updateComposerState();
    this.renderMessages();

    try {
      const response = await this.client.send(question, {
        sessionId: this.sessionId,
        userId: this._config.userId,
        ...(serviceCode ? { serviceCode } : {}),
      });

      const assistantMessage: ChatMessage = {
        id: createId("msg"),
        role: "assistant",
        content: response.answer ?? "",
        createdAt: Date.now(),
        citations: response.citations ?? [],
        options: normalizeServiceOptions(response.options),
        suggestedQuestions:
          normalizeSuggestedQuestions(response.suggested_questions) ?? [],
        confidenceFlag: response.confidence_flag,
      };
      this.messages.push(assistantMessage);
      this.emitMessage(assistantMessage);

      if (!this.isOpen) this.unread = true;
    } catch (error) {
      const err = error instanceof Error ? error : new Error(String(error));
      const errorMessage: ChatMessage = {
        id: createId("msg"),
        role: "assistant",
        content: err.message,
        createdAt: Date.now(),
        error: true,
      };
      this.messages.push(errorMessage);
      this._config.onError?.(err);
      this.dispatchEvent(
        new CustomEvent("core-emas:error", {
          detail: err,
          bubbles: true,
          composed: true,
        }),
      );
    } finally {
      this.isSending = false;
      this.updateComposerState();
      this.updateUnread();
      this.renderMessages();
    }
  }

  private emitMessage(message: ChatMessage): void {
    this._config.onMessage?.(message);
    this.dispatchEvent(
      new CustomEvent("core-emas:message", {
        detail: message,
        bubbles: true,
        composed: true,
      }),
    );
  }

  // ---------------------------------------------------------------------------
  // Rendering
  // ---------------------------------------------------------------------------

  private ensureWelcome(): void {
    if (this.messages.length > 0) return;
    if (!this._config.welcomeMessage) return;
    this.messages.push({
      id: createId("msg"),
      role: "assistant",
      content: this._config.welcomeMessage,
      createdAt: Date.now(),
    });
  }

  private updateComposerState(): void {
    const hasText = this.refs.input.value.trim().length > 0;
    this.refs.send.disabled = this.isSending || !hasText;
    this.refs.input.setAttribute("aria-busy", String(this.isSending));
  }

  private updateUnread(): void {
    this.refs.unread.hidden = !this.unread;
  }

  private renderMessages(): void {
    const container = this.refs.messages;
    container.replaceChildren();

    for (const message of this.messages) {
      container.appendChild(this.createMessageElement(message));
    }
    if (this.isSending) {
      container.appendChild(this.createTypingElement());
    } else if (this.messages.length === 1) {
      const guidedDiscovery = this.createGuidedDiscoveryElement();
      if (guidedDiscovery) container.appendChild(guidedDiscovery);
    }
    this.scrollToBottom();
  }

  /** Blok Guided Discovery (pilihan service) di bawah pesan sambutan. */
  private createGuidedDiscoveryElement(): HTMLElement | null {
    if (this.messages.length !== 1 || this.isSending) return null;

    const wrapper = document.createElement("div");
    wrapper.className = "ce-guided-discovery";
    wrapper.setAttribute("role", "group");
    wrapper.setAttribute("aria-label", "Pilihan awal pencarian");

    const serviceSection = document.createElement("section");
    serviceSection.className = "ce-guided-section";
    serviceSection.setAttribute("aria-label", "Pilih service API Core Emas");

    const serviceLabel = document.createElement("div");
    serviceLabel.className = "ce-guided-label";
    serviceLabel.textContent = "Pilih service API Core Emas:";
    serviceSection.appendChild(serviceLabel);

    const serviceGrid = document.createElement("div");
    serviceGrid.className = "ce-guided-services";

    for (const service of CORE_EMAS_SERVICES) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = service.active
        ? "ce-guided-service ce-guided-service--active"
        : "ce-guided-service";
      button.title = service.name;

      const name = document.createElement("span");
      name.className = "ce-guided-service-name";
      name.textContent = service.name;
      button.appendChild(name);

      if (service.active) {
        const badge = document.createElement("span");
        badge.className = "ce-guided-service-badge";
        badge.textContent = "Aktif";
        button.appendChild(badge);
      } else {
        button.appendChild(this.createArrowElement("ce-guided-arrow"));
      }

      button.addEventListener("click", () => {
        if (this.isSending) return;
        this.refs.input.focus();
        const question = service.active
          ? `Apa fungsi utama dan daftar modul di service ${service.name} Core Emas?`
          : `Jelaskan service ${service.name} di Core Emas`;
        void this.sendQuestion(question, service.code);
      });

      serviceGrid.appendChild(button);
    }

    serviceSection.appendChild(serviceGrid);
    wrapper.appendChild(serviceSection);

    return wrapper;
  }

  private createArrowElement(className: string): SVGElement {
    const icon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    icon.setAttribute("class", className);
    icon.setAttribute("viewBox", "0 0 24 24");
    icon.setAttribute("width", "12");
    icon.setAttribute("height", "12");
    icon.setAttribute("fill", "none");
    icon.setAttribute("stroke", "currentColor");
    icon.setAttribute("stroke-width", "2");
    icon.setAttribute("stroke-linecap", "round");
    icon.setAttribute("stroke-linejoin", "round");
    icon.setAttribute("aria-hidden", "true");
    const shaft = document.createElementNS(
      "http://www.w3.org/2000/svg",
      "path",
    );
    shaft.setAttribute("d", "M5 12h14");
    const head = document.createElementNS("http://www.w3.org/2000/svg", "path");
    head.setAttribute("d", "M13 6l6 6-6 6");
    icon.appendChild(shaft);
    icon.appendChild(head);
    return icon;
  }

  private createMessageElement(message: ChatMessage): HTMLElement {
    const wrapper = document.createElement("div");
    const isUser = message.role === "user";
    wrapper.className = [
      "ce-msg",
      isUser ? "ce-msg--user" : "ce-msg--assistant",
      message.error ? "ce-msg--error" : "",
    ]
      .filter(Boolean)
      .join(" ");

    const bubble = document.createElement("div");
    bubble.className = "ce-bubble";

    if (isUser || message.error) {
      bubble.textContent = message.content;
    } else {
      bubble.appendChild(this.createRichContent(message.content));

      if (
        message.confidenceFlag &&
        !isConversationalFlag(message.confidenceFlag)
      ) {
        const badge = document.createElement("span");
        badge.className = "ce-confidence";
        badge.dataset.flag = message.confidenceFlag;
        badge.textContent = message.confidenceFlag;
        bubble.appendChild(badge);
      }

      if (message.options && message.options.length > 0) {
        bubble.appendChild(this.createServiceOptionsElement(message.options));
      }

      if (
        this._config.showCitations &&
        message.citations &&
        message.citations.length > 0
      ) {
        bubble.appendChild(this.createCitationsElement(message.citations));
      }

      if (message.suggestedQuestions && message.suggestedQuestions.length > 0) {
        bubble.appendChild(
          this.createSuggestedQuestionsElement(message.suggestedQuestions),
        );
      }
    }

    wrapper.appendChild(bubble);
    return wrapper;
  }

  /** Render teks dengan dukungan minimal: `inline code`, **bold**, dan baris baru. */
  private createRichContent(text: string): DocumentFragment {
    const fragment = document.createDocumentFragment();
    const lines = text.split(/\r?\n/);

    for (const line of lines) {
      const p = document.createElement("p");
      if (!line.trim()) {
        p.textContent = "\u00a0";
        fragment.appendChild(p);
        continue;
      }

      const tokenPattern = /(`[^`\n]+`|\*\*[^*\n]+\*\*)/g;
      let lastIndex = 0;
      let match: RegExpExecArray | null;

      while ((match = tokenPattern.exec(line)) !== null) {
        if (match.index > lastIndex) {
          p.appendChild(
            document.createTextNode(line.slice(lastIndex, match.index)),
          );
        }
        const token = match[0];
        const el = document.createElement(
          token.startsWith("`") ? "code" : "strong",
        );
        el.textContent = token.startsWith("`")
          ? token.slice(1, -1)
          : token.slice(2, -2);
        p.appendChild(el);
        lastIndex = match.index + token.length;
      }
      if (lastIndex < line.length) {
        p.appendChild(document.createTextNode(line.slice(lastIndex)));
      }
      fragment.appendChild(p);
    }

    return fragment;
  }

  /** Daftar service yang bisa dipilih saat backend mengembalikan SERVICE_LIST. */
  private createServiceOptionsElement(options: string[]): HTMLElement {
    const wrapper = document.createElement("div");
    wrapper.className = "ce-service-options";
    wrapper.setAttribute("role", "group");
    wrapper.setAttribute("aria-label", "Daftar service Core Emas");

    const label = document.createElement("div");
    label.className = "ce-service-options-label";
    label.textContent = "Pilih service";
    wrapper.appendChild(label);

    const list = document.createElement("div");
    list.className = "ce-service-options-list";

    for (const option of options) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "ce-service-option";
      button.title = option;
      button.disabled = this.isSending;

      const text = document.createElement("span");
      text.className = "ce-service-option-text";
      text.textContent = option;
      button.appendChild(text);
      button.appendChild(this.createArrowElement("ce-service-option-icon"));

      button.addEventListener("click", () => {
        if (this.isSending) return;
        this.refs.input.focus();
        const serviceCode = option.toLowerCase().replace(/\s+/g, "-");
        void this.sendQuestion(
          `Jelaskan service ${option} di Core Emas`,
          serviceCode,
        );
      });

      list.appendChild(button);
    }

    wrapper.appendChild(list);
    return wrapper;
  }

  /** Daftar saran pertanyaan lanjutan dari backend. */
  private createSuggestedQuestionsElement(questions: string[]): HTMLElement {
    const wrapper = document.createElement("div");
    wrapper.className = "ce-suggested-questions";
    wrapper.setAttribute("role", "group");
    wrapper.setAttribute("aria-label", "Saran pertanyaan lanjutan");

    const label = document.createElement("div");
    label.className = "ce-suggested-questions-label";
    label.textContent = "Pertanyaan selanjutnya:";
    wrapper.appendChild(label);

    const list = document.createElement("div");
    list.className = "ce-suggested-questions-list";

    for (const question of questions) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "ce-suggested-question";
      button.title = question;
      button.disabled = this.isSending;

      const text = document.createElement("span");
      text.className = "ce-suggested-question-text";
      text.textContent = question;
      button.appendChild(text);
      button.appendChild(this.createArrowElement("ce-suggested-question-icon"));

      button.addEventListener("click", () => {
        if (this.isSending) return;
        this.refs.input.focus();
        void this.sendQuestion(question);
      });

      list.appendChild(button);
    }

    wrapper.appendChild(list);
    return wrapper;
  }

  private createCitationsElement(citations: Citation[]): HTMLElement {
    const details = document.createElement("details");
    details.className = "ce-citations";

    const summary = document.createElement("summary");
    summary.textContent = `Sumber (${citations.length})`;
    details.appendChild(summary);

    const list = document.createElement("ul");
    for (const citation of citations) {
      const item = document.createElement("li");
      const score =
        typeof citation.score === "number" ? citation.score.toFixed(2) : "-";
      item.textContent = `${citation.doc_type} — ${citation.section_key} (skor ${score})`;
      list.appendChild(item);
    }
    details.appendChild(list);
    return details;
  }

  private createTypingElement(): HTMLElement {
    const wrapper = document.createElement("div");
    wrapper.className = "ce-msg ce-msg--assistant";
    const bubble = document.createElement("div");
    bubble.className = "ce-typing";
    bubble.setAttribute("aria-label", "Mengetik");
    for (let i = 0; i < 3; i += 1)
      bubble.appendChild(document.createElement("span"));
    wrapper.appendChild(bubble);
    return wrapper;
  }

  private scrollToBottom(): void {
    const container = this.refs.messages;
    // requestAnimationFrame agar tinggi konten terbaru sudah terhitung.
    if (typeof requestAnimationFrame === "function") {
      requestAnimationFrame(() => {
        container.scrollTop = container.scrollHeight;
      });
    } else {
      container.scrollTop = container.scrollHeight;
    }
  }

  private query<T extends Element>(selector: string): T {
    const el = this.shadow.querySelector<T>(selector);
    if (!el)
      throw new Error(
        `Widget internal error: elemen ${selector} tidak ditemukan.`,
      );
    return el;
  }
}

export function defineWidget(tagName: string = WIDGET_TAG): void {
  if (typeof window === "undefined" || typeof customElements === "undefined")
    return;
  if (!customElements.get(tagName)) {
    customElements.define(tagName, CoreEmasChatElement);
  }
}

declare global {
  interface HTMLElementTagNameMap {
    [WIDGET_TAG]: CoreEmasChatElement;
  }

  interface HTMLElementEventMap {
    "core-emas:open": CustomEvent<void>;
    "core-emas:close": CustomEvent<void>;
    "core-emas:reset": CustomEvent<void>;
    "core-emas:message": CustomEvent<ChatMessage>;
    "core-emas:error": CustomEvent<Error>;
  }
}
