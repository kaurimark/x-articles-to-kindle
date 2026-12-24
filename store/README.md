# Chrome Web Store release assessment

**Hold publication.** The current extension automates X pages. [X automation rules](https://help.x.com/en/rules-and-policies/x-automation) prohibit non-API automation and warn of account suspension. Obtain permission or replace this workflow before public distribution. Investigate the [official bookmarks API](https://docs.x.com/x-api/posts/bookmarks/introduction). Verify pagination, article body and image availability, permitted use, costs and account isolation before promising equivalent coverage.

## Draft listing

**X Articles to Kindle** · Free · Productivity

Create illustrated EPUBs from selected X articles. Search your local reading list, check previous exports and choose one collection or separate files. Open Send to Kindle to finish the upload yourself. Requires an X account. Independent project, unaffiliated with X or Amazon.

## Before submitting

1. Resolve the X restriction. Recheck permissions, branding, disclosures and screenshots against the resulting design. Include only content you may use.
2. [Register a Web Store publisher](https://developer.chrome.com/docs/webstore/register/) and [enable two-step verification](https://developer.chrome.com/docs/webstore/program-policies/two-step-verification). Registration is separate from Google Play.
3. Link the [privacy policy](https://github.com/kaurimark/x-articles-to-kindle/blob/main/PRIVACY.md). Disclose website content, browsing activity and identifiers processed locally. Explain connections to X and the optional external links. Check current dashboard questions and certify only accurate statements.
4. Current permissions cover local reading history (storage), running the scan and reader (scripting), completed downloads and showing the batch (downloads), reading X pages (x.com) and embedding images (pbs.twimg.com). There is no remote executable code.
5. Package only runtime files and icons, with manifest.json at the ZIP root. Use the [store asset requirements](https://developer.chrome.com/docs/webstore/images). The reading list screenshot uses fictional examples. Supply reviewer instructions for approved test data and a dedicated account if required. Keep credentials out of this repository.
