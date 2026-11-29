/** Small pieces shared by every card table (Check Game, Cochon Tapé). */
import type { ReactNode } from 'react';

export function TableMessage({
  title,
  children,
  onLeave,
}: {
  title: string;
  children: ReactNode;
  onLeave: () => void;
}) {
  return (
    <div className="check-table table-message">
      <h1>{title}</h1>
      <p>{children}</p>
      <button className="btn btn-primary" onClick={onLeave}>
        Back to the fire
      </button>
    </div>
  );
}

/** The latest reaction from one player, floating up for a couple of seconds. */
export function Reaction({
  reactions,
  userId,
  now,
}: {
  reactions: { key: number; userId: number; emoji: string }[];
  userId: number;
  now: number;
}) {
  const latest = [...reactions].reverse().find((r) => r.userId === userId);
  if (!latest || now - latest.key > 2500) return null;
  return (
    <span key={latest.key} className="reaction-float" aria-hidden="true">
      {latest.emoji}
    </span>
  );
}
