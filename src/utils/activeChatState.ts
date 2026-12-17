export interface ActiveChatState {
  inChatPage: boolean;
  partnerId: string | null;
}

const ACTIVE_CHAT_EVENT = 'rt:active-chat-change';

let currentState: ActiveChatState = {
  inChatPage: false,
  partnerId: null,
};

export function getActiveChatState(): ActiveChatState {
  return currentState;
}

export function setActiveChatState(next: ActiveChatState): void {
  if (
    currentState.inChatPage === next.inChatPage &&
    currentState.partnerId === next.partnerId
  ) {
    return;
  }
  currentState = {
    inChatPage: next.inChatPage,
    partnerId: next.partnerId || null,
  };
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent<ActiveChatState>(ACTIVE_CHAT_EVENT, { detail: currentState }));
  }
}

export function subscribeActiveChatState(
  listener: (state: ActiveChatState) => void
): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = (event: Event) => {
    const custom = event as CustomEvent<ActiveChatState>;
    listener(custom.detail || currentState);
  };
  window.addEventListener(ACTIVE_CHAT_EVENT, handler);
  return () => window.removeEventListener(ACTIVE_CHAT_EVENT, handler);
}
