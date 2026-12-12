const fs = require('fs');
const { JSDOM } = require('/tmp/x2k/node_modules/jsdom');
const EPUB = require('/tmp/x2k/ext/epub.js');
const src = fs.readFileSync('/tmp/x2k/ext/page-scripts.js', 'utf8');

// Fake X article page, Draft.js-like markup.
const html = `<body>
<div data-testid="twitterArticleReadView">
  <div><img src="https://pbs.twimg.com/media/COVER?format=png&name=small"></div>
  <div data-testid="twitter-article-title">Why simple tools win &amp; stay</div>
  <div data-testid="twitterArticleRichTextView"><div><div>
    <div data-block="true"><div><span>First </span><span style="font-weight:700">bold</span><span> and </span><span style="font-style:italic">it</span> &lt;tag&gt;</div></div>
    <h2><span>A heading</span></h2>
    <div data-block="true"><div><span>Link: </span><a href="https://example.com/a?b=1&c=2"><span>here</span></a></div></div>
    <ul><li><div><span>one</span></div></li><li><div><span>two</span></div></li>stray</ul>
    <blockquote><div><span>quoted</span></div></blockquote>
    <div data-testid="tweetPhoto"><img src="https://pbs.twimg.com/media/PIC1?format=webp&name=large"></div>
    <div><img src="https://abs.twimg.com/emoji/x.svg"></div>
    <pre><code>let a = 1 < 2;</code></pre>
    <p><div>p with div inside</div></p>
    loose text
    <div style="display:none">hidden</div>
    <div aria-hidden="true">aria hidden</div>
  </div></div></div>
</div></body>`;
const dom = new JSDOM(html, { url: 'https://x.com/someone/status/123', runScripts: 'outside-only', pretendToBeVisual: true });
const w = dom.window;
Object.defineProperty(w.HTMLElement.prototype, 'innerText', { get() { return this.textContent; } });
w.scrollTo = () => {};
w.eval(src);
w.pageExtractArticle().then(async (art) => {
  console.log('title:', art.title, '| author:', art.author, '| cover:', art.cover);
  const jpg = fs.readFileSync('/tmp/x2k/test/tiny.jpg');
  const fetched = [];
  const bytes = await EPUB.build({ bookTitle: 'X Articles 2026-12-12', date: '2026-12-12', uuid: '0b7c6c2e-6a8b-4b8e-9c55-3e2a1f0d9a11',
    articles: [art, { ...art, title: 'Second <one>' }],
    fetchImage: async (u) => { fetched.push(u); return u.includes('PIC1') ? new Uint8Array(jpg) : null; } });
  fs.writeFileSync('/tmp/x2k/test/out.epub', bytes);
  console.log('fetched:', fetched);
});
