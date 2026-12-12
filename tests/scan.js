const fs = require('fs');
const { JSDOM } = require('jsdom');
const tw = (id, art) => `<article><a href="/u${id}/status/${id}">time</a>${art ? `<a href="/u${id}/status/${id}"><div><span>Article</span></div>\n<div>Title ${id}</div>\n<div>excerpt</div></a>` : '<span>plain tweet</span>'}</article>`;
const dom = new JSDOM(`<body><main>${tw(1,1)}${tw(2,0)}${tw(3,1)}${tw(4,1)}</main></body>`, { url: 'https://x.com/i/history', runScripts: 'outside-only' });
Object.defineProperty(dom.window.HTMLElement.prototype, 'innerText', { get() { return this.textContent; } });
dom.window.scrollBy = () => {};
dom.window.eval(fs.readFileSync('../extension/page-scripts.js', 'utf8'));
dom.window.pageScanBookmarks(['3'], 5, 5).then((r) => console.log(JSON.stringify(r)));
