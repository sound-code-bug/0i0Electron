// 静态体检脚本：找出没被任何文件 import 的文件、导出了却没人用的符号。
// 结果写到 .preview/ 下，供人工判断。
const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "..");
const SRC = path.join(ROOT, "src");
const OUT = path.resolve(ROOT, "..", ".preview");

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "node_modules" || entry.name === "dist") continue;
      walk(full, out);
    } else if (/\.(ts|tsx|js|jsx)$/.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

const files = walk(SRC);
// 主进程 / 构建脚本也会从 src/ 里引模块，单看 src/ 会把它们误判成没人用
const EXTERNAL_DIRS = ["electron", "scripts"];
const externalFiles = [];
for (const dir of EXTERNAL_DIRS) {
  const full = path.join(ROOT, dir);
  if (fs.existsSync(full)) walk(full, externalFiles);
}
for (const name of fs.readdirSync(ROOT)) {
  if (/\.(ts|mts|cts)$/.test(name)) externalFiles.push(path.join(ROOT, name));
}
const allImporters = [...files, ...externalFiles];
const rel = (p) => path.relative(ROOT, p).replace(/\\/g, "/");

// —— 收集 import / export ——
const importRe = /import\s+(?:type\s+)?(?:[^'"]*\sfrom\s+)?["']([^"']+)["']/g;
const dynamicRe = /import\(\s*["']([^"']+)["']\s*\)/g;
const requireRe = /require\(\s*["']([^"']+)["']\s*\)/g;

const importedSpecs = new Map(); // spec -> [fromFile]
const sourceOf = new Map(); // file -> text

for (const file of allImporters) {
  const text = fs.readFileSync(file, "utf8");
  if (files.includes(file)) sourceOf.set(file, text);
  for (const re of [importRe, dynamicRe, requireRe]) {
    re.lastIndex = 0;
    let m;
    while ((m = re.exec(text))) {
      const spec = m[1];
      if (!importedSpecs.has(spec)) importedSpecs.set(spec, []);
      importedSpecs.get(spec).push(file);
    }
  }
}

const CANDIDATE_EXT = ["", ".ts", ".tsx", ".js", ".jsx", ".json", ".css"];

function resolveSpec(spec, fromFile) {
  const clean = String(spec).split("?")[0];
  let base = null;
  if (clean.startsWith("@/")) base = path.join(SRC, clean.slice(2));
  else if (clean.startsWith(".")) base = path.resolve(path.dirname(fromFile), clean);
  else return null;
  for (const ext of CANDIDATE_EXT) {
    const p = base + ext;
    if (fs.existsSync(p) && fs.statSync(p).isFile()) return p;
  }
  for (const ext of [".ts", ".tsx", ".js", ".jsx"]) {
    const p = path.join(base, "index" + ext);
    if (fs.existsSync(p)) return p;
  }
  return null;
}

const usedFiles = new Set();
for (const [spec, fromFiles] of importedSpecs) {
  for (const from of fromFiles) {
    const target = resolveSpec(spec, from);
    if (target) usedFiles.add(target);
  }
}

// 入口 / 自动路由，不靠 import 也会被加载
const ALWAYS_ENTRY = [
  "src/main.tsx",
  "src/App.tsx",
  "src/vite-env.d.ts",
];
const orphanFiles = files.filter((file) => {
  const r = rel(file);
  if (ALWAYS_ENTRY.includes(r)) return false;
  if (/\.d\.ts$/.test(r)) return false;
  if (/\.test\.(ts|tsx)$/.test(r)) return false;
  // vite-plugin-pages 自动扫描 pages 目录
  if (/^src\/pages\//.test(r)) return false;
  return !usedFiles.has(file);
});

// —— 导出但没人引用的符号 ——
const exportRe =
  /export\s+(?:default\s+)?(?:async\s+)?(?:function|const|let|class|interface|type|enum)\s+([A-Za-z0-9_$]+)/g;

const exported = []; // {file, name}
for (const file of files) {
  const text = sourceOf.get(file);
  exportRe.lastIndex = 0;
  let m;
  while ((m = exportRe.exec(text))) exported.push({ file, name: m[1] });
}

const isRouteModule = (file) => {
  const r = rel(file);
  if (!r.startsWith("src/pages/")) return false;
  if (r.includes("/components/") || r.includes("/hooks/") || r.includes("/utils/")) return false;
  return !/\/(data|constants|types|schema|mock[s]?)\.tsx?$/.test(r);
};

const deadExports = [];
const internalOnlyExports = [];
for (const { file, name } of exported) {
  if (isRouteModule(file)) continue; // 页面组件由 vite-plugin-pages 自动挂载，不是没人用
  let usedElsewhere = false;
  const nameRe = new RegExp(
    "(^|[^A-Za-z0-9_$.])" + name.replace(/[$]/g, "\\$") + "([^A-Za-z0-9_$]|$)",
  );
  for (const other of files) {
    if (other === file) continue;
    const text = sourceOf.get(other);
    if (!text.includes(name)) continue;
    if (nameRe.test(text)) {
      usedElsewhere = true;
      break;
    }
  }
  if (usedElsewhere) continue;
  // 自己文件里除了声明行还有没有引用
  const own = sourceOf.get(file) || "";
  const ownHits = (own.match(new RegExp(name.replace(/[$]/g, "\\$"), "g")) || []).length;
  if (ownHits <= 1) deadExports.push({ file, name });
  else internalOnlyExports.push({ file, name });
}

fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(
  path.join(OUT, "unreferenced-files.txt"),
  orphanFiles.map(rel).sort().join("\n") + "\n",
  "utf8",
);
fs.writeFileSync(
  path.join(OUT, "dead-exports.txt"),
  deadExports.map((item) => `${rel(item.file)} -> ${item.name}`).sort().join("\n") + "\n",
  "utf8",
);
fs.writeFileSync(
  path.join(OUT, "internal-only-exports.txt"),
  internalOnlyExports
    .map((item) => `${rel(item.file)} -> ${item.name}`)
    .sort()
    .join("\n") + "\n",
  "utf8",
);

console.log("files scanned:", files.length);
console.log("unreferenced files:", orphanFiles.length);
console.log("dead exports:", deadExports.length);
console.log("internal-only exports:", internalOnlyExports.length);
