export function handleA(user?: User) {
  if (!user) {
    log("missing user");
    return null;
  }
  return user.name;
}

export function handleB(user?: User) {
  if (!user) {
    log("missing user");
    return "anonymous";
  }
  return user.email;
}
