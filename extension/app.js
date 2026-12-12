// Daily batch page. Everything runs only when you click a button.
const $ = (id) => document.getElementById(id);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (msg) => { $('log').textContent += `${new Date().toLocaleTimeString()}  ${msg}\n`; $('log').scrollTop = 1e9; };
const HOSTS = { origins: ['https://x.com/*', 'https://pbs.twimg.com/*'] };

let found = []; // [{id, url, title}]

async function getDone() { return (await chrome.storage.local.get('done')).done || {}; }
async function showHistory() { $('hist').textContent = `${Object.keys(await getDone()).length} articles already sent.`; }

// Firefox asks for site access at runtime; Chrome grants it at install.
async function ensureAccess() {
  if (await chrome.permissions.contains(HOSTS)) return true;
  return chrome.permissions.request(HOSTS);
}

// Open a tab, wait for it to load, run `func` in it, close it.
async function runInTab(url, func, args = []) {
  const tab = await chrome.tabs.create({ url, active: true }); // X renders lazily in hidden tabs
  try {
    for (let i = 0; i < 60; i++) {
      const t = await chrome.tabs.get(tab.id);
      if (t.status === 'complete') break;
      await sleep(500);
    }
    const [res] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func, args });
    return res?.result;
  } finally {
    await chrome.tabs.remove(tab.id).catch(() => {});
  }
}

async function backToApp() {
  const me = await chrome.tabs.getCurrent();
  if (me) await chrome.tabs.update(me.id, { active: true });
}

$('scan').onclick = async () => {
  if (!(await ensureAccess())) return log('Need access to x.com to continue.');
  $('scan').disabled = $('build').disabled = true;
  log('Opening bookmarks…');
  try {
    const done = await getDone();
    const res = await runInTab('https://x.com/i/bookmarks', pageScanBookmarks, [Object.keys(done), 25, 5]);
    await backToApp();
    if (!res || res.error) { log('Scan failed: ' + (res?.error || 'no result')); return; }
    found = res.items;
    $('list').innerHTML = '';
    for (const it of found) {
      const l = document.createElement('label');
      const cb = Object.assign(document.createElement('input'), { type: 'checkbox', checked: true, value: it.id });
      l.append(cb, ' ', it.title, ' ');
      const a = Object.assign(document.createElement('a'), { href: it.url, target: '_blank', textContent: '↗' });
      l.append(a);
      $('list').append(l);
    }
    log(found.length ? `Found ${found.length} new article(s).` : 'No new articles in bookmarks.');
    $('build').disabled = !found.length;
  } finally {
    $('scan').disabled = false;
  }
};

$('build').onclick = async () => {
  if (!(await ensureAccess())) return;
  const picked = new Set([...$('list').querySelectorAll('input:checked')].map((c) => c.value));
  const max = Math.max(1, +$('max').value || 15);
  const delay = Math.max(3, +$('delay').value || 8) * 1000;
  const todo = found.filter((f) => picked.has(f.id)).slice(0, max);
  if (!todo.length) return log('Nothing selected.');
  $('scan').disabled = $('build').disabled = true;

  const articles = [], okIds = [];
  try {
    for (let i = 0; i < todo.length; i++) {
      const it = todo[i];
      log(`(${i + 1}/${todo.length}) ${it.title}`);
      const res = await runInTab(it.url, pageExtractArticle).catch((e) => ({ error: String(e) }));
      if (!res || res.error) log('  skipped: ' + (res?.error || 'no result'));
      else { articles.push(res); okIds.push(it.id); }
      if (i < todo.length - 1) await sleep(delay + Math.random() * 3000); // be gentle with X
    }
    await backToApp();
    if (!articles.length) return log('No articles extracted. Nothing downloaded.');

    const date = new Date().toISOString().slice(0, 10);
    log('Building EPUB…');
    const bytes = await EPUB.build({
      bookTitle: `X Articles ${date}`,
      date,
      uuid: crypto.randomUUID(),
      articles,
      fetchImage: async (url) => {
        const r = await fetch(url, { credentials: 'omit' });
        return r.ok ? new Uint8Array(await r.arrayBuffer()) : null;
      },
    });
    const a = Object.assign(document.createElement('a'), {
      href: URL.createObjectURL(new Blob([bytes], { type: 'application/epub+zip' })),
      download: `x-articles-${date}.epub`,
    });
    a.click();
    log(`Downloaded x-articles-${date}.epub (${articles.length} articles, ${(bytes.length / 1e6).toFixed(1)} MB).`);
    log('Now upload it at amazon.com/sendtokindle or with the Send to Kindle app.');

    const done = await getDone();
    for (const id of okIds) done[id] = date;
    await chrome.storage.local.set({ done });
    found = found.filter((f) => !okIds.includes(f.id));
    for (const cb of $('list').querySelectorAll('input')) if (okIds.includes(cb.value)) cb.parentElement.className = 'done', cb.disabled = true, cb.checked = false;
    showHistory();
  } finally {
    $('scan').disabled = false;
    $('build').disabled = !found.length;
  }
};

$('reset').onclick = async () => {
  await chrome.storage.local.remove('done');
  log('Sent history cleared.');
  showHistory();
};

showHistory();
