export function parse(input: string) {
  try {
    return JSON.parse(input);
  } catch (error) {
  }
}

export function save() {
  try {
    doSave();
  } catch {
    // nothing to do
  }
}

export function load() {
  return fetch("/api").catch(() => {});
}
