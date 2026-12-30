// Runs the real background.js against a small fake of the Chrome API.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';

const code = readFileSync(new URL('../background.js', import.meta.url), 'utf8');
const MINUTE = 60000;

function browser() {
  const world = {
    now: 1_800_000_000_000, stored: {}, alarms: {}, idle: 'active', notes: [],
    windows: { 1: { id: 1, state: 'maximized' }, 2: { id: 2, state: 'normal' } },
    tabs: [
      { id: 10, windowId: 1, active: true, url: 'https://work.example/' },
      { id: 11, windowId: 1, active: false, url: 'https://news.example/' },
      { id: 12, windowId: 1, active: false, url: 'chrome://settings/' },
    ],
  };
  const events = {};
  const event = (name) => ({ addListener: (fn) => { events[name] = fn; } });
  const chrome = {
    storage: { local: {
      get: async (defaults) => Object.fromEntries(
        Object.entries(defaults).map(([key, value]) => [key, key in world.stored ? world.stored[key] : value])),
      set: async (patch) => { Object.assign(world.stored, structuredClone(patch)); },
    } },
    alarms: {
      create: (name, options) => { world.alarms[name] = options; },
      clear: async (name) => delete world.alarms[name],
      clearAll: async () => { world.alarms = {}; },
      onAlarm: event('alarm'),
    },
    windows: {
      WINDOW_ID_NONE: -1,
      get: async (id) => world.windows[id],
      update: async (id, patch) => Object.assign(world.windows[id], patch),
      onRemoved: event('windowRemoved'), onFocusChanged: event('windowFocus'), onBoundsChanged: event('bounds'),
    },
    tabs: {
      get: async (id) => world.tabs.find((tab) => tab.id === id),
      query: async (q) => world.tabs.filter((tab) =>
        (q.windowId == null || tab.windowId === q.windowId) && (!q.active || tab.active)),
      update: async (id, patch) => {
        const tab = world.tabs.find((t) => t.id === id);
        if (patch.active) world.tabs.forEach((t) => { if (t.windowId === tab.windowId) t.active = false; });
        return Object.assign(tab, patch);
      },
      sendMessage: async () => {},
      onActivated: event('tabActivated'), onRemoved: event('tabRemoved'), onUpdated: event('tabUpdated'),
      onCreated: event('tabCreated'),
    },
    action: { setBadgeText: async ({ text }) => { world.badge = text; }, setBadgeBackgroundColor: async () => {} },
    notifications: { create: (note) => world.notes.push(note.title) },
    runtime: {
      getURL: (path) => path, onStartup: event('startup'), onInstalled: event('installed'), onMessage: event('message'),
    },
    scripting: { executeScript: async () => {} },
    idle: { queryState: async () => world.idle },
  };
  class FakeDate extends Date { static now() { return world.now; } }
  vm.runInNewContext(code, { chrome, Date: FakeDate, console });

  world.fire = (name, ...args) => events[name](...args);
  world.send = (message) => new Promise((resolve) => events.message(message, {}, resolve));
  world.start = () => world.send({ type: 'START', tabId: 10, windowId: 1, taskLabel: 'Write the report' });
  world.activeTab = () => world.tabs.find((tab) => tab.active).id;
  world.wait = (minutes) => { world.now += minutes * MINUTE; };
  return world;
}

test('starting locks the window and the tab for 25 minutes', async () => {
  const b = browser();
  assert.equal((await b.start()).ok, true);
  assert.equal(b.stored.phase, 'FOCUS');
  assert.equal(b.windows[1].state, 'fullscreen');
  assert.equal(b.alarms.focusSprint.when - b.now, 25 * MINUTE);
  assert.equal((await b.start()).ok, false, 'a second session cannot start on top');
});

test('Chrome system pages are refused, because the timer cannot be shown there', async () => {
  const b = browser();
  const answer = await b.send({ type: 'START', tabId: 12, windowId: 1 });
  assert.equal(answer.ok, false);
  assert.equal(b.windows[1].state, 'maximized');
});

test('switching tab or leaving fullscreen during focus is undone', async () => {
  const b = browser();
  await b.start();
  await b.tabs.forEach((tab) => { tab.active = tab.id === 11; });
  await b.fire('tabActivated', { tabId: 11, windowId: 1 });
  assert.equal(b.activeTab(), 10);
  b.windows[1].state = 'maximized';
  await b.fire('bounds', b.windows[1]);
  assert.equal(b.windows[1].state, 'fullscreen');
});

test('25 minutes lead to a free break, and the break leads back to focus', async () => {
  const b = browser();
  await b.start();
  b.wait(25);
  await b.fire('alarm', { name: 'focusSprint' });
  assert.equal(b.stored.phase, 'BREAK');
  assert.equal(b.stored.sprintCount, 1);
  assert.equal(b.windows[1].state, 'maximized');
  b.wait(5);
  await b.fire('alarm', { name: 'breakSprint' });
  assert.equal(b.stored.phase, 'FOCUS');
  assert.equal(b.windows[1].state, 'fullscreen');
});

test('a break that ends at an empty desk goes on hold instead of locking', async () => {
  const b = browser();
  await b.start();
  await b.fire('alarm', { name: 'focusSprint' });
  b.idle = 'idle';
  await b.fire('alarm', { name: 'breakSprint' });
  assert.equal(b.stored.phase, 'HOLD');
  assert.notEqual(b.windows[1].state, 'fullscreen');
});

test('hold stops the clock and resume gives back the time that was left', async () => {
  const b = browser();
  await b.start();
  b.wait(10);
  await b.send({ type: 'HOLD' });
  assert.deepEqual(b.alarms, {});
  b.wait(600);
  await b.send({ type: 'RESUME' });
  assert.equal(b.alarms.focusSprint.when - b.now, 15 * MINUTE);
  b.wait(15);
  await b.send({ type: 'FINISH' });
  assert.equal(b.stored.phase, 'IDLE');
  assert.equal(b.stored.sessionLog[0].focusMs, 25 * MINUTE);
  assert.equal(b.stored.sessionLog[0].outcome, 'FINISHED');
});

test('closing the locked tab moves the lock, closing the window ends it', async () => {
  const b = browser();
  await b.start();
  b.tabs.splice(0, 1);
  await b.fire('tabRemoved', 10, { isWindowClosing: false });
  assert.equal(b.stored.lockedTabId, 11);
  await b.fire('windowRemoved', 1);
  assert.equal(b.stored.phase, 'IDLE');
  assert.equal(b.stored.sessionLog[0].outcome, 'ABANDONED');
});

test('a browser restart releases the lock and keeps the record', async () => {
  const b = browser();
  await b.start();
  b.wait(3);
  await b.fire('startup');
  assert.equal(b.stored.phase, 'IDLE');
  assert.equal(b.stored.sessionLog[0].task, 'Write the report');
});
