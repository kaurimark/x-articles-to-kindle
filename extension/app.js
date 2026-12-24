const $ = (id) => document.getElementById(id);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const HOSTS = { origins: ['https://x.com/*', 'https://pbs.twimg.com/*'] };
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

const store = chrome.storage.local;
const validPost = (item) => {
  try {
    const url = new URL(item.url);
    return url.origin === 'https://x.com' && !url.username && !url.password &&
      /^\d{1,20}$/.test(item.id) && typeof item.title === 'string' &&
      url.pathname.match(/^\/[A-Za-z0-9_]{1,15}\/status\/(\d+)\/?$/)?.[1] === item.id;
  } catch { return false; }
};
let library = {}, done = {}, activity = [], historyView = false, busy = '', stop = false, token;
const selected = new Set();
const status = text => $('status').textContent = text;
async function log(text) {
  activity.unshift(new Date().toLocaleString() + '  ' + text);
  activity = activity.slice(0, 500);
  $('log').textContent = activity.join('\n');
  $('activity').hidden = false;
  await store.set({activity});
}
const visible = () => Object.values(library).filter(a => Boolean(done[a.id]) === historyView &&
  (a.title + ' ' + a.url).toLowerCase().includes($('search').value.toLowerCase().trim()));
function controls() {
  const rows = visible(), n = rows.filter(a => selected.has(a.id)).length;
  $('tools').hidden = !rows.length;
  $('all').checked = n > 0 && n === rows.length;
  $('all').indeterminate = n > 0 && n < rows.length;
  $('count').textContent = n < rows.length ? n + ' selected' : '';
  $('scan').textContent = busy ? (stop ? 'Stopping…' : 'Stop ' + busy) : 'Scan bookmarks';
  $('scan').disabled = stop;
  $('clear').disabled = !!busy;
  $('scan').classList.toggle('primary', !rows.length);
  $('build').disabled = !n || !!busy;
  $('format').disabled = !!busy;
  $('build').textContent = $('format').querySelector(':checked').value === 'single' && n > 1 ? 'Make ' + n + ' EPUBs' : 'Make EPUB' + (n ? ' · ' + n + (n === 1 ? ' article' : ' articles') : '');
  document.querySelector('footer').hidden = !rows.length;
}
function render() {
  for (const id of ['new','history']) {
    const past = id === 'history';
    $(id).setAttribute('aria-pressed', past === historyView);
    $(id).querySelector('span').textContent = Object.keys(library).filter(k => Boolean(done[k]) === past).length;
  }
  const rows = visible();
  $('list').replaceChildren();
  if (!rows.length) {
    const empty = document.createElement('div'), title = document.createElement('strong');
    empty.className = 'empty';
    title.textContent = $('search').value ? 'No matches' : historyView ? 'No exports yet' : 'No new articles';
    empty.append(title, $('search').value ? 'Try another title or author.' : historyView ?
      'Your exported articles will appear here.' : 'Scan your X bookmarks to add articles.');
    $('list').append(empty);
  }
  for (const a of rows) {
    const row = document.createElement('div'), label = document.createElement('label');
    row.className = 'row';
    const cb = Object.assign(document.createElement('input'), {type:'checkbox', checked:selected.has(a.id)});
    cb.onchange = () => { cb.checked ? selected.add(a.id) : selected.delete(a.id); controls(); };
    const title = document.createElement('div'), meta = document.createElement('small');
    title.textContent = a.title;
    const user = new URL(a.url).pathname.split('/')[1];
    meta.textContent = [user !== 'i' && '@' + user, done[a.id] && 'Exported ' + done[a.id], a.file].filter(Boolean).join(' · ');
    title.append(meta);
    label.append(cb, title);
    const link = Object.assign(document.createElement('a'), {href:a.url, target:'_blank', rel:'noopener', textContent:'↗', title:'Open on X'});
    row.append(label,link);
    $('list').append(row);
  }
  controls();
}
$('new').onclick = $('history').onclick = e => {
  historyView = e.currentTarget.id === 'history';
  $('search').value = '';
  render();
};
$('all').onchange = () => {
  for (const a of visible()) $('all').checked ? selected.add(a.id) : selected.delete(a.id);
  render();
};
$('search').oninput = render;
$('format').onchange = controls;

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  // Earlier Firefox versions supply the sender URL without an origin.
  let origin = sender.origin;
  if (origin === undefined) {
    try { origin = new URL(sender.url).origin; } catch { return; }
  }
  if (!token || message?.token !== token || sender.id !== chrome.runtime.id ||
      origin !== 'https://x.com' || sender.frameId !== 0 ||
      !Array.isArray(message.items) || !Number.isSafeInteger(message.scanned)) return;
  const {items, scanned} = message;
  for (const a of items) {
    if (!validPost(a)) continue;
    if (!library[a.id]) selected.add(a.id);
    library[a.id] = {...library[a.id], ...a};
  }
  const summary = scanned + ' bookmarks checked';
  status(summary + ' · Scanning…');
  if (items.length) render();
  store.set(items.length ? {library, summary} : {summary}).then(() => reply({stop}), () => reply(null));
  return true;
});
async function scan() {
  historyView = false;
  $('search').value = '';
  render();
  token = crypto.randomUUID();
  await store.set({incomplete:true, summary:'Opening bookmarks'});
  const result = await runInTab('https://x.com/i/bookmarks', pageScanBookmarks, [token]);
  if (!result) throw Error('Scan interrupted. Saved articles are available.');
  const summary = result.scanned + ' bookmarks checked · ' +
    (result.error || (result.stopped ? 'Stopped' : 'End of visible bookmarks'));
  await store.set({summary, incomplete:false});
  return summary;
}
async function run(kind, action) {
  if (busy) { stop = true; controls(); return; }
  busy = kind;
  controls();
  try {
    if (!await ensureAccess()) throw Error('Allow access to X first.');
    const text = await action();
    status(text);
    await log(text);
  } catch (e) {
    status(e.message);
    await log(e.message);
  } finally {
    token = null;
    busy = '';
    stop = false;
    render();
    await backToApp();
  }
}
$('scan').onclick = () => run('scan', scan);
$('build').onclick = () => run('export', build);
$('clear').onclick = async () => {
  if (busy || !confirm('Clear the reading list, export history and activity for this browser profile? Downloaded books and X bookmarks will stay.')) return;
  await store.remove(['library','done','activity','summary','incomplete','lastDownload']);
  location.reload();
};
async function init() {
  await store.setAccessLevel?.({accessLevel:'TRUSTED_CONTEXTS'});
  const data = await store.get(['library','done','activity','summary','incomplete','lastDownload']);
  if (data.lastDownload) showDelivery(data.lastDownload);
  ({library = {}, done = {}, activity = []} = data);
  for (const [id,item] of Object.entries(library)) {
    if (!validPost(item) || item.id !== id) delete library[id];
  }
  for (const id of Object.keys(done)) if (/^\d{1,20}$/.test(id)) library[id] ||= {id, title:'Article ' + id, url:'https://x.com/i/status/' + id};
  for (const id of Object.keys(library)) if (!done[id]) selected.add(id);
  $('activity').hidden = !activity.length;
  $('log').textContent = activity.join('\n');
  status(data.summary ? data.summary + (data.incomplete ? ' · Interrupted' : '') : 'Turn bookmarked X articles into illustrated books for Kindle.');
  render();
}
init();

