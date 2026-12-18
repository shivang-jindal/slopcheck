export function handleA(user?: User) {
  if (!user) {
    log("missing user");
    metrics.increment("missing_user");
    return null;
  }
  return user.name;
}

export function handleB(user?: User) {
  if (!user) {
    log("missing user");
    metrics.increment("missing_user");
    return null;
  }
  return user.email;
}
