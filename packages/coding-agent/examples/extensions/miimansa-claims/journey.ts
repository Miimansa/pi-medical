// Links saved stage outputs by explicit source filenames for a finding-first document traceback.
import { open } from "node:fs/promises";
import { basename } from "node:path";
import { type AttributionRecord, confinedPath } from "./attribution.ts";
import { type EngineNavigation, engineNavigation } from "./engine-navigation.ts";
import { type ReplayArtifact, replayArtifacts } from "./replay.ts";
import { type SourceLineage, sourceLineage } from "./source-lineage.ts";
import type { ClaimsWorkspace } from "./workspace.ts";

export interface JourneyField {
	path: string;
	value: string;
	relevant: boolean;
}

export interface DocumentExtraction {
	artifactId: string;
	filledArtifactId: string | null;
	fields: JourneyField[];
	sourceFiles: string[];
}

export interface DocumentClassification {
	artifactId: string;
	label: string;
	reasoning: string;
	pages: string;
}

export interface JourneyDocument {
	id: string;
	filename: string;
	sources: string[];
	ocr: string[];
	classifications: DocumentClassification[];
	extractions: DocumentExtraction[];
	checkFields: JourneyField[];
	referenced: boolean;
	inferredEvidenceIds: string[];
}

export interface JourneyCandidate {
	kind: "recorded" | "classification_extraction_mismatch";
	title: string;
	claim: string;
	demonstrated: boolean;
	boundary: string;
	evidenceIds: string[];
	documentIds: string[];
}

export interface FindingJourney {
	artifacts: ReplayArtifact[];
	documents: JourneyDocument[];
	candidates: JourneyCandidate[];
	check: { title: string; explanation: string; artifactId: string | null; fields: JourneyField[] };
	engine: EngineNavigation;
	sourceLineage: SourceLineage;
	splitting: string[];
	unlinked: string[];
	errors: string[];
}

