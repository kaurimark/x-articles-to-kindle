// Functions that run inside x.com tabs (via chrome.scripting.executeScript).
// Each function must be self-contained: no outside variables.
// If X changes its page, fix the selectors here first.

// Runs on x.com/i/bookmarks. Stream batches before virtualized posts disappear.
async function pageScanBookmarks(token) {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const posts = new Set(), articles = new Set();
  let items = [];
  const report = async () => {
    const reply = await chrome.runtime.sendMessage({ token, items, scanned: posts.size });
    if (typeof reply?.stop !== 'boolean') throw new Error('Bookmark scan was not acknowledged.');
    items = [];
    return reply.stop;
  };

  // An article card is a link inside a post whose first line is the label "Article".
  const articleCard = (post) => {
    const w = document.createTreeWalker(post, NodeFilter.SHOW_TEXT);
    let n;
    while ((n = w.nextNode())) {
      if (n.nodeValue.trim() === 'Article') {
        const a = n.parentElement.closest('a[href*="/status/"]');
        if (a) return a;
      }
    }
    return post.querySelector('a[href*="/article/"]'); // older layout
  };

  const statusId = (a) => a?.getAttribute('href')?.match(/\/status\/(\d+)(?:[?#]|\/?$)/)?.[1];
  const collect = (post) => {
    const links = [...post.querySelectorAll('a[href*="/status/"]')];
    const permalink = post.querySelector('a[href*="/status/"] time')?.closest('a') || links.find(statusId);
    const postId = statusId(permalink);
    if (postId) posts.add(postId);

    // Recheck overlapping posts in case a card rendered late.
    const card = articleCard(post);
    if (!card) return;
    const statusA = statusId(card) ? card : permalink;
    const id = statusId(statusA);
    if (!id || articles.has(id)) return;
    articles.add(id);
    const lines = card.innerText.trim().split('\n').map((l) => l.trim()).filter((l) => l && l !== 'Article');
    const url = new URL(statusA.getAttribute('href'), location.origin).href;
    items.push({ id, url, title: (lines[0] || url).slice(0, 140) });
  };

  try {
    let lastY = 0, lastHeight = 0, quiet = 0, stalled = 0;
    for (let round = 1; ; round++) {
      const before = posts.size + articles.size;
      const visible = document.querySelectorAll('main article');
      for (const post of visible) collect(post);

      const height = document.documentElement.scrollHeight;
      const y = window.scrollY;
      const bottom = y + window.innerHeight >= height - 2;
      const loading = document.querySelector('main [role="progressbar"], main [aria-busy="true"]');
      const failed = document.querySelector('main [data-testid="error-detail"], main [data-testid="retry"]');
      const changed = posts.size + articles.size !== before;
      quiet = bottom && !loading && visible.length && posts.size && !changed &&
        y === lastY && height === lastHeight ? quiet + 1 : 0;
      stalled = changed || (visible.length && y > lastY) ? 0 : stalled + 1;
      lastY = y;
      lastHeight = height;

      // Allow delayed pagination at a stationary bottom. A stuck spinner,
      // missing timeline or blocked scroll must never signal completion.
      let error;
      if (!location.pathname.startsWith('/i/')) error = 'Not logged in to X in this browser.';
      else if (failed) error = 'X could not load bookmarks.';
      else if (stalled >= 30) error = posts.size ? 'Bookmark scan stalled before completion.' : 'No bookmarks found (or page did not load).';
      const finished = quiet >= 12;
      if (round % 3 === 0 || error || finished) {
        if (await report()) return { scanned: posts.size, stopped: true };
        if (error) return { scanned: posts.size, error };
        if (finished) return { scanned: posts.size };
      }
      // X keeps several screens in the DOM. Advance to an already inspected
      // row and leave two overlapping posts for late-loading cards.
      const anchor = visible[visible.length - 2];
      const step = anchor?.getBoundingClientRect?.().top - 100;
      const moving = visible.length && !bottom;
      if (moving) window.scrollBy(0, Math.max(window.innerHeight * 0.65, step || 0));
      await sleep(moving && changed ? 450 : 1000);
    }
  } catch (err) {
    return { scanned: posts.size, error: err?.message || String(err) };
  }
}

// Runs on one article page. Returns {title, author, cover, blocks} or {error}.
// blocks is a small JSON tree: string | [tag, attrs, children].
async function pageExtractArticle() {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  // Current X layout (Dec 2026) first, older test-id layout second.
  const SEL = {
    body: '.x-article-body, [data-testid="twitterArticleRichTextView"]',
    title: 'h1, [data-testid="twitter-article-title"]',
  };
  // The status page may show a card first; follow it to the full article if needed.
  for (let i = 0; i < 40 && !document.querySelector(SEL.body); i++) {
    if (i === 10) {
      const a = document.querySelector('main article a[href*="/article/"]');
      if (a && a.origin === 'https://x.com' && /^\/\w+\/article\/\d+\/?$/.test(a.pathname)) a.click();
    }
    await sleep(500);
  }
  const body = document.querySelector(SEL.body);
  if (!body) return { error: 'Article text not found on page.' };

  // Scroll through once so lazy images load.
  for (let y = 0; y < body.getBoundingClientRect().bottom + window.scrollY; y += window.innerHeight) {
    window.scrollTo(0, y);
    await sleep(400);
  }

  const m = location.pathname.match(/^\/([A-Za-z0-9_]{1,15})\/(status|article)\//);
  const author = m ? '@' + m[1] : '';
  // Smallest box that holds both the title and the body = the article view.
  const titleEl = body.closest('article')?.querySelector(SEL.title);
  let read = titleEl || body;
  while (read.parentElement && !read.contains(body)) read = read.parentElement;
  const title = (titleEl?.innerText || document.title.replace(/ \/ X$/, '')).trim() || 'Untitled';

  const imgUrl = (src) => {
    try {
      const u = new URL(src);
      if (u.hostname !== 'pbs.twimg.com' || !/^\/(media|tweet_video_thumb|ext_tw_video_thumb|amplify_video_thumb)\//.test(u.pathname)) return null;
      u.searchParams.set('format', 'jpg');
      u.searchParams.set('name', 'medium'); // Kindle screens are small; keeps the file light
      return u.href;
    } catch { return null; }
  };

  let cover = null;
  const coverImg = [...read.querySelectorAll('img')].find((i) => !body.contains(i) && imgUrl(i.src));
  if (coverImg) cover = imgUrl(coverImg.src);

  const BLOCK = 'DIV,P,H1,H2,H3,H4,H5,H6,UL,OL,LI,BLOCKQUOTE,PRE,IMG,VIDEO,SECTION,FIGURE,HR,TABLE';
  const KEEP = { H1: 'h2', H2: 'h2', H3: 'h3', H4: 'h4', H5: 'h4', H6: 'h4', P: 'p', UL: 'ul', OL: 'ol', LI: 'li',
    BLOCKQUOTE: 'blockquote', PRE: 'pre', CODE: 'code', STRONG: 'strong', B: 'strong', EM: 'em', I: 'em', BR: 'br', HR: 'hr', FIGCAPTION: 'p' };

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
    if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'svg' || tag === 'SVG' || tag === 'BUTTON') return [];
    // Embedded post: keep its text as a quote, plus a link to it.
    if (el.getAttribute('role') === 'link' && el.dataset.href) {
      const lines = el.innerText.split('\n').map((l) => l.replace(/Show more$/, '').trim()).filter((l) => l && l !== 'Quote');
      let target;
      try { target = new URL(el.dataset.href, location.origin); } catch { /* Keep quote text only. */ }
      const paragraphs = lines.map(l => ['p', {}, [l]]);
      if (!target || target.origin !== 'https://x.com' || target.username || target.password)
        return [['blockquote', {}, paragraphs]];
      const href = target.href;
      return [['blockquote', {}, [...paragraphs, ['p', {}, [['a', { href }, ['View post on X']]]]]]];
    }
    // Video: keep the still image and a note.
    if (tag === 'VIDEO') {
      const src = el.poster && imgUrl(el.poster);
      return [...(src ? [['img', { src, alt: 'Video' }, []]] : []), ['p', {}, [['em', {}, ['(Video. Watch it on X.)']]]]];
    }
    if (tag === 'IMG') {
      const src = imgUrl(el.src);
      return src ? [['img', { src, alt: el.alt || '' }, []]] : [];
    }
    const kids = () => [...el.childNodes].flatMap(walk);
    if (tag === 'A') {
      const href = el.href;
      const c = kids();
      if (el.querySelector('img') && !el.innerText.trim()) return c; // image link: keep the image only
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
