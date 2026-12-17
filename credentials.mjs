const dbName = "khri-road-prioritisation-publisher";
const storeName = "credentials";
const entry = "github-publishing-token";

export const canRememberCredential = Boolean(globalThis.isSecureContext && globalThis.crypto?.subtle && globalThis.indexedDB);

async function credentialStore(mode, action) {
  if (!canRememberCredential) throw new Error("Browser credential storage is unavailable.");
  const database = await new Promise((resolve, reject) => {
    const request = indexedDB.open(dbName, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(storeName);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  try {
    return await new Promise((resolve, reject) => {
      const transaction = database.transaction(storeName, mode);
      const request = action(transaction.objectStore(storeName));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onabort = () => reject(transaction.error ?? request.error);
    });
  } finally {
    database.close();
  }
}

export function hasCredential() {
  return credentialStore("readonly", store => store.count(entry)).then(count => count > 0);
}
export async function saveCredential(token) {
  const algorithm = { name: "AES-GCM", iv: crypto.getRandomValues(new Uint8Array(12)) };
  const key = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  const ciphertext = await crypto.subtle.encrypt(algorithm, key, new TextEncoder().encode(token));
  await credentialStore("readwrite", store => store.put({ key, iv: algorithm.iv, ciphertext }, entry));
}
export async function readCredential() {
  const record = await credentialStore("readonly", store => store.get(entry));
  if (!record) return null;
  const plaintext = await crypto.subtle.decrypt({ name: "AES-GCM", iv: record.iv }, record.key, record.ciphertext);
  return new TextDecoder().decode(plaintext);
}
export async function forgetCredential() {
  await credentialStore("readwrite", store => store.delete(entry));
}
