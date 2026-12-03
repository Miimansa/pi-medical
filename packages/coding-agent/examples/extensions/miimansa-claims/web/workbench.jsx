// Finding-first traceback and document dossiers built with local shadcn/ui components.
import * as React from "react";
import { createRoot } from "react-dom/client";
import { AlertTriangle, ArrowDown, Check, ChevronRight, FileImage, FileJson, Files, Maximize2, ScanText, Search, Split, Tags } from "lucide-react";
import { Badge, Button, Card, CardHeader, CardTitle, Tabs, TabsContent, TabsList, TabsTrigger } from "./ui.jsx";

const stages = [
	{ id: "check", title: "Flagged result", icon: AlertTriangle },
	{ id: "extraction", title: "Extracted value", icon: FileJson },
	{ id: "classification", title: "Document type", icon: Tags },
	{ id: "ocr", title: "Text & splitting", icon: ScanText },
	{ id: "source", title: "Original page", icon: FileImage },
];
const clean = (value) => value.replaceAll("_", " ");
const short = (value, length = 120) => value.length > length ? `${value.slice(0, length)}…` : value;

export function mountWorkbench(container, entry, data) {
	const root = createRoot(container);
	root.render(<Workbench entry={entry} data={data} />);
	return () => root.unmount();
}

function Workbench({ entry, data }) {
	const params = new URLSearchParams(location.hash.slice(1));
	const savedDocument = params.get("attribution") === entry.path ? params.get("document") : null;
	const [documentId, setDocumentId] = React.useState(savedDocument || data.documents[0]?.id);
	const originDocumentIds = new Set(data.candidates.flatMap((candidate) => candidate.documentIds));
	const [stage, setStage] = React.useState(params.get("stage") || "extraction");
	const [library, setLibrary] = React.useState(true);
	const [documentSearch, setDocumentSearch] = React.useState("");
	const doc = data.documents.find((item) => item.id === documentId) || data.documents[0];
	const artifacts = React.useMemo(() => new Map(data.artifacts.map((item) => [item.id, item])), [data]);
	const artifactUrl = (id) => `api/artifact?${new URLSearchParams({ attribution: entry.path, id })}`;
	const select = (id, nextStage = stage) => {
		setDocumentId(id);
		setStage(nextStage);
		const hash = new URLSearchParams({ attribution: entry.path, document: id, stage: nextStage });
		history.replaceState(null, "", `#${hash}`);
	};
	const extractionFields = doc?.extractions.flatMap((item) => item.fields) || [];
	const relevant = extractionFields.find((field) => field.relevant && field.value !== "null") || extractionFields.find((field) => field.value !== "null");
	const ocrId = doc?.ocr.find((id) => artifacts.get(id)?.media === "text/plain") || doc?.ocr[0];
	const ocr = useText(ocrId ? artifactUrl(ocrId) : null);
	const recognizedText = plainOcr(ocr.text);
	const keyword = relevant?.path.split(".").at(-1).split("_").find((word) => word.length > 5 && recognizedText.toLowerCase().includes(word));
	const excerptStart = keyword ? Math.max(0, recognizedText.toLowerCase().indexOf(keyword) - 8) : 0;
	const recognizedDate = keyword && /date|time/.test(relevant?.path || "")
		? recognizedText.slice(excerptStart, excerptStart + 250).match(/\b\d{1,2}[/-]\d{1,2}[/-]\d{2,4}\b/)?.[0]
		: null;
	const sourceId = doc?.sources.find((id) => artifacts.get(id)?.root === "raw") || doc?.sources[0];
	const source = artifacts.get(sourceId);
	const candidates = data.candidates.filter((candidate) => !candidate.documentIds.length || candidate.documentIds.includes(doc?.id));
	const classify = [...new Set(doc?.classifications.map((item) => item.label) || [])];
	const excerpts = {
		check: entry.record.production_outcome || "Not recorded",
		extraction: relevant?.value || "No linked value",
		classification: classify.length ? classify.map(clean).join(", ") : "No linked label",
		ocr: ocr.state === "loaded" ? recognizedDate || short(recognizedText.slice(excerptStart).replaceAll("\n", " "), 90) : ocrId ? "Loading saved text…" : "No linked OCR",
		source: source ? doc.filename : "Source unavailable",
	};
	const documentList = data.documents.filter((item) => item.referenced);
	const shownDocuments = library ? data.documents.filter((item) => item.filename.toLowerCase().includes(documentSearch.toLowerCase())) : documentList;
	return <>
		<div className="finding-heading">
			<div><div className="finding-location"><span>{entry.record.subject.apid || "Investigation"}</span><ChevronRight aria-hidden="true" size={16} /><span>Finding traceback</span></div>
				<h2>{data.check.title}</h2></div>
			<div className="finding-status"><Badge variant="warning">{entry.record.production_outcome || "Result missing"}</Badge><Badge variant="outline">{entry.record.state === "confirmed" ? "Reviewed cause" : "Under investigation"}</Badge></div>
		</div>
		<p className="finding-summary">{short(data.check.explanation, 210)}</p>
		<div className="trace-toolbar"><h3>Trace back to the source</h3><span>Result first, original page last</span></div>
		<div className="traceback" aria-label="Finding traceback">
			{stages.map(({ id, title, icon: Icon }, index) => <Card key={id} className={`trace-node ${id === stage ? "is-current" : ""}`}>
				<button type="button" onClick={() => select(doc?.id || "", id)} aria-pressed={stage === id} className="trace-button">
					<span className="trace-label"><Icon size={16} aria-hidden="true" />{title}</span>
					{id === "source" && source?.media.startsWith("image/") ? <img className="trace-thumbnail" src={artifactUrl(sourceId)} alt="" width="220" height="76" /> : <strong className={`trace-value ${id === "check" ? "result-value" : ""}`}>{short(excerpts[id], id === "ocr" ? 90 : 64)}</strong>}
					<span className="trace-caption">{id === "extraction" && relevant ? clean(relevant.path.split(".").at(-1)) : id === "check" ? "Frozen check output" : id === "source" ? "View submitted page" : id === "classification" ? "Saved classification" : recognizedDate ? "Nearby date in saved OCR text" : "OCR and split decisions"}</span>
					{index < stages.length - 1 && <span className="trace-connector"><ChevronRight aria-hidden="true" size={16} /></span>}
				</button>
			</Card>)}
		</div>
		{candidates.length > 0 && <div className="candidate-strip"><AlertTriangle aria-hidden="true" size={18} /><div><strong>{candidates[0].title}</strong><span>{short(candidates[0].claim, 175)}</span></div><Badge variant={candidates[0].demonstrated ? "success" : "warning"}>{candidates[0].demonstrated ? "Recorded" : "Possible"}</Badge></div>}
		<div className="document-toolbar"><h3><Files size={18} aria-hidden="true" />Document dossier</h3><Button variant="ghost" onClick={() => setLibrary(!library)} aria-expanded={library}>{library ? "Mentioned documents only" : "Browse all APID documents"}</Button></div>
		<p className="scope-note">Mentioned links come from explicit finding references. Inferred links use available APID files, relative paths, or paired traceability files; they do not establish what the historical check read.</p>
		{originDocumentIds.size > 0 && <p className="scope-note">Yellow documents with a warning icon are linked to a possible error origin. They are shown first; the link does not confirm a defect in the document.</p>}
		{library && <label className="document-search"><Search size={16} aria-hidden="true" /><span className="sr-only">Find a document</span><input type="search" value={documentSearch} onChange={(event) => setDocumentSearch(event.target.value)} placeholder="Find a document by filename" /></label>}
		<div className="document-chips" aria-label="Documents for this finding">
			{shownDocuments.map((item) => <Button key={item.id} className={`document-chip${originDocumentIds.has(item.id) ? " is-possible-origin" : ""}`} aria-pressed={item.id === doc?.id} onClick={() => select(item.id)} title={`${item.filename}${originDocumentIds.has(item.id) ? " — Possible origin: linked to an error hypothesis" : ""}`}><FileImage size={16} aria-hidden="true" /><span>{item.filename}</span>{originDocumentIds.has(item.id) && <AlertTriangle size={16} aria-label="Possible origin" />}<Badge variant={item.referenced ? "success" : "outline"}>{item.referenced ? "Mentioned" : "Inferred"}</Badge></Button>)}
			{!shownDocuments.length && <p className="muted">No documents match this search.</p>}
		</div>
		{doc ? <Card className="dossier" key={doc.id}>
			<CardHeader className="dossier-heading"><div><CardTitle>{doc.filename}</CardTitle><p>Image, text, classification, and fields for this document.</p></div><Badge variant={doc.referenced ? "success" : "outline"}>{doc.referenced ? "Mentioned" : "Inferred"}</Badge></CardHeader>
			<div className="dossier-body">
				<div className="source-workspace"><div className="source-toolbar"><span><FileImage size={16} aria-hidden="true" />Submitted file</span>{source && <a href={artifactUrl(sourceId)} target="_blank" rel="noopener"><Maximize2 size={16} aria-hidden="true" /><span>Open original</span></a>}</div><SourcePreview doc={doc} artifacts={artifacts} artifactUrl={artifactUrl} /></div>
				<div className="document-details"><Tabs value={stage} onValueChange={(value) => select(doc.id, value)}>
					<TabsList aria-label="Document information"><TabsTrigger value="extraction">Fields</TabsTrigger><TabsTrigger value="classification">Classification</TabsTrigger><TabsTrigger value="ocr">OCR & splits</TabsTrigger><TabsTrigger value="check">Check</TabsTrigger><TabsTrigger value="source">Files</TabsTrigger></TabsList>
					<TabsContent value="extraction"><div className="section-heading"><h4>What extraction produced</h4><Badge>{doc.extractions.length} saved {doc.extractions.length === 1 ? "output" : "outputs"}</Badge></div>
						{doc.extractions.length ? doc.extractions.map((item) => <Extraction key={item.artifactId} extraction={item} artifacts={artifacts} artifactUrl={artifactUrl} />) : <Empty title="Extraction not linked" text="No extraction record names this source file. Choose another document or inspect the file library." />}
					</TabsContent>
					<TabsContent value="classification"><h4>How this document was classified</h4>{doc.classifications.length ? doc.classifications.map((item, index) => <div className="classification-row" key={`${item.artifactId}-${index}`}><div><Badge variant="outline"><Tags size={14} aria-hidden="true" />{clean(item.label)}</Badge>{item.pages && <span className="muted">{item.pages}</span>}</div><p>{item.reasoning || "No reasoning was saved."}</p><a href={artifactUrl(item.artifactId)} target="_blank" rel="noopener">Classification JSON</a></div>) : <Empty title="Classification not linked" text="No saved classification names this file. A document type was not guessed." />}</TabsContent>
					<TabsContent value="ocr"><div className="section-heading"><h4>Text read from this page</h4><Badge><ScanText size={14} aria-hidden="true" />OCR</Badge></div><TextPreview state={ocr} />{ocrId && <a href={artifactUrl(ocrId)} target="_blank" rel="noopener">Open OCR file</a>}<h4 className="split-heading"><Split size={16} aria-hidden="true" />Card separation</h4>{data.splitting.length ? data.splitting.map((id) => <ArtifactDetails key={id} id={id} artifactUrl={artifactUrl} label="Inspect claim-level splitting log" />) : <p className="muted">No saved splitting log. This does not establish whether splitting occurred.</p>}</TabsContent>
					<TabsContent value="check"><h4>What the check read from this file</h4>{doc.checkFields.length ? <FieldTable fields={doc.checkFields} /> : <p className="scope-note">The frozen finding does not name any inputs from this file.</p>}<h4>Saved measurement and result</h4><p>{data.check.explanation}</p><FieldTable fields={data.check.fields} /><p className="scope-note">Measurement is claim-level. File inputs above are linked by source filenames recorded in the frozen finding.</p>{data.check.artifactId && <a href={artifactUrl(data.check.artifactId)} target="_blank" rel="noopener">Open frozen finding JSON</a>}</TabsContent>
					<TabsContent value="source"><h4>Files linked to this document</h4><FileList ids={[...doc.sources, ...doc.ocr, ...doc.extractions.flatMap((item) => item.filledArtifactId ? [item.artifactId, item.filledArtifactId] : [item.artifactId]), ...new Set(doc.classifications.map((item) => item.artifactId))]} artifacts={artifacts} artifactUrl={artifactUrl} /><p className="scope-note">Inferred links use APID inventory and paired extraction/traceability files. Current files do not prove which bytes were used in a historical run.</p></TabsContent>
				</Tabs></div>
			</div>
		</Card> : <Empty title="No document links available" text="The saved evidence does not identify source files. The review and file library remain available below." />}
		{candidates.length > 0 && <details className="review-disclosure"><summary>Possible origins and supporting evidence <Badge>{candidates.length}</Badge></summary>{candidates.map((candidate, index) => <div key={index} className="candidate-detail"><div><Badge variant={candidate.demonstrated ? "success" : "warning"}>{candidate.demonstrated ? "Recorded error" : "Hypothesis"}</Badge><strong>{candidate.title}</strong></div><p>{candidate.claim}</p>{candidate.documentIds.map((id) => <Button key={id} onClick={() => select(id, candidate.kind === "classification_extraction_mismatch" ? "ocr" : "extraction")}>Inspect document</Button>)}<FileList ids={data.artifacts.filter((item) => item.evidenceIds.some((id) => candidate.evidenceIds.includes(id))).map((item) => item.id)} artifacts={artifacts} artifactUrl={artifactUrl} /></div>)}</details>}
		<details className="review-disclosure"><summary>All saved files <Badge>{data.artifacts.length}</Badge></summary><p className="scope-note">Claim-level files, including outputs without a verified document link.</p><FileList ids={data.artifacts.map((item) => item.id)} artifacts={artifacts} artifactUrl={artifactUrl} /></details>
		{data.errors.length > 0 && <details className="review-disclosure"><summary>Evidence gaps <Badge variant="warning">{data.errors.length}</Badge></summary><ul>{data.errors.map((error, index) => <li key={index}>{error}</li>)}</ul></details>}
		<p className="scope-note final-note"><Check size={14} aria-hidden="true" />Saved outputs only. Independent outcome: {entry.record.independent_rule_outcome || "not established"}.</p>
	</>;
}

