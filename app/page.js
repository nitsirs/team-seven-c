import Link from 'next/link';

export default function Home() {
  return (
    <main className="min-h-screen flex flex-col items-center justify-center gap-10 p-8">
      <div className="text-center">
        <h1 className="text-4xl font-bold neon-pink neon-flicker tracking-widest mb-2">◈ 7Cs ◈</h1>
        <p className="text-gray-600 text-sm tracking-widest uppercase">Team Soul Diagnostic</p>
      </div>

      <div className="flex flex-col gap-4 w-full max-w-xs slide-up">
        <Link
          href="/facilitator"
          className="block text-center py-4 border border-pink-700 text-pink-400 rounded text-sm uppercase tracking-widest hover:bg-pink-950 transition"
        >
          ◈ Game Master
          <span className="block text-xs text-gray-600 mt-1 normal-case tracking-normal">Open on facilitator laptop</span>
        </Link>
        <Link
          href="/participant"
          className="block text-center py-4 border border-gray-700 text-gray-400 rounded text-sm uppercase tracking-widest hover:border-pink-800 hover:text-pink-500 transition"
        >
          ○ Player
          <span className="block text-xs text-gray-700 mt-1 normal-case tracking-normal">Open on participant phone</span>
        </Link>
      </div>

      <p className="text-xs text-gray-800 text-center max-w-xs">
        Both devices must be on the same network or the facilitator must be reachable via the internet.
      </p>
    </main>
  );
}
