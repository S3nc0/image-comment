# Image Comment

View images in VS Code, box any part, and add a comment about it to your AI chat.

Useful for screenshots, mockups, sprites and textures: point at the exact spot instead of describing it.

![A box drawn on an image, with a comment ready to add to the Claude Code chat](docs/comment.png)

## Install

1. Download the `.vsix` file from the [latest release](https://github.com/S3nc0/image-comment/releases/latest).
2. In VS Code, open the Extensions view, choose **Install from VSIX...** from its `...` menu, and pick the file.

Image Comment is not in the VS Code store yet, so new versions have to be installed the same way.

## Comment on part of an image

1. Open an image and click **Comment**.
2. Drag a box over the part you mean and write your note.
3. Choose an AI and click **Add to chat**. Check the message box in that chat, then send it.

The AI gets your note, a full-resolution picture of the box, the image's file path, and the box's exact pixel position. Very small boxes are enlarged so details are easier to see. Nothing is sent until you press Send in the chat.

You need the [Claude Code](https://marketplace.visualstudio.com/items?itemName=anthropic.claude-code), [Antigravity](https://marketplace.visualstudio.com/items?itemName=google.google-antigravity) or [Codex](https://marketplace.visualstudio.com/items?itemName=openai.chatgpt) extension, set up and signed in. If you have [AI Threads](https://github.com/S3nc0/ai-threads), you can also send comments to its lead AI. For any other chat, click **Copy** and paste the note.

If the chat was still starting and missed your comment, click **Add again** at the bottom of the image.

Notes are saved in an `.image-comments` folder in your workspace, which Git ignores. You can delete it at any time.

## View images

| Action | Mouse | Key |
|---|---|---|
| Zoom | Scroll | `+` and `-` |
| Move | Drag | Arrow keys |
| Fit to window | **Fit** | `0` |
| Actual size | **Actual size** | `1` |
| Start or stop a comment | **Comment** | `C` |
| Box the center (while commenting) | | `Enter` |
| Cancel a comment | **Cancel** | `Esc` |

The bottom bar shows the image size, and the color and position of the pixel under the pointer. The image refreshes when the file changes.

It opens PNG, JPG, GIF, WebP, AVIF, BMP and ICO files. SVG files still open as text; to view one, right-click its tab, choose **Reopen Editor With...**, then **Image Comment**.

The first time you open an image, VS Code asks whether to keep Image Comment as the default viewer. You can change this later with **Reopen Editor With...**.

## Limits

- It does not edit images.
- Comments on an animated image use a still frame.
- Images must be saved on disk before you can add a comment to a chat.
- Tested on macOS only.

## Development

```bash
npm ci
npm test
npm run package
```

The full tests need macOS with VS Code in Applications. Run `python3 test/samples.py .test/samples` once, then `node test/vscode.mjs view`, `chat` or `codex`. The chat tests use the AI extensions installed in your VS Code.

## License

[MIT](https://opensource.org/license/mit)
