const fs = require('fs');
const { JSDOM } = require('jsdom');
const EPUB = require('../extension/epub.js');
const src = fs.readFileSync('../extension/page-scripts.js', 'utf8');

// Fake X article page, Draft.js-like markup.
const html = `<body>
<main><article><div>
  <a><img src="https://pbs.twimg.com/media/COVER?format=png&name=small"></a>
  <h1>Why simple tools win &amp; stay</h1>
  <div class="x-article-body"><div><div>
    <figure><div><a href="/someone/article/1/media/2"><img src="https://pbs.twimg.com/media/PIC1.jpg"></a></div><figcaption>A caption</figcaption></figure>
    <figure><div><video src="https://video.twimg.com/x.mp4" poster="https://pbs.twimg.com/tweet_video_thumb/V1.jpg"></video></div></figure>
    <div role="link" data-href="/other/status/42"><a aria-hidden="true" href="/other/status/42"></a><span>Other Name</span>
<span>@other</span>
<span>Embedded text Show more</span><button>x</button></div>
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
</div></article></main></body>`;
const dom = new JSDOM(html, { url: 'https://x.com/someone/status/123', runScripts: 'outside-only', pretendToBeVisual: true });
const w = dom.window;
Object.defineProperty(w.HTMLElement.prototype, 'innerText', { get() { return this.textContent; } });
w.scrollTo = () => {};
w.eval(src);
w.pageExtractArticle().then(async (art) => {
  console.log('title:', art.title, '| author:', art.author, '| cover:', art.cover);
  const jpg = fs.readFileSync('./tiny.jpg');
  const fetched = [];
  const bytes = await EPUB.build({ bookTitle: 'X Articles 2026-12-12', date: '2026-12-12', uuid: '0b7c6c2e-6a8b-4b8e-9c55-3e2a1f0d9a11',
    articles: [art, { ...art, title: 'Second <one>' }],
    fetchImage: async (u) => { fetched.push(u); return (u.includes('PIC1') || u.includes('V1')) ? new Uint8Array(jpg) : null; } });
  fs.writeFileSync('./out.epub', bytes);
  console.log('fetched:', fetched);
});
