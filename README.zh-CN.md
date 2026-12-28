# Chat Exporter for Muse

[![许可证：MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

[English](README.md) | **简体中文**

一个 Chrome 插件，把当前打开的 [muse.ai](https://muse.ai) 对话保存为 **PDF、Word 或 Markdown**，内容完整，排版清楚。

> 非官方项目，与 Meta 没有关联，也未获得 Meta 的认可或赞助。

<img src="assets/screenshot.png" alt="弹窗中有 PDF、Word、Markdown 和复制四种格式" width="340">

## 功能

- **四种导出方式：** PDF、真正的 Word 文件（`.docx`）、Markdown 文件，或把 Markdown 复制到剪贴板。
- **要么完整，要么不保存：** 插件会核对对话里的消息数和已读取的消息数。只要缺少一条，就会提示，并且不保存任何文件。
- **自选消息：** 整个对话、只要 Muse 的回答，或逐条勾选。
- **保留格式：** 表格、列表、标题、粗体、链接、分隔线、代码块、公式、图片和 Muse 的时间标签。
- **支持各种语言：** 中文、日文、韩文、阿拉伯文等，在 PDF 里也能正常显示。
- **免费且保护隐私：** 没有限制，不需要账号，没有服务器，也没有跟踪。Chrome 不会显示权限警告。

## 格式

| | PDF | Word | Markdown |
| --- | --- | --- | --- |
| 表格、列表、标题、代码 | 支持 | 支持 | 支持 |
| 公式 | 印刷效果 | 可编辑的 Word 公式 | `$` 符号之间的 LaTeX |
| 图片 | 支持 | 支持 | 用文字说明代替 |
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

更新时，先获取最新代码，再到 `chrome://extensions` 里点这个插件的刷新按钮。

## 使用

1. 在 muse.ai 打开一个对话，等 Muse 回答完毕。
2. 点插件图标，选择格式和要导出的消息。
3. 点最下面的按钮。读取时对话会自动滚动，结束后回到原来的位置。
4. 导出 PDF 时，会打开一个显示对话的页面和 Chrome 的打印窗口。目标打印机请选择**另存为 PDF**。

### 使用须知

- 读取时请让 Muse 标签页保持在最前面。如果切换到其他标签页，读取会暂停，回来后继续。
- 读取时可以关闭弹窗。再次打开弹窗即可得到文件。
- 长对话需要一些时间，因为 muse.ai 会分批加载旧消息。对话没有变化时，再次导出会立即开始。
- 要在列表里选择很多条消息，先点第一条，再按住 Shift 点最后一条。
- Muse 的时间标签位于各组消息之间。插件会原样复制，所以当天的标签可能没有日期。每个导出文件的顶部都有日期和时间。

## 工作原理

1. 你点击图标后，Chrome 才允许插件访问这一个标签页（`activeTab`）。在此之前，它看不到任何页面。
2. 插件向上滚动，直到 muse.ai 不再加载更早的消息。
3. 插件再向下滚动一遍，在 muse.ai 绘制每条消息时读取它，因为 muse.ai 只绘制可见区域附近的消息。
4. 对没有及时绘制的消息再试一次，然后把对话里所有消息的 ID 与已读取的逐一核对。
5. 在你的电脑上生成文件。Word 文件及其 ZIP 容器由插件自己的代码生成，不使用其他库。

## 隐私与安全

另请参阅[隐私政策](PRIVACY.zh-CN.md)。

- 插件只在你导出时读取对话，不会向任何地方发送数据。
- 它绝不会在 Muse 里发送、修改或删除任何内容。
- 它只保存你上次选择的格式和消息范围。

| 权限 | 用途 |
| --- | --- |
| `activeTab` | 只在你点击图标后，访问最前面的标签页 |
| `scripting` | 读取该标签页中打开的对话 |

## 局限

- 插件依赖 muse.ai 页面的一些细节，这些细节没有公开文档，随时可能改变。如果插件认不出页面，会停止并提示，而不会保存错误的文件。
- muse.ai 不会说明是否已到第一条消息。插件至少等待 4 秒看有没有更早的消息，网络慢时等待更久。如果对结果有疑问，请比较文件中的第一条消息和对话中的第一条消息。
- 如果 muse.ai 无法显示某张图片或卡片，导出文件会标出位置，弹窗也会提示。
- 不导出按钮、表情回应、视频和声音。视频和声音的位置会有文字说明。
- 链接、空间等卡片会导出为带文字的方框。
- 图片尺寸与 muse.ai 显示的一致，长边最多 2000 像素。
- 一次导出一个对话。

## 开发

本插件是纯 JavaScript，没有构建步骤。

| 路径 | 内容 |
| --- | --- |
| `extension/capture.js` | 滚动并读取对话，在 muse.ai 标签页中运行 |
| `extension/formats/` | 把消息转换为 Markdown、Word 和打印页面 |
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

## 参与贡献

欢迎提交 issue 和 pull request。提交 pull request 前请先运行测试，也不要在 issue 里附上私人对话。

## 许可证

以 [MIT 许可证](LICENSE)发布。插件不包含他人的代码。测试使用了由 KaTeX 生成的公式，见[第三方声明](THIRD-PARTY-NOTICES.md)。

Muse 和 Meta 是 Meta 的商标，Word 是 Microsoft 的商标，这里只用于说明本插件适用的对象。其他名称归各自所有者所有。
