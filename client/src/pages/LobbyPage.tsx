/**
 * The live lobby: everyone online sits around the fire. The host (or an admin)
 * picks the game and can mute, remove or hand over the host role. Everyone can
 * mark themselves ready, wave and celebrate.
 */
import { Suspense, lazy, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  KICK_COOLDOWN_MINUTES,
  canManageLobby,
  canModerate,
  type LobbyPlayerView,
  type PublicUser,
} from '@fgn/shared';
import { go } from '../navigation';
import { Celebration } from '../components/Celebration';
import { FireCircle, type CirclePlayer } from '../components/FireCircle';
import { useLobby, type LobbyEvent } from '../lobby/useLobby';
import { useSettings } from '../settings';
import { VoicePanel } from '../voice/VoicePanel';
import { useVoice } from '../voice/useVoice';
import { CheckSetup } from '../check/CheckSetup';
import { CochonSetup } from '../cochon/CochonSetup';
import { ChatPanel } from '../lobby/ChatPanel';
import { BotPanel } from '../lobby/BotPanel';
import { GameLibrary } from '../lobby/GameLibrary';
import { TonightBoard } from '../lobby/TonightBoard';
import './lobby.css';

// The card table loads only when a game starts.
const CochonTable = lazy(() =>
  import('../cochon/CochonTable').then((m) => ({ default: m.CochonTable })),
);
const CheckTable = lazy(() =>
  import('../check/CheckTable').then((m) => ({ default: m.CheckTable })),
);

interface Props {
  user: PublicUser;
  onSignOut: () => void;
}

