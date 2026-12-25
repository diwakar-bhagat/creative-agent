/**
 * Make a login: npm run add-login -- reviewer
 * Picks a strong password (or takes yours: npm run add-login -- reviewer "my long password"),
 * saves its hash to LOGINS in .env.local, and prints the LOGINS value to paste into Vercel.
 * The password is shown once and stored nowhere.
 */
import { randomInt } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { hashPassword } from "../api/_lib/auth.js";

const FILE = ".env.local";
const [idArg, given] = process.argv.slice(2);
const id = (idArg ?? "").trim().toLowerCase();
if (!/^[a-z0-9._@-]{2,60}$/.test(id)) {
  console.error('Give a login ID (letters, numbers, . _ @ -): npm run add-login -- reviewer');
  process.exit(1);
}
if (given !== undefined && given.length < 12) {
  console.error("Use a password of 12 characters or more, or leave it out to get one made for you.");
  process.exit(1);
}
// No 0/o/1/l/i, so it can be read out loud.
const ABC = "abcdefghjkmnpqrstuvwxyz23456789";
const password = given ?? Array.from({ length: 4 }, () => Array.from({ length: 4 }, () => ABC[randomInt(ABC.length)]).join("")).join("-");

const env = existsSync(FILE) ? readFileSync(FILE, "utf8") : "";
const line = /^LOGINS=(.*)$/m.exec(env);
const others = (line?.[1] ?? "").split(",").filter((e) => e.trim() && e.split(":")[0].trim().toLowerCase() !== id);
const value = [...others, `${id}:${await hashPassword(password)}`].join(",");
const next = line ? env.replace(line[0], () => `LOGINS=${value}`) : `${env}${env && !env.endsWith("\n") ? "\n" : ""}LOGINS=${value}\n`;
writeFileSync(FILE, next);

console.log(`
Login ID:  ${id}
Password:  ${password}

Write the password down now: only its hash was saved, to ${FILE}.

For the live site, set LOGINS in Vercel (Settings > Environment Variables) to this, then redeploy:

${value}
`);