function useText(url) {
	const [state, setState] = React.useState({ url, state: url ? "loading" : "empty", text: "" });
	React.useEffect(() => {
		if (!url) { setState({ url, state: "empty", text: "" }); return; }
		const controller = new AbortController();
		setState({ url, state: "loading", text: "" });
		fetch(url, { signal: controller.signal }).then(async (response) => {
			if (!response.ok) throw new Error(`File unavailable (${response.status})`);
			return response.text();
		}).then((text) => setState({ url, state: "loaded", text })).catch((error) => {
			if (!controller.signal.aborted) setState({ url, state: "error", text: error.message });
		});
		return () => controller.abort();
	}, [url]);
	// Switching documents must never briefly show the previous file's OCR.
	return state.url === url ? state : { state: url ? "loading" : "empty", text: "" };
}

function SourcePreview({ doc, artifacts, artifactUrl }) {
	const [active, setActive] = React.useState(doc.sources.find((id) => artifacts.get(id)?.root === "raw") || doc.sources[0]);
	const [failed, setFailed] = React.useState(false);
	const [zoom, setZoom] = React.useState(false);
	const artifact = artifacts.get(active);
	return <><div className="source-switcher">{doc.sources.map((id) => <Button key={id} variant="ghost" aria-pressed={id === active} onClick={() => { setActive(id); setFailed(false); }}>{artifacts.get(id).root === "raw" ? "Original" : "Redacted"}</Button>)}{artifact?.media.startsWith("image/") && <Button variant="ghost" onClick={() => setZoom(!zoom)} aria-pressed={zoom}>{zoom ? "Fit page" : "Zoom in"}</Button>}</div>
		<div className={`page-canvas ${zoom ? "is-zoomed" : ""}`}>{!artifact || failed ? <Empty title="Source preview unavailable" text="Inspect the linked OCR and extraction, or open the original file." /> : artifact.media === "application/pdf" ? <iframe src={artifactUrl(active)} title={`Original PDF: ${doc.filename}`} /> : <img src={artifactUrl(active)} alt={`Submitted document ${doc.filename}`} width="1000" height="1400" onError={() => setFailed(true)} />}</div></>;
}

