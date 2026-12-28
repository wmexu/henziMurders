import { useEffect, useRef, useState } from 'react';
import { MessageSquare } from 'lucide-react';
import { chatFocusBridge, useChatStore } from '../game/chatStore';
import { useGameStore } from '../game/store';

interface RobloxChatProps {
  isMobile: boolean;
  pillSize: number;
  edgePad: number;
}

/**
 * Exact Roblox-style Top-Left Chat — 100% matching henziMurders glassmorphism & transparency:
 * - Circular Chat Toggle Pill right beside the top-left Burger pill
 * - Opens & focuses immediately on `/` (Slash) key or clicking the input (ZERO delay!)
 * - Smooth scrollable message feed + live Supabase Realtime sync across all players in the server
 */
export function RobloxChat({ isMobile, pillSize, edgePad }: RobloxChatProps) {
  const messages = useChatStore((s) => s.messages);
  const open = useChatStore((s) => s.open);
  const unread = useChatStore((s) => s.unread);
  const setOpen = useChatStore((s) => s.setOpen);
  const toggleOpen = useChatStore((s) => s.toggleOpen);
  const sendMessage = useChatStore((s) => s.sendMessage);

  const playerName = useGameStore((s) => s.playerName);
  const playerAccent = useGameStore((s) => s.playerAccent);
  const escapeMenuOpen = useGameStore((s) => s.escapeMenuOpen);

  const [draft, setDraft] = useState('');
  const [focused, setFocused] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const stickBottomRef = useRef(true);

  // Auto-scroll smoothly to newest messages when user is at bottom
  useEffect(() => {
    const el = listRef.current;
    if (!el || !open) return;
    if (stickBottomRef.current) {
      el.scrollTop = el.scrollHeight;
    }
  }, [messages, open]);

  // Instant `/` (Slash) key trigger to open & focus chat with ZERO delay (NEVER opens Escape Menu!)
  useEffect(() => {
    const onGlobalKeyDown = (e: KeyboardEvent) => {
      if (useGameStore.getState().escapeMenuOpen) return;
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === '/' || e.code === 'Slash') {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation?.();
        chatFocusBridge.skipNextUnlockMenu = true;
        chatFocusBridge.suppressUnlockUntil = performance.now() + 1400;
        chatFocusBridge.chatInputActive = true;
        if (document.pointerLockElement) {
          document.exitPointerLock?.();
        }
        useChatStore.getState().setOpen(true);
        // Focus immediately + after pointerlock release so the very next typed character lands inside chat!
        inputRef.current?.focus();
        requestAnimationFrame(() => {
          inputRef.current?.focus();
        });
        window.setTimeout(() => {
          inputRef.current?.focus();
        }, 35);
      }
    };
    window.addEventListener('keydown', onGlobalKeyDown, { capture: true });
    return () => window.removeEventListener('keydown', onGlobalKeyDown, { capture: true });
  }, []);

  if (escapeMenuOpen) return null;

  const handleSubmit = () => {
    const trimmed = draft.trim();
    if (trimmed) {
      sendMessage(playerName || 'Player', trimmed, playerAccent || '#ffffff');
      stickBottomRef.current = true;
    }
    setDraft('');
    chatFocusBridge.chatInputActive = false;
    inputRef.current?.blur();
    setFocused(false);
  };

  const handleScroll = () => {
    const el = listRef.current;
    if (!el) return;
    stickBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 22;
  };

  const chatLeft = edgePad + pillSize + 8;

  return (
    <>
      {/* TOP-LEFT SECOND PILL: Exact same monochrome dark round pill right beside the Burger icon! */}
      <div
        style={{
          position: 'absolute',
          top: `${edgePad}px`,
          left: `${chatLeft}px`,
          zIndex: 12,
          pointerEvents: 'auto',
        }}
      >
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            chatFocusBridge.skipNextUnlockMenu = true;
            chatFocusBridge.suppressUnlockUntil = performance.now() + 1200;
            if (document.pointerLockElement && !open) {
              document.exitPointerLock?.();
            }
            toggleOpen();
          }}
          aria-label="Toggle Chat (/)"
          title="Chat (/)"
          style={{
            position: 'relative',
            width: `${pillSize}px`,
            height: `${pillSize}px`,
            borderRadius: '9999px',
            backgroundColor: open ? 'rgba(28, 28, 32, 0.92)' : 'rgba(18, 18, 20, 0.88)',
            backdropFilter: 'blur(12px)',
            WebkitBackdropFilter: 'blur(12px)',
            border: open ? '1px solid rgba(255, 255, 255, 0.22)' : 'none',
            color: '#ffffff',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            cursor: 'pointer',
          }}
        >
          <MessageSquare size={isMobile ? 15 : 17} strokeWidth={1.85} />
          {!open && unread > 0 && (
            <span
              style={{
                position: 'absolute',
                top: '7px',
                right: '7px',
                width: '8px',
                height: '8px',
                borderRadius: '9999px',
                backgroundColor: '#ffffff',
              }}
            />
          )}
        </button>
      </div>

      {/* TOP-LEFT ROBLOX MINI CHAT WINDOW (same transparency & matte OLED aesthetic!) */}
      {open && (
        <div
          onMouseDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
          onWheel={(e) => e.stopPropagation()}
          style={{
            position: 'absolute',
            top: `${edgePad + pillSize + 8}px`,
            left: `${edgePad}px`,
            width: isMobile ? '248px' : '318px',
            zIndex: 12,
            borderRadius: '14px',
            backgroundColor: focused ? 'rgba(18, 18, 20, 0.82)' : 'rgba(18, 18, 20, 0.62)',
            backdropFilter: 'blur(14px)',
            WebkitBackdropFilter: 'blur(14px)',
            border: '1px solid rgba(255, 255, 255, 0.08)',
            overflow: 'hidden',
            pointerEvents: 'auto',
            transition: 'background-color 140ms ease',
            display: 'flex',
            flexDirection: 'column',
          }}
        >
          {/* Scrollable Messages Feed */}
          <div
            ref={listRef}
            onScroll={handleScroll}
            style={{
              maxHeight: isMobile ? '118px' : '164px',
              minHeight: isMobile ? '64px' : '84px',
              overflowY: 'auto',
              padding: '9px 11px 6px',
              display: 'flex',
              flexDirection: 'column',
              gap: '4px',
              overscrollBehavior: 'contain',
              scrollbarWidth: 'thin',
              scrollbarColor: 'rgba(255,255,255,0.22) transparent',
            }}
          >
            {messages.map((m) => (
              <div
                key={m.id}
                style={{
                  fontSize: isMobile ? '11.5px' : '12.5px',
                  lineHeight: 1.35,
                  color: m.system ? 'rgba(255, 255, 255, 0.52)' : 'rgba(255, 255, 255, 0.92)',
                  wordBreak: 'break-word',
                  textShadow: '0 1px 2px rgba(0, 0, 0, 0.65)',
                }}
              >
                {!m.system && (
                  <span style={{ fontWeight: 600, color: m.color || '#ffffff', marginRight: '5px' }}>
                    {m.sender}:
                  </span>
                )}
                <span>{m.text}</span>
              </div>
            ))}
          </div>

          {/* Instant Zero-Lag Input Bar */}
          <div
            style={{
              padding: '6px 8px 7px',
              borderTop: '1px solid rgba(255, 255, 255, 0.07)',
              backgroundColor: 'rgba(10, 10, 12, 0.36)',
            }}
          >
            <input
              ref={inputRef}
              type="text"
              value={draft}
              maxLength={180}
              placeholder={isMobile ? 'Tap to chat...' : 'To chat click here or press "/" key'}
              onFocus={() => {
                setFocused(true);
                chatFocusBridge.chatInputActive = true;
                chatFocusBridge.suppressUnlockUntil = performance.now() + 1200;
                if (document.pointerLockElement) {
                  chatFocusBridge.skipNextUnlockMenu = true;
                  document.exitPointerLock?.();
                }
              }}
              onBlur={() => {
                setFocused(false);
                chatFocusBridge.chatInputActive = false;
              }}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                e.stopPropagation();
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleSubmit();
                } else if (e.key === 'Escape') {
                  e.preventDefault();
                  chatFocusBridge.chatInputActive = false;
                  chatFocusBridge.suppressUnlockUntil = performance.now() + 600;
                  inputRef.current?.blur();
                  setFocused(false);
                }
              }}
              style={{
                width: '100%',
                height: '28px',
                padding: '0 9px',
                borderRadius: '8px',
                border: focused ? '1px solid rgba(255, 255, 255, 0.28)' : '1px solid rgba(255, 255, 255, 0.08)',
                backgroundColor: focused ? 'rgba(255, 255, 255, 0.08)' : 'rgba(255, 255, 255, 0.04)',
                color: '#ffffff',
                fontSize: isMobile ? '11.5px' : '12px',
                outline: 'none',
                boxSizing: 'border-box',
              }}
            />
          </div>
        </div>
      )}
    </>
  );
}