async function saveBook(bytes, filename) {
  const url = URL.createObjectURL(new Blob([bytes], {type:'application/epub+zip'}));
  try {
    const id = await chrome.downloads.download({url, filename, conflictAction:'uniquify'});
    while (true) {
      const [entry] = await chrome.downloads.search({id});
      if (entry?.state === 'complete') return id;
      if (!entry || entry.state === 'interrupted') throw Error('Download interrupted. Try again.');
      await sleep(500);
    }
  } finally { URL.revokeObjectURL(url); }
}

async function fetchImage(url) {
  const source = new URL(url);
  if (source.origin !== 'https://pbs.twimg.com' || source.username || source.password ||
      !/^\/(media|tweet_video_thumb|ext_tw_video_thumb|amplify_video_thumb)\//.test(source.pathname)) return null;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const response = await fetch(url, {credentials:'omit', redirect:'error', referrerPolicy:'no-referrer', signal:AbortSignal.timeout(20000)});
      if (response.ok) {
        const type = response.headers.get('content-type')?.split(';')[0];
        if (!['image/jpeg','image/webp','image/png'].includes(type)) return null;
        const chunks = [];
        let size = 0;
        const reader = response.body.getReader();
        while (true) {
          const {value,done} = await reader.read();
          if (done) break;
          size += value.byteLength;
          if (size > 8 * 1024 * 1024) { await reader.cancel(); return null; }
          chunks.push(value);
        }
        const blob = new Blob(chunks,{type});
        const bitmap = await createImageBitmap(blob);
        if (bitmap.width * bitmap.height > 12000000 || bitmap.width > 8192 || bitmap.height > 8192) {
          bitmap.close();
          return null;
        }
        if (type === 'image/jpeg') {
          bitmap.close();
          return new Uint8Array(await blob.arrayBuffer());
        }
        const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
        canvas.getContext('2d').drawImage(bitmap, 0, 0);
        bitmap.close();
        const jpg = await canvas.convertToBlob({type:'image/jpeg',quality:0.92});
        return new Uint8Array(await jpg.arrayBuffer());
      }
    } catch { /* Retry temporary image failures. */ }
    await sleep(1000);
  }
  return null;
}