export function LobbyPage({ user, onSignOut }: Props) {
  const lobby = useLobby();
  const [burst, setBurst] = useState(0);
  const [localToast, setLocalToast] = useState<LobbyEvent | null>(null);

  const players = useMemo(() => lobby.view?.players ?? [], [lobby.view]);
  const me = players.find((p) => p.userId === user.id);
  const hostId = lobby.view?.hostUserId ?? null;
  const iCanManage = me ? canManageLobby(me, hostId) : false;
  // The table opens by itself when you're seated; "← Fire" hides it until you go back.
  const [hiddenTableId, setHiddenTableId] = useState<string | null>(null);
  type Tab = 'play' | 'chat' | 'people' | 'me';
  const [tab, setTab] = useState<Tab>('play');
  /** Newest chat message seen while the Chat tab was open (for the unread badge). */
  const [seenChatId, setSeenChatId] = useState(0);
  const newestChatId = lobby.chat.at(-1)?.id ?? 0;
  const unread =
    tab === 'chat' ? 0 : lobby.chat.filter((m) => m.id > seenChatId && m.userId !== user.id).length;
  const openTab = (next: Tab) => {
    if (tab === 'chat' || next === 'chat') setSeenChatId(newestChatId);
    setTab(next);
  };
  const myTableId = me?.tableId || null;
  const showTable = myTableId !== null && myTableId !== hiddenTableId;
  const readyFree = players.filter((p) => p.ready && p.connected && !p.tableId).length;
  const voice = useVoice({ mutedByHost: me?.mutedByHost ?? false, myUserId: user.id });

  // Removed from the lobby, or moved to another tab: leave voice here too.
  const { leave: leaveVoice } = voice;
  useEffect(() => {
    if (lobby.status === 'kicked' || lobby.status === 'replaced') leaveVoice();
  }, [lobby.status, leaveVoice]);

  // Latest emote per cousin, so their character waves or celebrates.
  const emoteByUser = useMemo(() => {
    const map = new Map<number, { kind: 'wave' | 'celebrate'; key: number }>();
    for (const e of lobby.events) {
      if (e.type === 'emote' && e.userId && e.kind) map.set(e.userId, { kind: e.kind, key: e.key });
    }
    return map;
  }, [lobby.events]);

  // Confetti for every celebration (yours or anyone's).
  const lastCelebrateKey = useMemo(
    () => [...lobby.events].reverse().find((e) => e.kind === 'celebrate')?.key ?? 0,
    [lobby.events],
  );

  const latestNotice = useMemo(() => {
    const fromLobby = [...lobby.events].reverse().find((e) => e.type === 'notice');
    if (!localToast) return fromLobby;
    if (!fromLobby) return localToast;
    return localToast.key > fromLobby.key ? localToast : fromLobby;
  }, [lobby.events, localToast]);

  const circlePlayers: CirclePlayer[] = players.map((p) => {
    const emote = emoteByUser.get(p.userId);
    return {
      id: String(p.userId),
      nickname: p.userId === user.id ? `${p.nickname} (you)` : p.nickname,
      appearance: p.appearance,
      ready: p.ready,
      connected: p.connected,
      isHost: p.isHost,
      speaking: voice.speaking.has(p.userId),
      ...(emote ? { emote } : {}),
    };
  });

  const toggleReady = () => {
    if (!me) return;
    lobby.setReady(!me.ready);
    if (!me.ready) setBurst((b) => b + 1);
  };

  const invite = async () => {
    const text = "Come sit at the fire! Big Mammy's game night is on.";
    const url = window.location.origin;
    try {
      if (navigator.share) {
        await navigator.share({ title: "Big Mammy's Game Night", text, url });
        return;
      }
      await navigator.clipboard.writeText(`${text} ${url}`);
      setLocalToast({
        key: Date.now(),
        type: 'notice',
        text: 'Link copied. Paste it in WhatsApp.',
      });
    } catch {
      /* the cousin closed the share sheet: nothing to do */
    }
  };

  // ---------------------------------------------------------- whole-screen states
  if (lobby.status === 'kicked') {
    return (
      <EndScreen title="You've left the fire circle">
        {lobby.kickedBy
          ? `${lobby.kickedBy} asked you to leave the lobby.`
          : 'You were removed from the lobby.'}{' '}
        You can come back in {KICK_COOLDOWN_MINUTES} minutes.
      </EndScreen>
    );
  }
  if (lobby.status === 'replaced') {
    return (
      <EndScreen
        title="You're at the fire somewhere else"
        action={{ label: 'Use this screen instead', onClick: lobby.rejoin }}
      >
        You opened the lobby in another tab or on another device, so this one was paused.
      </EndScreen>
    );
  }
  if (lobby.status === 'error') {
    return (
      <EndScreen
        title={lobby.refused ? 'Not right now' : "Couldn't reach the fire"}
        action={{ label: 'Try again', onClick: lobby.rejoin }}
      >
        {lobby.error}
      </EndScreen>
    );
  }

  const showBanner =
    lobby.status === 'reconnecting' ||
    lobby.status === 'disconnected' ||
    lobby.status === 'connecting';

  // Mute / deafen buttons shown in the table header.
  const tableVoice =
    voice.status === 'on' || voice.status === 'reconnecting' ? (
      <>
        <button
          className="btn btn-ghost btn-small"
          onClick={voice.toggleMute}
          disabled={voice.deafened || voice.mic === 'host-muted' || voice.mic === 'blocked'}
          aria-label={voice.mic === 'live' ? 'Mute microphone' : 'Unmute microphone'}
        >
          {voice.mic === 'live' ? '🎙' : '🔇'}
        </button>
        <button
          className="btn btn-ghost btn-small"
          onClick={voice.toggleDeafen}
          aria-label={voice.deafened ? 'Undeafen' : 'Deafen'}
        >
          {voice.deafened ? '🔈' : '🎧'}
        </button>
      </>
    ) : null;

  return (
    <div className="lobby">
      <header className="lobby-bar">
        <b className="lobby-title">Big Mammy&apos;s Game Night</b>
        <span className="chip">🔥 {players.length}</span>
        {user.isAdmin && <span className="chip chip-admin">Admin</span>}
        <button className="btn btn-ghost btn-small lobby-invite" onClick={invite}>
          Invite
        </button>
      </header>

      {showBanner && (
        <div className={`connection-banner is-${lobby.status}`} role="status">
          {lobby.status === 'connecting' && 'Joining the fire circle…'}
          {lobby.status === 'reconnecting' && 'Connection lost. Reconnecting… your seat is saved.'}
          {lobby.status === 'disconnected' && (
            <>
              Lost the connection. Trying again…{' '}
              <button className="link-inline" onClick={lobby.rejoin}>
                Retry now
              </button>
            </>
          )}
        </div>
      )}

      <div className="lobby-main">
        <section className="lobby-stage" aria-label="Who is at the fire tonight">
          <FireCircle players={circlePlayers} />
          <Celebration burstKey={burst + lastCelebrateKey} />
          {latestNotice && (
            <div key={latestNotice.key} className="join-toast" role="status">
              {latestNotice.text}
            </div>
          )}
        </section>

        <aside className="lobby-side">
          <nav className="lobby-tabs" role="tablist" aria-label="Lobby">
            {(
              [
                ['play', '🎮', 'Play'],
                ['chat', '💬', 'Chat'],
                ['people', '👥', 'People'],
                ['me', '🙂', 'Me'],
              ] as const
            ).map(([id, icon, label]) => (
              <button
                key={id}
                role="tab"
                aria-selected={tab === id}
                className={tab === id ? 'is-active' : ''}
                onClick={() => openTab(id)}
              >
                <span aria-hidden="true">{icon}</span> {label}
                {id === 'chat' && unread > 0 && <span className="tab-badge">{unread}</span>}
                {id === 'people' && <span className="tab-count">{players.length}</span>}
              </button>
            ))}
          </nav>

          {tab === 'play' && (
            <div className="tab-panel" role="tabpanel">
              {myTableId && !showTable && (
                <div className="table-return">
                  <p className="setup-hint">You still have a seat at a game.</p>
                  <button
                    className="btn btn-primary btn-big"
                    onClick={() => setHiddenTableId(null)}
                  >
                    {me?.tableGame === 'cochon' ? '🐷' : '🃏'} Back to your table
                  </button>
                  <button
                    className="btn btn-ghost"
                    onClick={() =>
                      window.confirm(
                        'Leave this table for good? The game carries on without you, and you can start or join another one.',
                      ) && lobby.leaveTable()
                    }
                  >
                    🚪 Leave table
                  </button>
                </div>
              )}
              <button
                className={`btn btn-big ${me?.ready ? 'btn-secondary' : 'btn-primary'}`}
                onClick={toggleReady}
                disabled={!me}
              >
                {me?.ready ? "I'm ready ✓" : "I'm ready"}
              </button>
              {iCanManage && lobby.view?.selectedGame === 'check' && !myTableId && (
                <CheckSetup readyCount={readyFree} onDeal={lobby.startCheck} />
              )}
              {iCanManage && lobby.view?.selectedGame === 'cochon' && !myTableId && (
                <CochonSetup readyCount={readyFree} onDeal={lobby.startCochon} />
              )}
              {me?.isTester && (
                <BotPanel
                  botCount={players.filter((p) => p.isBot).length}
                  playerCount={players.length}
                  atTable={!!myTableId}
                  onAdd={lobby.addBots}
                  onRemoveAll={lobby.removeBots}
                  onPractice={lobby.startPractice}
                />
              )}
              <VoicePanel voice={voice} />
              <p className="side-heading">
                {iCanManage ? 'Pick tonight’s game' : 'Tonight’s game'}
                {!iCanManage && <span className="side-note"> · the host picks</span>}
              </p>
              <GameLibrary
                selectedGame={lobby.view?.selectedGame}
                canPick={iCanManage}
                onPick={lobby.selectGame}
              />
              <TonightBoard myId={user.id} refreshKey={myTableId ?? 'none'} />
              <div className="emote-row">
                <button className="btn btn-ghost btn-small" onClick={() => lobby.emote('wave')}>
                  👋 Wave
                </button>
                <button
                  className="btn btn-ghost btn-small"
                  onClick={() => lobby.emote('celebrate')}
                >
                  🎉 Celebrate
                </button>
              </div>
            </div>
          )}

          {tab === 'chat' && (
            <div className="tab-panel tab-chat" role="tabpanel">
              <ChatPanel
                messages={lobby.chat}
                myId={user.id}
                canModerate={iCanManage}
                muted={me?.mutedByHost ?? false}
                onSend={lobby.sendChat}
                onDelete={lobby.deleteChat}
                onReport={lobby.reportChat}
              />
            </div>
          )}

          {tab === 'people' && (
            <div className="tab-panel" role="tabpanel">
              <WhoIsHere players={players} me={me} hostId={hostId} lobby={lobby} voice={voice} />
            </div>
          )}

          {tab === 'me' && (
            <div className="tab-panel me-panel" role="tabpanel">
              <button className="btn btn-ghost" onClick={() => go('character')}>
                ✏️ Edit my character
              </button>
              <button className="btn btn-ghost" onClick={() => go('leaderboard')}>
                🏆 Leaderboard
              </button>
              <button className="btn btn-ghost" onClick={() => go('guide')}>
                📖 Family guide
              </button>
              {user.isAdmin && (
                <button className="btn btn-ghost" onClick={() => go('admin')}>
                  🛠 Admin tools
                </button>
              )}
              <button className="btn btn-ghost" onClick={() => go('password')}>
                🔑 Change password
              </button>
              <button className="btn btn-ghost" onClick={onSignOut}>
                Sign out
              </button>
            </div>
          )}
        </aside>
      </div>
      {showTable && (
        <Suspense fallback={null}>
          {me?.tableGame === 'cochon' ? (
            <CochonTable
              roomId={myTableId}
              user={user}
              onLeave={() => setHiddenTableId(myTableId)}
              voiceControls={tableVoice}
            />
          ) : (
            <CheckTable
              roomId={myTableId}
              user={user}
              onLeave={() => setHiddenTableId(myTableId)}
              voiceControls={tableVoice}
            />
          )}
        </Suspense>
      )}
    </div>
  );
}

