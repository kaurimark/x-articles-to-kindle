const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync(require.resolve('../extension/page-scripts.js'), 'utf8');

function post(id, article = false) {
  const link = { getAttribute: () => '/u/status/' + id, innerText: 'Article\nTitle ' + id };
  return {
    card: article && link,
    querySelectorAll: () => [link],
    querySelector: () => null,
  };
}

async function scan(frame, reply = () => ({ stop: false })) {
  const messages = [];
  let tick = 0, page = frame(0, 0);
  const window = {
    innerHeight: 100, scrollY: 0,
    scrollBy(_, dy) {
      assert.ok(dy > 0 && dy < 100);
      if (!page.blocked) this.scrollY = Math.min(this.scrollY + dy, page.height - 100);
    },
  };
  const result = await vm.runInNewContext(source + '\npageScanBookmarks("run")', {
    window, URL, NodeFilter: { SHOW_TEXT: 4 },
    location: new URL('https://x.com/i/bookmarks'),
    document: {
      documentElement: { get scrollHeight() { return page.height || 100; } },
      querySelectorAll: () => page.posts,
      querySelector: (selector) => selector.includes('progressbar') ? page.loading : page.failed,
      createTreeWalker({ card }) {
        let node = card && { nodeValue: 'Article', parentElement: { closest: () => card } };
        return { nextNode() { const n = node; node = null; return n; } };
      },
    },
    setTimeout(resolve) {
      if (++tick > 4000) throw new Error('Scan never settled');
      page = frame(tick, window.scrollY);
      resolve();
    },
    chrome: { runtime: { async sendMessage(message) {
      messages.push(structuredClone(message));
      return reply(message);
    } } },
  });
  return { result: structuredClone(result), messages };
}

test('streams overlapping virtualized posts once across long gaps and delayed pagination', async () => {
  const { result, messages } = await scan((tick, y) => {
    const i = y / 65;
    const row = (n) => post(n, n < 120 || n === 2101);
    return { height: 100 + 65 * (tick < 2109 ? 2099 : 2100), posts: [row(i), row(i + 1)] };
  });
  assert.deepEqual(result, { scanned: 2102 });
  assert.equal(messages.at(-1).scanned, 2102);
  assert.ok(messages.every(m => m.token === 'run' && m.items.length <= 4));
  const items = messages.flatMap(m => m.items);
  assert.deepEqual(items.map(i => i.id), [...Array.from({ length: 120 }, (_, i) => String(i)), '2101']);
  assert.deepEqual(items.at(-1), { id: '2101', title: 'Title 2101', url: 'https://x.com/u/status/2101' });
});

test('awaits stop even while waiting for the initial timeline', async () => {
  const { result, messages } = await scan(() => ({ posts: [] }), () => ({ stop: true }));
  assert.deepEqual(result, { scanned: 0, stopped: true });
  assert.equal(messages.length, 1);
});

test('reports stuck loading, blocked scrolling and page errors with partial progress', async () => {
  for (const state of [{ loading: true }, { height: 500, blocked: true }, { failed: true }]) {
    const { result, messages } = await scan(() => ({ posts: [post(1, true)], ...state }));
    assert.match(result.error, /stalled|could not load/);
    assert.equal(result.scanned, 1);
    assert.equal(messages.flatMap(m => m.items).length, 1);
  }
});

test('reports lost acknowledgements', async () => {
  const { result } = await scan(() => ({ posts: [post(1)] }), () => undefined);
  assert.match(result.error, /acknowledged/);
});
