/** Limits of an account. The server enforces them; the app explains them. */
export const limits = {
  decks: 100,
  slidesPerDeck: 150,
  /** Bytes. The Free plan's Storage takes files up to 10 MB too. */
  pictureBytes: 10 * 1024 * 1024,
  accountBytes: 200 * 1024 * 1024,
  /** Characters of outline in 1 deck. */
  deckChars: 400_000,
  /** Days a deck stays in the trash. */
  trashDays: 30,
  /** Wrong passwords a shared link takes in 10 minutes before it rests. */
  shareTries: 10,
  /** Hours a phone remote can stay connected. */
  remoteHours: 6
} as const;

export const megabytes = (bytes: number) => (bytes && bytes < 1024 * 1024 ? `${Math.ceil(bytes / 1024)} KB` : `${Math.round((bytes / 1024 / 1024) * 10) / 10} MB`);
