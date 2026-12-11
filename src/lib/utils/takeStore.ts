/**
 * Takes, kept in this browser's IndexedDB until they're sent to a band (see takes.ts
 * for what one is). What's known about a take and its audio sit in two stores, so
 * listing them never reads minutes of PCM into memory.
 *
 * Nothing here goes to the account: a take that hasn't been sent stays on the device
 * it was recorded on.
 */
import type { Take } from './takes.js';

const DB_NAME = 'setlist-takes';
const DB_VERSION = 1;
const TAKES = 'takes';
const AUDIO = 'audio';

interface StoredAudio {
	id: string;
	pcm: ArrayBuffer;
}

function openDb(): Promise<IDBDatabase> {
	return new Promise((resolve, reject) => {
		const request = indexedDB.open(DB_NAME, DB_VERSION);
		request.onupgradeneeded = () => {
			for (const store of [TAKES, AUDIO]) {
				if (!request.result.objectStoreNames.contains(store)) {
					request.result.createObjectStore(store, { keyPath: 'id' });
				}
			}
		};
		request.onsuccess = () => resolve(request.result);
		request.onerror = () => reject(request.error);
	});
}

/** One transaction over the stores named; resolves once it has committed */
async function transact<T>(
	stores: string[],
	mode: IDBTransactionMode,
	work: (tx: IDBTransaction) => IDBRequest<T> | void
): Promise<T | undefined> {
	const db = await openDb();
	return new Promise((resolve, reject) => {
		const tx = db.transaction(stores, mode);
		const request = work(tx);
		tx.oncomplete = () => {
			db.close();
			resolve(request ? request.result : undefined);
		};
		tx.onerror = tx.onabort = () => {
			db.close();
			reject(tx.error ?? (request ? request.error : null));
		};
	});
}

/** One account's takes, newest first */
export async function listTakes(owner: string): Promise<Take[]> {
	const all = await transact<Take[]>([TAKES], 'readonly', (tx) => tx.objectStore(TAKES).getAll());
	return (all ?? [])
		.filter((take) => take.owner === owner)
		.sort((a, b) => b.createdAt - a.createdAt);
}

/** The take and its audio go in together, or neither does */
export async function saveTake(take: Take, pcm: Int16Array<ArrayBuffer>): Promise<void> {
	// Only this take's samples, whatever else the array's buffer holds
	const bytes = pcm.buffer.slice(pcm.byteOffset, pcm.byteOffset + pcm.byteLength);
	await transact([TAKES, AUDIO], 'readwrite', (tx) => {
		tx.objectStore(TAKES).add(take);
		tx.objectStore(AUDIO).add({ id: take.id, pcm: bytes } satisfies StoredAudio);
	});
}

export async function getTakeAudio(id: string): Promise<Int16Array<ArrayBuffer> | null> {
	const record = await transact<StoredAudio | undefined>([AUDIO], 'readonly', (tx) =>
		tx.objectStore(AUDIO).get(id)
	);
	return record ? new Int16Array(record.pcm) : null;
}

/** A read and a write in one transaction, so two changes can't lose each other */
export async function updateTake(
	id: string,
	change: (take: Take) => Partial<Pick<Take, 'name' | 'trim' | 'sent'>>
): Promise<Take | null> {
	let updated: Take | null = null;
	await transact([TAKES], 'readwrite', (tx) => {
		const store = tx.objectStore(TAKES);
		const request = store.get(id);
		request.onsuccess = () => {
			const take = request.result as Take | undefined;
			if (!take) return;
			updated = { ...take, ...change(take) };
			store.put(updated);
		};
	});
	return updated;
}

/**
 * A take's audio rewritten, by a crop or by undoing one. What's known about it is
 * read and written in the same transaction as the audio, so the two can't disagree.
 */
export async function replaceTakeAudio(
	id: string,
	change: Pick<Take, 'frames' | 'peaks' | 'trim'>,
	pcm: Int16Array<ArrayBuffer>
): Promise<Take | null> {
	const bytes = pcm.buffer.slice(pcm.byteOffset, pcm.byteOffset + pcm.byteLength);
	let updated: Take | null = null;
	await transact([TAKES, AUDIO], 'readwrite', (tx) => {
		const takes = tx.objectStore(TAKES);
		const request = takes.get(id);
		request.onsuccess = () => {
			const take = request.result as Take | undefined;
			if (!take) return;
			updated = { ...take, ...change };
			takes.put(updated);
			tx.objectStore(AUDIO).put({ id, pcm: bytes } satisfies StoredAudio);
		};
	});
	return updated;
}

export async function deleteTake(id: string): Promise<void> {
	await transact([TAKES, AUDIO], 'readwrite', (tx) => {
		tx.objectStore(TAKES).delete(id);
		tx.objectStore(AUDIO).delete(id);
	});
}
