<p align="center">
  <img src="assets/abacus-desktop-card.svg" alt="Abacus Desktop: the coding agent, in a window" width="840" />
</p>

<p align="center">
  <a href="https://github.com/empero-org/abacus-desktop/releases/latest"><img src="https://img.shields.io/github/v/release/empero-org/abacus-desktop?label=release&color=7b3fe4" alt="Latest release" /></a>
  <a href="https://github.com/empero-org/abacus-desktop/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/empero-org/abacus-desktop/ci.yml?branch=main&label=CI" alt="CI status" /></a>
  <a href="https://github.com/empero-org/abacus-desktop/releases"><img src="https://img.shields.io/github/downloads/empero-org/abacus-desktop/total?label=downloads&color=7b3fe4" alt="Downloads" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-Apache--2.0-7b3fe4" alt="License: Apache 2.0" /></a>
  <img src="https://img.shields.io/badge/platforms-macOS%20%7C%20Linux%20%7C%20Windows-7b3fe4" alt="macOS, Linux and Windows" />
</p>

<p align="center">
  <a href="#install">Install</a> ·
  <a href="#what-you-get">What you get</a> ·
  <a href="#development">Development</a> ·
  <a href="https://github.com/empero-org/abacus">Abacus for the terminal</a>
</p>

Abacus Desktop puts [Abacus](https://github.com/empero-org/abacus), the coding
agent, in a window. Your projects and conversations are on the left, the agent's
work is in the middle, and the editor, browser and terminal are a click away when
you want to look closer.

It uses the same `abacus` you may already have in your terminal: the same models,
the same settings, the same sessions. Start something in one and carry on in the
other.

## Install

macOS and Linux:

```sh
curl -fsSL https://abacus.empero.org/install.sh | sh -s -- --desktop
```

Windows, in PowerShell:

```powershell
$env:ABACUS_INSTALL="desktop"; irm https://abacus.empero.org/install.ps1 | iex
```

This installs the app and the CLI it runs on. `abacus update` keeps both up to
date. The first time you open the app, it helps you connect a provider and pick a
model.

<details>
<summary>Download it yourself</summary>

Get the app from the
[latest release](https://github.com/empero-org/abacus-desktop/releases/latest),
and install the CLI with the command above, without `--desktop`.

| System                 | File                                                       |
| ---------------------- | ---------------------------------------------------------- |
| macOS, Apple silicon   | `Abacus-mac-arm64.dmg`                                     |
| macOS, Intel           | `Abacus-mac-x64.dmg`                                       |
| Windows                | `Abacus-win-x64.exe`                                       |
| Debian, Ubuntu         | `Abacus-linux-amd64.deb`                                   |
| Debian, Ubuntu (arm64) | `Abacus-linux-arm64.deb`                                   |
| Other Linux            | `Abacus-linux-x86_64.AppImage`, `Abacus-linux-x64.tar.gz`  |
| Other Linux (arm64)    | `Abacus-linux-arm64.AppImage`, `Abacus-linux-arm64.tar.gz` |

The app is not code-signed or notarized yet, so a downloaded copy needs a nudge
the first time: on macOS, System Settings → Privacy & Security → Open Anyway; on
Windows, More info → Run anyway. The installer above takes care of this for you.

</details>

The app needs Abacus 0.7.1 or newer; rolling back past the last turn and goal
audit need 0.8.6. It finds `abacus` in the usual places and on your `PATH`. Set
`ABACUS_BIN` to use a specific one.

## What you get

**A conversation you can follow.** Answers stream in with highlighted code, maths
and diagrams. Every step the agent takes is one line you can open. Send another
message while it works and it waits its turn, or steers the work right away.

**You stay in charge.** In Auto, a reviewer model checks anything beyond edits in
your project; when it is unsure, the question comes to you, right above the
message box. Stop ends the work at once, along with any command that is running.

**An undo that works.** Each turn that changed files ends with a card: what
changed, line by line. Put one file back, or go back to before any earlier turn.
If you edited a file yourself in between, the app asks first and keeps your
version.

**Everything in one window.** A code editor with completions, a browser the agent
can use while you watch, terminals in tabs, and the subagents it has running.

**Your projects, wherever you are.** Pin the ones you use most. Sign in to Abacus
Sync and sessions from your other machines appear here too.

**It looks how you like.** Six palettes in dark and light, your choice of fonts
and text size, and a wallpaper if you want one.

**And a pet.** Turn it on in Settings and a small companion sits on your desktop,
showing when Abacus is working, waiting for you, or done. Bead comes with the app.
You can also import your own, or browse the ones people share on
[codex-pets.net](https://codex-pets.net), a community site we do not run.

## Privacy

The app has no service of its own. It talks to the `abacus` on your machine, which
talks to the model provider you chose. What Abacus itself sends, and how to turn
it off, is in its [privacy guide](https://github.com/empero-org/abacus/blob/main/docs/privacy.md).
Pages in the browser pane run in a session of their own, apart from the app.

## Development

You need Node 24.14 or newer and pnpm 10; `mise install` sets up both.

```sh
pnpm install
pnpm dev                    # the app with hot reload
pnpm dev -- ~/my-project    # ...opened straight into a project
pnpm lint && pnpm typecheck && pnpm test
pnpm package                # installers for this platform, in packages/desktop/dist
```

| Package            | What it is                                                                        |
| ------------------ | --------------------------------------------------------------------------------- |
| `packages/desktop` | The Electron main process: one `abacus app-server` per window, terminals, browser |
| `packages/ui`      | The window itself, in React. `src/abacus` is the app, `src/components` its parts  |

Found a bug, or missing something? Open an
[issue](https://github.com/empero-org/abacus-desktop/issues), or use the bug button
at the bottom of the sidebar.

## License

Apache License 2.0; see [LICENSE](LICENSE). Abacus Desktop started from
[ZCode](https://github.com/zai-org/ZCode) by Z.ai; see [NOTICE](NOTICE) and
[THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).