let lastDownload;
function showDelivery(id) {
  lastDownload = id;
  $('delivery').hidden = !id;
}
$('reveal').onclick = () => chrome.downloads.show(lastDownload);
$('kindle').onclick = async () => {
  await chrome.tabs.create({url:'https://www.amazon.com/sendtokindle'});
  chrome.downloads.show(lastDownload);
};

async function build() {
  const todo = visible().filter(a => selected.has(a.id));
  const separate = $('format').querySelector(':checked').value === 'single';
  const date = new Date().toISOString().slice(0,10);
  const folder = 'Kindle/' + new Date().toISOString().replace(/[:.]/g,'-');
  let group = [], size = 0, saved = 0, volume = 0, failed = 0;
  async function flush() {
    if (!group.length) return;
    const chapters = group.map(item => item.chapter);
    volume++;
    const title = chapters.length === 1 ? chapters[0].title : 'Reading list · ' + date + ' · ' + volume;
    const bytes = EPUB.book({chapters,title,date,uuid:crypto.randomUUID()});
    const file = EPUB.fileName(title);
    const id = await saveBook(bytes, folder + '/' + file);
    for (const {item,chapter} of group) {
      done[item.id] = date;
      library[item.id] = {...item,title:chapter.title,file};
      selected.delete(item.id);
      saved++;
    }
    await store.set({done,library,lastDownload:id});
    showDelivery(id);
    await log('Saved ' + file + ' · ' + chapters.length + ' article(s)');
    group = [];
    size = 0;
    render();
  }
  for (const [index,item] of todo.entries()) {
    if (stop) break;
    status('Preparing ' + (index + 1) + ' of ' + todo.length + ' · ' + item.title);
    let chapter;
    try {
      if (!validPost(item)) throw Error('Invalid article link');
      const article = await runInTab(item.url, pageExtractArticle);
      if (!article?.blocks?.length) throw Error(article?.error || 'No article text');
      chapter = await EPUB.chapter({article,fetchImage,strict:true});
    } catch (e) {
      failed++;
      await log(item.title + ' · ' + e.message);
    }
    if (chapter) {
      if (size + chapter.size > 140000000) await flush();
      group.push({item,chapter});
      size += chapter.size;
      if (separate || group.length === 100) await flush();
    }
    if (index + 1 < todo.length && !stop) await sleep(8000);
  }
  await flush();
  return (stop ? 'Stopped · ' : '') + saved + ' exported · ' + volume + ' EPUB' +
    (volume === 1 ? '' : 's') + (failed ? ' · ' + failed + ' failed. See Activity.' : '');
}
