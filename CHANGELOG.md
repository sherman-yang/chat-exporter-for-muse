# Changelog

**English** | [简体中文](CHANGELOG.zh-CN.md)

## 1.3.0

- The Word button shows the paper size of the file, Letter or A4. Thanks to [Vishal Attri](https://github.com/Vishalattri2110)

## 1.2.0

- The popup shows the version of the extension next to its title

## 1.1.1

- Waits 20 seconds instead of 10 if muse.ai is silent at first. Before, a very slow start could cut off the oldest messages without a warning
- The Markdown ZIP can be unpacked with more programs if the chat name has letters such as 测 or ä. Very long names are shortened
- If the popup closes while the file is being made, the export is offered again with the same choices
- The icon always shows the newest state, and the sign goes away if new messages come after the reading
- A print page never shows a later export
- An update of the extension during an export no longer disturbs the next one

## 1.1.0

- New option for Markdown: "Include pictures" saves a ZIP file with the text and its pictures. Untick it to get a single `.md` file with descriptions
- The popup is much smaller. Format and messages take one row each
- The icon shows the progress of an export, so you can close the popup meanwhile
- After each export, the popup goes back to PDF and all messages
- While a chat is read, the popup asks you to stay in it

## 1.0.1

- Pictures appear in PDF and Word files. Before, most of them were only marked as unreadable
- Word files also work with formulas that have something above or below a sign, and with empty tables of formulas
- Nothing is saved while Muse is still writing, even if it pauses
- Waits longer for older messages. After a warning, a new export reads the chat again
- If you closed the popup, it tells you at the next opening how the export ended
- Notes about missing pictures count only the messages you chose, and PDF shows them too. Videos in cards are marked

## 1.0.0

First version.

- Export the open muse.ai chat to PDF, Word or a Markdown file, or copy it as Markdown for another AI
- All messages, only yours, only Muse's answers, or the ones you tick
- Tables, lists, code, links, pictures, time labels, and formulas that you can edit in Word
- Waits for slow connections. If a message can't be read, nothing is saved and you are told
- Asks for your agreement before it reads anything
