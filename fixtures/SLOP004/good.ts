export function greet(name: string) {
  logger.info("greeting", { name });
  return name;
}
