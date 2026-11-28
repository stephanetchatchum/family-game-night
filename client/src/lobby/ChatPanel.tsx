/**
 * Lobby chat. Lobby only (games use voice), last 50 messages, nothing saved.
 * Delete your own messages; the host and admins can delete any. Report anything unkind.
 */
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { CHAT_MAX_LENGTH, type ChatMessage } from '@fgn/shared';

interface Props {
  messages: ChatMessage[];
  myId: number;
  canModerate: boolean;
  muted: boolean;
  onSend: (text: string) => void;
  onDelete: (id: number) => void;
  onReport: (id: number) => void;
}

const time = (at: number) =>
  new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

export function ChatPanel({
  messages,
  myId,
  canModerate,
  muted,
  onSend,
  onDelete,
  onReport,
}: Props) {
  const [text, setText] = useState('');
  const [menuFor, setMenuFor] = useState<number | null>(null);
  const listRef = useRef<HTMLOListElement>(null);

  // Keep the newest message in view.
  useEffect(() => {
    const list = listRef.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, [messages.length]);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!text.trim()) return;
    onSend(text);
    setText('');
  };

  return (
    <section className="chat-panel" aria-label="Chat">
      <ol className="chat-list" ref={listRef} aria-live="polite">
        {messages.length === 0 && <li className="chat-empty">Say hello to the family 👋</li>}
        {messages.map((m) => {
          const mine = m.userId === myId;
          return (
            <li key={m.id} className={`chat-msg${mine ? ' is-mine' : ''}`}>
              <button
                type="button"
                className="chat-bubble"
                onClick={() => setMenuFor(menuFor === m.id ? null : m.id)}
                aria-label={`${mine ? 'You' : m.nickname}: ${m.text}. Tap for options.`}
              >
                {!mine && <b className="chat-name">{m.nickname}</b>}
                <span className="chat-text">{m.text}</span>
                <small className="chat-time">{time(m.at)}</small>
              </button>
              {menuFor === m.id && (
                <span className="chat-actions">
                  {(mine || canModerate) && (
                    <button
                      className="btn btn-ghost btn-tiny"
                      onClick={() => {
                        onDelete(m.id);
                        setMenuFor(null);
                      }}
                    >
                      Delete
                    </button>
                  )}
                  {!mine && (
                    <button
                      className="btn btn-ghost btn-tiny"
                      onClick={() => {
                        if (window.confirm('Report this message to the admins?')) onReport(m.id);
                        setMenuFor(null);
                      }}
                    >
                      Report
                    </button>
                  )}
                </span>
              )}
            </li>
          );
        })}
      </ol>
      <form className="chat-form" onSubmit={submit}>
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={CHAT_MAX_LENGTH}
          placeholder={muted ? 'The host muted you' : 'Message the family…'}
          disabled={muted}
          aria-label="Chat message"
          enterKeyHint="send"
        />
        <button
          type="submit"
          className="btn btn-primary btn-small"
          disabled={muted || !text.trim()}
        >
          Send
        </button>
      </form>
    </section>
  );
}
