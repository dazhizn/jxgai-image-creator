#!/usr/bin/env node
// Render the Windows/macOS one-click installers for a given release version and
// build the offline packages. Uses only Node built-ins so it runs identically
// locally and inside the CNB release-sync pipeline.
//
// Usage: node scripts/render-installers.mjs <version> [dist-dir] [assets-dir] [install-dir]

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const [version, distArg = ".", assetsArg = ".release-assets", installArg = "install"] = process.argv.slice(2);
if (!version || !/^\d+\.\d+\.\d+$/.test(version)) {
  console.error("Usage: node scripts/render-installers.mjs <version> [dist-dir] [assets-dir] [install-dir]");
  process.exit(2);
}

const root = process.cwd();
const distDir = path.resolve(root, distArg);
const assetsDir = path.resolve(root, assetsArg);
const installDir = path.resolve(root, installArg);
const PLUGIN_ID = "jxgai-image-creator";
const PLUGIN_NAME = "JXG GPT Image Creator";
const REQUIRED = ["manifest.json", "main.js", "styles.css"];

function sha256(file) {
  return crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");
}

const hashes = {};
for (const name of REQUIRED) {
  const f = path.join(distDir, name);
  if (!fs.existsSync(f)) {
    console.error(`Missing release asset: ${f}`);
    process.exit(1);
  }
  hashes[name] = sha256(f);
}

const manifest = JSON.parse(fs.readFileSync(path.join(distDir, "manifest.json"), "utf8"));
if (manifest.id !== PLUGIN_ID || manifest.version !== version) {
  console.error(`manifest mismatch: id=${manifest.id}, version=${manifest.version}, expected ${PLUGIN_ID} ${version}`);
  process.exit(1);
}

function renderTemplate(name) {
  const tpl = fs.readFileSync(path.join(installDir, `${name}.tpl`), "utf8");
  return tpl
    .replaceAll("__VERSION__", version)
    .replaceAll("__SHA_MANIFEST__", hashes["manifest.json"])
    .replaceAll("__SHA_MAIN_JS__", hashes["main.js"])
    .replaceAll("__SHA_STYLES_CSS__", hashes["styles.css"]);
}

// Windows batch installer must keep CRLF so raw downloads run under cmd.exe.
const bat = renderTemplate("install-windows.bat").replace(/\r?\n/g, "\r\n");
fs.writeFileSync(path.join(installDir, "install-windows.bat"), Buffer.from(bat, "utf8"));

const command = renderTemplate("install-macos.command").replace(/\r?\n/g, "\n");
const commandPath = path.join(installDir, "install-macos.command");
fs.writeFileSync(commandPath, Buffer.from(command, "utf8"));
fs.chmodSync(commandPath, 0o755);

// ---- Minimal zero-dependency ZIP writer (store mode, UTF-8 names) ----
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function dosDateTime(date = new Date()) {
  const year = Math.max(1980, date.getFullYear());
  const dosTime = (date.getHours() << 11) | (date.getMinutes() << 5) | (date.getSeconds() >> 1);
  const dosDate = ((year - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate();
  return { dosTime, dosDate };
}

function makeZip(entries) {
  const { dosTime, dosDate } = dosDateTime();
  const locals = [];
  const centrals = [];
  let offset = 0;

  for (const e of entries) {
    const nameBuf = Buffer.from(e.name, "utf8");
    const data = Buffer.isBuffer(e.data) ? e.data : Buffer.from(e.data, "utf8");
    const crc = crc32(data);
    const mode = e.mode ?? 0o100644;

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6);
    local.writeUInt16LE(0, 8);
    local.writeUInt16LE(dosTime, 10);
    local.writeUInt16LE(dosDate, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(0, 28);
    locals.push(local, nameBuf, data);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(0, 10);
    central.writeUInt16LE(dosTime, 12);
    central.writeUInt16LE(dosDate, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt16LE(0, 30);
    central.writeUInt16LE(0, 32);
    central.writeUInt16LE(0, 34);
    central.writeUInt16LE(0, 36);
    central.writeUInt32LE(((mode & 0xffff) << 16) >>> 0, 38);
    central.writeUInt32LE(offset, 42);
    centrals.push(central, nameBuf);

    offset += local.length + nameBuf.length + data.length;
  }

  const cdBuf = Buffer.concat(centrals);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(cdBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);
  return Buffer.concat([...locals, cdBuf, eocd]);
}

fs.mkdirSync(assetsDir, { recursive: true });

const macReadme =
  `${PLUGIN_NAME} ${version} 安装器 (macOS)\n` +
  `1. 解压后双击 install-macos.command（首次可能需右键 -> 打开）。\n` +
  `2. 按提示选择 Vault，脚本会从 CNB 镜像下载并安装插件。\n` +
  `3. 启动 Obsidian，如未自动启用：设置 -> 第三方插件 -> 关闭受限模式 -> 启用 ${PLUGIN_NAME}。\n`;

const macZip = makeZip([
  { name: "install-macos.command", data: Buffer.from(command, "utf8"), mode: 0o100755 },
  { name: "安装说明.txt", data: Buffer.from(macReadme, "utf8") }
]);
fs.writeFileSync(path.join(assetsDir, `jxg-installer-macos-${version}.zip`), macZip);

const pkgReadme =
  `${PLUGIN_NAME} ${version} 手动安装说明\n` +
  `=====================================\n` +
  `1. 关闭 Obsidian。\n` +
  `2. 将 ${PLUGIN_ID} 文件夹复制到 <Vault>/.obsidian/plugins/ 下。\n` +
  `3. 启动 Obsidian，进入「设置 -> 第三方插件」，关闭受限模式后启用 ${PLUGIN_NAME}。\n` +
  `CNB 镜像仓库：https://cnb.cool/dazhizn.ocg/jxgai-image-creator\n`;

const pkgEntries = REQUIRED.map((name) => ({
  name: `${PLUGIN_ID}/${name}`,
  data: fs.readFileSync(path.join(distDir, name))
}));
pkgEntries.push({ name: "安装说明.txt", data: Buffer.from(pkgReadme, "utf8") });
fs.writeFileSync(path.join(assetsDir, `${PLUGIN_ID}-${version}.zip`), makeZip(pkgEntries));

console.log(`Rendered installers for ${PLUGIN_NAME} ${version}`);
for (const name of REQUIRED) console.log(`  ${name}  ${hashes[name]}`);
console.log(`  install/install-windows.bat (CRLF)`);
console.log(`  install/install-macos.command (0755)`);
console.log(`  jxg-installer-macos-${version}.zip`);
fs.writeFileSync(path.join(assetsDir, "jxgai-image-creator.zip"), fs.readFileSync(path.join(assetsDir, `${PLUGIN_ID}-${version}.zip`)));
fs.writeFileSync(path.join(assetsDir, "jxg-installer-macos.zip"), fs.readFileSync(path.join(assetsDir, `jxg-installer-macos-${version}.zip`)));
console.log(`  ${PLUGIN_ID}-${version}.zip`);
