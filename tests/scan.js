const fs = require('fs');
const { JSDOM } = require('/tmp/x2k/node_modules/jsdom');
const tw = (id, art) => `<article data-testid="tweet"><a href="/u${id}/status/${id}">time</a>${art ? `<a href="/u${id}/article/9${id}">Title ${id}\nmore</a>` : '<span>plain tweet</span>'}</article>`;
const dom = new JSDOM(`<body>${tw(1,1)}${tw(2,0)}${tw(3,1)}${tw(4,1)}</body>`, { url: 'https://x.com/i/bookmarks', runScripts: 'outside-only' });
Object.defineProperty(dom.window.HTMLElement.prototype, 'innerText', { get() { return this.textContent; } });
dom.window.scrollBy = () => {};
dom.window.eval(fs.readFileSync('/tmp/x2k/ext/page-scripts.js', 'utf8'));
dom.window.pageScanBookmarks(['3'], 5, 5).then((r) => console.log(JSON.stringify(r)));
