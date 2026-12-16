// Every word the plugin shows, in the languages it ships. The panel reads Orca's locale and passes
// it with each request; the worker has no locale of its own.
const en = {
  title: 'Branches',
  refresh: 'Refresh',
  reading: 'Reading branches…',
  noWorkspace: 'No workspace is focused',
  noWorkspaceHint: 'Open a workspace to work with its branches.',
  retry: 'Retry',
  dismiss: 'Dismiss',
  local: 'Local',
  separator: ', ',
  currentBranch: 'the current branch',
  ahead: (count: number) => `${count} ahead`,
  behind: (count: number) => `${count} behind`,
  otherWorktree: 'Checked out in another worktree',
  current: 'Current branch',
  operation: (name: string) => name,
  detached: (at: string) => `HEAD is detached at ${at}; check out a branch first.`,
  operationInProgress: (operation: string) =>
    `A ${operation} is in progress. Finish or abort it in Source Control before changing branches.`,
  dirty: 'This workspace has uncommitted changes; git refuses an action that would overwrite them.',
  mergeInto: (current: string) => `Merge into ${current}`,
  rebaseOnto: (current: string) => `Rebase ${current} onto this`,
  checkout: 'Checkout',
  sameBranch: (name: string) => `${name} is the branch checked out here.`,
  operationPaused: (operation: string) =>
    `A ${operation} is paused here; finish or abort it in Source Control first.`,
  previewClean: 'Merges into the current branch cleanly.',
  previewConflicts:
    'Conflicts with the current branch: the merge stops for you to resolve in Source Control.',
  previewUnknown:
    'Could not tell whether it merges cleanly (this git has no merge-tree --write-tree).',
  mergeTitle: (branch: string, current: string) => `Merge ${branch} into ${current}?`,
  mergeDetail: 'Fast-forwards when it can, otherwise adds a merge commit.',
  rebaseTitle: (current: string, branch: string) => `Rebase ${current} onto ${branch}?`,
  rebaseDetail: (current: string, branch: string) =>
    `Rewrites the commits of ${current} that ${branch} does not have.`,
  checkoutTitle: (branch: string) => `Check out ${branch}?`,
  checkoutRemoteDetail:
    'Switches to the local branch of the same name, or creates one tracking it.',
  checkoutLocalDetail: 'Switches this workspace to that branch.',
  fetch: 'Fetch',
  pull: 'Update',
  push: 'Push',
  pullTitle: (branch: string) => `Update ${branch}?`,
  pullDetail:
    'Pulls from its upstream. Fast-forwards when it can, otherwise merges. A conflict stops for Source Control.',
  pushTitle: (branch: string) => `Push ${branch}?`,
  pushDetail: (target: string) => `Sends its commits to ${target}.`,
  pushSetUpstreamDetail: (target: string) => `Sends it to ${target} and sets that as its upstream.`,
  noUpstream: 'This branch has no upstream to update from.',
  noRemote: 'This repository has no remote to fetch or push.',
  pushNeedsRemote: 'This branch has no upstream, and there is no single remote to set.',
  pushRemoteBranch: 'Push a local branch. A remote-tracking branch is only a copy.',
  fetched: 'Fetched remote branches.',
  pulled: (branch: string) => `Updated ${branch}.`,
  alreadyUpdated: (branch: string) => `${branch} is already up to date.`,
  pullConflicts: (branch: string) =>
    `Updating ${branch} stopped at conflicts. Resolve them in Source Control, then Continue or Abort.`,
  pushed: (branch: string, target: string) => `Pushed ${branch} to ${target}.`,
  pushedWithUpstream: (branch: string, target: string) =>
    `Pushed ${branch} and set ${target} as its upstream.`,
  alreadyPushed: (branch: string) => `${branch} has nothing to push.`,
  running: 'Running…',
  confirm: 'Confirm',
  back: 'Back',
  workspaceNotFound: (id: string) => `Orca does not list a workspace with id ${id}.`,
  workspaceTruncated: 'Orca lists more workspaces than it returns; this one is not among them.',
  unsupportedHost:
    'This workspace is not on this computer; the plugin only runs git in local workspaces.',
  notARepository: (path: string) => `${path} is not a Git work tree.`,
  unknownBranch: (name: string) => `This repository has no branch ${name} any more.`,
  merged: (source: string, current: string) => `Merged ${source} into ${current}.`,
  alreadyIn: (source: string, current: string) => `${source} is already in ${current}.`,
  mergeConflicts: (source: string, current: string) =>
    `Merging ${source} into ${current} stopped at conflicts. Resolve them in Source Control, then Continue or Abort merge.`,
  rebased: (current: string, source: string) => `Rebased ${current} onto ${source}.`,
  alreadyOn: (current: string, source: string) => `${current} is already on ${source}.`,
  rebaseConflicts: (current: string, source: string) =>
    `Rebasing ${current} onto ${source} stopped at conflicts. Resolve them in Source Control, then Continue or Abort rebase.`,
  checkedOut: (target: string) => `Checked out ${target}.`
}

