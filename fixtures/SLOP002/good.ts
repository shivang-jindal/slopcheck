export function parse(input: string) {
  try {
    return JSON.parse(input);
  } catch (error) {
    console.error("Failed to parse input", error);
    throw error;
  }
}

export function save() {
  try {
    doSave();
  } catch {
    // Intentionally ignored: saving is best-effort here.
  }
}
