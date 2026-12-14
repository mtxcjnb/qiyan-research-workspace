import { mkdir, readFile, rm, stat } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));

const now = new Date();
const dateStamp = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`;
const distDir = join(root, 'dist');
const archiveName = `启研-v${pkg.version}-Windows-${dateStamp}.zip`;
const outputPath = join(distDir, archiveName);

// Verify Windows runtime exists before packaging
try {
  const runtimeStat = await stat(join(root, 'runtime', 'node.exe'));
  if (!runtimeStat.isFile()) throw new Error('runtime/node.exe is not a file');
} catch {
  console.error('打包失败：缺少 runtime/node.exe，无法构建 Windows 免安装包。');
  process.exit(1);
}

await mkdir(distDir, { recursive: true });
await rm(outputPath, { force: true });

const pythonScript = `
import os, sys, zipfile

root = sys.argv[1]
output_path = sys.argv[2]
top_folder = "启研"

excluded_dirs = {".git", "__pycache__"}
excluded_rel_dirs = {"dist", "data/cache"}
excluded_files = {".env", ".DS_Store", "Thumbs.db"}

count = 0
with zipfile.ZipFile(output_path, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=6) as zf:
    for dirpath, dirnames, filenames in os.walk(root):
        rel_dir = os.path.relpath(dirpath, root)
        rel_dir_posix = "" if rel_dir == "." else rel_dir.replace(os.sep, "/")

        # Prune excluded directories
        kept = []
        for d in sorted(dirnames):
            child_rel = f"{rel_dir_posix}/{d}" if rel_dir_posix else d
            if d in excluded_dirs or child_rel in excluded_rel_dirs:
                continue
            kept.append(d)
        dirnames[:] = kept

        for f in sorted(filenames):
            if f in excluded_files or (not rel_dir_posix and f.endswith(".zip")):
                continue
            full_path = os.path.join(dirpath, f)
            rel_file = f"{rel_dir_posix}/{f}" if rel_dir_posix else f
            arcname = f"{top_folder}/{rel_file}"
            zf.write(full_path, arcname)
            count += 1

print(f"PACKAGED_FILES={count}")
`;

try {
  const pythonBin = process.platform === 'win32' ? 'python' : 'python3';
  const stdout = execFileSync(pythonBin, ['-c', pythonScript, root, outputPath], { encoding: 'utf8' });
  const size = (await stat(outputPath)).size;
  const mb = (size / 1024 / 1024).toFixed(2);
  console.log(stdout.trim());
  console.log(`打包完成：${relative(root, outputPath)} (${mb} MB)`);
} catch (error) {
  console.error('打包失败：请确认已安装 Python 3（用于生成兼容 Windows 中文文件名的 UTF-8 ZIP）。');
  console.error(error.message);
  process.exit(1);
}
