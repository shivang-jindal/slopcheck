export function load(id: string, user?: { name: string }) {
  if (!id) throw new Error("load: missing id");
  if (!user) throw new Error(`load: user ${id} not found`);
  return user.name;
}
