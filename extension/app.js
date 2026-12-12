// Main page. Everything runs only when you click a button.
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

  let ok = 0;
  try {
    for (let i = 0; i < todo.length; i++) {
      const it = todo[i];
      log(`(${i + 1}/${todo.length}) ${it.title}`);
      const art = await runInTab(it.url, pageExtractArticle).catch((e) => ({ error: String(e) }));
      if (!art || art.error) log('  skipped: ' + (art?.error || 'no result'));
      else try {
        const bytes = await EPUB.build({
          article: art,
          date: new Date().toISOString().slice(0, 10),
          uuid: crypto.randomUUID(),
          fetchImage: async (url) => {
            const r = await fetch(url, { credentials: 'omit' });
            return r.ok ? new Uint8Array(await r.arrayBuffer()) : null;
          },
        });
        const name = EPUB.fileName(art.title);
        const url = URL.createObjectURL(new Blob([bytes], { type: 'application/epub+zip' }));
        await chrome.downloads.download({ url, filename: name, conflictAction: 'uniquify' });
        setTimeout(() => URL.revokeObjectURL(url), 60000);
        log(`  downloaded ${name} (${(bytes.length / 1e6).toFixed(1)} MB)`);
        const done = await getDone();
        done[it.id] = new Date().toISOString().slice(0, 10);
        await chrome.storage.local.set({ done });
        found = found.filter((f) => f.id !== it.id);
        const cb = $('list').querySelector(`input[value="${it.id}"]`);
        if (cb) { cb.parentElement.className = 'done'; cb.disabled = true; cb.checked = false; }
        ok++;
      } catch (e) {
        log('  failed to save: ' + e);
      }
      if (i < todo.length - 1) await sleep(delay + Math.random() * 3000); // be gentle with X
    }
    await backToApp();
    log(ok ? `Done: ${ok} EPUB file(s). Upload them at amazon.com/sendtokindle or with the Send to Kindle app.` : 'No articles extracted. Nothing downloaded.');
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
