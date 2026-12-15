// Reads replay companions for one selected attribution without opening referenced artifacts.
import { constants } from "node:fs";
import { open, opendir } from "node:fs/promises";
import { join } from "node:path";
import { type AttributionEntry, confinedPath } from "./attribution.ts";
import { parseReplayRecord, type ReplayRecord } from "./replay-record.ts";

/** Loads saved claims about replay, validated against the exact attribution file. */
export async function readReplayCompanions(root: string, attribution: AttributionEntry) {
	const records = new Map<string, ReplayRecord>();
	const duplicates = new Set<string>();
	const errors: string[] = [];
	const location = `${attribution.path}.replays`;
	try {
		const directory = await opendir(await confinedPath(root, location));
		let seen = 0;
		for await (const item of directory) {
			if (++seen > 32) return { records: [], errors: ["Replay folder exceeds 32 entries."] };
			if (!item.name.endsWith(".replay")) continue;
			try {
				if (!item.isFile()) throw new Error("Replay companion must be a regular file.");
				const path = await confinedPath(root, join(location, item.name));
				const record = parseReplayRecord(await readCompanion(path), attribution);
				const id = record.replay_record_id;
				if (duplicates.has(id)) continue;
				if (records.delete(id)) {
					duplicates.add(id);
					errors.push(`Duplicate replay record ID: ${id}.`);
				} else records.set(id, record);
			} catch (error) {
				const message = error instanceof Error && !("code" in error) ? error.message : "Cannot read companion.";
				errors.push(`${item.name}: ${message}`);
			}
		}
	} catch (error) {
		if (!(error instanceof Error && "code" in error && error.code === "ENOENT")) {
			return { records: [], errors: ["Cannot read the replay companion folder."] };
		}
	}
	return {
		records: [...records.values()].sort((a, b) => a.replay_record_id.localeCompare(b.replay_record_id)),
		errors,
	};
}

const maxCompanionBytes = 1024 * 1024;

async function readCompanion(path: string): Promise<unknown> {
	const file = await open(path, constants.O_RDONLY | constants.O_NONBLOCK | constants.O_NOFOLLOW);
	try {
		const info = await file.stat();
		if (!info.isFile() || info.size > maxCompanionBytes)
			throw new Error("Replay companion must be a regular file up to 1 MiB.");
		const bytes = Buffer.allocUnsafe(info.size + 1);
		let length = 0;
		while (length < bytes.length) {
			const { bytesRead } = await file.read(bytes, length, bytes.length - length, length);
			if (!bytesRead) break;
			length += bytesRead;
		}
		if (length !== info.size) throw new Error("Replay companion changed during reading.");
		try {
			return JSON.parse(bytes.toString("utf8", 0, length));
		} catch {
			throw new Error("Invalid replay companion JSON.");
		}
	} finally {
		await file.close();
	}
}
