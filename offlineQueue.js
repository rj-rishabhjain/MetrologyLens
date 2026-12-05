/**
 * utils/offlineQueue.js
 *
 * Local image persistence + AsyncStorage queue for offline inspections.
 * No new npm package required.
 *
 * Queue entries are storage envelopes. The `scanResult` property itself keeps
 * the exact field structure from data/dummyScan.js; queue metadata is outside
 * that JSON schema.
 *
 * Sync usage:
 *   await syncPendingScans(async (item) => {
 *     // Upload item.imageUri + item.scanResult to your approved backend.
 *     // Resolve only after the server confirms success.
 *   });
 *
 * This module intentionally does not invent a server endpoint. The project
 * must provide an upload callback when its backend contract is ready.
 */

import AsyncStorage from "@react-native-async-storage/async-storage";
import * as FileSystem from "expo-file-system/legacy";

const QUEUE_STORAGE_KEY = "@metrologylens/offline-scan-queue/v1";
const PHOTO_DIRECTORY = `${FileSystem.documentDirectory}metrologylens-pending/`;

let queueOperation = Promise.resolve();

function withQueueLock(operation) {
  const next = queueOperation.then(operation, operation);
  queueOperation = next.catch(() => undefined);
  return next;
}

function createQueueId() {
  const randomPart = Math.random().toString(36).slice(2, 9);
  return `scan-${Date.now()}-${randomPart}`;
}

async function ensurePhotoDirectory() {
  const info = await FileSystem.getInfoAsync(PHOTO_DIRECTORY);
  if (!info.exists) {
    await FileSystem.makeDirectoryAsync(PHOTO_DIRECTORY, {
      intermediates: true,
    });
  }
}

async function readQueue() {
  const raw = await AsyncStorage.getItem(QUEUE_STORAGE_KEY);
  if (!raw) return [];

  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (error) {
    console.warn("[MetrologyLens] Offline queue JSON was invalid:", error);
    return [];
  }
}

async function writeQueue(queue) {
  await AsyncStorage.setItem(QUEUE_STORAGE_KEY, JSON.stringify(queue));
}

function getFileExtension(uri) {
  const cleanUri = String(uri || "").split("?")[0];
  const match = cleanUri.match(/\.([a-zA-Z0-9]{2,5})$/);
  return match ? match[1].toLowerCase() : "jpg";
}

/**
 * Copies the capture into app-owned persistent storage and queues its metadata.
 *
 * @param {{
 *   imageUri: string,
 *   evidence: object,
 *   scanResult: object
 * }} input
 * @returns {Promise<{queueId:string,imageUri:string,status:string}>}
 */
export async function enqueuePendingScan({ imageUri, evidence, scanResult }) {
  if (!imageUri || typeof imageUri !== "string") {
    throw new Error("enqueuePendingScan requires a local imageUri.");
  }
  if (!evidence || !evidence.timestamp || !evidence.sha256Hash) {
    throw new Error("Evidence metadata is missing timestamp or SHA-256.");
  }
  if (!scanResult || typeof scanResult !== "object") {
    throw new Error("A scanResult matching dummyScan.js is required.");
  }

  return withQueueLock(async () => {
    await ensurePhotoDirectory();

    const queueId = createQueueId();
    const extension = getFileExtension(imageUri);
    const savedImageUri = `${PHOTO_DIRECTORY}${queueId}.${extension}`;

    await FileSystem.copyAsync({
      from: imageUri,
      to: savedImageUri,
    });

    const item = {
      queueId,
      imageUri: savedImageUri,
      evidence,
      scanResult,
      status: "pending",
      createdAt: new Date().toISOString(),
      attempts: 0,
      lastError: null,
    };

    try {
      const queue = await readQueue();
      queue.unshift(item);
      await writeQueue(queue);
    } catch (error) {
      // Avoid leaving an orphaned photo if metadata cannot be persisted.
      await FileSystem.deleteAsync(savedImageUri, { idempotent: true });
      throw error;
    }

    return {
      queueId,
      imageUri: savedImageUri,
      status: item.status,
    };
  });
}

/** Returns queue metadata, newest first. */
export async function getPendingScans() {
  return withQueueLock(async () => {
    const queue = await readQueue();
    return queue.filter((item) => item.status !== "synced");
  });
}

/** Number of unsynced scans currently stored on this device. */
export async function getPendingScanCount() {
  const queue = await getPendingScans();
  return queue.length;
}

/**
 * Simple connectivity check with no extra package. The app should call this
 * when it resumes or when its own connectivity monitor reports online.
 */
export async function isNetworkReachable() {
  try {
    const response = await fetch("https://clients3.google.com/generate_204", {
      method: "HEAD",
    });
    return response.ok || response.status === 204;
  } catch (_error) {
    return false;
  }
}

/**
 * Uploads pending scans sequentially.
 *
 * `uploadScan` is the integration point for the team's backend. It receives a
 * queue item with imageUri, evidence, scanResult, queueId and status metadata.
 * It must reject/throw if the server did not accept the scan. A successful
 * resolve removes the item from the pending queue and deletes its local photo.
 *
 * @param {(item: object) => Promise<any>} uploadScan
 * @param {{checkNetwork?: boolean}} options
 * @returns {Promise<{synced:number,failed:number,remaining:number}>}
 */
export async function syncPendingScans(
  uploadScan,
  { checkNetwork = true } = {}
) {
  if (typeof uploadScan !== "function") {
    throw new Error(
      "syncPendingScans requires an uploadScan callback for your backend."
    );
  }

  if (checkNetwork && !(await isNetworkReachable())) {
    return {
      synced: 0,
      failed: 0,
      remaining: await getPendingScanCount(),
    };
  }

  const initialQueue = await getPendingScans();
  let synced = 0;
  let failed = 0;

  for (const item of initialQueue) {
    try {
      const result = await uploadScan(item);
      if (result === false) {
        throw new Error("Upload callback returned false.");
      }

      await withQueueLock(async () => {
        const queue = await readQueue();
        const remainingQueue = queue.filter(
          (entry) => entry.queueId !== item.queueId
        );
        await writeQueue(remainingQueue);
      });

      await FileSystem.deleteAsync(item.imageUri, { idempotent: true });
      synced += 1;
    } catch (error) {
      failed += 1;
      await withQueueLock(async () => {
        const queue = await readQueue();
        const updated = queue.map((entry) =>
          entry.queueId === item.queueId
            ? {
                ...entry,
                attempts: (entry.attempts || 0) + 1,
                lastError: String(error?.message || error).slice(0, 300),
              }
            : entry
        );
        await writeQueue(updated);
      });
    }
  }

  return {
    synced,
    failed,
    remaining: await getPendingScanCount(),
  };
}

/** Remove one pending scan and its local image. */
export async function removePendingScan(queueId) {
  if (!queueId) return false;

  return withQueueLock(async () => {
    const queue = await readQueue();
    const item = queue.find((entry) => entry.queueId === queueId);
    if (!item) return false;

    await writeQueue(queue.filter((entry) => entry.queueId !== queueId));
    await FileSystem.deleteAsync(item.imageUri, { idempotent: true });
    return true;
  });
}

/** Remove all queued scans and their local image files. Use with care. */
export async function clearPendingScans() {
  return withQueueLock(async () => {
    const queue = await readQueue();
    await AsyncStorage.removeItem(QUEUE_STORAGE_KEY);

    await Promise.all(
      queue.map((item) =>
        FileSystem.deleteAsync(item.imageUri, { idempotent: true })
      )
    );
    return queue.length;
  });
}
