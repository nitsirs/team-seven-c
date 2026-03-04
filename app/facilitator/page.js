'use client';

import { useEffect, useRef, useState, useCallback } from 'react';
import Link from 'next/link';

// ─── Constants ────────────────────────────────────────────────────
const FACILITATOR_ID     = 'agency-workshop-7c';
const HEARTBEAT_INTERVAL = 10000;

const SEVEN_CS = [
  { key: 'Capability',    desc: 'Mix of knowledge, skills, and attributes.' },
  { key: 'Cooperation',   desc: 'Psychological safety, trust, and collective efficacy.' },
  { key: 'Coordination',  desc: 'Managing conflict, emotions, and backup support.' },
  { key: 'Communication', desc: 'Sharing unique info and timely communication.' },
  { key: 'Cognition',     desc: 'Shared understanding of priorities and roles.' },
  { key: 'Conditions',    desc: 'Resources, time, and supportive culture.' },
  { key: 'Coaching',      desc: 'Leadership support and team development.' },
];

// ─── Helpers ──────────────────────────────────────────────────────
function esc(s) {
  return String(s ?? '').replace(/[&<>"]/g, c =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])
  );
}

function calcVoteStats(players, c) {
  if (!c) return { voted: 0, connected: 0, pct: 0 };
  const connected = Object.values(players).filter(p => p.connected);
  const voted     = connected.filter(p => p.votes[c]);
  const pct       = connected.length ? Math.round((voted.length / connected.length) * 100) : 0;
  return { voted: voted.length, connected: connected.length, pct };
}

// ─── Component ────────────────────────────────────────────────────
export default function FacilitatorPage() {
  // All mutable peer state lives in a ref to avoid stale closure issues
  const s = useRef({
    players: {},      // { [id]: { name, conn, connected, votes, seat } }
    seatCounter: 0,
    currentC: null,
    phase: 'lobby',
    scores: {},
    completedCs: new Set(),
  });

  const peerRef      = useRef(null);
  const heartbeatRef = useRef(null);

  // React state — drives the render
  const [status, setStatus]       = useState('initializing');
  const [tick, setTick]           = useState(0);   // force re-render
  const forceUpdate = useCallback(() => setTick(t => t + 1), []);

  // Chart canvas ref (for reveal phase)
  const chartRef     = useRef(null);
  const chartInst    = useRef(null);

  // ── Peer helpers ──────────────────────────────────────────────
  function safeSend(conn, msg) {
    try { if (conn?.open) conn.send(msg); } catch(e) {}
  }

  function broadcast(msg) {
    Object.values(s.current.players).forEach(p => {
      if (p.connected && p.conn) safeSend(p.conn, msg);
    });
  }

  // ── Vote stats ────────────────────────────────────────────────
  function getStats() {
    return calcVoteStats(s.current.players, s.current.currentC);
  }

  // ── Player messages ───────────────────────────────────────────
  function handleJoin(conn, { playerId, name }) {
    if (s.current.players[playerId]) {
      s.current.players[playerId].conn      = conn;
      s.current.players[playerId].connected = true;
      s.current.players[playerId].name      = name;
    } else {
      s.current.seatCounter++;
      s.current.players[playerId] = {
        name, conn, connected: true,
        votes: {}, seat: s.current.seatCounter,
      };
    }
    const p = s.current.players[playerId];
    safeSend(conn, {
      type:     'WELCOME',
      playerId,
      seat:     p.seat,
      currentC: s.current.currentC,
      hasVoted: s.current.currentC ? !!p.votes[s.current.currentC] : false,
      phase:    s.current.phase,
    });
    forceUpdate();
  }

  function handleVote(playerId, c) {
    const p = s.current.players[playerId];
    if (!p || c !== s.current.currentC) return;
    p.votes[c] = true;
    forceUpdate();
  }

  function handleDisconnect(peerId) {
    const playerId = Object.keys(s.current.players)
      .find(id => s.current.players[id].conn?.peer === peerId);
    if (!playerId) return;
    s.current.players[playerId].connected = false;
    forceUpdate();
  }

  function onNewConnection(conn) {
    conn.on('open', () => {
      conn.on('data', data => {
        if (data.type === 'JOIN')          handleJoin(conn, data);
        else if (data.type === 'VOTE')     handleVote(data.playerId, data.c);
        // HEARTBEAT_ACK — no action needed
      });
      conn.on('close', () => handleDisconnect(conn.peer));
      conn.on('error', () => handleDisconnect(conn.peer));
    });
  }

  // ── Init PeerJS ───────────────────────────────────────────────
  useEffect(() => {
    let peer;
    import('peerjs').then(({ Peer }) => {
      setStatus('connecting');
      peer = new Peer(FACILITATOR_ID, { debug: 0 });
      peerRef.current = peer;

      peer.on('open', () => {
        setStatus('online');
        heartbeatRef.current = setInterval(() => broadcast({ type: 'HEARTBEAT' }), HEARTBEAT_INTERVAL);
      });

      peer.on('connection', onNewConnection);

      peer.on('error', err => {
        if (err.type === 'unavailable-id') setStatus('id-conflict');
        else { setStatus('reconnecting'); setTimeout(() => { try { peer.reconnect(); } catch(e){} }, 3000); }
      });

      peer.on('disconnected', () => {
        setStatus('reconnecting');
        setTimeout(() => { try { peer.reconnect(); } catch(e){} }, 3000);
      });
    });

    return () => {
      clearInterval(heartbeatRef.current);
      try { peerRef.current?.destroy(); } catch(e) {}
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Draw radar chart after reveal ─────────────────────────────
  useEffect(() => {
    if (s.current.phase !== 'reveal' || !chartRef.current) return;
    if (chartInst.current) { chartInst.current.destroy(); chartInst.current = null; }

    import('chart.js').then(({ Chart, RadarController, LineElement, PointElement, LinearScale, RadialLinearScale, Filler, Legend, Tooltip }) => {
      Chart.register(RadarController, LineElement, PointElement, LinearScale, RadialLinearScale, Filler, Legend, Tooltip);
      const labels = SEVEN_CS.map(c => c.key);
      const data   = labels.map(k => s.current.scores[k] ?? 0);
      chartInst.current = new Chart(chartRef.current, {
        type: 'radar',
        data: {
          labels,
          datasets: [{
            label: 'Problem flagged (%)',
            data,
            backgroundColor: 'rgba(0,255,136,0.12)',
            borderColor: '#00ff88',
            pointBackgroundColor: '#ff006e',
            pointBorderColor: '#ff006e',
            pointRadius: 5,
            borderWidth: 2,
          }],
        },
        options: {
          responsive: true,
          scales: {
            r: {
              beginAtZero: true, max: 100,
              ticks:       { color: '#555', stepSize: 25, backdropColor: 'transparent' },
              grid:        { color: '#1a1a1a' },
              angleLines:  { color: '#1a1a1a' },
              pointLabels: { color: '#ff006e', font: { size: 12, weight: 'bold', family: 'Courier New' } },
            },
          },
          plugins: {
            legend: { labels: { color: '#777', font: { family: 'Courier New' } } },
          },
        },
      });
    });
  }, [tick]); // re-check on each tick; only draws when phase===reveal

  // ── Actions ───────────────────────────────────────────────────
  function selectC(cKey) {
    if (s.current.completedCs.has(cKey)) return;
    s.current.currentC = cKey;
    s.current.phase    = 'voting';
    broadcast({ type: 'START_VOTE', c: cKey });
    forceUpdate();
  }

  function handleNext() {
    const c   = s.current.currentC;
    if (!c) return;
    const stats = getStats();
    s.current.scores[c] = stats.pct;
    s.current.completedCs.add(c);
    s.current.currentC  = null;
    broadcast({ type: 'ROUND_END' });
    forceUpdate();
  }

  function handleReveal() {
    s.current.phase = 'reveal';
    broadcast({ type: 'REVEAL', scores: s.current.scores });
    forceUpdate();
  }

  function handleRestart() {
    if (confirm('Start a new session? All scores will be reset.')) {
      broadcast({ type: 'RESTART' });
      s.current = { players: {}, seatCounter: 0, currentC: null, phase: 'lobby', scores: {}, completedCs: new Set() };
      forceUpdate();
    }
  }

  // ── Derived render values ─────────────────────────────────────
  const cur      = s.current;
  const players  = cur.players;
  const phase    = cur.phase;
  const currentC = cur.currentC;
  const stats    = getStats();
  const connected = Object.values(players).filter(p => p.connected).length;
  const total     = Object.keys(players).length;
  const canNext   = !!currentC;
  const canReveal = cur.completedCs.size >= 7;

  const statusConfig = {
    initializing: ['⬤ Initialising…', 'border-gray-700 text-gray-500'],
    connecting:   ['⬤ Connecting…',   'border-yellow-700 text-yellow-400'],
    online:       ['⬤ ONLINE',         'border-green-700 text-green-400'],
    reconnecting: ['⬤ Reconnecting…',  'border-yellow-700 text-yellow-400'],
    'id-conflict':['⬤ ID conflict – close other tabs', 'border-red-800 text-red-400'],
  };
  const [statusText, statusCls] = statusConfig[status] || statusConfig.online;

  // ── Score breakdown for reveal ────────────────────────────────
  function scoreColor(s) {
    return s >= 60 ? 'text-red-400' : s >= 35 ? 'text-yellow-400' : 'text-green-400';
  }
  function scoreBarColor(s) {
    return s >= 60 ? '#f87171' : s >= 35 ? '#facc15' : '#4ade80';
  }

  // ── Render ────────────────────────────────────────────────────
  return (
    <div className="min-h-screen">
      {/* Header */}
      <header className="border-b border-gray-900 px-5 py-3 flex items-center justify-between sticky top-0 z-10" style={{ background: '#0d0d0d' }}>
        <div>
          <h1 className="text-xl font-bold neon-pink neon-flicker tracking-widest">◈ GAME MASTER ◈</h1>
          <p className="text-xs text-gray-700 mt-0.5">
            Peer ID: <span className="text-gray-500">{FACILITATOR_ID}</span>
          </p>
        </div>
        <div className="text-right space-y-1">
          <div className={`text-xs px-3 py-1 rounded-full border inline-block ${statusCls}`}>{statusText}</div>
          <div className="text-xs text-gray-600">{connected}/{total} players</div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 py-5">

        {/* ── VOTING PHASE ── */}
        {phase !== 'reveal' && (
          <div>
            {/* 7Cs control */}
            <section className="mb-6">
              <p className="text-xs uppercase tracking-widest text-gray-600 mb-3">Select Active Driver</p>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {SEVEN_CS.map(c => {
                  const done   = cur.completedCs.has(c.key);
                  const active = currentC === c.key;
                  return (
                    <button
                      key={c.key}
                      onClick={() => selectC(c.key)}
                      disabled={done}
                      className={[
                        'text-left px-3 py-2 rounded border text-sm transition',
                        done   ? 'opacity-40 border-gray-800 text-gray-600 cursor-not-allowed' :
                        active ? 'border-green-600 text-green-400 bg-green-950' :
                                 'border-gray-800 text-gray-500 hover:border-pink-700 hover:text-pink-400',
                      ].join(' ')}
                    >
                      <span className="font-bold">{c.key}</span>
                      {done && <span className="ml-1 text-yellow-500 text-xs">✓</span>}
                    </button>
                  );
                })}
              </div>

              {/* Buttons */}
              <div className="flex flex-wrap gap-3 mt-4">
                <button
                  onClick={handleNext}
                  disabled={!canNext}
                  className="px-5 py-2 text-sm border border-pink-800 text-pink-500 rounded hover:bg-pink-950 transition disabled:opacity-25 disabled:cursor-not-allowed"
                >
                  ▶ Next C
                </button>
                <button
                  onClick={handleReveal}
                  disabled={!canReveal}
                  className="px-5 py-2 text-sm border border-yellow-700 text-yellow-500 rounded hover:bg-yellow-950 transition disabled:opacity-25 disabled:cursor-not-allowed"
                >
                  ✦ Reveal Soul
                </button>
              </div>

              {/* Active C indicator */}
              {currentC && (
                <div className="mt-4 flex items-center gap-3 flex-wrap">
                  <span className="text-xs text-gray-600 uppercase tracking-widest">Active C:</span>
                  <span className="text-2xl font-bold neon-green">{currentC}</span>
                  <span className="text-sm text-gray-400">{stats.voted}/{stats.connected} ({stats.pct}%)</span>
                  <div className="w-40 h-2 bg-gray-800 rounded-full overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-500"
                      style={{ width: `${stats.pct}%`, background: '#00ff88' }}
                    />
                  </div>
                </div>
              )}
            </section>

            {/* Player grid */}
            <section>
              <p className="text-xs uppercase tracking-widest text-gray-600 mb-3">Player Grid</p>
              <div
                className="grid gap-3"
                style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(110px, 1fr))' }}
              >
                {total === 0 && (
                  <div className="col-span-full text-center py-16 text-gray-700">
                    <div className="text-5xl mb-3">○</div>
                    <p className="text-sm">Waiting for players…</p>
                    <p className="text-xs mt-1 text-gray-800">
                      Share <span className="text-gray-600">/participant</span> with your team
                    </p>
                  </div>
                )}
                {Object.entries(players).map(([id, p]) => {
                  const voted = currentC && p.votes[currentC];
                  const cardCls = [
                    'player-card border rounded p-2 text-center select-none',
                    !p.connected ? 'disconnected border-gray-800' :
                    voted        ? 'voted border-gray-800' :
                                   'border-gray-800',
                  ].join(' ');

                  return (
                    <div key={id} className={cardCls}>
                      <div className="text-xs text-gray-700">#{p.seat}</div>
                      <div className="text-sm font-bold mt-1 truncate">{esc(p.name)}</div>
                      <div className={`mt-1.5 text-xs ${!p.connected ? 'text-gray-700' : voted ? 'text-green-400 font-bold' : 'text-gray-700'}`}>
                        {!p.connected ? 'offline' : voted ? '✓ VOTED' : currentC ? '○ pending' : '—'}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          </div>
        )}

        {/* ── REVEAL PHASE ── */}
        {phase === 'reveal' && (
          <div>
            <h2 className="text-center text-2xl font-bold neon-pink neon-flicker mb-8 tracking-widest">◈ TEAM SOUL RADAR ◈</h2>
            <div className="grid md:grid-cols-2 gap-8 items-center max-w-4xl mx-auto">
              <canvas ref={chartRef} />
              <div>
                <p className="text-xs uppercase tracking-widest text-gray-600 mb-3">Score Breakdown</p>
                <div className="space-y-2">
                  {SEVEN_CS.map(c => {
                    const score = cur.scores[c.key] ?? 0;
                    return (
                      <div key={c.key} className="border border-gray-800 rounded px-3 py-2">
                        <div className="flex justify-between items-center">
                          <span className="text-sm text-gray-300">{c.key}</span>
                          <span className={`font-bold ${scoreColor(score)}`}>{score}%</span>
                        </div>
                        <div className="w-full h-1 bg-gray-800 rounded mt-1.5">
                          <div
                            className="h-full rounded transition-all"
                            style={{ width: `${score}%`, background: scoreBarColor(score) }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
                <p className="text-xs text-gray-700 mt-4">Higher % = more participants flagged it as a problem.</p>
              </div>
            </div>
            <div className="text-center mt-8 flex gap-4 justify-center">
              <button
                onClick={handleRestart}
                className="px-8 py-3 border border-pink-700 text-pink-400 rounded hover:bg-pink-950 transition text-sm tracking-widest"
              >
                ↺ NEW SESSION
              </button>
              <Link
                href="/"
                className="px-8 py-3 border border-gray-700 text-gray-500 rounded hover:border-gray-600 transition text-sm tracking-widest"
              >
                ← Home
              </Link>
            </div>
          </div>
        )}

      </main>
    </div>
  );
}
