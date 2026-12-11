import { execFileSync } from "node:child_process";
import { copyFile, mkdir, readdir, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { build } from "esbuild";

const require = createRequire(import.meta.url);

await rm("dist", { recursive: true, force: true });

// Type declarations (tsconfig has emitDeclarationOnly).
execFileSync(process.execPath, [require.resolve("typescript/bin/tsc")], { stdio: "inherit" });
// src/global.ts is only the <script> build's entry; tsc type-checks it, but nothing imports its types.
await rm("dist/global.d.ts");

const common = { bundle: true, target: "es2020", logLevel: "info" };
await Promise.all([
  // `import` — ESM for bundlers and modern browsers.
  build({ ...common, entryPoints: ["src/index.ts"], format: "esm", outfile: "dist/index.js" }),
  // `require` — CommonJS.
  build({ ...common, entryPoints: ["src/index.ts"], format: "cjs", outfile: "dist/cjs/index.js" }),
  // <script> tag — sets window.GradientBro.
  build({ ...common, entryPoints: ["src/global.ts"], format: "iife", outfile: "dist/gradient-bro.iife.js" }),
  build({ ...common, entryPoints: ["src/global.ts"], format: "iife", minify: true, sourcemap: true, outfile: "dist/gradient-bro.min.js" })
]);

// The package is "type": "module", so mark dist/cjs as CommonJS and give it its own copy of the
// declarations; TypeScript then types `require("gradient-bro")` as CommonJS instead of ESM.
await writeFile("dist/cjs/package.json", `${JSON.stringify({ type: "commonjs" })}\n`);
for (const file of await readdir("dist")) {
  if (file.endsWith(".d.ts")) await copyFile(`dist/${file}`, `dist/cjs/${file}`);
}

await mkdir("dist", { recursive: true });
await copyFile("src/gradient-bro.css", "dist/gradient-bro.css");
