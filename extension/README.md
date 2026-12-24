# X Articles to Kindle

**Account risk.** [X rules](https://help.x.com/en/rules-and-policies/x-automation) prohibit scripting its website and warn of suspension. This version uses website automation. Store publication is on hold.

Turn articles in your X bookmarks into illustrated EPUBs. Keep them together with a table of contents or make one file per article.

## Install

1. Download and unpack this repository. Open chrome://extensions and enable Developer mode.
2. Choose **Load unpacked** and select the **extension** folder.
3. Sign in to X in that browser. For updates, replace the files in the same folder and reload the extension. Removing it can erase local history.

## Use

1. Open the extension and choose **Open reading list** → **Scan bookmarks**. Keep the list and the X tab open. X scrolls automatically. Return to the list to check progress or stop.
2. Choose articles in **New** or **History**. Search limits selection and export to visible matches. **One book** creates a collection, split every 100 articles or around 140 MB. **Separate files** keeps each title separate.
3. Choose **Make EPUB**. The extension opens one article at a time with an eight-second pause. Stop finishes the current article and saves the batch. Closing the list loses unfinished work.
4. Choose **Open Send to Kindle**. Drag all EPUBs from the new Downloads/Kindle subfolder into Amazon together. Check the destination and choose **Send**.

## History and limits

The extension saves article links, titles, export dates and recent activity in this browser profile. Only completed downloads move to History. That does not confirm delivery. Previous versions stored only IDs and dates. Scanning restores titles when X displays those articles again.

Each scan starts from the top. It keeps earlier results and checks all rendered posts, including posts without articles. It waits at a stationary bottom for 12 seconds. X can limit what it shows. If results look incomplete, check Activity and rescan later. Failed articles stay available for retry. The extension uses your X session and downloads images from X. It never uploads files automatically.

## Tests

Use Node 22 or later. Run `node --test tests/*.test.js`. For the extraction fixture run `cd tests && npm install --no-save jsdom && node library.js && node test.js` and inspect the generated EPUB.

## Privacy and support

This project is free. [Buy me a coffee](https://buymeacoffee.com/kaurimarkkanen) if you like.

[Privacy policy](https://github.com/kaurimark/x-articles-to-kindle/blob/main/PRIVACY.md) · [Security review](https://github.com/kaurimark/x-articles-to-kindle/blob/main/SECURITY.md) · [Store release assessment](https://github.com/kaurimark/x-articles-to-kindle/blob/main/store/README.md)
