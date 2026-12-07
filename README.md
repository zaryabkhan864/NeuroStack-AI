<div align="center">
  <img src="frontend/public/icon.svg" width="72" alt="NeuroStack AI logo" />
  <h1>NeuroStack AI</h1>
  <p><b>A PC cleaner you can talk to.</b> Type “clean my computer” or “find duplicate files in Downloads” and NeuroStack scans your Windows PC, shows you what it found, and cleans up only after you confirm.</p>
  <p>
    <img alt="Next.js" src="https://img.shields.io/badge/Next.js-15-black?logo=next.js" />
    <img alt="Redux Toolkit" src="https://img.shields.io/badge/Redux_Toolkit-2-764abc?logo=redux" />
    <img alt="Node.js" src="https://img.shields.io/badge/Node.js-Express-3c873a?logo=node.js" />
    <img alt="OpenAI" src="https://img.shields.io/badge/OpenAI-function_calling-412991?logo=openai" />
    <img alt="Tailwind CSS" src="https://img.shields.io/badge/Tailwind_CSS-3-38bdf8?logo=tailwindcss" />
  </p>
</div>

![NeuroStack AI: clean my computer](docs/clean-my-computer.png)

## What it does

| You say | NeuroStack does |
|---|---|
| “Clean my computer”, “my laptop is slow”, “PC tez karo” | Full check-up: CPU, memory and disk, junk files, the programs using the most memory and the apps that start with Windows |
| “Delete temp files”, “clear cache” | Finds temporary files, browser caches (Chrome, Edge, Brave), crash dumps, error reports, old thumbnail caches and Windows Update leftovers |
| “Find duplicate files in Downloads”, “D:\Photos me duplicate files dhoondo” | Finds files with exactly the same content and suggests which copies to remove |
| “What is using my RAM?” | Lists the heaviest programs, grouped by app |
| “Show startup apps” | Lists apps that slow down boot |

It understands English, Urdu and Roman Urdu.

### Safe by design

- **Nothing is deleted without your click.** The AI can only scan. Every scan returns a card, and files are removed only when you press the button on that card.
- **Duplicates go to the Recycle Bin**, not straight to deletion, so you can restore anything. The oldest copy of each file is always kept, and you can untick any copy.
- **Only scanned files can be removed.** The server rejects any path that was not part of the scan you confirmed.
- **System folders are off-limits** (`C:\Windows`, `Program Files`, `ProgramData`, `AppData`).
- **Files used in the last hour are skipped**, because a running app may still need them. Locked files are skipped quietly.
- **Only your computer can reach it.** The server listens on `127.0.0.1` only.

## Screenshots

| Duplicate finder | After cleaning |
|---|---|
| ![Duplicate files card](docs/duplicates.png) | ![Cleaned junk files](docs/cleaned.png) |

![Home screen with live CPU, memory and disk gauges](docs/home.png)

<sub>Screenshots are from a test run on Linux. On Windows the same cards show `C:\Users\…` paths and also list startup apps.</sub>

## How it works

```
Browser (Next.js + Redux)  ──/api──▶  Local Node server (Express, 127.0.0.1:5050)
        ▲                                   │
        │  cards (scan results)             ├─ OpenAI function calling picks the tool
        └───────────────────────────────────┤     speed_up · scan_junk · find_duplicates
                                            │     system_status · top_processes · startup_apps
     "Clean now" / "Move to Recycle Bin"    │
        ───────────────────────────────▶    └─ POST /api/actions/:id/confirm  (the only route that changes files)
```

- **Duplicate detection** groups files by size, then by a SHA-256 of the first 64 KB, then confirms with a full SHA-256, so large folders are scanned quickly without false matches.
- **No API key?** NeuroStack falls back to a keyword router, so the common commands still work offline.
- A short history of clean-ups is saved in `%USERPROFILE%\.neurostack\history.json`.

## Run it on Windows

You need [Node.js 18 or newer](https://nodejs.org).

**Easiest:** double-click `start-neurostack.bat`. The first run installs everything, then the app opens at http://localhost:3000.

**From a terminal:**

```bash
git clone https://github.com/zaryabkhan864/NeuroStack-AI.git
cd NeuroStack-AI
npm install
copy .env.example .env      # then paste your OpenAI key into .env (optional)
npm run dev                 # API on :5050, app on http://localhost:3000
```

To clean `C:\Windows\Temp` and Windows Update downloads as well, start the terminal with **Run as administrator**. Without admin rights those folders are skipped.

### Settings (`.env`)

| Name | Default | What it is |
|---|---|---|
| `OPENAI_API_KEY` | empty | Turns on free-form chat. Leave empty for keyword mode. |
| `OPENAI_MODEL` | `gpt-4o-mini` | Any OpenAI chat model that supports tools |
| `PORT` | `5050` | Port of the local API |

## Project structure

```
NeuroStack-AI/
├── backend/
│   ├── src/
│   │   ├── server.js          # Express routes, binds to 127.0.0.1
│   │   ├── agent.js           # OpenAI function calling + offline keyword router
│   │   ├── tools/
│   │   │   ├── junk.js        # temp files, caches, crash dumps, DNS flush
│   │   │   ├── duplicates.js  # size → partial hash → full hash, Recycle Bin
│   │   │   └── system.js      # CPU, memory, disk, heavy programs, startup apps
│   │   └── lib/               # pending actions, history, safe file walking
│   └── test/                  # node:test unit tests
├── frontend/
│   ├── app/                   # Next.js App Router pages
│   ├── components/Cards.js    # status, junk, duplicates, processes, startup cards
│   └── store/                 # Redux Toolkit slices and thunks
├── docs/                      # screenshots
└── start-neurostack.bat       # one-click start on Windows
```

## Tests

```bash
npm test
```

Covers duplicate detection (including files that share the first 64 KB but differ later), the system-folder guard, the “only scanned files” rule and the command router.

## Roadmap

- Large-file finder (“what is taking space on my D drive?”)
- Scheduled weekly clean-up
- Packaged Windows installer (Electron)

---

Built by [Muhammad Zaryab Khan](https://github.com/zaryabkhan864).
