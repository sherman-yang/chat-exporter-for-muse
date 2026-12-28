# Chat Exporter for Muse

[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

**English** | [简体中文](README.zh-CN.md)

A Chrome extension that saves the open [muse.ai](https://muse.ai) chat as **PDF, Word or Markdown**, complete and in good shape.

> Unofficial. This project is not affiliated with, endorsed by or sponsored by Meta.

<img src="assets/screenshot.png" alt="The popup with the formats PDF, Word, Markdown and Copy" width="340">

## Features

- **Four ways out:** PDF, a real Word file (`.docx`), a Markdown file, or Markdown on the clipboard.
- **Complete or not at all:** the extension counts the messages of the chat and the ones it has read. If one is missing, it says so and saves nothing.
- **Your choice of messages:** the whole chat, only Muse's answers, or single messages.
- **Keeps the formatting:** tables, lists, headings, bold, links, dividers, code blocks, formulas, pictures and Muse's time labels.
- **All languages:** Chinese, Japanese, Korean, Arabic and others, also in the PDF.
- **Free and private:** no limits, no account, no server, no tracking. Chrome shows no permission warning.

## Formats

| | PDF | Word | Markdown |
| --- | --- | --- | --- |
| Tables, lists, headings, code | Yes | Yes | Yes |
| Formulas | As in print | Word formulas that you can edit | LaTeX between `$` signs |
| Pictures | Yes | Yes | A note with the description |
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

To update, get the latest code and click the refresh button of the extension in `chrome://extensions`.

## Usage

1. Open a chat on muse.ai and wait until Muse has finished its answer.
2. Click the extension icon and choose a format and the messages.
3. Click the button at the bottom. The chat scrolls by itself while it is read, then returns to its old position.
4. For PDF, a page with the chat and Chrome's print window open. Choose **Save as PDF** as the destination.

### Good to know

- Keep the Muse tab in front while the chat is read. If you go to another tab, the reading pauses until you come back.
- You can close the popup while the chat is read. Open it again to get the file.
- A long chat takes time, because muse.ai loads its older messages in batches. A second export of the same, unchanged chat starts at once.
- To choose many messages in the list, click the first one, then the last one while you hold Shift.
- Muse's time labels stand between groups of messages. They are copied as Muse shows them, so today's labels may have no date. The top of every export has the date and time.

## How it works

1. After your click, Chrome gives the extension access to this one tab (`activeTab`). Before that it can't see any page.
2. It scrolls to the top until muse.ai loads no more older messages.
3. It scrolls down once and reads each message when muse.ai draws it, because muse.ai draws only the messages near the visible part.
4. It tries again for messages that weren't drawn in time, then compares the IDs of all messages in the chat with the ones it has read.
5. It creates the file on your computer. The Word file and its ZIP container are written by the extension's own code, without other libraries.

## Privacy and security

See also the [privacy policy](PRIVACY.md).

- The extension reads a chat only when you export it, and sends nothing anywhere.
- It never sends, edits or deletes anything in Muse.
- It saves only your last choice of format and messages.

| Permission | Used for |
| --- | --- |
| `activeTab` | Access to the tab in front, only after you click the icon |
| `scripting` | Read the open chat in that tab |

## Limitations

- The extension relies on details of the muse.ai page that are not documented and can change at any time. If it no longer recognizes the page, it stops with a message instead of saving a wrong file.
- muse.ai doesn't tell when the first message is reached. The extension waits at least 4 seconds for older messages, and longer on a slow connection. If you doubt the result, compare the first message in the file with the first one in the chat.
- If muse.ai can't show a picture or a card, the export marks its place, and the popup tells you.
- Buttons, reactions, videos and sound are not exported. Videos and sound are marked with a note.
- Cards, such as links and spaces, are exported as boxes with their text.
- Pictures have the size that muse.ai shows, at most 2000 pixels on the longer side.
- One chat at a time.

## Development

The extension is plain JavaScript without a build step.

| Path | Content |
| --- | --- |
| `extension/capture.js` | Scrolls through the chat and reads it. Runs in the muse.ai tab |
| `extension/formats/` | Turns the messages into Markdown, Word and the print page |
| `extension/popup.*`, `extension/print.*` | The popup and the print page |
| `tests/` | Tests, and a stand-in for muse.ai with made-up chats |
| `assets/` | Source of the icon and the screenshot |
| `store/` | Chrome Web Store listing, its images and the scripts that create the images and the ZIP file |

The tests need Node.js 22 or later. The browser tests also need `openssl` and Chrome for Testing. They use the browser that Playwright has downloaded (`npx playwright install chromium`), or the one in `CHROME=/path/to/browser`. They run with a temporary profile and never contact muse.ai.

Converters, documents and the rules of the Chrome Web Store:

```bash
node --test tests/*.test.mjs
```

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

## Contributing

Issues and pull requests are welcome. Please run the tests before you open a pull request, and never include private chats in an issue.

## License

Released under the [MIT License](LICENSE). The extension contains no code of others. The tests use formulas made with KaTeX, see [Third-party notices](THIRD-PARTY-NOTICES.md).

Muse and Meta are trademarks of Meta. Word is a trademark of Microsoft. They are used here only to describe what the extension works with. Other names belong to their owners.
