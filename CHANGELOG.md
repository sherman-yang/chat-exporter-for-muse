# Changelog

**English** | [简体中文](CHANGELOG.zh-CN.md)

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
