export type GitStatus = 'added' | 'modified' | 'deleted' | 'renamed' | 'untracked' | 'conflicted' | 'ignored';

export const GIT_STATUSES: ReadonlySet<GitStatus> = new Set<GitStatus>([
  'added',
  'modified',
  'deleted',
  'renamed',
  'untracked',
  'conflicted',
  'ignored',
]);

/** Shared visual shorthand for file status badges. */
export const GIT_STATUS_LETTER: Readonly<Record<GitStatus, string>> = {
  added: 'A',
  modified: 'M',
  deleted: 'D',
  renamed: 'R',
  untracked: 'U',
  conflicted: 'C',
  ignored: '!',
};

/** Localized accessible names for the corresponding shorthand. */
export const GIT_STATUS_KEY: Readonly<Record<GitStatus, string>> = {
  added: 'gitStatusAdded',
  modified: 'gitStatusModified',
  deleted: 'gitStatusDeleted',
  renamed: 'gitStatusRenamed',
  untracked: 'gitStatusUntracked',
  conflicted: 'gitStatusConflicted',
  ignored: 'gitStatusIgnored',
};
