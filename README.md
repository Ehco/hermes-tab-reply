# Tab Reply for Hermes Desktop

Get one suggested follow-up in the empty message box after Hermes answers. Press **Tab** to turn it into an editable draft, **Esc** to dismiss, or just start typing. You decide when to send.

![An inline suggestion asks to bring a Windows photo exporter to Linux, preserve the original files and use both GPUs.](docs/preview.png)

*Illustration from the browser test using fictional chat and memory data.*

Tab Reply asks the model what you would say next. It can combine details from earlier in the conversation with saved preferences and project notes. A simple yes or no can stay short. A change request can include the original constraints, the environment and the expected result.

## Before installing

**Automatic suggestions and memory are enabled by default.** Each eligible completed reply in the visible, focused chat can trigger one additional model request through Hermes. That request can include the **entire visible text conversation and enabled saved memories**. Long chats can increase latency and provider costs. Read [Data and permissions](#data-and-permissions) before enabling it on a sensitive profile.

This is an independent community plugin for **Hermes Desktop**. Tested on Windows with Desktop 1.0.2. The inline preview depends on the editor markup and can break when that markup changes.

## Install

1. Download the [v1.1.0 plugin ZIP](https://github.com/Ehco/hermes-tab-reply/releases/download/v1.1.0/tab-reply-1.1.0.zip) and extract it.
2. Copy the extracted **tab-reply** folder into Hermes’ **desktop-plugins** folder. If installing from a source checkout, copy [desktop/plugin.js](desktop/plugin.js) into a folder named **tab-reply** there.
3. Press **Ctrl+K** in Hermes and search for **Tab Reply**. Choose **Try a sample conversation** in an empty chat box. If the commands are missing, use **Reload desktop plugins** or restart Hermes.

| Installation | Final file location |
| --- | --- |
| Windows default | `%LOCALAPPDATA%\hermes\desktop-plugins\tab-reply\plugin.js` |
| Standard home on macOS or Linux | `~/.hermes/desktop-plugins/tab-reply/plugin.js` |
| Custom Hermes home | `<HERMES_HOME>/desktop-plugins/tab-reply/plugin.js` |

Use only one copy of the plugin. If you have an earlier standalone version, replace its `plugin.js`. No separate API key, package manager or Python service is required at runtime. The plugin uses your configured Hermes provider.

## Using Tab Reply

Click the empty message box after Hermes finishes. A muted suggestion appears when the model can predict a useful next step. **Tab** inserts the text into that chat. Review and edit it, then send using your usual shortcut. Typing or changing chats cancels a pending suggestion. The plugin leaves nonempty drafts, attachments, open completion menus and modified Tab shortcuts alone.

### Commands

Open the command palette with **Ctrl+K** or **⌘K** and search for **Tab Reply**.

| Command | What it does |
| --- | --- |
| **Suggest a reply now** | Request a prediction for an existing chat with a completed answer. |
| **Check context and memory** | Show the message and memory counts plus the automatic setting. It makes no model request and displays no message content. |
| **Toggle Hermes memory** | Exclude or include the active agent’s enabled memory stores for future predictions. |
| **Toggle automatic suggestions** | Switch between automatic and on-demand predictions. |
| **Try a sample conversation** | Ask the configured model for a draft using a fictional photo-export conversation and fictional notes. |

The switches persist for this Desktop installation. To disable the plugin, switch off **Tab Reply** under **Capabilities → Plugins**. To uninstall a manual copy, remove the `desktop-plugins/tab-reply` folder.

## How context is selected

- The plugin reads the focused conversation through `session.history`. It selects visible user messages and assistant answers, skipping intermediate progress, hidden messages, system and tool rows, reasoning fields and drafts.
- With memory enabled, it checks the active profile’s settings and reads the [built-in Hermes memory stores](https://hermesagent.com/docs/user-guide/features/memory) through `learning.frames` and, for long cards, `learning.detail`. It uses enabled `MEMORY.md` project notes and `USER.md` preferences. It does not search other conversations, query external memory plugins, or edit the memory files.
- The model is asked to prioritize the latest user instructions, use relevant facts and match the user’s style. The plugin imposes no fixed word count, character ceiling or number of turns. It estimates the input budget from the model’s reported context window, falling back to the configured window when available and otherwise a 32,768-token estimate. Oversized conversations use the newest exchange, the original goal and relevant earlier passages in chronological order. Hermes and the provider still have context, output and timeout limits.
- A missing or ambiguous profile, unavailable memory API or disabled memory store can leave the model with chat context alone. **Check context and memory** shows what is available.

## Data and permissions

Tab Reply makes a stateless `llm.oneshot` request with the selected text, notes and prediction instructions. Treat this as sharing that context with your Hermes model provider. Saved notes can cover unrelated projects. Some common credential patterns are masked, but private information can remain. Turn off automatic suggestions before sensitive work. Disabling a feature cannot recall a request already sent.

The plugin reads `config.get` for the memory switches, disabled toolsets and configured context size. Hermes returns its configuration object. The plugin never includes that object in the prediction request. It keeps only the two toggle settings in plugin storage. There is no analytics endpoint, direct credential-file access, shell execution, background service or self-updater.

Desktop plugins run with the renderer’s privileges. Tab Reply uses the Hermes composer API for draft checks and insertion. It also locates the active editor, adds a temporary visual hint, observes editor changes and listens for keyboard and input events. The preview is separate from the editable text. The plugin does not submit messages or approve actions. Always check the draft for mistakes.

## Catalog status

Standalone distribution. Hermes’ [catalog rule 8](https://hermesagent.com/docs/developer-guide/plugins/catalog-submission) requires SDK-only access to the Desktop UI. The installed SDK does not expose the inline preview and scoped Tab behavior this build uses. A native preview hook would let the plugin drop its editor selectors. See the [upstream feature request](https://github.com/NousResearch/hermes-agent/issues/153327).

## Development

The plugin is plain JavaScript in [desktop/plugin.js](desktop/plugin.js). Only the tests need Node.js 20+ and Playwright.

```sh
npm ci
npx playwright install chromium
npm test
```

Set `TEST_BROWSER` to a local Chromium executable to use an existing browser for the tests. They run against a local composer fixture with a simulated Hermes SDK, without contacting a model. The suite checks long and multiline insertion, context selection, profile isolation, memory fallbacks, nonempty drafts, keyboard handling, stale replies and cleanup. To regenerate the synthetic screenshot, run `node tests/desktop.cjs --preview`.

## License

[MIT](LICENSE) © 2026 Ehco
