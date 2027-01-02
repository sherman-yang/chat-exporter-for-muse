# Chat Exporter for Muse

[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

**English** | [简体中文](README.zh-CN.md)

**Keep your whole [muse.ai](https://muse.ai) chat, or take it to another AI.** This Chrome extension exports it to PDF, Word or Markdown. Tables stay tables, and in Word you can go on editing the formulas.

**Free: no ads, no export limit, no watermark, no paid version.**

> Unofficial. This project is not affiliated with, endorsed by or sponsored by Meta.

<img src="assets/screenshot.png" alt="The popup with the formats PDF, Word, Markdown and Copy" width="340">

## Features

- **Four ways out:** PDF, a real Word file (`.docx`), a Markdown file with or without pictures, or Markdown on the clipboard.
- **Checks for gaps:** the extension compares the messages on the page with the ones it has read. If one can't be read, it says so and saves nothing. It waits for slow connections, and warns you if something suggests that the oldest messages are missing.
- **Continue in another AI:** copy the whole chat as Markdown and paste it there. Each message says whether it is from you or from Muse.
- **Your choice of messages:** the whole chat, only yours, only Muse's answers, or single messages.
- **Keeps the formatting:** tables, lists, headings, bold, links, dividers, code blocks, formulas, pictures and Muse's time labels.
- **All languages:** Chinese, Japanese, Korean, Arabic and others, also in the PDF.
- **Free, without ads or limits:** export as often as you like, without a watermark or an account. There is no paid version.
- **Private:** no server and no tracking. Chrome shows no permission warning.

## Formats

| | PDF | Word | Markdown |
| --- | --- | --- | --- |
| Tables, lists, headings, code | Yes | Yes | Yes |
| Formulas | As in print | Word formulas that you can edit | LaTeX between `$` signs |
| Pictures | Yes | Yes | In a ZIP file with an `images` folder, or a note with the description |
| Page numbers | Yes | Yes | No |

## Requirements

- Chrome 131 or later
- A chat on muse.ai in a normal tab. The Muse side panel doesn't work

## Installation

1. Download this repository, or clone it:

   ```bash
   git clone https://github.com/sherman-yang/chat-exporter-for-muse.git
   ```

2. Open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and choose the `extension` folder.
4. Pin the extension to the toolbar.
5. Click the icon on muse.ai and agree to what the extension reads.

To update, get the latest code and click the refresh button of the extension in `chrome://extensions`. The version you have is next to the title of the popup.

## Usage

1. Open a chat on muse.ai and wait until Muse has finished its answer.
2. Click the extension icon and choose a format and the messages.
3. Click the button at the bottom. The chat scrolls by itself while it is read, then returns to its old position.
4. For PDF, a page with the chat and Chrome's print window open. Choose **Save as PDF** as the destination.

Did it work? [A star](https://github.com/sherman-yang/chat-exporter-for-muse) helps others with the same need to find it.

### Good to know

- Stay in the chat while it is read. If you open another chat in the same tab, the export stops and nothing is saved. If you go to another tab, the reading pauses until you come back.
- You can close the popup while the chat is read. The icon shows how far it is: a percentage, **II** for a pause, **✓** when the chat is ready and **!** if the export has stopped. Pin the icon to the toolbar to see it. If the popup closes before the file is saved, open it in the Muse tab and click the button once more. It still has your choices. If new messages have come since the reading, the sign goes away, and the popup asks you to export again. If something went wrong, the popup tells you what.
- After each export, the popup goes back to PDF, all messages and pictures included.
- The print page shows only its own export. If you reload it after a newer export, it asks you to export the chat again.
- The first export of a chat takes 10 to 20 seconds even if the chat is short, because older messages may still come. A long chat takes more time, because muse.ai loads them in batches. A second export of the same, unchanged chat starts at once, unless something was missing in the first one. Then the chat is read again.
- For Markdown, **Include pictures** saves a ZIP file with the text and an `images` folder. Unzip it and keep both together, so that the text finds its pictures. Without the tick, or if the chosen messages have no pictures, you get a single `.md` file. **Copy** always has descriptions instead of pictures.
- To choose many messages in the list, click the first one, then the last one while you hold Shift. **Invert** swaps the ticked and the other messages.
- Muse's time labels stand between groups of messages. They are copied as Muse shows them, so today's labels may have no date. The top of every export has the date and time.

## How it works

1. After your click, Chrome gives the extension access to this one tab (`activeTab`). Before that it can't see any page.
2. It scrolls to the top. While muse.ai shows its loading sign, it waits. The start is reached when there is no sign and no new message for at least 10 seconds, or 20 seconds if no older messages have come at all.
3. It scrolls down once and reads each message when muse.ai draws it, because muse.ai draws only the messages near the visible part.
4. It tries again for messages that weren't drawn in time, are still being written, or have a part that is still loading. Then it compares the IDs of all messages in the chat with the ones it has read. If Muse is still writing an answer, or has removed messages from the page meanwhile, it saves nothing and tells you.
5. Every export has an ID. If an answer between the popup and the page gets lost, the popup asks again for up to 10 seconds, and the page never reads the chat twice for the same ID.
6. Most pictures come from Meta's picture servers, and Chrome doesn't let a page copy them from the screen. So the extension loads each of them once more in a way that allows copying. It waits up to 15 seconds and then tries a second time.
7. It creates the file on your computer. Word and ZIP files are written by the extension's own code, without other libraries.

## Privacy and security

See also the [privacy policy](PRIVACY.md), and [how to report a security problem](SECURITY.md).

- It asks for your agreement before it reads anything.
- The extension reads a chat only when you export it, and sends it nowhere.
- To copy a picture, it may load it again from the address where muse.ai gets it, without cookies.
- It never sends, edits or deletes anything in Muse.
- In Chrome, it saves only your agreement.

| Permission | Used for |
| --- | --- |
| `activeTab` | Access to the tab in front, only after you click the icon |
| `scripting` | Read the open chat in that tab |

## Limitations

- The extension relies on details of the muse.ai page that are not documented and can change at any time. If it no longer recognizes the page, it stops with a message instead of saving a wrong file.
- muse.ai doesn't tell when the first message is reached. The extension relies on the loading sign of the page. If a sign brings no messages, or a slow batch comes without a sign, it warns you that the oldest messages may be missing. If muse.ai is silent for longer than the waiting time above, the extension can't notice it. So look at the first message of an important export. If muse.ai loads for 40 seconds and nothing arrives, it stops and saves nothing.
- If muse.ai can't show a picture or a card, or a part of a message doesn't finish loading, the export marks its place, and the popup tells you.
- Buttons, reactions, videos, sound, embedded pages and most drawings are not exported. Mermaid diagrams are. Videos, sound, embedded pages and large drawings are marked with a note.
- Markdown has no cells that cover several rows or columns. Their text stands in the first cell, and the others are empty.
- Cards, such as links and spaces, are exported as boxes with their text.
- Pictures have at most 2000 pixels on the longer side. If a picture still can't be loaded after a second try, the export marks its place.
- One chat at a time.

## Development

The extension is plain JavaScript without a build step.

| Path | Content |
| --- | --- |
| `extension/capture.js` | Scrolls through the chat and reads it. Runs in the muse.ai tab |
| `extension/formats/` | Turns the messages into Markdown, Word and the print page |
| `extension/background.js` | Shows the progress on the icon |
| `extension/chat.js`, `extension/links.js` | Questions to the muse.ai tab, and where the links lead |
| `extension/popup.*`, `extension/print.*` | The popup and the print page |
| `tests/` | Tests, and a stand-in for muse.ai with made-up chats |
| `assets/` | Source of the icon and the screenshot |
| `store/` | Chrome Web Store listing, its images and the scripts that create the images and the ZIP file |

The tests need Node.js 22 or later. The browser tests also need `openssl` and Chrome for Testing. They use the browser that Playwright has downloaded (`npx playwright install chromium`), or the one in `CHROME=/path/to/browser`. They run with a temporary profile and never contact muse.ai.

Converters, documents and the rules of the Chrome Web Store:

```bash
node --test tests/*.test.mjs
```

GitHub runs these tests for every pull request.

Everything in the browser, from the click on the icon to the file:

```bash
node tests/e2e.mjs
```

Images of the store listing and this page, needed after every visible change. They need the headless browser of Playwright (`npx playwright install chromium`):

```bash
node store/render-images.mjs
```

ZIP file for the Chrome Web Store, saved in `dist/`:

```bash
store/package.sh
```

### Make it your own

Only `capture.js` knows muse.ai: its selectors and waiting times are at the top of the file. It turns a chat into plain data, which is described there too. The converters in `formats/` know nothing about the website, so you can use them for another chat page.

## Questions

### How do I export a Muse chat to PDF?

Open the chat on muse.ai, click the icon of Chat Exporter for Muse, choose PDF and click "Open print window". In Chrome's print window, choose "Save as PDF". Older messages are loaded first, so you don't have to scroll.

### Can I save a Muse chat as a Word document?

Chat Exporter for Muse saves a Muse chat as a Word file (`.docx`) with real tables, lists, pictures and page numbers. Formulas become Word formulas that you can edit. The pages are Letter or A4, and the button shows which.

### How do I back up a Muse chat?

Open the chat and export all messages, for example as a Word or Markdown file. The backup is on your computer, and you can read it without muse.ai. It is for reading: Chat Exporter for Muse can't load it back into Muse.

### How do I transfer a Muse chat to another AI and continue there?

Choose "Copy" and paste the text into the other AI, or attach the Markdown file. The headings "You" and "Muse" show who wrote what. Tell the other AI in one sentence what to do with it. If the chat is too long for it, choose only the messages that matter. Copied text only describes the pictures. If they matter, attach a PDF or Word file, if the other AI reads such files, or the pictures from the Markdown ZIP file.

### Why does printing the page miss parts of a long chat?

muse.ai draws only the messages near the visible area and loads older ones when you scroll up. The print window sees only what is drawn. That is why this extension scrolls through the chat and reads each message when it appears.

### Can I export only some messages?

You can export all messages, only yours, only Muse's answers, or the ones you tick. Choose "Only mine", "Only Muse's" or "Choose". Hold Shift to tick a whole range.

### Is there a free Muse chat exporter without limits?

Chat Exporter for Muse is free, without ads, an export limit, a watermark or a paid version. It is open source under the MIT License.

### Are my chats sent anywhere?

Your chats stay on your computer: the extension has no server and makes the files there. It asks for your agreement first and works only in the tab where you click its icon.

### Does it work in the Muse side panel, or for all chats at once?

Chat Exporter for Muse exports one chat at a time from a normal muse.ai tab, not from the side panel. If you need more, [tell me](https://github.com/sherman-yang/chat-exporter-for-muse/issues/new/choose) what you would use it for.

## Support this project

Where do your chats go after the export: into a report, your notes or an archive? [Tell me](https://github.com/sherman-yang/chat-exporter-for-muse/issues/new/choose), because the answers decide what comes next.

- [Star the repository](https://github.com/sherman-yang/chat-exporter-for-muse), so that others find it
- Share it with someone who works with Muse
- [Help with code, translations or ideas](CONTRIBUTING.md)

What has changed is in the [changelog](CHANGELOG.md).

## Contributing

Issues and pull requests are welcome, see [how to help](CONTRIBUTING.md). Never include private chats in an issue.

## License

Released under the [MIT License](LICENSE). The extension contains no code of others. The tests use formulas made with KaTeX, see [Third-party notices](THIRD-PARTY-NOTICES.md).

Muse and Meta are trademarks of Meta. Word is a trademark of Microsoft. They are used here only to describe what the extension works with. Other names belong to their owners.
