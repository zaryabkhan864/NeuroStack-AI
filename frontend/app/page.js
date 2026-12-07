'use client';

import { useEffect, useRef, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { fetchHealth, fetchSystem, sendMessage } from '@/store';
import { Card } from '@/components/Cards';

const SUGGESTIONS = [
  'Clean my computer',
  'Delete temp files',
  'Find duplicate files in Downloads',
  'What is using my RAM?',
  'Show startup apps',
];

function Gauge({ label, value, sub }) {
  const r = 26; const c = 2 * Math.PI * r;
  const color = value > 85 ? '#f87171' : value > 65 ? '#fbbf24' : '#34d399';
  return (
    <div className="flex items-center gap-3">
      <svg width="64" height="64" viewBox="0 0 64 64" className="-rotate-90">
        <circle cx="32" cy="32" r={r} stroke="#1f2738" strokeWidth="6" fill="none" />
        <circle cx="32" cy="32" r={r} stroke={color} strokeWidth="6" fill="none" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c - (c * (value || 0)) / 100} style={{ transition: 'stroke-dashoffset .8s ease' }} />
      </svg>
      <div>
        <div className="font-mono text-lg font-bold">{value ?? '–'}%</div>
        <div className="text-xs text-muted">{label}</div>
        {sub && <div className="text-[11px] text-muted">{sub}</div>}
      </div>
    </div>
  );
}

function Sidebar() {
  const { status, health, offline } = useSelector((s) => s.system);
  return (
    <aside className="space-y-4">
      <div className="flex items-center gap-3">
        <img src="/icon.svg" alt="" className="h-10 w-10" />
        <div>
          <h1 className="text-lg font-bold leading-tight">NeuroStack AI</h1>
          <p className="text-xs text-muted">PC cleaner you can talk to</p>
        </div>
      </div>
      <div className="space-y-4 rounded-xl border border-line bg-panel/80 p-4">
        <Gauge label="CPU" value={status?.cpu.load} />
        <Gauge label="Memory" value={status?.memory.percent} sub={status && `${status.memory.used} of ${status.memory.total}`} />
        {status?.disk && <Gauge label={`Disk ${status.disk.mount}`} value={status.disk.percent} sub={`${status.disk.free} free`} />}
      </div>
      <div className="rounded-xl border border-line bg-panel/80 p-4 text-xs text-muted">
        {offline ? (
          <p className="text-bad">Cannot reach the NeuroStack server. Run <code className="text-slate-300">npm run dev</code> in the project folder.</p>
        ) : (
          <>
            <p><span className={`mr-2 inline-block h-2 w-2 rounded-full ${health?.ai ? 'bg-ok' : 'bg-warn'}`} />{health?.ai ? 'AI mode (OpenAI)' : 'Keyword mode: add an OpenAI key for free-form chat'}</p>
            <p className="mt-2">Nothing is deleted without your confirmation. Duplicates go to the Recycle Bin.</p>
          </>
        )}
      </div>
    </aside>
  );
}

export default function Home() {
  const dispatch = useDispatch();
  const { messages, busy } = useSelector((s) => s.chat);
  const [text, setText] = useState('');
  const end = useRef(null);

  useEffect(() => {
    dispatch(fetchHealth());
    dispatch(fetchSystem());
    const t = setInterval(() => dispatch(fetchSystem()), 5000);
    return () => clearInterval(t);
  }, [dispatch]);

  useEffect(() => { end.current?.scrollIntoView({ behavior: 'smooth' }); }, [messages, busy]);

  const send = (msg) => {
    const m = (msg ?? text).trim();
    if (!m || busy) return;
    setText('');
    dispatch(sendMessage(m));
  };

  return (
    <main className="mx-auto grid min-h-screen max-w-6xl gap-6 px-4 py-6 lg:grid-cols-[260px_1fr]">
      <Sidebar />
      <section className="flex h-[80vh] flex-col rounded-2xl border border-line bg-panel/40 lg:h-[calc(100vh-3rem)]">
        <div className="scroll-thin flex-1 space-y-5 overflow-y-auto p-4 sm:p-6">
          {messages.map((m) => (
            <div key={m.id} className={`animate-rise ${m.role === 'user' ? 'flex justify-end' : ''}`}>
              {m.role === 'user' ? (
                <p className="max-w-[80%] rounded-2xl rounded-br-md bg-brand px-4 py-2.5 text-sm text-white">{m.content}</p>
              ) : (
                <div className="max-w-full">
                  <p className={`text-sm leading-relaxed ${m.role === 'error' ? 'text-bad' : 'text-slate-200'}`}>{m.content}</p>
                  {m.cards.map((c, i) => <Card key={c.actionId || `${m.id}-${i}`} card={c} />)}
                </div>
              )}
            </div>
          ))}
          {busy && (
            <div className="flex items-center gap-2 text-sm text-muted">
              <span className="h-2 w-2 animate-ping rounded-full bg-brand" /> Scanning your PC…
            </div>
          )}
          <div ref={end} />
        </div>
        <div className="border-t border-line p-3 sm:p-4">
          <div className="mb-3 flex flex-wrap gap-2">
            {SUGGESTIONS.map((s) => (
              <button key={s} type="button" onClick={() => send(s)} disabled={busy} className="rounded-full border border-line px-3 py-1 text-xs text-muted transition hover:border-brand hover:text-slate-100 disabled:opacity-40">{s}</button>
            ))}
          </div>
          <form onSubmit={(e) => { e.preventDefault(); send(); }} className="flex gap-2">
            <input
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder='Try "clean my computer" or "find duplicate files in D:\Photos"'
              className="flex-1 rounded-xl border border-line bg-bg px-4 py-3 text-sm outline-none transition focus:border-brand"
              aria-label="Message"
            />
            <button type="submit" disabled={busy || !text.trim()} className="rounded-xl bg-brand px-5 text-sm font-semibold text-white transition hover:bg-brand-600 disabled:opacity-40">Send</button>
          </form>
        </div>
      </section>
    </main>
  );
}
