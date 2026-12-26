import { useSyncExternalStore } from 'react';

/** A small observable value, readable in and out of React. */
export function createStore<T extends object>(initial: T) {
  let state = initial;
  const listeners = new Set<() => void>();
  const subscribe = (fn: () => void) => {
    listeners.add(fn);
    return () => void listeners.delete(fn);
  };
  const get = () => state;
  return {
    get,
    subscribe,
    set(next: Partial<T>) {
      state = { ...state, ...next };
      listeners.forEach((l) => l());
    },
    use<S>(pick: (s: T) => S): S {
      return useSyncExternalStore(
        subscribe,
        () => pick(state),
        () => pick(initial)
      );
    }
  };
}
