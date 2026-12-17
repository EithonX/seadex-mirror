import { access, copyFile, mkdir, readdir, rename, rm, stat } from "node:fs/promises";
import { basename, dirname, join, relative, resolve, sep } from "node:path";

const WINDOWS_LOCK_ERROR_CODES = new Set(["EPERM", "EBUSY", "EACCES"]);
const DEFAULT_RENAME_RETRY_DELAYS_MS = [150, 300, 600, 1_000, 1_500, 2_000];
const FILE_COPY_RETRY_DELAYS_MS = [100, 250, 500, 1_000];
const DEFERRED_COMMIT_FILES = new Set(["status.json", "manifest.json"]);

export async function replaceDirectoryAtomically(stagedDir, targetDir, options = {}) {
  const staged = resolve(stagedDir);
  const target = resolve(targetDir);
  const targetParent = dirname(target);
  const stagedParent = dirname(staged);
  const platform = options.platform ?? process.platform;
  const renameImpl = options.renameImpl ?? rename;
  const sleepImpl = options.sleepImpl ?? sleep;
  const retryDelaysMs = options.retryDelaysMs ?? DEFAULT_RENAME_RETRY_DELAYS_MS;

  if (staged === target) {
    throw new Error("Staged and target directories must be different.");
  }
  if (stagedParent !== targetParent) {
    throw new Error("Atomic directory replacement requires staging beside the target on the same filesystem.");
  }
  if (!(await pathExists(staged))) {
    throw new Error(`Staged directory does not exist: ${staged}`);
  }
  if (!(await stat(staged)).isDirectory()) {
    throw new Error(`Staged path is not a directory: ${staged}`);
  }
  if ((await pathExists(target)) && !(await stat(target)).isDirectory()) {
    throw new Error(`Target path exists but is not a directory: ${target}`);
  }

  const backupDir = join(
    targetParent,
    `.${basename(target)}.bak-${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2)}`,
  );
  let backupCreated = false;

  try {
    if (await pathExists(target)) {
      try {
        await renameWithRetry(target, backupDir, { platform, renameImpl, sleepImpl, retryDelaysMs });
        backupCreated = true;
      } catch (error) {
        // On Windows NTFS, directory watchers (Vite dev server, VS Code, Defender) block
        // renaming the watched directory itself with EPERM/EBUSY while still allowing
        // files inside it to be updated. Sync the verified staged tree in place instead
        // of aborting after a multi-minute build.
        if (platform === "win32" && isWindowsLockError(error)) {
          await syncDirectoryInPlace(staged, target, { sleepImpl });
          await rm(staged, { recursive: true, force: true }).catch((cleanupError) => {
            const message = cleanupError instanceof Error ? cleanupError.message : String(cleanupError);
            console.warn(`[atomic-directory] Synced ${target}, but could not remove ${staged}: ${message}`);
          });
          console.warn(
            `[atomic-directory] Windows file lock blocked directory rename on ${target}; synced staged snapshot in place.`,
          );
          return;
        }
        throw error;
      }
    }

    await renameWithRetry(staged, target, { platform, renameImpl, sleepImpl, retryDelaysMs });
  } catch (error) {
    await rm(staged, { recursive: true, force: true }).catch(() => {});

    if (!(await pathExists(target)) && backupCreated && (await pathExists(backupDir))) {
      try {
        await renameWithRetry(backupDir, target, { platform, renameImpl, sleepImpl, retryDelaysMs });
      } catch (restoreError) {
        const message = restoreError instanceof Error ? restoreError.message : String(restoreError);
        throw new AggregateError(
          [error, restoreError],
          `Directory replacement failed and the previous snapshot could not be restored: ${message}`,
        );
      }
    }

    throw error;
  }

  if (backupCreated) {
    await rm(backupDir, { recursive: true, force: true }).catch((error) => {
      const message = error instanceof Error ? error.message : String(error);
      console.warn(`[atomic-directory] Installed ${target}, but could not remove ${backupDir}: ${message}`);
    });
  }
}

export async function pathExists(targetPath) {
  try {
    await access(targetPath);
    return true;
  } catch {
    return false;
  }
}

async function renameWithRetry(source, destination, { platform, renameImpl, sleepImpl, retryDelaysMs }) {
  const maxRetries = platform === "win32" ? retryDelaysMs.length : 0;

  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    try {
      await renameImpl(source, destination);
      return;
    } catch (error) {
      if (attempt >= maxRetries || !isWindowsLockError(error)) {
        throw error;
      }
      await sleepImpl(retryDelaysMs[attempt] ?? 250);
    }
  }
}

async function syncDirectoryInPlace(stagedDir, targetDir, { sleepImpl }) {
  const stagedFiles = await walkRelativeFiles(stagedDir);
  const stagedFileSet = new Set(stagedFiles);

  // Copy data files first and commit status.json / manifest.json last.
  const orderedFiles = [
    ...stagedFiles.filter((file) => !DEFERRED_COMMIT_FILES.has(file)),
    ...stagedFiles.filter((file) => DEFERRED_COMMIT_FILES.has(file)),
  ];

  for (const relPath of orderedFiles) {
    const src = join(stagedDir, relPath);
    const dest = join(targetDir, relPath);
    await mkdir(dirname(dest), { recursive: true });
    await copyFileWithRetry(src, dest, sleepImpl);
  }

  const existingFiles = await walkRelativeFiles(targetDir);
  for (const relPath of existingFiles) {
    if (!stagedFileSet.has(relPath)) {
      await rm(join(targetDir, relPath), { force: true });
    }
  }

  await pruneEmptyDirectories(targetDir, targetDir);
}

async function copyFileWithRetry(src, dest, sleepImpl) {
  for (let attempt = 0; attempt <= FILE_COPY_RETRY_DELAYS_MS.length; attempt += 1) {
    try {
      await copyFile(src, dest);
      return;
    } catch (error) {
      if (attempt >= FILE_COPY_RETRY_DELAYS_MS.length || !isWindowsLockError(error)) {
        throw error;
      }
      await sleepImpl(FILE_COPY_RETRY_DELAYS_MS[attempt] ?? 250);
    }
  }
}

async function walkRelativeFiles(rootDir) {
  const results = [];

  async function walk(currentDir) {
    const entries = await readdir(currentDir, { withFileTypes: true });
    entries.sort((left, right) => left.name.localeCompare(right.name));
    for (const entry of entries) {
      const fullPath = join(currentDir, entry.name);
      if (entry.isDirectory()) {
        await walk(fullPath);
      } else if (entry.isFile()) {
        results.push(relative(rootDir, fullPath).split(sep).join("/"));
      }
    }
  }

  await walk(rootDir);
  return results;
}

async function pruneEmptyDirectories(currentDir, rootDir) {
  const entries = await readdir(currentDir, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.isDirectory()) {
      await pruneEmptyDirectories(join(currentDir, entry.name), rootDir);
    }
  }
  if (currentDir !== rootDir) {
    const remaining = await readdir(currentDir);
    if (remaining.length === 0) {
      await rm(currentDir, { recursive: true, force: true }).catch(() => {});
    }
  }
}

function isWindowsLockError(error) {
  return Boolean(error && typeof error === "object" && WINDOWS_LOCK_ERROR_CODES.has(error.code));
}

function sleep(ms) {
  return new Promise((resolvePromise) => {
    setTimeout(resolvePromise, ms);
  });
}
