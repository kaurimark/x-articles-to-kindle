# Security review · 24 December 2026

Scope covers the Manifest V3 extension, its local storage, page scripts, image requests, EPUB output and external links. This was a source review and functional check, not an independent certification. See the [release hold](store/README.md) and [privacy policy](PRIVACY.md).

| Area | Controls and remaining limits |
| --- | --- |
| Browser access | Only X and its image service have host grants. No cookies, broad tabs grant, remote code or background worker. Downloads permission is broad. The extension checks its own download IDs. |
| Page data | Check extension identity, X origin, top frame, per-run token and post ID against the URL. Extension pages use a restrictive content security policy. Text uses DOM text nodes. |
| Local data | Restrict extension storage to trusted contexts where supported. Clearing requires confirmation. Profiles still share history across X accounts. Do not share a profile across users. |
| Exports | Escape XML, limit links to web URLs, strip filename controls. External links can still lead to untrusted sites. |
| Images | Check host and media path, omit credentials, refuse redirects, limit streamed bytes to 8 MiB per image and check decoded dimensions before canvas conversion. Initial decoding and unusually large articles can still consume substantial memory. |
| Uploads | Amazon and the donation page receive no automatic file transfer. Downloaded books and browser records survive clearing extension storage. |

Recheck permissions, data flows and browser compatibility after changes. Follow [Chrome’s security guidance](https://developer.chrome.com/docs/extensions/develop/security-privacy/stay-secure).
