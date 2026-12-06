// The four actions that erase more than one tap can undo used to ask through `window.confirm()`:
// the browser's own pop-up, which blocks the page, cannot be styled to the paper the app is drawn
// on, and shows the app's careful prose inside chrome the reader never sees anywhere else.
//
// The app now asks in its own sheet. The question, the two choices and the account of what is lost
// and what stays live here, so all four are written in one place, can be read without opening the
// app, and are held by tests to the same promise: name the action, name what is kept, and say
// plainly when there is no way back.

export interface Confirmation {
  /** The question on the sheet's first line. */
  title: string;
  /** What the destructive choice does, and what survives it. */
  body: string;
  /** The destructive choice, named by the job it does. */
  confirmLabel: string;
  /** The safe choice, named by what it keeps. */
  cancelLabel: string;
}

/**
 * Replacing everything this browser has stored with a backup file.
 * `exportedAt` is the date the file records, already written for the reader, or null when the file
 * carries no date.
 */
export function restoreBackupConfirmation(exportedAt: string | null): Confirmation {
  const source = exportedAt ? `the backup from ${exportedAt}` : 'a backup that carries no date';
  return {
    title: "Replace this browser's library?",
    body: `Feeds, saved stories, votes and settings in this browser are replaced by ${source}. The API key you typed here stays with this browser, and this cannot be undone.`,
    confirmLabel: 'Replace with the backup',
    cancelLabel: "Keep this browser's library",
  };
}

/** Deleting every subscription, which leaves the library and the reading profile alone. */
export function deleteAllSourcesConfirmation(count: number): Confirmation {
  const noun = count === 1 ? 'subscription' : 'subscriptions';
  return {
    title: 'Delete every subscription?',
    body: `All ${count} ${noun} and their unread marks are deleted. Saved stories, reading history and preferences stay.`,
    confirmLabel: `Delete ${count} ${noun}`,
    cancelLabel: 'Keep my subscriptions',
  };
}

/** Clearing the votes, the signals and the declared interests the ranking learns from. */
export function resetPreferencesConfirmation(): Confirmation {
  return {
    title: 'Clear your reading profile?',
    body: 'Every vote that teaches the ranking, the signals built from them and the interests you set are cleared. Feeds, saved stories and reading history stay, and this cannot be undone.',
    confirmLabel: 'Clear votes and interests',
    cancelLabel: 'Keep my profile',
  };
}

/** Erasing everything the app keeps in this browser. */
export function factoryResetConfirmation(): Confirmation {
  return {
    title: 'Erase everything in this browser?',
    body: 'Subscriptions, saved stories, preferences, API keys and reading history are erased. Starter feeds come back on restart, and this cannot be undone.',
    confirmLabel: 'Erase everything',
    cancelLabel: 'Keep everything',
  };
}
