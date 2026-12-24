// Minimal EPUB 3 builder (one or more chapters) with a no-compression ZIP writer. No dependencies.
// Works in the browser and in Node (for tests).

const EPUB = (() => {
  const enc = new TextEncoder();

  // ---- ZIP (store only) ----
  const CRC_TABLE = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      t[n] = c >>> 0;
    }
    return t;
  })();
  function crc32(buf) {
    let c = 0xffffffff;
    for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  }
  function zip(files) { // files: [{name, data: Uint8Array}]
    const parts = [], central = [];
    let offset = 0;
    for (const f of files) {
      const name = enc.encode(f.name), data = f.data, crc = crc32(data);
      const h = new DataView(new ArrayBuffer(30));
      h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true);
      h.setUint16(8, 0, true); h.setUint16(10, 0, true); h.setUint16(12, 0x21, true);
      h.setUint32(14, crc, true); h.setUint32(18, data.length, true); h.setUint32(22, data.length, true);
      h.setUint16(26, name.length, true); h.setUint16(28, 0, true);
      parts.push(new Uint8Array(h.buffer), name, data);
      const c = new DataView(new ArrayBuffer(46));
      c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true);
      c.setUint16(10, 0, true); c.setUint16(12, 0, true); c.setUint16(14, 0x21, true);
      c.setUint32(16, crc, true); c.setUint32(20, data.length, true); c.setUint32(24, data.length, true);
      c.setUint16(28, name.length, true); c.setUint32(42, offset, true);
      central.push(new Uint8Array(c.buffer), name);
      offset += 30 + name.length + data.length;
    }
    const cdSize = central.reduce((s, p) => s + p.length, 0);
    const e = new DataView(new ArrayBuffer(22));
    e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true);
    e.setUint32(12, cdSize, true); e.setUint32(16, offset, true);
    const all = [...parts, ...central, new Uint8Array(e.buffer)];
    const out = new Uint8Array(all.reduce((s, p) => s + p.length, 0));
    let o = 0;
    for (const p of all) { out.set(p, o); o += p.length; }
    return out;
  }

  // ---- XHTML from the JSON tree ----
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u202A-\u202E\u2066-\u2069]/g, '');
  const BLOCKS = new Set(['p', 'h2', 'h3', 'h4', 'ul', 'ol', 'li', 'blockquote', 'pre', 'hr', 'img']);
  const VOID = new Set(['br', 'hr', 'img']);

  // Fix nesting so the XHTML is valid: no blocks inside p/headings, no loose text at top level.
  function normalize(nodes, parent) {
    const out = [];
    let run = null; // collects inline nodes that need a <p>
    const flush = () => { if (run && run.some((n) => typeof n !== 'string' || n.trim())) out.push(['p', {}, run]); run = null; };
    const inlineOnly = parent === 'p' || parent === 'h2' || parent === 'h3' || parent === 'h4' || parent === 'inline';
    for (const n of nodes) {
      if (typeof n === 'string') {
        if (parent === 'ul' || parent === 'ol') { if (n.trim()) out.push(['li', {}, [n]]); continue; }
        if (parent === 'root' || parent === 'blockquote') (run = run || []).push(n); else out.push(n);
        continue;
      }
      let [tag, attrs, kids] = n;
      if (inlineOnly && BLOCKS.has(tag) && tag !== 'img') { out.push(...normalize(kids, parent)); continue; }
      if ((parent === 'ul' || parent === 'ol') && tag !== 'li') { out.push(['li', {}, normalize([n], 'li')]); continue; }
      const childCtx = ['p', 'h2', 'h3', 'h4'].includes(tag) ? tag : BLOCKS.has(tag) ? tag : 'inline';
      const fixed = [tag, attrs, normalize(kids, tag === 'pre' ? 'pre' : childCtx)];
      if ((parent === 'root' || parent === 'blockquote') && !BLOCKS.has(tag)) { (run = run || []).push(fixed); continue; }
      flush();
      if (tag === 'img' && inlineOnly) { out.push(fixed); continue; }
      if (tag === 'img' && !inlineOnly) { out.push(['p', { class: 'img' }, [fixed]]); continue; }
      out.push(fixed);
    }
    flush();
    return out;
  }

  function render(nodes) {
    return nodes.map((n) => {
      if (typeof n === 'string') return esc(n);
      const [tag, attrs, kids] = n;
      if (tag === 'a') {
        try {
          const url = new URL(attrs.href);
          if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return render(kids);
        } catch { return render(kids); }
      }
      const a = Object.entries(attrs).map(([k, v]) => ` ${k}="${esc(v)}"`).join('');
      if (VOID.has(tag)) return `<${tag}${a}/>`;
      const inner = render(kids);
      if (!inner.trim() && tag !== 'pre') return '';
      return `<${tag}${a}>${inner}</${tag}>` + (BLOCKS.has(tag) ? '\n' : '');
    }).join('');
  }

  const page = (title, body) => `<?xml version="1.0" encoding="utf-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="en" lang="en">
<head><meta charset="utf-8"/><title>${esc(title)}</title><link rel="stylesheet" type="text/css" href="style.css"/></head>
<body>
${body}
</body>
</html>`;

  const CSS = `body{font-family:serif;line-height:1.5}
h1{font-size:1.5em;margin:0 0 .3em}
.by{color:#555;font-size:.9em;margin:0 0 1.5em}
p.img{text-align:center;text-indent:0}
img{max-width:100%}
blockquote{margin:1em 1.5em;font-style:italic}
pre{white-space:pre-wrap;font-size:.85em}`;

  async function chapter({article, fetchImage, strict = false}) {
    const key = crypto.randomUUID();
    const title = (article.title || '').trim() || 'Untitled';
    const images = []; // {href, data}
    const imgMap = new Map();
    async function imgHref(url) {
      if (imgMap.has(url)) return imgMap.get(url);
      let data = null;
      try { data = await fetchImage(url); } catch { data = null; }
      if (strict && !data?.length) throw Error("Image unavailable. Retry this article.");
      const href = data ? `img/${key}-i${images.length + 1}.jpg` : null;
      if (data) images.push({ href, data });
      imgMap.set(url, href);
      return href;
    }
    async function swapImages(nodes) {
      const out = [];
      for (const n of nodes) {
        if (typeof n === 'string') { out.push(n); continue; }
        const [tag, attrs, kids] = n;
        if (tag === 'img') {
          const href = await imgHref(attrs.src);
          if (href) out.push(['img', { src: href, alt: attrs.alt || '' }, []]);
          continue;
        }
        out.push([tag, attrs, await swapImages(kids)]);
      }
      return out;
    }

    let blocks = article.blocks;
    if (article.cover) blocks = [['img', { src: article.cover, alt: '' }, []], ...blocks];
    blocks = normalize(await swapImages(blocks), 'root');
    const by = `<p class="by">${esc(article.author)} · <a href="${esc(article.url)}">${esc(article.url)}</a></p>`;
    const text = page(title, `<h1>${esc(title)}</h1>\n${by}\n${render(blocks)}`);

    const data = enc.encode(text);
    return { title, author: article.author, url: article.url, data, images,
      size: images.reduce((n, image) => n + image.data.length, data.length) };
  }

  async function build(options) {
    return book({...options, chapters: [await chapter(options)]});
  }

  function book({chapters, title, date, uuid}) {
    const article = chapters[0];
    title ||= article.title;
    const images = chapters.flatMap(c => c.images);
    const each = fn => chapters.map(fn).join('\n');

    // EPUB 3 needs a nav file; it is kept out of the reading order.
    const nav = `<?xml version="1.0" encoding="utf-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="en" lang="en">
<head><meta charset="utf-8"/><title>Contents</title></head>
<body><nav epub:type="toc" id="toc"><ol>${each((c,i) => `<li><a href="text${i}.xhtml">${esc(c.title)}</a></li>`)}</ol></nav></body></html>`;
    const ncx = `<?xml version="1.0" encoding="utf-8"?>
<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1"><head><meta name="dtb:uid" content="urn:uuid:${uuid}"/></head>
<docTitle><text>${esc(title)}</text></docTitle><navMap>
${each((c,i) => `<navPoint id="n${i+1}" playOrder="${i+1}"><navLabel><text>${esc(c.title)}</text></navLabel><content src="text${i}.xhtml"/></navPoint>`)}
</navMap></ncx>`;
    const opf = `<?xml version="1.0" encoding="utf-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="uid" xml:lang="en">
<metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
<dc:identifier id="uid">urn:uuid:${uuid}</dc:identifier>
<dc:title>${esc(title)}</dc:title>
<dc:language>en</dc:language>
<dc:creator>${esc(chapters.length === 1 ? article.author || 'X' : 'X Articles')}</dc:creator>
<dc:date>${date}</dc:date>
${each(c => `<dc:source>${esc(c.url)}</dc:source>`)}
<meta property="dcterms:modified">${new Date().toISOString().replace(/\.\d+Z$/, 'Z')}</meta>
</metadata>
<manifest>
<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
<item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>
<item id="css" href="style.css" media-type="text/css"/>
${each((c,i) => `<item id="text${i}" href="text${i}.xhtml" media-type="application/xhtml+xml"/>`)}
${images.map((im, i) => `<item id="im${i + 1}" href="${im.href}" media-type="image/jpeg"/>`).join('\n')}
</manifest>
<spine toc="ncx">
${each((c,i) => `<itemref idref="text${i}"/>`)}
</spine>
</package>`;

    const container = `<?xml version="1.0" encoding="utf-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
<rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles>
</container>`;

    return zip([
      { name: 'mimetype', data: enc.encode('application/epub+zip') },
      { name: 'META-INF/container.xml', data: enc.encode(container) },
      { name: 'OEBPS/content.opf', data: enc.encode(opf) },
      { name: 'OEBPS/nav.xhtml', data: enc.encode(nav) },
      { name: 'OEBPS/toc.ncx', data: enc.encode(ncx) },
      { name: 'OEBPS/style.css', data: enc.encode(CSS) },
      ...chapters.map((c,i) => ({ name: `OEBPS/text${i}.xhtml`, data: c.data })),
      ...images.map((im) => ({ name: `OEBPS/${im.href}`, data: im.data })),
    ]);
  }

  // Safe file name from an article title.
  function fileName(title) {
    const base = (title || 'Untitled').replace(/[\\/:*?"<>|\u0000-\u001F\u202A-\u202E\u2066-\u2069]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80).trim();
    return (base || 'Untitled') + '.epub';
  }

  return { chapter, book, build, fileName, normalize, render, zip, crc32 };
})();

if (typeof module !== 'undefined') module.exports = EPUB;
