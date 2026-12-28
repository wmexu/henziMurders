import { create } from 'zustand';

export interface ChatMessage {
  id: string;
  sender: string;
  text: string;
  color: string;
  ts: number;
  system?: boolean;
}

type ChatBroadcastFn = (sender: string, text: string, color: string) => void;
let activeBroadcastFn: ChatBroadcastFn | null = null;

/** Registered by active multiplayer room (HENZIA or Murder Mystery) so chat messages sync in 0ms over WebSocket! */
export function registerChatBroadcaster(fn: ChatBroadcastFn | null) {
  activeBroadcastFn = fn;
}

/** Shared bridge so releasing pointer lock to type in Roblox chat NEVER pops up the Escape menu! */
export const chatFocusBridge = {
  skipNextUnlockMenu: false,
  suppressUnlockUntil: 0,
  chatInputActive: false,
};

interface ChatState {
  activeRoomKey: string;
  roomHistories: Record<string, ChatMessage[]>;
  messages: ChatMessage[];
  open: boolean;
  unread: number;
  setOpen: (open: boolean) => void;
  toggleOpen: () => void;
  setActiveRoom: (roomKey: string, serverLabel?: string) => void;
  addMessage: (sender: string, text: string, color?: string, system?: boolean) => void;
  sendMessage: (sender: string, text: string, color?: string) => void;
  clearMessages: () => void;
}

let msgSeq = 0;

function makeWelcomeMsg(serverLabel?: string): ChatMessage {
  return {
    id: `sys_${++msgSeq}_${Date.now()}`,
    sender: 'System',
    text: serverLabel ? `Connected to ${serverLabel}. Press / to chat.` : 'Press / to chat with players in this server.',
    color: '#9ca3af',
    ts: Date.now(),
    system: true,
  };
}

export const useChatStore = create<ChatState>((set, get) => ({
  activeRoomKey: 'default',
  roomHistories: {},
  messages: [makeWelcomeMsg()],
  open: true,
  unread: 0,

  setOpen: (open) => set((s) => ({ open, unread: open ? 0 : s.unread })),
  toggleOpen: () => set((s) => ({ open: !s.open, unread: !s.open ? 0 : s.unread })),

  /** Strictly isolates chat history per server code (`mm:<CODE>` / `hz:<CODE>`) so every server has its own chat! */
  setActiveRoom: (roomKey, serverLabel) => {
    const cleanKey = roomKey.trim() || 'default';
    set((s) => {
      if (s.activeRoomKey === cleanKey && s.messages.length > 0) return s;
      const savedHistories = {
        ...s.roomHistories,
        [s.activeRoomKey]: s.messages,
      };
      const nextMsgs = savedHistories[cleanKey] ?? [makeWelcomeMsg(serverLabel)];
      savedHistories[cleanKey] = nextMsgs;
      return {
        activeRoomKey: cleanKey,
        roomHistories: savedHistories,
        messages: nextMsgs,
        unread: 0,
      };
    });
  },

  addMessage: (sender, text, color = '#ffffff', system = false) => {
    const clean = text.trim().slice(0, 180);
    if (!clean) return;
    msgSeq += 1;
    const msg: ChatMessage = {
      id: `m_${msgSeq}_${Date.now()}`,
      sender: sender.slice(0, 20) || 'Player',
      text: clean,
      color,
      ts: Date.now(),
      system,
    };
    set((s) => {
      const next = s.messages.length >= 100 ? [...s.messages.slice(-99), msg] : [...s.messages, msg];
      return {
        messages: next,
        roomHistories: {
          ...s.roomHistories,
          [s.activeRoomKey]: next,
        },
        unread: s.open ? 0 : Math.min(99, s.unread + 1),
      };
    });
  },

  sendMessage: (sender, text, color = '#ffffff') => {
    const clean = text.trim().slice(0, 180);
    if (!clean) return;
    get().addMessage(sender, clean, color, false);
    if (activeBroadcastFn) {
      activeBroadcastFn(sender, clean, color);
    }
  },

  clearMessages: () => {
    const welcome = [makeWelcomeMsg()];
    set((s) => ({
      messages: welcome,
      roomHistories: {
        ...s.roomHistories,
        [s.activeRoomKey]: welcome,
      },
      unread: 0,
    }));
  },
}));
