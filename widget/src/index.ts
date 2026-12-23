import { CoreEmasChatElement, WIDGET_VERSION, defineWidget } from './element';
import { WIDGET_TAG, type WidgetConfig } from './types';

export * from './types';
export { CoreEmasApiError, CoreEmasChatClient } from './client';
export type { SendOptions } from './client';
export { CoreEmasChatElement, WIDGET_VERSION, defineWidget };

export interface MountOptions extends WidgetConfig {
  /** Elemen atau selector CSS tempat widget di-mount. Default: document.body. */
  target?: string | HTMLElement;
  /** Alias dari openByDefault: langsung buka panel setelah mount. */
  open?: boolean;
}

export interface WidgetController {
  readonly element: CoreEmasChatElement;
  open(): void;
  close(): void;
  toggle(): void;
  reset(): void;
  identify(userId: string): void;
  setConfig(partial: WidgetConfig): void;
  sendMessage(text: string, serviceCode?: string): Promise<void>;
  destroy(): void;
}

function resolveTarget(target: MountOptions['target']): HTMLElement {
  if (typeof target === 'string') {
    const found = document.querySelector<HTMLElement>(target);
    if (!found) {
      throw new Error(`mountWidget: target '${target}' tidak ditemukan di DOM.`);
    }
    return found;
  }
  if (target instanceof HTMLElement) return target;
  return document.body ?? document.documentElement;
}

/**
 * Mount widget chat Core Emas ke halaman.
 *
 * @example
 * mountWidget({
 *   apiBaseUrl: 'http://127.0.0.1:8100',
 *   moduleFilter: 'handover',
 *   position: 'bottom-right',
 * });
 */
export function mountWidget(options: MountOptions = {}): WidgetController {
  if (typeof document === 'undefined') {
    throw new Error('mountWidget hanya bisa dipanggil di browser (client-side).');
  }

  defineWidget();

  const { target, open, ...config } = options;
  const element = document.createElement(WIDGET_TAG) as CoreEmasChatElement;

  const hasOpenByDefault = config.openByDefault !== undefined;
  const initialConfig: WidgetConfig = {
    ...config,
    ...(open !== undefined
      ? { openByDefault: open }
      : hasOpenByDefault
        ? { openByDefault: config.openByDefault }
        : {}),
  };

  element.setConfig(initialConfig);
  resolveTarget(target).appendChild(element);

  return {
    element,
    open: () => element.open(),
    close: () => element.close(),
    toggle: () => element.toggle(),
    reset: () => element.reset(),
    identify: (userId: string) => element.identify(userId),
    setConfig: (partial: WidgetConfig) => element.setConfig(partial),
    sendMessage: (text: string, serviceCode?: string) =>
      element.sendMessage(text, serviceCode),
    destroy: () => element.destroy(),
  };
}
