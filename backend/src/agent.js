import OpenAI from 'openai';
import { scanJunk, recycleBinSize } from './tools/junk.js';
import { findDuplicates } from './tools/duplicates.js';
import { systemStatus, topProcesses, startupApps } from './tools/system.js';
import { createAction } from './lib/actions.js';

const SYSTEM_PROMPT = `You are NeuroStack, a friendly assistant that keeps the user's Windows PC fast and tidy.
You can look at the system, scan for junk and temporary files, find duplicate files, and list heavy programs and startup apps.
Rules:
- Scanning is safe. Deleting is never done by you: scan tools return a summary and the app shows the user a confirm card.
  Tell the user to review the card and press the button to clean. Never claim files were deleted.
- "Clean my computer", "speed up my PC", "my laptop is slow" → use speed_up.
- "Delete temp files", "clear cache", "remove junk" → use scan_junk.
- "Find / delete duplicate files" → use find_duplicates, passing any folder the user named (e.g. "Downloads", "D:\\\\Photos").
- Keep replies short (2–4 sentences), plain words, and give sizes in MB/GB.
- Reply in the same language the user writes in (English, Urdu or Roman Urdu).`;

const TOOLS = [
  { type: 'function', function: { name: 'speed_up', description: 'Full check-up: system status, junk scan, heavy programs and startup apps. Use for "clean my computer" or "speed up my PC".', parameters: { type: 'object', properties: {} } } },
  { type: 'function', function: { name: 'scan_junk', description: 'Scan temporary files, caches, crash dumps and other junk that can be deleted safely.', parameters: { type: 'object', properties: {} } } },
  {
    type: 'function',
    function: {
      name: 'find_duplicates',
      description: 'Find files with identical content. Results go to a confirm card; duplicates are moved to the Recycle Bin only after the user confirms.',
      parameters: {
        type: 'object',
        properties: {
          folders: { type: 'array', items: { type: 'string' }, description: 'Folders to search, e.g. ["Downloads"] or ["D:\\\\Photos"]. Leave empty for Downloads, Documents, Desktop, Pictures, Videos and Music.' },
          min_size_kb: { type: 'number', description: 'Ignore files smaller than this. Default 1.' },
        },
      },
    },
  },
  { type: 'function', function: { name: 'system_status', description: 'CPU load, memory use and free disk space.', parameters: { type: 'object', properties: {} } } },
  { type: 'function', function: { name: 'top_processes', description: 'Programs using the most memory right now.', parameters: { type: 'object', properties: {} } } },
  { type: 'function', function: { name: 'startup_apps', description: 'Apps that start automatically with Windows.', parameters: { type: 'object', properties: {} } } },
];

/**
 * Runs one tool. Returns { summary } for the model and { card } for the UI.
 */
export async function runTool(name, args = {}) {
  switch (name) {
    case 'system_status': {
      const s = await systemStatus();
      return { summary: s, card: { type: 'status', data: s } };
    }
    case 'scan_junk': {
      const [junk, bin] = await Promise.all([scanJunk(), recycleBinSize()]);
      const actionId = createAction('clean_junk', { categories: junk.categories.map((c) => c.id) });
      return {
        summary: { total: junk.total, files: junk.totalFiles, top: junk.categories.slice(0, 5).map((c) => `${c.label}: ${c.size}`), recycleBin: bin?.size },
        card: { type: 'junk', actionId, data: { ...junk, recycleBin: bin } },
      };
    }
    case 'find_duplicates': {
      const dup = await findDuplicates({ folders: args.folders, minSizeKB: args.min_size_kb ?? 1 });
      const allowed = dup.groups.flatMap((g) => g.duplicates);
      const actionId = allowed.length ? createAction('recycle_duplicates', { allowed }) : null;
      return {
        summary: { folders: dup.folders, filesChecked: dup.filesChecked, groups: dup.groups.length, duplicates: dup.duplicateCount, wasted: dup.wasted },
        card: { type: 'duplicates', actionId, data: { ...dup, groups: dup.groups.slice(0, 200) } },
      };
    }
    case 'top_processes': {
      const p = await topProcesses();
      return { summary: p.map((x) => `${x.name}: ${x.memory}`), card: { type: 'processes', data: p } };
    }
    case 'startup_apps': {
      const a = await startupApps();
      return { summary: a.map((x) => x.name), card: { type: 'startup', data: a } };
    }
    case 'speed_up': {
      const [status, junk, procs, startup] = await Promise.all([
        runTool('system_status'), runTool('scan_junk'), runTool('top_processes'), runTool('startup_apps'),
      ]);
      return {
        summary: { status: status.summary, junk: junk.summary, heavyApps: procs.summary.slice(0, 4), startupCount: startup.summary.length },
        cards: [status.card, junk.card, procs.card, ...(startup.card.data.length ? [startup.card] : [])],
      };
    }
    default:
      throw new Error(`Unknown tool ${name}`);
  }
}