/** Projects available file links without treating filename correspondence as historical run proof. */
export async function findingJourney(workspace: ClaimsWorkspace, record: AttributionRecord): Promise<FindingJourney> {
	const { artifacts, errors } = await replayArtifacts(workspace, record);
	const documents = new Map<string, JourneyDocument>();
	const unlinked: string[] = [];
	const relevantNames = new Set<string>();
	for (const evidence of record.evidence) {
		for (const match of evidence.locator.matchAll(/field_name=([a-zA-Z0-9_]+)/g)) relevantNames.add(match[1]);
	}
	for (const part of record.subject.assertion.split(/[.\s—]+/)) {
		if (/^[a-z]+(?:_[a-z]+)+$/.test(part)) relevantNames.add(part);
	}
	const document = (filename: string): JourneyDocument => {
		let value = documents.get(filename);
		if (!value) {
			value = {
				id: filename,
				filename,
				sources: [],
				ocr: [],
				classifications: [],
				extractions: [],
				checkFields: [],
				referenced: false,
				inferredEvidenceIds: [],
			};
			documents.set(filename, value);
		}
		return value;
	};
	for (const artifact of artifacts) {
		if (
			(artifact.stage === "raw" || artifact.stage === "redacted") &&
			(artifact.media.startsWith("image/") || artifact.media === "application/pdf")
		) {
			const item = document(basename(artifact.path));
			item.sources.push(artifact.id);
			item.referenced ||= artifact.evidenceIds.length > 0;
			item.inferredEvidenceIds.push(...artifact.inferredEvidenceIds);
		}
		if (artifact.stage === "preprocessing" && /\.(?:md|ocr\.json)$/.test(artifact.path)) {
			const filename = basename(artifact.path).replace(/\.(?:md|ocr\.json)$/, "");
			document(filename).ocr.push(artifact.id);
		}
	}
	const selected = artifacts.filter(
		(artifact) =>
			artifact.media === "application/json" &&
			(artifact.stage === "classification" ||
				(artifact.stage === "extraction" &&
					(artifact.path.endsWith("combined_traceability.json") ||
						artifact.path.endsWith("_combined.json") ||
						artifact.evidenceIds.length > 0 ||
						artifact.inferredEvidenceIds.length > 0 ||
						artifact.path === `${record.subject.apid}.json`)) ||
				((artifact.stage === "checks" || artifact.stage === "evaluations") &&
					(artifact.evidenceIds.length > 0 || artifact.inferredEvidenceIds.length > 0))),
	);
	if (selected.length > 300)
		errors.push(
			"Traceback previews the first 300 JSON artifacts; remaining files are available in the file library.",
		);
	// Files are the trust boundary. A bounded read prevents oversized artifacts from filling the projection.
	const parsed = await Promise.all(
		selected.slice(0, 300).map(async (artifact) => {
			try {
				const file = await open(await confinedPath(workspace.roots[artifact.root], artifact.path));
				try {
					if ((await file.stat()).size > 4 * 1024 * 1024)
						throw new Error("JSON exceeds the 4 MiB traceback limit.");
					const value: unknown = JSON.parse(await file.readFile("utf8"));
					return { artifact, value: object(value) };
				} finally {
					await file.close();
				}
			} catch (error) {
				errors.push(`${artifact.path}: ${error instanceof Error ? error.message : "Cannot read JSON."}`);
				return { artifact, value: null };
			}
		}),
	);
	const check: FindingJourney["check"] = {
		title: record.subject.check_code ?? "Flagged finding",
		explanation: record.subject.assertion,
		artifactId: null,
		fields: [],
	};
	for (const { artifact, value } of parsed) {
		if (value === null) continue;
		if (artifact.stage === "classification") {
			const classifications = array(value.classifications ?? value.labels);
			for (const entry of classifications) {
				const classification = object(entry);
				for (const filename of strings(classification.files)) {
					document(basename(filename)).classifications.push({
						artifactId: artifact.id,
						label: string(classification.template) || "Unlabelled",
						reasoning: string(classification.reasoning),
						pages:
							classification.page_lo === undefined
								? ""
								: `Pages ${String(classification.page_lo)}–${String(classification.page_hi ?? classification.page_lo)}`,
					});
				}
			}
		} else if (artifact.stage === "extraction") {
			const traceArtifact = artifact.path.endsWith("_combined.json")
				? parsed.find(
						(item) =>
							item.value !== null &&
							item.artifact.root === artifact.root &&
							item.artifact.path === artifact.path.replace(/_combined\.json$/, "_combined_traceability.json"),
					)
				: undefined;
			// A readable filled JSON supplies values; otherwise use the traceability file on its own.
			if (
				artifact.path.endsWith("_combined_traceability.json") &&
				parsed.some(
					(item) =>
						item.value !== null &&
						item.artifact.root === artifact.root &&
						item.artifact.path === artifact.path.replace(/_combined_traceability\.json$/, "_combined.json"),
				)
			)
				continue;
			const traceability = object((traceArtifact?.value ?? value).traceability);
			const filenames = new Set<string>();
			for (const field of array(traceability.extracted_fields)) {
				const source = object(object(field).source);
				for (const name of strings(source.source_filename)) filenames.add(basename(name));
				for (const item of array(source.all_sources)) {
					const name = string(object(item).source_filename);
					if (name) filenames.add(basename(name));
				}
			}
			if (!filenames.size) {
				unlinked.push(artifact.id);
				continue;
			}
			const extraction = {
				artifactId: traceArtifact?.artifact.id ?? artifact.id,
				filledArtifactId: traceArtifact ? artifact.id : null,
				fields: fields(value, relevantNames),
				sourceFiles: [...filenames],
			};
			for (const filename of filenames) {
				const item = document(filename);
				item.extractions.push(extraction);
				item.referenced ||= (traceArtifact?.artifact ?? artifact).evidenceIds.length > 0;
				item.inferredEvidenceIds.push(...artifact.inferredEvidenceIds);
				if (traceArtifact)
					item.inferredEvidenceIds.push(...artifact.evidenceIds, ...traceArtifact.artifact.inferredEvidenceIds);
			}
		} else if (artifact.stage === "checks" || artifact.stage === "evaluations") {
			const finding = object(object(value.data).original_finding ?? value.original_finding);
			if (Object.keys(finding).length && check.artifactId === null) {
				const rule = object(finding.rule);
				const name = string(rule.name);
				check.title =
					name === record.subject.check_code && string(rule.description)
						? string(rule.description).split("\n")[0].replaceAll("**", "")
						: name || check.title;
				check.explanation = string(object(finding.explanation).summary) || check.explanation;
				check.artifactId = artifact.id;
				check.fields = fields({ outcome: finding.outcome, measurement: finding.measurement }, relevantNames);
				for (const input of array(finding.evidence)) {
					const evidence = object(input);
					const source = object(object(evidence.traceability).source);
					const names = new Set(strings(source.source_filename));
					for (const item of array(source.all_sources)) {
						const name = string(object(item).source_filename);
						if (name) names.add(name);
					}
					const path = string(evidence.field) || "value";
					const inputs = fields({ [path]: evidence.value }, relevantNames);
					for (const name of names) {
						const item = document(basename(name));
						item.checkFields.push(...inputs);
						item.referenced ||= artifact.evidenceIds.length > 0;
						item.inferredEvidenceIds.push(...artifact.inferredEvidenceIds);
					}
				}
			}
		}
	}
	const items = [...documents.values()].sort(
		(a, b) =>
			Number(b.extractions.some((item) => item.fields.some((field) => field.relevant))) -
				Number(a.extractions.some((item) => item.fields.some((field) => field.relevant))) ||
			Number(b.referenced) - Number(a.referenced) ||
			Number(b.inferredEvidenceIds.length > 0) - Number(a.inferredEvidenceIds.length > 0) ||
			Number(b.extractions.length > 0) - Number(a.extractions.length > 0) ||
			a.filename.localeCompare(b.filename),
	);
	const candidates: JourneyCandidate[] = record.causes.map((cause) => ({
		kind: "recorded",
		title: cause.demonstrated ? "Recorded error point" : "Possible error point",
		claim: cause.claim,
		demonstrated: cause.demonstrated,
		boundary: cause.breakpoint_id,
		evidenceIds: cause.evidence_ids,
		documentIds: items
			.filter((item) =>
				item.extractions.some((extraction) =>
					artifacts.some(
						(artifact) =>
							(artifact.id === extraction.artifactId || artifact.id === extraction.filledArtifactId) &&
							[...artifact.evidenceIds, ...artifact.inferredEvidenceIds].some((id) =>
								cause.evidence_ids.includes(id),
							),
					),
				),
			)
			.map((item) => item.id),
	}));
	for (const item of items) {
		const healthCard = item.classifications.some((classification) => /health[_ ]?card/i.test(classification.label));
		const aadhaar = item.extractions.some((extraction) =>
			extraction.fields.some(
				(field) => /aadha?a?r|aadhar/i.test(field.path) && field.value !== "null" && field.value !== "",
			),
		);
		if (healthCard && aadhaar)
			candidates.push({
				kind: "classification_extraction_mismatch",
				title: "Check card separation",
				boundary: "B05",
				demonstrated: false,
				claim: "This source is classified as a health card, but extraction includes an Aadhaar field. Inspect the image and splitting log to see whether two cards were kept together. This overlap alone does not prove an error.",
				evidenceIds: [],
				documentIds: [item.id],
			});
	}
	const originDocumentOrder = new Map<string, number>();
	for (const [index, candidate] of candidates.entries()) {
		for (const id of candidate.documentIds) {
			if (!originDocumentOrder.has(id)) originDocumentOrder.set(id, index);
		}
	}
	// Cause-linked pages lead even when an unrelated document has more matching field names.
	items.sort(
		(a, b) =>
			(originDocumentOrder.get(a.id) ?? candidates.length) - (originDocumentOrder.get(b.id) ?? candidates.length),
	);
	return {
		artifacts,
		documents: items,
		candidates,
		check,
		engine: await engineNavigation(workspace, record, artifacts),
		sourceLineage: await sourceLineage(workspace, record, artifacts),
		splitting: artifacts.filter((item) => item.path.endsWith("aadhar_health_split.json")).map((item) => item.id),
		unlinked,
		errors,
	};
}

