import './shadcn.css';

export * from './types';
export { CoreEmasApiError, CoreEmasChatClient } from './client';
export type { SendOptions } from './client';
export {
  ShadcnChatWidget,
  ShadcnChatWidget as CoreEmasChat,
  type ShadcnChatWidgetProps,
} from './chat-widget';
