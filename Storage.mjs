export function getLocalStorage(key, fallback = null, storage = globalThis.localStorage) {
  if (!storage || typeof storage.getItem !== "function") {
    throw new Error("Browser storage is unavailable.");
  }
  const value = storage.getItem(key);
  if (value === null || value === undefined) {
    return fallback;
  }
  try {
    return JSON.parse(value);
  } catch {
    return fallback;
  }
}

export function setLocalStorage(key, value, storage = globalThis.localStorage) {
  try {
    if (!storage) {
      throw new Error("Browser storage is unavailable.");
    }
    storage.setItem(key, JSON.stringify(value));
    return true;
  } catch (error) {
    throw new Error("Could not save data to browser storage.", { cause: error });
  }
}
