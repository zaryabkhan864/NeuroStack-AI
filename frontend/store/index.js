import { configureStore, createAsyncThunk, createSlice } from '@reduxjs/toolkit';

async function api(path, options) {
  const res = await fetch(path, { headers: { 'Content-Type': 'application/json' }, ...options });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

export const sendMessage = createAsyncThunk('chat/send', async (text, { getState }) => {
  const history = getState().chat.messages
    .filter((m) => m.role === 'user' || m.role === 'assistant')
    .map(({ role, content }) => ({ role, content }));
  return api('/api/chat', { method: 'POST', body: JSON.stringify({ messages: [...history, { role: 'user', content: text }] }) });
});

export const confirmAction = createAsyncThunk('chat/confirm', async ({ actionId, body }) => (
  api(`/api/actions/${actionId}/confirm`, { method: 'POST', body: JSON.stringify(body || {}) })
));

export const fetchSystem = createAsyncThunk('system/fetch', () => api('/api/system'));
export const fetchHealth = createAsyncThunk('system/health', () => api('/api/health'));

let nextId = 1;
const chat = createSlice({
  name: 'chat',
  initialState: {
    messages: [{
      id: 0, role: 'assistant',
      content: 'Hi! I keep your PC fast and tidy. Ask me to clean your computer, delete temp files or find duplicate files.',
      cards: [],
    }],
    busy: false,
    results: {}, // actionId -> { status, result, error }
  },
  reducers: {},
  extraReducers: (b) => {
    b.addCase(sendMessage.pending, (s, a) => {
      s.busy = true;
      s.messages.push({ id: nextId++, role: 'user', content: a.meta.arg, cards: [] });
    });
    b.addCase(sendMessage.fulfilled, (s, a) => {
      s.busy = false;
      s.messages.push({ id: nextId++, role: 'assistant', content: a.payload.reply, cards: a.payload.cards || [] });
    });
    b.addCase(sendMessage.rejected, (s, a) => {
      s.busy = false;
      s.messages.push({ id: nextId++, role: 'error', content: a.error.message, cards: [] });
    });
    b.addCase(confirmAction.pending, (s, a) => { s.results[a.meta.arg.actionId] = { status: 'running' }; });
    b.addCase(confirmAction.fulfilled, (s, a) => { s.results[a.meta.arg.actionId] = { status: 'done', result: a.payload.result }; });
    b.addCase(confirmAction.rejected, (s, a) => { s.results[a.meta.arg.actionId] = { status: 'error', error: a.error.message }; });
  },
});

const system = createSlice({
  name: 'system',
  initialState: { status: null, health: null, offline: false },
  reducers: {},
  extraReducers: (b) => {
    b.addCase(fetchSystem.fulfilled, (s, a) => { s.status = a.payload; s.offline = false; });
    b.addCase(fetchSystem.rejected, (s) => { s.offline = true; });
    b.addCase(fetchHealth.fulfilled, (s, a) => { s.health = a.payload; s.offline = false; });
    b.addCase(fetchHealth.rejected, (s) => { s.offline = true; });
  },
});

export const makeStore = () => configureStore({ reducer: { chat: chat.reducer, system: system.reducer } });
