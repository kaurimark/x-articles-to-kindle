// Functions that run inside x.com tabs (via chrome.scripting.executeScript).
// Each function must be self-contained: no outside variables.
// If X changes its page, fix the selectors here first.

// Runs on x.com/i/bookmarks. Scrolls slowly and collects article links.
// Stops at `stopAfterDone` already-sent items in a row, at the end of the list, or at `maxRounds`.
async function pageScanBookmarks(doneIds, maxRounds, stopAfterDone) {
  const done = new Set(doneIds);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const found = new Map(); // id -> {id, url, title}
  let doneStreak = 0, stale = 0;

  for (let i = 0; i < 40 && !document.querySelector('article[data-testid="tweet"]'); i++) await sleep(500);
  if (!document.querySelector('article[data-testid="tweet"]')) {
    return { error: location.pathname.includes('bookmarks') ? 'No bookmarks found (or page did not load).' : 'Not logged in to X in this browser.' };
  }

  for (let round = 0; round < maxRounds; round++) {
    const before = found.size;
    for (const tw of document.querySelectorAll('article[data-testid="tweet"]')) {
      const statusA = [...tw.querySelectorAll('a[href*="/status/"]')].find((a) => /\/status\/\d+$/.test(a.getAttribute('href')));
      const artA = tw.querySelector('a[href*="/article/"]');
      // An article card links to /article/<id>. Some layouts only mark the card with an "article" test id.
      const hasArticleCard = artA || tw.querySelector('[data-testid*="article" i]:not(article)');
      if (!hasArticleCard || !statusA) continue;
      const statusId = statusA.getAttribute('href').match(/\/status\/(\d+)/)[1];
      const id = statusId;
      if (found.has(id)) continue;
      if (done.has(id)) { doneStreak++; found.set(id, null); continue; }
      doneStreak = 0;
      const url = new URL(statusA.getAttribute('href'), location.origin).href; // status page renders the full article
      const title = (artA && artA.innerText.trim().split('\n')[0]) || tw.innerText.trim().split('\n').slice(0, 4).join(' · ');
      found.set(id, { id, url, title: title.slice(0, 140) });
    }
    if (doneStreak >= stopAfterDone) break;
    stale = found.size === before ? stale + 1 : 0;
    if (stale >= 3) break;
    window.scrollBy(0, window.innerHeight * 0.9);
    await sleep(1500 + Math.random() * 1000);
  }
  return { items: [...found.values()].filter(Boolean) };
}

// Runs on one article page. Returns {title, author, cover, blocks} or {error}.
// blocks is a small JSON tree: string | [tag, attrs, children].
async function pageExtractArticle() {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const SEL = {
    read: '[data-testid="twitterArticleReadView"]',
    body: '[data-testid="twitterArticleRichTextView"]',
    title: '[data-testid="twitter-article-title"]',
  };
  // The status page may show a card first; follow it to the full article if needed.
  for (let i = 0; i < 40 && !document.querySelector(SEL.body); i++) {
    if (i === 10) {
      const a = document.querySelector('article[data-testid="tweet"] a[href*="/article/"]');
      if (a) a.click();
    }
    await sleep(500);
  }
  const body = document.querySelector(SEL.body);
  if (!body) return { error: 'Article text not found on page.' };

  // Scroll through once so lazy images load.
  for (let y = 0; y < document.body.scrollHeight; y += window.innerHeight) {
    window.scrollTo(0, y);
    await sleep(400);
  }

  const m = location.pathname.match(/^\/([A-Za-z0-9_]{1,15})\/(status|article)\//);
  const author = m ? '@' + m[1] : '';
  const title = (document.querySelector(SEL.title)?.innerText || document.title).trim();

  const imgUrl = (src) => {
    try {
      const u = new URL(src);
      if (u.hostname !== 'pbs.twimg.com' || !u.pathname.startsWith('/media/')) return null;
      u.searchParams.set('format', 'jpg');
      u.searchParams.set('name', 'medium'); // Kindle screens are small; keeps the file light
      return u.href;
    } catch { return null; }
  };

  const read = document.querySelector(SEL.read);
  let cover = null;
  if (read) {
    const img = [...read.querySelectorAll('img')].find((i) => !body.contains(i) && imgUrl(i.src));
    if (img) cover = imgUrl(img.src);
  }

  const BLOCK = 'DIV,P,H1,H2,H3,H4,H5,H6,UL,OL,LI,BLOCKQUOTE,PRE,IMG,SECTION,FIGURE,HR,TABLE';
  const KEEP = { H1: 'h2', H2: 'h2', H3: 'h3', H4: 'h4', H5: 'h4', H6: 'h4', P: 'p', UL: 'ul', OL: 'ol', LI: 'li',
    BLOCKQUOTE: 'blockquote', PRE: 'pre', CODE: 'code', STRONG: 'strong', B: 'strong', EM: 'em', I: 'em', BR: 'br', HR: 'hr' };

  function inline(el, kids) {
    const cs = getComputedStyle(el);
    let out = kids;
    if (parseInt(cs.fontWeight, 10) >= 600) out = [['strong', {}, out]];
    if (cs.fontStyle === 'italic') out = [['em', {}, out]];
    return out;
  }

  function walk(node) {
    if (node.nodeType === 3) return node.nodeValue ? [node.nodeValue] : [];
    if (node.nodeType !== 1) return [];
    const el = node;
    if (el.getAttribute('aria-hidden') === 'true' || getComputedStyle(el).display === 'none') return [];
    const tag = el.tagName;
    if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'SVG' || tag === 'VIDEO' || tag === 'BUTTON') return [];
    if (tag === 'IMG') {
      const src = imgUrl(el.src);
      return src ? [['img', { src, alt: el.alt || '' }, []]] : [];
    }
    const kids = () => [...el.childNodes].flatMap(walk);
    if (tag === 'A') {
      const href = el.href;
      const c = kids();
      return href && /^https?:/.test(href) ? [['a', { href }, c]] : c;
    }
    if (KEEP[tag]) return [[KEEP[tag], {}, kids()]];
    if (tag === 'SPAN') return inline(el, kids());
    // Generic DIV: a div with only inline content becomes a paragraph.
    if (!el.querySelector(BLOCK)) {
      const c = kids();
      if (!el.innerText.trim()) return [];
      return [['p', {}, inline(el, c)]];
    }
    return kids();
  }

  const blocks = [...body.childNodes].flatMap(walk);
  return { title, author, url: location.href, cover, blocks };
}
