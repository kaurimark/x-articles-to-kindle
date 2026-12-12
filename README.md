# X Articles to Kindle

Send X Articles to your Kindle. Bookmark them on your phone, then turn them into EPUB files on your computer: one file per article.

## Install (Chrome, once)
1. Download this repo. The extension is in `extension/`.
2. Open `chrome://extensions`, turn on **Developer mode**.
3. Click **Load unpacked**, pick the `extension` folder.
4. Be logged in to x.com in the same Chrome.

Firefox: open `about:debugging` → This Firefox → Load Temporary Add-on → pick `manifest.json`. (Temporary: it is removed when Firefox restarts.)

## Use
1. Phone: bookmark any X Article you want to read.
2. Desktop: click the extension icon → **Open**.
3. Click **1. Find new articles**. It opens your bookmarks (X now shows them under History → Bookmarks) and scrolls. Do not touch that tab.
4. Untick any you do not want. Click **2. Make EPUBs**. It opens each article for a few seconds, one at a time.
5. One EPUB per article downloads, named after the article title. Drag them to https://www.amazon.com/sendtokindle (or the Send to Kindle app).

Articles that were downloaded are remembered and skipped next time. Failed ones are retried next time.

## Safety
- Runs only when you click. One article at a time, 8+ seconds apart.
- Uses your normal browser session. No server. Nothing leaves your computer except normal x.com page loads.

## If it breaks
X changes its page often. All page details (selectors) are in `page-scripts.js`. Last checked against live X: 2026-12-12.

## Tests
`cd tests && npm i jsdom && node scan.js && node test.js` (test.js writes `out.epub`; check it with epubcheck).
