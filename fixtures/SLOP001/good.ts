export function loadUser(id: string) {
  if (!id) return null;
  return users.get(id) ?? null;
}
