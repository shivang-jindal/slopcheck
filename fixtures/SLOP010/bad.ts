export function load(id: string) {
  const user = findUser(id) ?? null;
  const name = getName(user) || "unknown";
  const count = countItems(items) ?? 0;
  return { name, count };
}
