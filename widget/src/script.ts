import {
  WIDGET_VERSION,
  mountWidget,
  parseSuggestedQuestions,
  type WidgetConfig,
  type WidgetController,
} from './index';

type ScriptMountConfig = WidgetConfig & { target?: string | HTMLElement };

function parseBool(value: string | undefined, fallback: boolean): boolean {
  if (value === undefined) return fallback;
  const v = value.trim().toLowerCase();
  if (v === '' || v === 'true' || v === '1' || v === 'yes') return true;
  if (v === 'false' || v === '0' || v === 'no') return false;
  return fallback;
}

function parseNumber(value: string | undefined): number | undefined {
  if (!value) return undefined;
  const n = Number(value);
  return Number.isFinite(n) ? n : undefined;
}

function readScriptConfig(script: HTMLScriptElement | null): WidgetConfig {
  if (!script) return {};
  const d = script.dataset;
  const config: WidgetConfig = {};
  const apiBaseUrl = d.apiBase ?? d.baseUrl;
  if (apiBaseUrl) config.apiBaseUrl = apiBaseUrl;
  if (d.endpoint) config.endpoint = d.endpoint;
  if (d.healthEndpoint) config.healthEndpoint = d.healthEndpoint;
  if (d.serviceCode) config.serviceCode = d.serviceCode;
  const moduleFilter = d.moduleFilter ?? d.module;
  if (moduleFilter !== undefined) {
    config.moduleFilter =
      moduleFilter.trim() === '' || moduleFilter.toLowerCase() === 'all'
        ? null
        : moduleFilter.trim();
  }
  if (d.userId) config.userId = d.userId;
  if (d.sessionId) config.sessionId = d.sessionId;
  if (d.persistSession !== undefined) config.persistSession = parseBool(d.persistSession, true);
  if (d.title) config.title = d.title;
  if (d.subtitle) config.subtitle = d.subtitle;
  if (d.welcomeMessage) config.welcomeMessage = d.welcomeMessage;
  const suggestedQuestions = d.suggestedQuestions ?? d.suggestions;
  if (suggestedQuestions !== undefined) {
    config.suggestedQuestions = parseSuggestedQuestions(suggestedQuestions);
  }
  if (d.showSuggestions !== undefined) {
    config.showSuggestions = parseBool(d.showSuggestions, true);
  }
  if (d.placeholder) config.placeholder = d.placeholder;
  if (d.position === 'bottom-right' || d.position === 'bottom-left') {
    config.position = d.position;
  }
  const primaryColor = d.primaryColor ?? d.color;
  if (primaryColor) config.primaryColor = primaryColor;
  if (d.theme === 'light' || d.theme === 'dark' || d.theme === 'auto') {
    config.theme = d.theme;
  }
  const zIndex = parseNumber(d.zIndex);
  if (zIndex !== undefined) config.zIndex = zIndex;
  const width = parseNumber(d.width);
  if (width !== undefined) config.width = width;
  const height = parseNumber(d.height);
  if (height !== undefined) config.height = height;
  if (d.showCitations !== undefined) config.showCitations = parseBool(d.showCitations, true);
  const timeout = parseNumber(d.requestTimeoutMs);
  if (timeout !== undefined) config.requestTimeoutMs = timeout;
  if (d.open !== undefined) config.openByDefault = parseBool(d.open, false);
  return config;
}

const initialScript =
  typeof document !== 'undefined' ? (document.currentScript as HTMLScriptElement | null) : null;

let controller: WidgetController | null = null;

function mergeConfig(config?: ScriptMountConfig): ScriptMountConfig {
  const globalConfig: ScriptMountConfig =
    typeof window !== 'undefined' ? window.CoreEmasWidgetConfig ?? {} : {};
  const scriptConfig = readScriptConfig(initialScript);
  // Prioritas: argumen mount() > window.CoreEmasWidgetConfig > atribut data-* di <script>.
  return { ...scriptConfig, ...globalConfig, ...(config ?? {}) };
}

/** Mount (atau re-mount) widget. */
export function mount(config?: ScriptMountConfig): WidgetController {
  if (typeof document === 'undefined') {
    throw new Error('CoreEmasWidget.mount hanya bisa dipanggil di browser.');
  }
  const merged = mergeConfig(config);
  const previousTarget = controller?.element.parentElement ?? merged.target;
  controller?.destroy();
  controller = mountWidget({ ...merged, target: previousTarget });
  return controller;
}

export function open(): void {
  controller?.open();
}

export function close(): void {
  controller?.close();
}

export function toggle(): void {
  controller?.toggle();
}

export function reset(): void {
  controller?.reset();
}

export function identify(userId: string): void {
  controller?.identify(userId);
}

export function destroy(): void {
  controller?.destroy();
  controller = null;
}

export function getInstance(): WidgetController | null {
  return controller;
}

export const version = WIDGET_VERSION;

const publicApi = {
  version,
  mount,
  open,
  close,
  toggle,
  reset,
  identify,
  destroy,
  getInstance,
};

if (typeof window !== 'undefined') {
  window.CoreEmasWidget = publicApi;

  const autoInit = (): void => {
    if (window.CoreEmasWidgetConfig?.autoMount === false) return;
    const cfg = mergeConfig();
    mount();
    if (cfg.openByDefault) controller?.open();
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', autoInit, { once: true });
  } else {
    autoInit();
  }
}

declare global {
  interface Window {
    CoreEmasWidgetConfig?: ScriptMountConfig;
    CoreEmasWidget?: typeof publicApi;
  }
}
