// The browser's storage. Someone who blocks all cookies has none, and there even
// looking at it throws. The site still works for them, it only forgets.

type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;

function orMemory(find: () => Storage): Store {
  try {
    const store = find();
    store.getItem("");
    return store;
  } catch {
    const kept = new Map<string, string>();
    return {
      getItem: (name) => kept.get(name) ?? null,
      setItem: (name, value) => void kept.set(name, value),
      removeItem: (name) => void kept.delete(name),
    };
  }
}

/** Stays on this device. */
export const device = orMemory(() => localStorage);
/** Goes when the tab closes. */
export const tab = orMemory(() => sessionStorage);
