# Chat Exporter for Muse

[![许可证：MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

[English](README.md) | **简体中文**

**保留整个 [muse.ai](https://muse.ai) 对话，或者发给别的 AI 继续聊。** 这个 Chrome 插件可以把它导出为 PDF、Word 或 Markdown。表格仍然是表格，公式在 Word 里可以继续编辑。

> 非官方项目，与 Meta 没有关联，也未获得 Meta 的认可或赞助。

<img src="assets/screenshot.png" alt="弹窗中有 PDF、Word、Markdown 和复制四种格式" width="340">

## 功能

- **四种导出方式：** PDF、真正的 Word 文件（`.docx`）、Markdown 文件（可带图片），或把 Markdown 复制到剪贴板。
- **检查有没有遗漏：** 插件会把页面上的消息与已读取的逐一核对。只要有一条读不出来，就会提示，并且不保存任何文件。网络慢时它会等待；如果最早的消息可能缺失，它会提醒你。
- **到别的 AI 继续聊：** 把整个对话复制为 Markdown，粘贴过去即可。每条消息都标明是你还是 Muse 说的。
- **自选消息：** 整个对话、只要你的消息、只要 Muse 的回答，或逐条勾选。
- **保留格式：** 表格、列表、标题、粗体、链接、分隔线、代码块、公式、图片和 Muse 的时间标签。
- **支持各种语言：** 中文、日文、韩文、阿拉伯文等，在 PDF 里也能正常显示。
- **免费且保护隐私：** 没有限制，不需要账号，没有服务器，也没有跟踪。Chrome 不会显示权限警告。

## 格式

| | PDF | Word | Markdown |
| --- | --- | --- | --- |
| 表格、列表、标题、代码 | 支持 | 支持 | 支持 |
| 公式 | 印刷效果 | 可编辑的 Word 公式 | `$` 符号之间的 LaTeX |
| 图片 | 支持 | 支持 | 保存为带 `images` 文件夹的 ZIP，或用文字说明代替 |
| 页码 | 有 | 有 | 无 |

## 环境要求

- Chrome 131 或更新版本
- 在普通标签页里打开的 muse.ai 对话。不支持 Muse 侧边栏

## 安装

1. 下载本仓库，或者克隆：

   ```bash
   git clone https://github.com/sherman-yang/chat-exporter-for-muse.git
   ```

2. 打开 `chrome://extensions`，开启**开发者模式**。
3. 点**加载已解压的扩展程序**，选择 `extension` 文件夹。
4. 把插件固定到工具栏。
5. 在 muse.ai 点插件图标，同意插件要读取的内容。

更新时，先获取最新代码，再到 `chrome://extensions` 里点这个插件的刷新按钮。

## 使用

1. 在 muse.ai 打开一个对话，等 Muse 回答完毕。
2. 点插件图标，选择格式和要导出的消息。
3. 点最下面的按钮。读取时对话会自动滚动，结束后回到原来的位置。
4. 导出 PDF 时，会打开一个显示对话的页面和 Chrome 的打印窗口。目标打印机请选择**另存为 PDF**。

成功了吗？[加个星](https://github.com/sherman-yang/chat-exporter-for-muse)，能帮助有同样需要的人找到它。

### 使用须知

- 读取时请停留在这个对话里。如果在同一个标签页打开别的对话，导出会停止，不保存任何内容。如果切换到其他标签页，读取会暂停，回来后继续。
- 读取时可以关闭弹窗。图标会显示进度：百分比、**II** 表示暂停、**✓** 表示可以导出、**!** 表示导出已停止。把图标固定在工具栏上才能看到。如果这时已经读取完毕，再点一次按钮即可得到文件；如果出了问题，弹窗会说明原因。
- 每次导出后，弹窗会恢复为 PDF、全部消息、包含图片。
- 长对话需要一些时间，因为 muse.ai 会分批加载旧消息。对话没有变化时，再次导出会立即开始；但如果上一次有内容缺失，就会重新读取对话。
- 选择 Markdown 时，**Include pictures**（包含图片）会保存一个 ZIP 文件，里面是文字和 `images` 文件夹。解压后请把两者放在一起，这样文字才能找到图片。不勾选，或所选消息里没有图片时，会得到一个 `.md` 文件。**Copy** 始终用文字说明代替图片。
- 要在列表里选择很多条消息，先点第一条，再按住 Shift 点最后一条。**Invert** 会反选：勾选的与未勾选的互换。
- Muse 的时间标签位于各组消息之间。插件会原样复制，所以当天的标签可能没有日期。每个导出文件的顶部都有日期和时间。

## 工作原理

1. 你点击图标后，Chrome 才允许插件访问这一个标签页（`activeTab`）。在此之前，它看不到任何页面。
2. 插件向上滚动。只要 muse.ai 显示加载标志，它就一直等待。至少 10 秒既没有标志也没有新消息，才算到了开头。
3. 插件再向下滚动一遍，在 muse.ai 绘制每条消息时读取它，因为 muse.ai 只绘制可见区域附近的消息。
4. 对没有及时绘制的消息再试一次，然后把对话里所有消息的 ID 与已读取的逐一核对。如果 Muse 还在写回答，它不会保存任何内容，并且会告诉你。
5. 每次导出都有一个 ID。如果弹窗与页面之间的回复丢失，弹窗会重复询问，最多 10 秒；对同一个 ID，页面绝不会读取两次。
6. 大多数图片来自 Meta 的图片服务器，Chrome 不允许页面直接从屏幕上复制它们。所以插件会用允许复制的方式把每张图片再加载一次，最多等 15 秒，然后再试第二次。
7. 在你的电脑上生成文件。Word 和 ZIP 文件由插件自己的代码生成，不使用其他库。

## 隐私与安全

另请参阅[隐私政策](PRIVACY.zh-CN.md)。

- 读取任何内容之前，它会先征得你的同意。
- 插件只在你导出时读取对话，不会把它发送到任何地方。
- 为了复制图片，插件可能会从 muse.ai 使用的地址再加载一次图片，不带 cookie。
- 它绝不会在 Muse 里发送、修改或删除任何内容。
- 它在 Chrome 里只保存你的同意。

| 权限 | 用途 |
| --- | --- |
| `activeTab` | 只在你点击图标后，访问最前面的标签页 |
| `scripting` | 读取该标签页中打开的对话 |

## 局限

- 插件依赖 muse.ai 页面的一些细节，这些细节没有公开文档，随时可能改变。如果插件认不出页面，会停止并提示，而不会保存错误的文件。
- muse.ai 不会说明是否已到第一条消息，插件依靠页面的加载标志来判断。如果标志出现后没有带来消息，或者较慢的一批消息没有显示标志，它会提醒你最早的消息可能缺失。如果 muse.ai 加载了 40 秒仍没有消息，它会停止，并且不保存任何文件。
- 如果 muse.ai 无法显示某张图片或卡片，导出文件会标出位置，弹窗也会提示。
- 不导出按钮、表情回应、视频和声音。视频和声音的位置会有文字说明。
- 链接、空间等卡片会导出为带文字的方框。
- 图片长边最多 2000 像素。如果试了第二次仍无法加载图片，导出文件会标出位置。
- 一次导出一个对话。

## 开发

本插件是纯 JavaScript，没有构建步骤。

| 路径 | 内容 |
| --- | --- |
| `extension/capture.js` | 滚动并读取对话，在 muse.ai 标签页中运行 |
| `extension/formats/` | 把消息转换为 Markdown、Word 和打印页面 |
| `extension/background.js` | 在图标上显示进度 |
| `extension/chat.js`、`extension/links.js` | 向 muse.ai 标签页提问，以及各个链接的地址 |
| `extension/popup.*`、`extension/print.*` | 弹窗和打印页面 |
| `tests/` | 测试，以及带虚构对话的 muse.ai 模拟页面 |
| `assets/` | 图标源文件和截图 |
| `store/` | Chrome 应用商店的介绍、图片，以及生成图片和 ZIP 文件的脚本 |

测试需要 Node.js 22 或更新版本。浏览器测试还需要 `openssl` 和 Chrome for Testing，会使用 Playwright 已下载的浏览器（`npx playwright install chromium`），或 `CHROME=/path/to/browser` 指定的浏览器。测试使用临时配置文件，不会访问 muse.ai。

转换器、文档和 Chrome 应用商店的规则：

```bash
node --test tests/*.test.mjs
```

浏览器中的完整流程，从点击图标到生成文件：

```bash
node tests/e2e.mjs
```

商店介绍和本页使用的图片，每次界面有变化后都要重新生成。需要 Playwright 的无界面浏览器（`npx playwright install chromium`）：

```bash
node store/render-images.mjs
```

Chrome 应用商店使用的 ZIP 文件，保存在 `dist/`：

```bash
store/package.sh
```

### 改造成你自己的

只有 `capture.js` 了解 muse.ai：选择器和等待时间都在文件开头。它把对话转换成纯数据，格式说明也在那里。`formats/` 里的转换器与网站无关，所以你可以把它们用于其他聊天页面。

## 常见问题

### 怎样把 Muse 对话导出为 PDF？

在 muse.ai 打开对话，点 Chat Exporter for Muse 的图标，选择 PDF，再点 "Open print window"。在 Chrome 的打印窗口里选择"另存为 PDF"。插件会先加载更早的消息，你不用自己滚动。

### 能把 Muse 对话保存为 Word 文档吗？

可以。Chat Exporter for Muse 会生成 `.docx` 文件，里面是真正的表格、列表、图片和页码。公式会变成可以编辑的 Word 公式。

### 怎样备份 Muse 对话？

打开对话，导出全部消息，例如存成 Word 或 Markdown 文件。备份就在你的电脑上，不打开 muse.ai 也能阅读。备份只供阅读：Chat Exporter for Muse 不能把它重新载入 Muse。

### 怎样把 Muse 对话迁移到别的 AI 继续聊？

选择 "Copy"，把文字粘贴到别的 AI，或者附上 Markdown 文件。标题 "You" 和 "Muse" 标明每条消息是谁写的。再用一句话告诉对方 AI 要做什么。如果对话太长，对方装不下，就只选重要的消息。复制的文字里，图片只有文字说明。如果图片很重要，可以附上 PDF 或 Word 文件（如果对方 AI 能读取），或附上 Markdown ZIP 文件里的图片。

### 为什么直接打印页面会缺少长对话的内容？

muse.ai 只绘制可见区域附近的消息，向上滚动时才加载更早的消息，而打印窗口只能看到已经绘制的部分。所以本插件会滚动浏览对话，在每条消息出现时读取它。

### 能只导出部分消息吗？

可以。选择 "Only mine"（只要我的）或 "Only Muse's"（只要 Muse 的），或选择 "Choose" 后逐条勾选。按住 Shift 可以勾选一整段。

### 我的对话会被发送到别处吗？

不会。插件没有服务器，文件在你的电脑上生成。它会先征得你的同意，而且只在你点击图标的标签页里工作。

### 支持 Muse 侧边栏，或一次导出所有对话吗？

目前不支持。它每次从普通的 muse.ai 标签页导出一个对话。如果你需要更多，请[告诉我](https://github.com/sherman-yang/chat-exporter-for-muse/issues/new/choose)你会用来做什么。

## 支持本项目

你导出的对话之后会用在哪里：报告、笔记，还是存档？[告诉我](https://github.com/sherman-yang/chat-exporter-for-muse/issues/new/choose)，这些回答会决定接下来做什么。

- [给仓库加星](https://github.com/sherman-yang/chat-exporter-for-muse)，让更多人找到它
- 分享给使用 Muse 的人
- [帮忙写代码、翻译或提供想法](CONTRIBUTING.md)

更新内容见[更新日志](CHANGELOG.zh-CN.md)。

## 参与贡献

欢迎提交 issue 和 pull request，请看[如何帮忙](CONTRIBUTING.md)。请不要在 issue 里附上私人对话。

## 许可证

以 [MIT 许可证](LICENSE)发布。插件不包含他人的代码。测试使用了由 KaTeX 生成的公式，见[第三方声明](THIRD-PARTY-NOTICES.md)。

Muse 和 Meta 是 Meta 的商标，Word 是 Microsoft 的商标，这里只用于说明本插件适用的对象。其他名称归各自所有者所有。