function Extraction({ extraction, artifacts, artifactUrl }) {
	return <div className="extraction-instance"><p className="extraction-instance-name"><FileJson size={16} aria-hidden="true" /><span title={artifacts.get(extraction.artifactId)?.path}>{artifacts.get(extraction.artifactId)?.path.split("/").at(-2) || "Saved extraction"}</span></p>{extraction.sourceFiles.length > 1 && <p className="scope-note">Combined extraction from {extraction.sourceFiles.length} source files. Fields may refer to any of these pages.</p>}<FieldTable fields={extraction.fields} />{extraction.filledArtifactId && <p><a href={artifactUrl(extraction.filledArtifactId)} target="_blank" rel="noopener">Open filled JSON</a> <Badge variant="outline">Inferred pairing</Badge></p>}<a href={artifactUrl(extraction.artifactId)} target="_blank" rel="noopener">Open extraction and traceability JSON</a></div>;
}

function FieldTable({ fields }) {
	const [query, setQuery] = React.useState("");
	const [expanded, setExpanded] = React.useState(false);
	const selected = fields.filter((field) => `${field.path} ${field.value}`.toLowerCase().includes(query.toLowerCase()));
	const relevant = selected.filter((field) => field.relevant);
	const shown = expanded || query || !relevant.length ? selected.slice(0, expanded || query ? 150 : 10) : relevant.slice(0, 10);
	return <><label className="field-search"><Search size={16} aria-hidden="true" /><span className="sr-only">Search fields and values</span><input type="search" placeholder="Search fields or values" value={query} onChange={(event) => setQuery(event.target.value)} /></label>{fields.length ? <><div className="field-table"><table><thead><tr><th scope="col">Field</th><th scope="col">Saved value</th></tr></thead><tbody>{shown.map((field, index) => <tr key={`${field.path}-${index}`} className={field.relevant ? "is-relevant" : ""}><th scope="row"><span>{clean(field.path.split(".").at(-1))}</span><code>{field.path}</code>{field.relevant && <Badge variant="warning">Referenced field</Badge>}</th><td>{field.value}</td></tr>)}</tbody></table></div>{!shown.length && <p className="muted">No matching fields.</p>}{selected.length > shown.length && <Button variant="ghost" onClick={() => setExpanded(!expanded)}>{expanded ? "Show relevant fields" : `Explore ${selected.length} fields`}</Button>}</> : <p className="muted">No saved fields available.</p>}</>;
}

