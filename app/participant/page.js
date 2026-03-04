'use client';

import { useEffect, useRef, useState, useCallback } from 'react';
import Link from 'next/link';

// ─── Constants ────────────────────────────────────────────────────
const FACILITATOR_ID = 'agency-workshop-7c';

const CS_DESCRIPTIONS = {
  Capability:    'Mix of knowledge, skills, and attributes.',
  Cooperation:   'Psychological safety, trust, and collective efficacy.',
  Coordination:  'Managing conflict, emotions, and backup support.',
  Communication: 'Sharing unique info and timely communication.',
  Cognition:     'Shared understanding of priorities and roles.',
  Conditions:    'Resources, time, and supportive culture.',
  Coaching:      'Leadership support and team development.',
};

// ─── Persistent identity helpers ─────────────────────────────────
function loadIdentity() {
  if (typeof window === 'undefined') return { id: '', name: '' };
  let id   = localStorage.getItem('7cs-pid');
  const name = localStorage.getItem('7cs-pname') || '';
  if (!id) {
    id = 'p-' + Math.random().toString(36).slice(2, 11) + '-' + Date.now().toString(36);
    localStorage.setItem('7cs-pid', id);
  }
  return { id, name };
}

// ─── Component ────────────────────────────────────────────────────
export default function ParticipantPage() {
  // ── State ──────────────────────────────────────────────────────
  const [screen,   setScreen]   = useState('login');   // login|connecting|waiting|voting|roundend|reveal
  const [connDot,  setConnDot]  = useState('');        // online|connecting|disconnected
  const [nameInput, setNameInput] = useState('');
  const [loginErr, setLoginErr] = useState('');
  const [connErr,  setConnErr]  = useState('');
  const [seatLabel, setSeatLabel] = useState('SEAT —');
  const [activeC,  setActiveC]  = useState(null);      // { key, voted }

  // ── Refs (no re-render needed) ─────────────────────────────────
  const peerRef      = useRef(null);
  const hostConnRef  = useRef(null);
  const reconTimer   = useRef(null);
  const playerIdRef  = useRef('');
  const playerNameRef = useRef('');
  const currentCRef  = useRef(null);
  const hasVotedRef  = useRef(false);

  // ── Load saved identity on mount ───────────────────────────────
  useEffect(() => {
    const { id, name } = loadIdentity();
    playerIdRef.current = id;
    if (name) setNameInput(name);
  }, []);

  // ── Peer init ──────────────────────────────────────────────────
  const connectToHost = useCallback(() => {
    clearTimeout(reconTimer.current);
    const conn = hostConnRef.current;
    if (conn) { try { conn.close(); } catch(e) {} hostConnRef.current = null; }

    setConnDot('connecting');
    const peer = peerRef.current;
    if (!peer || peer.destroyed) return;

    const newConn = peer.connect(FACILITATOR_ID, { reliable: true });
    hostConnRef.current = newConn;

    const timeout = setTimeout(() => {
      setConnErr('Game Master not found. Is the facilitator screen open?');
      setConnDot('disconnected');
    }, 10000);

    newConn.on('open', () => {
      clearTimeout(timeout);
      setConnErr('');
      setConnDot('online');
      newConn.send({ type: 'JOIN', playerId: playerIdRef.current, name: playerNameRef.current });
    });

    newConn.on('data', data => {
      clearTimeout(timeout);
      handleHostMessage(data);
    });

    newConn.on('close', () => {
      clearTimeout(timeout);
      setConnDot('disconnected');
      scheduleReconnect();
    });

    newConn.on('error', () => {
      clearTimeout(timeout);
      setConnDot('disconnected');
      scheduleReconnect();
    });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const scheduleReconnect = useCallback(() => {
    clearTimeout(reconTimer.current);
    reconTimer.current = setTimeout(() => {
      const peer = peerRef.current;
      if (!peer || peer.destroyed) { initPeer(); return; }
      if (peer.disconnected) { try { peer.reconnect(); } catch(e) { initPeer(); } }
      else connectToHost();
    }, 3000);
  }, [connectToHost]); // eslint-disable-line react-hooks/exhaustive-deps

  const initPeer = useCallback(() => {
    try { peerRef.current?.destroy(); } catch(e) {}

    import('peerjs').then(({ Peer }) => {
      const peer = new Peer(playerIdRef.current, { debug: 0 });
      peerRef.current = peer;

      peer.on('open', () => connectToHost());

      peer.on('error', err => {
        if (err.type === 'unavailable-id') {
          const newId = 'p-' + Math.random().toString(36).slice(2,11) + '-' + Date.now().toString(36);
          playerIdRef.current = newId;
          localStorage.setItem('7cs-pid', newId);
          try { peer.destroy(); } catch(e) {}
          initPeer();
          return;
        }
        setConnDot('disconnected');
        scheduleReconnect();
      });

      peer.on('disconnected', () => {
        setConnDot('disconnected');
        scheduleReconnect();
      });
    });
  }, [connectToHost, scheduleReconnect]);

  // ── Host message handler ───────────────────────────────────────
  function handleHostMessage(msg) {
    switch (msg.type) {
      case 'WELCOME': {
        if (msg.seat) setSeatLabel(`SEAT ${msg.seat}`);
        if (msg.phase === 'reveal') {
          setScreen('reveal');
        } else if (msg.currentC) {
          currentCRef.current = msg.currentC;
          hasVotedRef.current = !!msg.hasVoted;
          setActiveC({ key: msg.currentC, voted: !!msg.hasVoted });
          setScreen('voting');
        } else {
          setScreen('waiting');
        }
        break;
      }
      case 'START_VOTE': {
        currentCRef.current = msg.c;
        hasVotedRef.current = false;
        setActiveC({ key: msg.c, voted: false });
        setScreen('voting');
        break;
      }
      case 'ROUND_END': {
        currentCRef.current = null;
        hasVotedRef.current = false;
        setActiveC(null);
        setScreen('roundend');
        break;
      }
      case 'REVEAL': {
        setScreen('reveal');
        break;
      }
      case 'RESTART': {
        currentCRef.current = null;
        hasVotedRef.current = false;
        setActiveC(null);
        setScreen('waiting');
        break;
      }
      case 'HEARTBEAT': {
        const conn = hostConnRef.current;
        if (conn?.open) { try { conn.send({ type: 'HEARTBEAT_ACK' }); } catch(e) {} }
        break;
      }
    }
  }

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      clearTimeout(reconTimer.current);
      try { peerRef.current?.destroy(); } catch(e) {}
    };
  }, []);

  // ── Actions ───────────────────────────────────────────────────
  function attemptJoin() {
    const name = nameInput.trim();
    if (!name) { setLoginErr('Please enter your name.'); return; }
    setLoginErr('');
    playerNameRef.current = name;
    localStorage.setItem('7cs-pname', name);
    setScreen('connecting');
    setConnDot('connecting');
    initPeer();
  }

  function handleVote() {
    if (hasVotedRef.current || !currentCRef.current) return;
    hasVotedRef.current = true;
    setActiveC(prev => prev ? { ...prev, voted: true } : prev);
    const conn = hostConnRef.current;
    if (conn?.open) {
      try { conn.send({ type: 'VOTE', playerId: playerIdRef.current, c: currentCRef.current }); } catch(e) {}
    }
  }

  function retryConnect() {
    setConnErr('');
    setConnDot('connecting');
    connectToHost();
  }

  // ── Render ────────────────────────────────────────────────────
  const voted = activeC?.voted ?? false;

  return (
    <div className="min-h-screen relative">
      {/* Connection dot */}
      <div className={`conn-dot ${connDot}`} title="Connection status" />

      {/* ── LOGIN ── */}
      {screen === 'login' && (
        <div className="min-h-screen flex flex-col items-center justify-center p-8">
          <h1 className="text-3xl font-bold neon-pink neon-flicker tracking-widest mb-1">◈ 7Cs ◈</h1>
          <p className="text-gray-600 text-xs mb-10 tracking-widest uppercase">Team Soul Diagnostic</p>
          <div className="w-full max-w-xs slide-up">
            <label className="text-xs uppercase tracking-widest text-gray-600 block mb-2">Your Name</label>
            <input
              type="text"
              className="neon-input"
              placeholder="Enter player name…"
              maxLength={24}
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              value={nameInput}
              onChange={e => setNameInput(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && attemptJoin()}
            />
            {loginErr && <p className="text-red-500 text-xs mt-2">{loginErr}</p>}
            <button
              onClick={attemptJoin}
              className="mt-4 w-full py-3 border border-pink-700 text-pink-400 rounded text-sm uppercase tracking-widest hover:bg-pink-950 transition"
            >
              Enter the Grid
            </button>
            <div className="mt-6 text-center">
              <Link href="/" className="text-xs text-gray-700 hover:text-gray-500 transition">← Back</Link>
            </div>
          </div>
        </div>
      )}

      {/* ── CONNECTING ── */}
      {screen === 'connecting' && (
        <div className="min-h-screen flex flex-col items-center justify-center p-8">
          <div className="spinner mb-6" />
          <p className="text-gray-500 text-sm">Connecting to Game Master…</p>
          {connErr && (
            <>
              <p className="text-red-500 text-xs mt-5 text-center max-w-xs">{connErr}</p>
              <button
                onClick={retryConnect}
                className="mt-4 px-6 py-2 border border-gray-700 text-gray-500 rounded text-xs hover:border-pink-700 hover:text-pink-400 transition"
              >
                Retry Connection
              </button>
            </>
          )}
        </div>
      )}

      {/* ── WAITING ── */}
      {screen === 'waiting' && (
        <div className="min-h-screen flex flex-col items-center justify-center p-8">
          <div className="text-xs tracking-widest text-gray-700 mb-8">{seatLabel}</div>
          <div className="idle-dot mb-6" />
          <p className="text-gray-600 text-sm text-center leading-loose">
            Waiting for the<br />
            <span className="neon-pink font-bold">Game Master</span>…
          </p>
          <p className="text-xs text-gray-800 mt-10">{playerNameRef.current}</p>
        </div>
      )}

      {/* ── VOTING ── */}
      {screen === 'voting' && activeC && (
        <div className="min-h-screen flex flex-col items-center justify-center p-4">
          <div className="text-xs uppercase tracking-widest text-gray-600 mb-1">Current Driver</div>
          <div className="text-2xl font-bold neon-pink mb-1">{activeC.key}</div>
          <div className="text-xs text-gray-600 text-center max-w-xs mb-10 leading-relaxed">
            {CS_DESCRIPTIONS[activeC.key]}
          </div>

          <button
            onClick={handleVote}
            className={`btn-vote pop-in ${voted ? 'voted' : ''}`}
          >
            <span className="text-2xl">{voted ? '✓' : '○'}</span>
            <span className="text-center leading-snug">
              {voted ? 'PROBLEM\nFLAGGED' : 'TAP IF\nPROBLEM'}
            </span>
          </button>

          {voted && (
            <p className="mt-6 text-green-400 text-xs tracking-widest">✓ RESPONSE RECORDED</p>
          )}
        </div>
      )}

      {/* ── ROUND END ── */}
      {screen === 'roundend' && (
        <div className="min-h-screen flex flex-col items-center justify-center p-8">
          <div className="spinner mb-6" />
          <p className="text-gray-600 text-sm">Next driver loading…</p>
        </div>
      )}

      {/* ── REVEAL ── */}
      {screen === 'reveal' && (
        <div className="min-h-screen flex flex-col items-center justify-center p-8">
          <h2 className="text-xl font-bold neon-pink neon-flicker mb-3 tracking-widest">SESSION COMPLETE</h2>
          <p className="text-gray-600 text-sm text-center leading-loose">
            The Game Master is<br />revealing your Team Soul.
          </p>
          <div
            className="text-6xl mt-10 neon-green"
            style={{ animation: 'breathe-green 2.5s ease-in-out infinite', borderRadius: '50%', padding: '8px' }}
          >
            ◈
          </div>
          <p className="text-xs text-gray-800 mt-10 tracking-widest">THANK YOU FOR PARTICIPATING</p>
        </div>
      )}
    </div>
  );
}