/** The list of cousins, with host tools for the host and admins. */
function WhoIsHere({
  players,
  me,
  hostId,
  lobby,
  voice,
}: {
  players: LobbyPlayerView[];
  me: LobbyPlayerView | undefined;
  hostId: number | null;
  lobby: ReturnType<typeof useLobby>;
  voice: ReturnType<typeof useVoice>;
}) {
  const settings = useSettings();
  const voiceOn = voice.status === 'on' || voice.status === 'reconnecting';
  const readyCount = players.filter((p) => p.ready).length;
  return (
    <details className="who-is-here" open>
      <summary>
        Who&apos;s here · {players.length} ({readyCount} ready)
      </summary>
      <ul>
        {players.map((p) => {
          const moderate = me ? canModerate(me, p, hostId) : false;
          const canPassHost =
            !!me &&
            !p.isBot &&
            !p.isHost &&
            p.connected &&
            p.userId !== me.userId &&
            canManageLobby(me, hostId);
          return (
            <li key={p.userId} className={p.connected ? '' : 'is-away'}>
              <span className="who-name">
                {p.nickname}
                {p.userId === me?.userId && ' (you)'}
              </span>
              <span className="who-badges">
                {p.isBot && <span className="badge">Test bot</span>}
                {p.isHost && <span className="badge">👑 Host</span>}
                {p.isAdmin && <span className="badge">Admin</span>}
                {p.ready && <span className="badge badge-ready">✓ Ready</span>}
                {!p.connected && <span className="badge">Away</span>}
                {p.mutedByHost && <span className="badge">🔇 Muted</span>}
                {p.tableId && (
                  <span className="badge">{p.tableGame === 'cochon' ? '🐷' : '🃏'} At a table</span>
                )}
                {voice.speaking.has(p.userId) && (
                  <span className="badge badge-ready">🗣 Talking</span>
                )}
              </span>
              {voiceOn && p.userId !== me?.userId && !p.isBot && (
                <label className="volume-row">
                  <span aria-hidden="true">🔉</span>
                  <input
                    type="range"
                    min={0}
                    max={1.5}
                    step={0.05}
                    value={settings.volumes[String(p.userId)] ?? 1}
                    onChange={(e) => voice.setVolume(p.userId, Number(e.target.value))}
                    aria-label={`Volume for ${p.nickname}`}
                  />
                </label>
              )}
              {(moderate || canPassHost) && (
                <span className="who-actions">
                  {canPassHost && (
                    <button
                      className="btn btn-ghost btn-tiny"
                      onClick={() => lobby.makeHost(p.userId)}
                    >
                      Make host
                    </button>
                  )}
                  {moderate && !p.isBot && (
                    <button
                      className="btn btn-ghost btn-tiny"
                      onClick={() => lobby.mute(p.userId, !p.mutedByHost)}
                    >
                      {p.mutedByHost ? 'Unmute' : 'Mute'}
                    </button>
                  )}
                  {moderate && (
                    <button
                      className="btn btn-ghost btn-tiny btn-danger"
                      onClick={() => {
                        const ok =
                          p.isBot ||
                          window.confirm(
                            `Remove ${p.nickname} from the lobby for ${KICK_COOLDOWN_MINUTES} minutes?`,
                          );
                        if (ok) lobby.kick(p.userId);
                      }}
                    >
                      Remove
                    </button>
                  )}
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </details>
  );
}

function EndScreen({
  title,
  children,
  action,
}: {
  title: string;
  children: ReactNode;
  action?: { label: string; onClick: () => void };
}) {
  return (
    <div className="end-screen" role="alert">
      <h1>{title}</h1>
      <p>{children}</p>
      {action && (
        <button className="btn btn-primary" onClick={action.onClick}>
          {action.label}
        </button>
      )}
      <button className="btn btn-ghost" onClick={() => go('character')}>
        Edit my character
      </button>
    </div>
  );
}
