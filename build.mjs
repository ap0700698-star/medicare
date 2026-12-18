import { cp, mkdir, rm } from "node:fs/promises";

const files = [
    "index.html",
    "bangke.html",
    "app.css",
    "app.js",
    "admin.js",
    "medicare-mark.svg",
    "supabase-config.js",
    "_headers",
    "_redirects",
];

await rm("dist", { recursive: true, force: true });
await mkdir("dist", { recursive: true });

for (const file of files) {
    await cp(file, `dist/${file}`);
}

console.log(`Built MEDICARE static output in dist (${files.length} files).`);
