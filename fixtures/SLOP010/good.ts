export function load(id: string) {
  const user = findUser(id);
  if (!user) throw new Error(`load: user ${id} not found`);
  const name = user.name;
  return name;
}