// The helpers below validate unknown JSON file values, never typed pipeline objects.
function object(value: unknown): Record<string, unknown> {
	return value !== null && typeof value === "object" && !Array.isArray(value)
		? (value as Record<string, unknown>)
		: {};
}

function array(value: unknown): unknown[] {
	return Array.isArray(value) ? value : [];
}

function string(value: unknown): string {
	return typeof value === "string" ? value : "";
}

function strings(value: unknown): string[] {
	return typeof value === "string" ? [value] : array(value).filter((item): item is string => typeof item === "string");
}

function fields(value: Record<string, unknown>, relevantNames: Set<string>): JourneyField[] {
	const result: JourneyField[] = [];
	const visit = (node: unknown, path: string): void => {
		if (result.length >= 1500) return;
		if (node !== null && typeof node === "object") {
			for (const [key, child] of Object.entries(node)) {
				if (key !== "traceability") visit(child, path ? `${path}.${key}` : key);
			}
		} else if (node !== undefined) {
			result.push({
				path,
				value: String(node),
				relevant: [...relevantNames].some(
					(name) => path.split(".").includes(name) || (typeof node === "string" && node.includes(name)),
				),
			});
		}
	};
	visit(value, "");
	return result.sort((a, b) => Number(b.relevant) - Number(a.relevant));
}
