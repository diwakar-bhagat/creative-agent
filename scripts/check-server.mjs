/**
 * Loads the server the way Vercel runs it: every file in api/ and what it imports is
 * compiled on its own (no bundling) to an ES module, then Node imports api/router.js.
 * Catches imports Node can't resolve (a missing .js, a JSON import without its type)
 * before a deploy does. Run: node scripts/check-server.mjs (part of npm run build).
 */
import { transform } from "esbuild";
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile, copyFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import { pathToFileURL } from "node:url";

const root = process.cwd();
const out = await mkdtemp(join(tmpdir(), "check-server-"));

async function* walk(dir) {
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) yield* walk(p);
    else yield p;
  }
}

try {
  for (const top of ["api", "src/shared", "fixtures"]) {
    for await (const file of walk(join(root, top))) {
      const rel = relative(root, file);
      if (/\.test\.tsx?$|_test-db\.ts$/.test(rel)) continue;
      const dest = join(out, rel.replace(/\.ts$/, ".js"));
      await mkdir(dirname(dest), { recursive: true });
      if (rel.endsWith(".ts")) {
        const { code } = await transform(await readFile(file, "utf8"), { loader: "ts", format: "esm", target: "node22" });
        await writeFile(dest, code);
      } else if (rel.endsWith(".json")) await copyFile(file, dest);
    }
  }
  await writeFile(join(out, "package.json"), JSON.stringify({ type: "module" }));
  // Packages resolve from the project's node_modules.
  await import("node:fs").then((fs) => fs.symlinkSync(join(root, "node_modules"), join(out, "node_modules")));
  const router = await import(pathToFileURL(join(out, "api/router.js")).href);
  if (typeof router.GET !== "function" || typeof router.POST !== "function") throw new Error("api/router.js has no GET/POST");
  console.log("server loads as Vercel runs it");
} catch (e) {
  console.error("server does not load as Vercel runs it:\n", e.message ?? e);
  process.exitCode = 1;
} finally {
  await rm(out, { recursive: true, force: true });
}
