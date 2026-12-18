import { db } from "./db.ts";

console.log("seeding users");
await db.insert(users).values([{ name: "Ada" }]);
