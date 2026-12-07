import si from 'systeminformation';
import { exec } from 'node:child_process';
import { promisify } from 'node:util';
import { formatBytes, isWindows } from '../lib/fsutil.js';

const run = promisify(exec);

export async function systemStatus() {
  const [load, mem, disks, osInfo, cpu] = await Promise.all([
    si.currentLoad(), si.mem(), si.fsSize(), si.osInfo(), si.cpu(),
  ]);
  const main = disks.find((d) => /^c:?/i.test(d.mount)) || disks.find((d) => d.mount === '/') || disks[0];
  return {
    os: `${osInfo.distro} ${osInfo.release}`.trim(),
    cpu: { model: `${cpu.manufacturer} ${cpu.brand}`.trim(), cores: cpu.cores, load: Math.round(load.currentLoad) },
    memory: {
      used: formatBytes(mem.active), total: formatBytes(mem.total),
      percent: Math.round((mem.active / mem.total) * 100),
    },
    disk: main ? {
      mount: main.mount, free: formatBytes(main.available), total: formatBytes(main.size),
      percent: Math.round(main.use),
    } : null,
  };
}

/** Programs using the most memory right now. */
export async function topProcesses(limit = 8) {
  const { list } = await si.processes();
  const merged = new Map();
  for (const p of list) {
    const key = p.name.toLowerCase();
    const cur = merged.get(key) || { name: p.name, memBytes: 0, cpu: 0, count: 0, pids: [] };
    cur.memBytes += p.memRss * 1024; cur.cpu += p.cpu; cur.count += 1; cur.pids.push(p.pid);
    merged.set(key, cur);
  }
  return [...merged.values()]
    .sort((a, b) => b.memBytes - a.memBytes)
    .slice(0, limit)
    .map((p) => ({ ...p, memory: formatBytes(p.memBytes), cpu: Math.round(p.cpu) }));
}

/** Apps that start with Windows; fewer of these means a faster boot. */
export async function startupApps() {
  if (!isWindows) return [];
  try {
    const { stdout } = await run('powershell -NoProfile -Command "Get-CimInstance Win32_StartupCommand | Select-Object Name,Command,Location | ConvertTo-Json -Compress"');
    const data = JSON.parse(stdout || '[]');
    return (Array.isArray(data) ? data : [data]).map((d) => ({ name: d.Name, location: d.Location }));
  } catch { return []; }
}
