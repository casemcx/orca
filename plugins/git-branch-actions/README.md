# Git Branch Actions

A right-sidebar panel (`src/panel.ts`) listing the branches of the focused workspace, with three
actions on the branch you right-click: **Merge into _current_**, **Rebase _current_ onto this** and
**Checkout**. Its own worker (`src/worker.ts`) runs the system `git` in that workspace's worktree;
`src/protocol.ts` types both sides. Orca transpiles the TypeScript when it loads, so there is no
build step.

```sh
orca plugin dev load .   # also writes .orca/types, the typings tsconfig.json extends
npx tsc -p .             # optional type check
```

## What it does

- Right-click a branch (or click it, or focus it and press Enter) for its menu; Esc or a click
  outside closes it. The menu says whether it merges cleanly (`git merge-tree --write-tree`, git
  2.38 and later); pick an action and confirm it.
- Branches are grouped by source (Local, then each remote) and the group folds; the fold is
  remembered. A result notice stays until you dismiss it or run the next action.
- **Merge** runs `git merge --no-edit <branch>`; **Rebase** runs `git rebase <branch>`;
  **Checkout** runs `git switch <branch>`.
- A merge or rebase that stops at conflicts is left paused. Orca's Source Control shows it (it
  reads `MERGE_HEAD` and the rebase directories, whoever started the operation): resolve there,
  then **Continue** or **Abort**.
- An action is refused while another operation is paused, HEAD is detached, or the selected branch
  is the current one. The plugin's git runs outside Orca's own git locks, so it never starts
  underneath a half-finished Source Control operation.
- Uncommitted changes, tracked or not, do not block an action up front: git keeps them when it can
  and refuses, naming the files, when an action would overwrite them. The menu then shows what git
  said.

## Look

The panel styles itself from Orca's `--orca-*` theme variables. Branch sources and notice tones
use fixed hues (the ones Orca's Graph and git decorations use), switched by the `light` / `dark`
class Orca puts on the frame's `<html>`; they do not follow a custom theme.

Text follows Orca's UI language (`orca.locale`): Simplified Chinese for a `zh` tag, English
otherwise. The worker has no locale of its own, so every request carries the panel's.

## Limits

- Local workspaces only. An SSH, `runtime:` or WSL workspace is refused, because the worker runs on
  this computer.
- It cannot add items to Orca's own Graph or Source Control menus: plugins contribute their own
  panels, commands and status bar items, not entries in a built-in menu.
- There is no conflict view here; resolving is Source Control's job.
- The plugin asks for `workspace:read` only. To open Source Control on a conflict itself, add
  `workspace:write` to `capabilities` and call
  `orca.host.call('commands.run', { action: 'sidebar.sourceControl.toggle' })` in the worker.

## Develop

```sh
orca plugin validate .
orca plugin dev watch .    # loads this folder into Orca and prints its logs and reloads; Ctrl-C unloads it
orca plugin shot local.git-branch-actions --panel branches   # PNG of the open panel
```

`orca plugin check` renders components panels only, so it does not draw this one.
