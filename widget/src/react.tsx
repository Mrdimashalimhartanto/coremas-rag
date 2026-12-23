import { createElement, useEffect, useRef } from 'react';
import type { CSSProperties } from 'react';
import { defineWidget, type CoreEmasChatElement } from './index';
import { WIDGET_TAG, type WidgetConfig } from './types';

export interface CoreEmasChatProps extends WidgetConfig {
  /** Kontrol panel dari React: true = buka, false = tutup. */
  open?: boolean;
  className?: string;
  style?: CSSProperties;
}

/**
 * Komponen React untuk widget chat Core Emas.
 *
 * @example
 * import { CoreEmasChat } from '@core-emas/rag-widget/react';
 *
 * <CoreEmasChat
 *   apiBaseUrl="http://127.0.0.1:8100"
 *   moduleFilter="handover"
 *   open={isOpen}
 * />
 */
export function CoreEmasChat({ open, className, style, ...config }: CoreEmasChatProps) {
  const ref = useRef<CoreEmasChatElement | null>(null);

  useEffect(() => {
    defineWidget();
  }, []);

  // Sinkronkan config setiap render (aman untuk callback inline).
  useEffect(() => {
    ref.current?.setConfig(config);
  });

  useEffect(() => {
    const element = ref.current;
    if (!element || open === undefined) return;
    if (open) element.open();
    else element.close();
  }, [open]);

  useEffect(
    () => () => {
      ref.current?.remove();
      ref.current = null;
    },
    [],
  );

  return createElement(WIDGET_TAG, {
    ref: (node: HTMLElement | null) => {
      ref.current = node as CoreEmasChatElement | null;
    },
    className,
    style,
  });
}