export type Text = typeof en

const zh: Text = {
  title: '分支',
  refresh: '刷新',
  reading: '正在读取分支…',
  noWorkspace: '未聚焦工作区',
  noWorkspaceHint: '打开一个工作区以操作其分支。',
  retry: '重试',
  dismiss: '关闭',
  local: '本地',
  separator: '，',
  currentBranch: '当前分支',
  ahead: (count) => `领先 ${count} 个提交`,
  behind: (count) => `落后 ${count} 个提交`,
  otherWorktree: '已在另一个工作树中检出',
  current: '当前分支',
  operation: (name) =>
    ({ merge: '合并', rebase: '变基', 'cherry-pick': '挑选提交', revert: '还原' })[name] ?? name,
  detached: (at) => `HEAD 处于分离状态（${at}）；请先检出分支。`,
  operationInProgress: (operation) =>
    `正在进行${operation}。请先在源代码管理中完成或中止，然后再切换分支。`,
  dirty: '此工作区有未提交的更改；git 会拒绝可能覆盖它们的操作。',
  mergeInto: (current) => `合并到 ${current}`,
  rebaseOnto: (current) => `将 ${current} 变基到此分支`,
  checkout: '检出',
  sameBranch: (name) => `${name} 就是这里检出的分支。`,
  operationPaused: (operation) => `这里有一个暂停的${operation}；请先在源代码管理中完成或中止。`,
  previewClean: '可以干净地合并到当前分支。',
  previewConflicts: '与当前分支冲突：合并会停下，由你在源代码管理中解决。',
  previewUnknown: '无法判断能否干净合并（此 git 没有 merge-tree --write-tree）。',
  mergeTitle: (branch, current) => `将 ${branch} 合并到 ${current}？`,
  mergeDetail: '能快进就快进，否则会添加一个合并提交。',
  rebaseTitle: (current, branch) => `将 ${current} 变基到 ${branch} 上？`,
  rebaseDetail: (current, branch) => `会重写 ${current} 中 ${branch} 没有的提交。`,
  checkoutTitle: (branch) => `检出 ${branch}？`,
  checkoutRemoteDetail: '切换到同名的本地分支，或创建一个跟踪它的分支。',
  checkoutLocalDetail: '将此工作区切换到该分支。',
  fetch: '获取',
  pull: '更新',
  push: '推送',
  pullTitle: (branch) => `更新 ${branch}？`,
  pullDetail: '从上游拉取。能快进就快进，否则合并。冲突会停在源代码管理。',
  pushTitle: (branch) => `推送 ${branch}？`,
  pushDetail: (target) => `把提交送到 ${target}。`,
  pushSetUpstreamDetail: (target) => `推送到 ${target}，并把它设为上游。`,
  noUpstream: '此分支没有上游，无法更新。',
  noRemote: '此仓库没有远程，无法获取或推送。',
  pushNeedsRemote: '此分支没有上游，也没有唯一的远程可以设置。',
  pushRemoteBranch: '请推送本地分支。远程跟踪分支只是一份副本。',
  fetched: '已获取远程分支。',
  pulled: (branch) => `已更新 ${branch}。`,
  alreadyUpdated: (branch) => `${branch} 已是最新。`,
  pullConflicts: (branch) => `更新 ${branch} 时停在冲突。请在源代码管理中解决，然后继续或中止。`,
  pushed: (branch, target) => `已将 ${branch} 推送到 ${target}。`,
  pushedWithUpstream: (branch, target) => `已推送 ${branch}，并将 ${target} 设为上游。`,
  alreadyPushed: (branch) => `${branch} 没有需要推送的提交。`,
  running: '正在运行…',
  confirm: '确认',
  back: '返回',
  workspaceNotFound: (id) => `Orca 没有列出 id 为 ${id} 的工作区。`,
  workspaceTruncated: 'Orca 列出的工作区多于它返回的数量；这个不在其中。',
  unsupportedHost: '此工作区不在本机；插件只在本地工作区运行 git。',
  notARepository: (path) => `${path} 不是 Git 工作树。`,
  unknownBranch: (name) => `此仓库已没有分支 ${name}。`,
  merged: (source, current) => `已将 ${source} 合并到 ${current}。`,
  alreadyIn: (source, current) => `${source} 已在 ${current} 中。`,
  mergeConflicts: (source, current) =>
    `将 ${source} 合并到 ${current} 时停在冲突。请在源代码管理中解决，然后继续或中止合并。`,
  rebased: (current, source) => `已将 ${current} 变基到 ${source} 上。`,
  alreadyOn: (current, source) => `${current} 已在 ${source} 之上。`,
  rebaseConflicts: (current, source) =>
    `将 ${current} 变基到 ${source} 上时停在冲突。请在源代码管理中解决，然后继续或中止变基。`,
  checkedOut: (target) => `已检出 ${target}。`
}

/** Simplified Chinese for every `zh` tag, English for everything else. */
export function strings(locale: string): Text {
  return locale.toLowerCase().startsWith('zh') ? zh : en
}
