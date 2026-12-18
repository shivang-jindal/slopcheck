export function load(id: string) {
  const user = findUser(id);
  if (!user) throw new Error(`load: user ${id} not found`);
  const items = fetchItems(id) ?? [];
  const total = sum(items) ?? 0;
  return { name: user.name, items, total };
}
