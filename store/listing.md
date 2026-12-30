# Chrome Web Store listing

The texts and answers for the [developer dashboard](https://chrome.google.com/webstore/devconsole). `tests/store.test.mjs` checks them against the rules of the store.

## Before the first submission

1. The account needs a free slot. New publishers can have two published extensions; more have to be requested in the dashboard.
2. This repository has to be public, because everyone must be able to open the privacy policy.

## Package

`store/package.sh` creates `dist/chat-exporter-for-muse-<version>.zip`. The name, the summary and the 128×128 icon come from that file. The name and the summary are in `extension/_locales/`. `store/release.json` has the search phrases that they should be found with, and the published version. The interface is in English only, and every translated description says so.

## Store listing

| Field | Value |
| --- | --- |
| Description, English (default) | `description.en.txt` |
| Description, other languages | `description.<language>.txt`, one for each folder in `extension/_locales/` |
| Category | Tools |
| Screenshots (1280×800), in this order | `images/1-formats.png`, `images/2-result.png`, `images/3-choose.png`, `images/4-continue.png`, `images/5-private.png` |
| Small promo tile (440×280) | `images/promo-small.png` |
| Marquee promo tile (1400×560) | `images/promo-marquee.png` |
| Homepage URL | `https://github.com/sherman-yang/chat-exporter-for-muse` |
| Support URL | Empty, so that messages stay in the store. **Settings > Item support: Visibility** has to be on |
| Mature content | No |

`node store/render-images.mjs` creates all images from the current popup and print page, with a made-up chat. Run it after every visible change, because the store requires up-to-date screenshots.

## Privacy

**Single purpose:**

> Exports the muse.ai chat that the user has open as a PDF, Word or Markdown file.

**Permission justifications:**

| Permission | Justification |
| --- | --- |
| `activeTab` | Gives access to the muse.ai tab in front, only after the user clicks the icon. The extension needs it to see that the tab shows muse.ai and to read the open chat. It has no access to any other tab or website. |
| `scripting` | Runs the packaged file capture.js in that muse.ai tab. It scrolls through the open chat and reads its messages, so that they can be saved as a file. It changes nothing and sends the chat nowhere. To copy a picture of the chat, it may load it again from the address where the page gets it. |

**Remote code:** No, I am not using remote code. All code is inside the package.

**Consent:** before anything is read, the popup lists this data and asks the user to agree. If an update handles other data, `CONSENT` in `extension/popup.js` gets a new number, and the popup asks again.

**Data usage:** select these types:

- Personal communications: the messages of the chat that the user exports.
- Website content: the pictures and links in that chat, and its name.

Both are handled only on the user's computer to create the file, and are never sent to the developer or anyone else. Pictures may be loaded again from the address where muse.ai gets them, without cookies. "Web history" doesn't apply: the extension looks at the address of the tab in front only to see whether it is muse.ai, and doesn't save it.

All three certifications apply: the data is not sold or transferred to third parties, it is not used for anything but the single purpose, and it is not used to determine creditworthiness or for lending.

**Privacy policy URL:** `https://github.com/sherman-yang/chat-exporter-for-muse/blob/main/PRIVACY.md`

## Distribution

Free of charge, visibility Public, all regions.

## Test instructions

> You need a muse.ai account with at least one chat.
> 1. Open a chat on https://muse.ai in a normal tab.
> 2. Click the extension icon, then "Agree and continue".
> 3. Choose "Word" and "All", then "Save Word file". The chat scrolls while it is read, then the file is downloaded.
> 4. Click the icon again, choose "PDF", then "Open print window". Choose "Save as PDF".
> 5. "Markdown" with "Include pictures" saves a ZIP file if the chat has pictures.
> 6. "Choose" exports only the messages you tick.
