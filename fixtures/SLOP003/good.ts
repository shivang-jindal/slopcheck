// Retry once: the upstream API rate-limits bursts aggressively.
await retry(() => fetchUser(id), 1);
