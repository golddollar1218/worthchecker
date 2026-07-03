const WHITELIST_PATH = "/whitelist.txt";
const LEGACY_STORAGE_KEY = "crypto_whitelist_unified_v1";
const IDB_NAME = "realtokenworth-whitelist";
const IDB_STORE = "files";
const HANDLE_KEY = "whitelist";

let memoryCache = null;
let fileHandle = null;

export function parseWhitelistText(text) {
  const tokens = String(text || "")
    .split(/[\n,;|\s]+/)
    .map((token) => token.trim().replace(/^["']|["']$/g, "").toLowerCase())
    .filter(Boolean);

  const addresses = [];
  for (const token of tokens) {
    let addr = token;
    if (!addr.startsWith("0x") && /^[0-9a-f]{40}$/.test(addr)) {
      addr = `0x${addr}`;
    }
    if (addr.length === 42 && addr.startsWith("0x") && /^0x[0-9a-f]{40}$/.test(addr)) {
      addresses.push(addr);
    }
  }
  return [...new Set(addresses)];
}

function toFileContent(addresses) {
  return addresses.length > 0 ? `${addresses.join("\n")}\n` : "";
}

function openIdb() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(IDB_NAME, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(IDB_STORE);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function loadStoredFileHandle() {
  try {
    const db = await openIdb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, "readonly");
      const request = tx.objectStore(IDB_STORE).get(HANDLE_KEY);
      request.onsuccess = () => resolve(request.result || null);
      request.onerror = () => reject(request.error);
    });
  } catch {
    return null;
  }
}

async function storeFileHandle(handle) {
  try {
    const db = await openIdb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, "readwrite");
      tx.objectStore(IDB_STORE).put(handle, HANDLE_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // IndexedDB unavailable — download fallback still works
  }
}

async function readHandleContent(handle) {
  const file = await handle.getFile();
  return parseWhitelistText(await file.text());
}

async function writeHandleContent(handle, content) {
  const writable = await handle.createWritable();
  await writable.write(content);
  await writable.close();
}

async function ensureReadPermission(handle) {
  if (!handle) return false;
  const opts = { mode: "read" };
  if (handle.queryPermission) {
    const current = await handle.queryPermission(opts);
    if (current === "granted") return true;
  }
  if (handle.requestPermission) {
    return (await handle.requestPermission(opts)) === "granted";
  }
  return true;
}

async function ensureWritePermission(handle) {
  if (!handle) return false;
  const opts = { mode: "readwrite" };
  if (handle.queryPermission) {
    const current = await handle.queryPermission(opts);
    if (current === "granted") return true;
  }
  if (handle.requestPermission) {
    return (await handle.requestPermission(opts)) === "granted";
  }
  return true;
}

async function readStaticWhitelistFile() {
  const response = await fetch(`${WHITELIST_PATH}?_=${Date.now()}`);
  if (!response.ok) return [];
  return parseWhitelistText(await response.text());
}

function downloadWhitelistFile(content) {
  const blob = new Blob([content], { type: "text/plain" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "whitelist.txt";
  link.click();
  URL.revokeObjectURL(url);
}

async function persistWhitelist(addresses) {
  const content = toFileContent(addresses);
  memoryCache = addresses;

  if (!fileHandle) {
    fileHandle = await loadStoredFileHandle();
  }

  if (fileHandle && (await ensureWritePermission(fileHandle))) {
    await writeHandleContent(fileHandle, content);
    await storeFileHandle(fileHandle);
    return { addresses, method: "file" };
  }

  if (window.showSaveFilePicker) {
    fileHandle = await window.showSaveFilePicker({
      suggestedName: "whitelist.txt",
      types: [{ accept: { "text/plain": [".txt"] } }],
    });
    await writeHandleContent(fileHandle, content);
    await storeFileHandle(fileHandle);
    return { addresses, method: "file" };
  }

  downloadWhitelistFile(content);
  return { addresses, method: "download" };
}

export async function fetchWhitelist() {
  if (memoryCache !== null) return [...memoryCache];

  fileHandle = await loadStoredFileHandle();
  if (fileHandle) {
    try {
      if (await ensureReadPermission(fileHandle)) {
        memoryCache = await readHandleContent(fileHandle);
        return [...memoryCache];
      }
    } catch {
      fileHandle = null;
    }
  }

  memoryCache = await readStaticWhitelistFile();
  return [...memoryCache];
}

export async function saveWhitelist(addresses) {
  const unique = Array.isArray(addresses)
    ? [...new Set(addresses.map((a) => a.toLowerCase()))]
    : parseWhitelistText(addresses);
  return persistWhitelist(unique);
}

export async function clearWhitelist() {
  return persistWhitelist([]);
}

export function loadLegacyWhitelistFromStorage() {
  try {
    const data = localStorage.getItem(LEGACY_STORAGE_KEY);
    if (!data) return [];
    const parsed = JSON.parse(data);
    return Array.isArray(parsed) ? parsed.map((a) => String(a).toLowerCase()) : [];
  } catch {
    return [];
  }
}

export async function migrateLegacyWhitelistToFile() {
  const legacy = loadLegacyWhitelistFromStorage();
  if (legacy.length === 0) return [];
  localStorage.removeItem(LEGACY_STORAGE_KEY);
  memoryCache = parseWhitelistText(legacy.join("\n"));
  return [...memoryCache];
}

export function getWhitelistSaveHint(method) {
  if (method === "file") return "Saved to whitelist.txt";
  return "Downloaded whitelist.txt — place it in public/ folder to persist on deploy";
}