/* ---------- without an API key: a small keyword router ---------- */
export function routeOffline(text) {
  const t = text.toLowerCase();
  // Every folder the user mentions: known names ("Downloads", "photos") or full paths ("D:\\Photos").
  const paths = text.match(/[a-z]:\\[^\s,"']*/gi) || [];
  const rest = paths.reduce((acc, p) => acc.replace(p, ' '), text);
  const folders = [...new Set([
    ...paths,
    ...(rest.match(/\b(downloads|documents|desktop|pictures|photos|videos|music)\b/gi) || []).map((f) => f.toLowerCase()),
  ])];
  if (/duplicat|same files|double files|copy files|dubara|copies/.test(t)) {
    return { tool: 'find_duplicates', args: folders.length ? { folders } : {} };
  }
  if (/temp|junk|cache|kachra/.test(t)) return { tool: 'scan_junk' };
  if (/startup|start up|boot/.test(t)) return { tool: 'startup_apps' };
  if (/process|ram|memory|heavy|task/.test(t)) return { tool: 'top_processes' };
  if (/status|cpu|disk|space|health/.test(t)) return { tool: 'system_status' };
  if (/clean|speed|slow|fast|tez|saaf|optimi/.test(t)) return { tool: 'speed_up' };
  return null;
}

function offlineReply(tool, summary) {
  switch (tool) {
    case 'speed_up':
      return `I checked your PC. ${summary.junk.total} of junk can be removed, and your heaviest apps are listed below. Review the cards and press "Clean now" when you are ready.`;
    case 'scan_junk':
      return `Found ${summary.total} of temporary files and cache (${summary.files} files). Press "Clean now" to delete them.`;
    case 'find_duplicates':
      return summary.duplicates
        ? `Checked ${summary.filesChecked} files and found ${summary.duplicates} duplicates wasting ${summary.wasted}. The oldest copy of each file is kept. Untick anything you want to keep, then press "Move to Recycle Bin".`
        : `Checked ${summary.filesChecked} files. No duplicates found.`;
    case 'system_status':
      return 'Here is how your PC is doing right now.';
    case 'top_processes':
      return 'These programs are using the most memory. Closing the ones you are not using frees RAM.';
    case 'startup_apps':
      return 'These apps start with Windows. Turning off the ones you do not need (Task Manager → Startup) makes boot faster.';
    default:
      return 'Done.';
  }
}

const HELP = 'Try: "clean my computer", "delete temp files", "find duplicate files in Downloads", "what is using my RAM?" or "show startup apps".';

export async function chat(messages) {
  const last = messages[messages.length - 1]?.content || '';

  if (!process.env.OPENAI_API_KEY) {
    const route = routeOffline(last);
    if (!route) return { reply: `I can help keep your PC fast. ${HELP}`, cards: [], mode: 'offline' };
    const out = await runTool(route.tool, route.args);
    return { reply: offlineReply(route.tool, out.summary), cards: out.cards || [out.card], mode: 'offline' };
  }

  const client = new OpenAI();
  const model = process.env.OPENAI_MODEL || 'gpt-4o-mini';
  const convo = [{ role: 'system', content: SYSTEM_PROMPT }, ...messages.slice(-12).map((m) => ({ role: m.role, content: m.content }))];
  const cards = [];

  for (let step = 0; step < 4; step += 1) {
    const res = await client.chat.completions.create({ model, messages: convo, tools: TOOLS, temperature: 0.3 });
    const msg = res.choices[0].message;
    if (!msg.tool_calls?.length) return { reply: msg.content, cards, mode: 'ai' };
    convo.push(msg);
    for (const call of msg.tool_calls) {
      let args = {};
      try { args = JSON.parse(call.function.arguments || '{}'); } catch { /* empty */ }
      let content;
      try {
        const out = await runTool(call.function.name, args);
        cards.push(...(out.cards || [out.card]));
        content = JSON.stringify(out.summary);
      } catch (e) {
        content = JSON.stringify({ error: e.message });
      }
      convo.push({ role: 'tool', tool_call_id: call.id, content });
    }
  }
  return { reply: 'Here is what I found.', cards, mode: 'ai' };
}
