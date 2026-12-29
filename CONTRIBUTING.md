# How to help

Every language is welcome.

## Without code

- Tell me [what is missing or annoys you](https://github.com/sherman-yang/chat-exporter-for-muse/issues/new/choose). One sentence is enough.
- Check a translation. The store texts are in `store/description.<language>.txt`, the name and summary in `extension/_locales/`.
- Tell me when muse.ai looks different and the export stops working.

Never post private chats, names or email addresses. A made-up example is best.

## Your first change

1. Fork the repository and clone your fork.
2. Load the `extension` folder in `chrome://extensions` with **Load unpacked**.
3. Change something. Only `extension/capture.js` knows muse.ai; the converters are in `extension/formats/`.
4. Run `node --test tests/*.test.mjs`, and `node tests/e2e.mjs` for everything in the browser.
5. Open a pull request and say what a user will notice.

## What makes a change easy to accept

- One topic, with a test that fails without the change
- No new permission and no library, unless we have talked about it in an issue
- No guesses: if something can't be read, the user is told
- `README.md` and `README.zh-CN.md` say the same