function TextPreview({ state }) {
	if (state.state === "loading") return <div className="text-skeleton" role="status">Loading saved text…</div>;
	if (state.state === "empty") return <Empty title="No linked OCR" text="No exact OCR filename match was found for this source." />;
	if (state.state === "error") return <p role="alert">{state.text}</p>;
	return <pre className="ocr-text">{plainOcr(state.text)}</pre>;
}

function plainOcr(text) {
	// OCR is untrusted text. Strip markup for display; never execute or insert saved HTML.
	const body = text.includes("<!-- PAGE") ? text.slice(text.indexOf("<!-- PAGE")) : text;
	return body.replace(/<!--[\s\S]*?-->/g, "").replace(/<br\s*\/?\s*>|<\/(?:td|tr|p|h[1-6])>/gi, "\n").replace(/<[^>]*>/g, "").replace(/^#+\s*/gm, "").replace(/\n\s*\n/g, "\n").trim();
}

function ArtifactDetails({ id, artifactUrl, label }) {
	const [open, setOpen] = React.useState(false);
	const state = useText(open ? artifactUrl(id) : null);
	return <div className="artifact-details"><Button variant="ghost" aria-expanded={open} onClick={() => setOpen(!open)}>{label}<ArrowDown size={14} aria-hidden="true" /></Button>{open && <TextPreview state={state} />}</div>;
}

function FileList({ ids, artifacts, artifactUrl }) {
	return <ul className="file-list">{ids.map((id) => { const artifact = artifacts.get(id); return artifact ? <li key={id}><FileJson size={16} aria-hidden="true" /><a href={artifactUrl(id)} target="_blank" rel="noopener"><span>{artifact.path.split("/").at(-1)}</span><small>{artifact.stage} · {artifact.evidenceIds.length ? "Mentioned" : "Inferred"}</small></a></li> : null; })}</ul>;
}

function Empty({ title, text }) { return <div className="empty-state"><Files size={24} aria-hidden="true" /><strong>{title}</strong><p>{text}</p></div>; }
