'use client';

import { useMemo, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { confirmAction } from '@/store';

const Panel = ({ title, right, children }) => (
  <section className="mt-3 rounded-xl border border-line bg-panel/80 p-4 animate-rise">
    <header className="mb-3 flex items-center justify-between gap-3">
      <h3 className="text-sm font-semibold text-slate-200">{title}</h3>
      {right}
    </header>
    {children}
  </section>
);

const Bar = ({ value, tone }) => {
  const color = tone || (value > 85 ? 'bg-bad' : value > 65 ? 'bg-warn' : 'bg-ok');
  return (
    <div className="h-2 w-full overflow-hidden rounded-full bg-line">
      <div className={`h-full ${color} transition-all duration-700`} style={{ width: `${Math.min(100, value)}%` }} />
    </div>
  );
};

function ResultNote({ actionId }) {
  const r = useSelector((s) => s.chat.results[actionId]);
  if (!r) return null;
  if (r.status === 'running') return <p className="mt-3 text-sm text-muted">Working on it…</p>;
  if (r.status === 'error') return <p className="mt-3 text-sm text-bad">{r.error}</p>;
  const x = r.result;
  return (
    <div className="mt-3 rounded-lg border border-ok/30 bg-ok/10 p-3 text-sm text-ok">
      {'recycled' in x
        ? <>Moved {x.recycled} file{x.recycled === 1 ? '' : 's'} to the Recycle Bin and freed {x.freed}. You can restore them from the Recycle Bin.</>
        : <>Freed {x.freed} by deleting {x.deleted.toLocaleString()} files.{x.skipped ? ` ${x.skipped.toLocaleString()} were in use and skipped.` : ''}{x.boost?.some((b) => b.ok) ? ' DNS cache flushed.' : ''}{x.recycleBinEmptied ? ' Recycle Bin emptied.' : ''}</>}
      {x.failed?.length > 0 && <p className="mt-1 text-warn">{x.failed.length} could not be moved.</p>}
    </div>
  );
}

export function StatusCard({ data }) {
  return (
    <Panel title="Your PC right now" right={<span className="text-xs text-muted">{data.os}</span>}>
      <div className="grid gap-4 sm:grid-cols-3">
        <div><div className="mb-1 flex justify-between text-xs"><span className="text-muted">CPU</span><b>{data.cpu.load}%</b></div><Bar value={data.cpu.load} /></div>
        <div><div className="mb-1 flex justify-between text-xs"><span className="text-muted">Memory</span><b>{data.memory.used} / {data.memory.total}</b></div><Bar value={data.memory.percent} /></div>
        {data.disk && <div><div className="mb-1 flex justify-between text-xs"><span className="text-muted">Disk {data.disk.mount}</span><b>{data.disk.free} free</b></div><Bar value={data.disk.percent} /></div>}
      </div>
    </Panel>
  );
}

export function JunkCard({ data, actionId }) {
  const dispatch = useDispatch();
  const done = useSelector((s) => s.chat.results[actionId]);
  const [picked, setPicked] = useState(() => new Set(data.categories.map((c) => c.id)));
  const [bin, setBin] = useState(false);
  const total = data.categories.filter((c) => picked.has(c.id)).reduce((s, c) => s + c.bytes, 0);
  const toggle = (id) => setPicked((p) => { const n = new Set(p); n.has(id) ? n.delete(id) : n.add(id); return n; });

  if (!data.categories.length) return <Panel title="Junk files">Nothing to clean. Your PC is already tidy.</Panel>;
  return (
    <Panel title="Junk and temporary files" right={<span className="font-mono text-lg font-bold text-brand">{data.total}</span>}>
      <ul className="divide-y divide-line">
        {data.categories.map((c) => (
          <li key={c.id}>
            <label className="flex cursor-pointer items-center gap-3 py-2 text-sm">
              <input type="checkbox" className="h-4 w-4 accent-brand" checked={picked.has(c.id)} onChange={() => toggle(c.id)} disabled={!!done} />
              <span className="flex-1">{c.label}</span>
              <span className="text-xs text-muted">{c.files.toLocaleString()} files</span>
              <span className="w-20 text-right font-mono">{c.size}</span>
            </label>
          </li>
        ))}
        {data.recycleBin?.bytes > 0 && (
          <li>
            <label className="flex cursor-pointer items-center gap-3 py-2 text-sm">
              <input type="checkbox" className="h-4 w-4 accent-bad" checked={bin} onChange={() => setBin(!bin)} disabled={!!done} />
              <span className="flex-1">Empty the Recycle Bin <span className="text-xs text-bad">(cannot be undone)</span></span>
              <span className="w-20 text-right font-mono">{data.recycleBin.size}</span>
            </label>
          </li>
        )}
      </ul>
      {!done && (
        <button
          type="button"
          disabled={!picked.size}
          onClick={() => dispatch(confirmAction({ actionId, body: { categories: [...picked], emptyRecycleBin: bin } }))}
          className="mt-3 w-full rounded-lg bg-brand px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-600 disabled:opacity-40"
        >
          Clean now · free about {fmt(total + (bin ? data.recycleBin?.bytes || 0 : 0))}
        </button>
      )}
      <ResultNote actionId={actionId} />
    </Panel>
  );
}

export function DuplicatesCard({ data, actionId }) {
  const dispatch = useDispatch();
  const done = useSelector((s) => s.chat.results[actionId]);
  const all = useMemo(() => data.groups.flatMap((g) => g.duplicates), [data.groups]);
  const [picked, setPicked] = useState(() => new Set(all));
  const [open, setOpen] = useState(() => new Set(data.groups.slice(0, 3).map((g) => g.id)));
  const sizeOf = useMemo(() => Object.fromEntries(data.groups.flatMap((g) => g.duplicates.map((d) => [d, g.size]))), [data.groups]);
  const selectedBytes = [...picked].reduce((s, p) => s + (sizeOf[p] || 0), 0);
  const toggle = (p) => setPicked((s) => { const n = new Set(s); n.has(p) ? n.delete(p) : n.add(p); return n; });

  if (!data.groups.length) {
    return <Panel title="Duplicate files">Checked {data.filesChecked.toLocaleString()} files in {data.folders.length} folder{data.folders.length === 1 ? '' : 's'}. No duplicates found.</Panel>;
  }
  return (
    <Panel title={`${data.duplicateCount} duplicate files in ${data.groups.length} groups`} right={<span className="font-mono text-lg font-bold text-brand">{data.wasted}</span>}>
      <p className="mb-2 text-xs text-muted">Searched: {data.folders.join(', ')}. The oldest copy of each file is kept (green). Untick any copy you want to keep.</p>
      <div className="scroll-thin max-h-80 space-y-2 overflow-auto pr-1">
        {data.groups.map((g) => (
          <div key={g.id} className="rounded-lg border border-line">
            <button type="button" onClick={() => setOpen((s) => { const n = new Set(s); n.has(g.id) ? n.delete(g.id) : n.add(g.id); return n; })} className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm">
              <span className="text-muted">{open.has(g.id) ? '▾' : '▸'}</span>
              <span className="flex-1 truncate">{basename(g.keep)}</span>
              <span className="text-xs text-muted">{g.duplicates.length + 1} copies · {g.sizeLabel} each</span>
            </button>
            {open.has(g.id) && (
              <ul className="border-t border-line px-3 py-2 font-mono text-xs">
                <li className="flex items-center gap-2 py-1 text-ok" title={g.keep}><span className="w-4">✓</span><span className="truncate">{g.keep}</span><span className="ml-auto shrink-0">keep</span></li>
                {g.duplicates.map((d) => (
                  <li key={d}>
                    <label className="flex cursor-pointer items-center gap-2 py-1 text-slate-300" title={d}>
                      <input type="checkbox" className="h-3.5 w-3.5 accent-brand" checked={picked.has(d)} onChange={() => toggle(d)} disabled={!!done} />
                      <span className="truncate">{d}</span>
                    </label>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ))}
      </div>
      {!done && (
        <button
          type="button"
          disabled={!picked.size}
          onClick={() => dispatch(confirmAction({ actionId, body: { paths: [...picked] } }))}
          className="mt-3 w-full rounded-lg bg-brand px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-600 disabled:opacity-40"
        >
          Move {picked.size} file{picked.size === 1 ? '' : 's'} to Recycle Bin · free {fmt(selectedBytes)}
        </button>
      )}
      <ResultNote actionId={actionId} />
    </Panel>
  );
}

export function ProcessesCard({ data }) {
  const max = Math.max(...data.map((p) => p.memBytes), 1);
  return (
    <Panel title="Programs using the most memory">
      <ul className="space-y-2 text-sm">
        {data.map((p) => (
          <li key={p.name} className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1">
            <span className="truncate">{p.name}{p.count > 1 && <span className="text-xs text-muted"> ×{p.count}</span>}</span>
            <span className="font-mono text-xs">{p.memory}</span>
            <div className="col-span-2"><Bar value={(p.memBytes / max) * 100} tone="bg-brand" /></div>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-xs text-muted">Close programs you are not using to free memory. NeuroStack never closes apps for you.</p>
    </Panel>
  );
}

export function StartupCard({ data }) {
  return (
    <Panel title={`${data.length} apps start with Windows`}>
      <ul className="grid gap-1 text-sm sm:grid-cols-2">{data.map((a) => <li key={a.name + a.location} className="truncate">• {a.name}</li>)}</ul>
      <p className="mt-3 text-xs text-muted">To speed up boot, open Task Manager → Startup apps and disable the ones you do not need.</p>
    </Panel>
  );
}

export function Card({ card }) {
  switch (card.type) {
    case 'status': return <StatusCard data={card.data} />;
    case 'junk': return <JunkCard data={card.data} actionId={card.actionId} />;
    case 'duplicates': return <DuplicatesCard data={card.data} actionId={card.actionId} />;
    case 'processes': return <ProcessesCard data={card.data} />;
    case 'startup': return <StartupCard data={card.data} />;
    default: return null;
  }
}

function basename(p) { return p.split(/[\\/]/).pop(); }
function fmt(b) {
  if (!b) return '0 B';
  const u = ['B', 'KB', 'MB', 'GB', 'TB']; const i = Math.min(Math.floor(Math.log(b) / Math.log(1024)), 4);
  return `${(b / 1024 ** i).toFixed(i ? 1 : 0)} ${u[i]}`;
}
