export function load(id: string) {
  const name = getName(id) || "unknown";
  const label = getLabel(id) ?? "default";
  const total = sum(items) || 0;
  return { name, label, total };
}
