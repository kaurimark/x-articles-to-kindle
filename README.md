# X Articles to Kindle

Daily batch: bookmark X Articles on your phone. Once a day on desktop, make one EPUB and send it to Kindle.

## Install (Chrome, once)
1. Download this repo. The extension is in `extension/`.
2. Open `chrome://extensions`, turn on **Developer mode**.
3. Click **Load unpacked**, pick the `extension` folder.
4. Be logged in to x.com in the same Chrome.

Firefox: open `about:debugging` → This Firefox → Load Temporary Add-on → pick `manifest.json`. (Temporary: it is removed when Firefox restarts.)

## Daily use
1. Phone: bookmark any X Article you want to read.
2. Desktop: click the extension icon → **Open daily batch**.
3. Click **1. Find new articles**. It opens your bookmarks (X now shows them under History → Bookmarks) and scrolls. Do not touch that tab.
4. Untick any you do not want. Click **2. Make EPUB**. It opens each article for a few seconds, one at a time.
5. A file `x-articles-YYYY-MM-DD.epub` downloads. Drag it to https://www.amazon.com/sendtokindle (or the Send to Kindle app).

Articles that went into an EPUB are remembered and skipped next time. Failed ones are retried next time.

## Safety
- Runs only when you click. One article at a time, 8+ seconds apart.
- Uses your normal browser session. No server. Nothing leaves your computer except normal x.com page loads.

## If it breaks
X changes its page often. All page details (selectors) are in `page-scripts.js`. Last checked against live X: 2026-12-12.

## Tests
`cd tests && npm i jsdom && node scan.js && node test.js` (test.js writes `out.epub`; check it with epubcheck).
