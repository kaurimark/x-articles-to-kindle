const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const EPUB = require('../extension/epub');
const image = new Uint8Array(fs.readFileSync(__dirname + '/tiny.jpg'));
const article = {
  title:'A & B', author:'@writer', url:'https://x.com/writer/status/1',
  cover:'image', blocks:[['p',{},['Some text']],['img',{src:'image'},[]]]
};

test('a collection contains ordered chapters and separate embedded images', async () => {
  const chapters = await Promise.all(['One & two','Three'].map(title =>
    EPUB.chapter({article:{...article,title},fetchImage:async () => image,strict:true})));
  assert.equal(chapters[0].images.length, 1);
  assert.notEqual(chapters[0].images[0].href,chapters[1].images[0].href);
  const bytes = EPUB.book({chapters,title:'Collection',date:'2026-01-01',uuid:crypto.randomUUID()});
  const data = Buffer.from(bytes).toString('utf8');
  assert.match(data,/text0.xhtml">One &amp; two[\s\S]+text1.xhtml">Three/);
  assert.match(data,/idref="text0"[\s\S]+idref="text1"/);
  for (const chapter of chapters) {
    const href = chapter.images[0].href;
    assert.ok(data.includes('OEBPS/' + href));
    assert.ok(data.includes('src="' + href + '"'));
    assert.ok(data.includes('href="' + href + '"'));
  }
});
test('unavailable images leave an article eligible for retry', async () => {
  await assert.rejects(EPUB.chapter({article,strict:true,fetchImage:async()=>null}),/Image unavailable/);
});
test('keep link text and only export HTTP and HTTPS URLs without credentials', () => {
  const link = href => EPUB.render([['a',{href},['Read']]]);
  assert.equal(link('file:///example'),'Read');
  assert.equal(link('invalid'),'Read');
  assert.equal(link('https://example.org/article'),'<a href="https://example.org/article">Read</a>');
  assert.equal(EPUB.fileName('Title\u202e book'),'Title book.epub');
});
