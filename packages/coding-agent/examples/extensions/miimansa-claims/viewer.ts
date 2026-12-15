// Serves the attribution viewer on all IPv4 interfaces with a session-specific URL.
import { randomBytes } from "node:crypto";
import { open, readFile } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import { hostname, networkInterfaces } from "node:os";
import { confinedPath, readAttributions } from "./attribution.ts";
import { findingJourney } from "./journey.ts";
import { replayArtifacts } from "./replay.ts";
import { readReplayCompanions } from "./replay-companions.ts";
import { type ClaimsWorkspace, inspectWorkspace } from "./workspace.ts";

export interface ClaimsViewer {
	url: string;
	accessUrls: string[];
	close(): Promise<void>;
}

/** Starts a read-only viewer; it never serves evidence paths as arbitrary files. */
export async function startViewer(workspace: ClaimsWorkspace): Promise<ClaimsViewer> {
	const prefix = `/${randomBytes(24).toString("hex")}/`;
	const staticFiles = new Map([
		["", ["index.html", "text/html; charset=utf-8"]],
		["app.js", ["app.js", "text/javascript; charset=utf-8"]],
		["portfolio.js", ["portfolio.js", "text/javascript; charset=utf-8"]],
		["workbench.js", ["workbench.js", "text/javascript; charset=utf-8"]],
		["style.css", ["style.css", "text/css; charset=utf-8"]],
		["workbench.css", ["workbench.css", "text/css; charset=utf-8"]],
		["tokens.css", ["tokens.css", "text/css; charset=utf-8"]],
	]);
	const hosts = new Set<string>();
	const server = createServer(async (request, response) => {
		response.setHeader("Cache-Control", "no-store");
		response.setHeader("X-Content-Type-Options", "nosniff");
		response.setHeader("Referrer-Policy", "no-referrer");
		response.setHeader(
			"Content-Security-Policy",
			"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self'; frame-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
		);
		if (!hosts.has(request.headers.host?.toLowerCase() ?? "")) {
			response
				.writeHead(421, { "Content-Type": "text/plain; charset=utf-8" })
				.end(
					"This hostname is not accepted. Use a server IP or hostname from the links printed by /claims-view, keeping the port and complete session path.",
				);
			return;
		}
		if (request.method !== "GET") {
			response.writeHead(404).end("Not found");
			return;
		}
		const path = (request.url ?? "/").split("?")[0];
		if (path === "/") {
			response
				.writeHead(200, { "Content-Type": "text/plain; charset=utf-8" })
				.end(
					"Miimansa-Pi attribution viewer\n\nOpen the complete session link printed by /claims-view. The server IP and port alone do not open the workspace. After a reload or restart, use the newly printed link.",
				);
			return;
		}
		if (path === prefix.slice(0, -1)) {
			response.writeHead(308, { Location: prefix }).end();
			return;
		}
		if (!path.startsWith(prefix)) {
			response
				.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" })
				.end(
					"Viewer session link is missing or no longer valid. Run /claims-view and open its complete link, including the session path.",
				);
			return;
		}
		const route = path.slice(prefix.length);
		try {
			if (route === "api/workspace") {
				const report = await inspectWorkspace(workspace);
				response.setHeader("Content-Type", "application/json");
				response.end(JSON.stringify({ name: workspace.name, report }));
			} else if (route === "api/attributions") {
				response.setHeader("Content-Type", "application/json");
				response.end(JSON.stringify(await readAttributions(workspace.roots.attributions)));
			} else if (
				route === "api/replay" ||
				route === "api/artifact" ||
				route === "api/journey" ||
				route === "api/replay-companions"
			) {
				const params = new URL(request.url ?? "/", "http://localhost").searchParams;
				const collection = await readAttributions(workspace.roots.attributions);
				const entry = collection.entries.find((item) => item.path === params.get("attribution"));
				if (!entry) {
					response.writeHead(404).end("Record not found");
					return;
				}
				if (route === "api/replay-companions") {
					response.setHeader("Content-Type", "application/json");
					response.end(JSON.stringify(await readReplayCompanions(workspace.roots.attributions, entry)));
					return;
				}
				if (route === "api/journey") {
					response.setHeader("Content-Type", "application/json");
					response.end(JSON.stringify(await findingJourney(workspace, entry.record)));
					return;
				}
				const replay = await replayArtifacts(workspace, entry.record);
				if (route === "api/replay") {
					response.setHeader("Content-Type", "application/json");
					response.end(JSON.stringify(replay));
					return;
				}
				// URL input selects an inventoried artifact; it never supplies a filesystem path.
				const artifact = replay.artifacts.find((item) => item.id === params.get("id"));
				if (!artifact) {
					response.writeHead(404).end("Artifact not found");
					return;
				}
				const file = await open(await confinedPath(workspace.roots[artifact.root], artifact.path));
				try {
					const info = await file.stat();
					if (!info.isFile() || info.size > 32 * 1024 * 1024) {
						response.writeHead(413).end("Preview supports files up to 32 MiB.");
						return;
					}
					response.setHeader("Content-Type", artifact.media);
					response.setHeader(
						"Content-Security-Policy",
						"default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'self'; sandbox",
					);
					response.end(await file.readFile());
				} finally {
					await file.close();
				}
			} else {
				const asset = staticFiles.get(route);
				if (!asset) {
					response.writeHead(404).end("Not found");
					return;
				}
				response.setHeader("Content-Type", asset[1]);
				// These are this extension's own resources, relative to its module, not Pi host assets.
				response.end(await readFile(new URL(`./web/${asset[0]}`, import.meta.url)));
			}
		} catch {
			response.writeHead(500, { "Content-Type": "application/json" }).end(
				JSON.stringify({
					error: "Cannot load workspace artifacts. Check configured paths and file permissions.",
				}),
			);
		}
	});
	await listen(server);
	const address = server.address();
	if (!address || typeof address === "string") throw new Error("Cannot determine viewer port.");
	const names = [
		"localhost",
		"127.0.0.1",
		"0.0.0.0",
		hostname(),
		...Object.values(networkInterfaces()).flatMap((entries) =>
			(entries ?? []).filter((entry) => entry.family === "IPv4").map((entry) => entry.address),
		),
	];
	for (const name of names) hosts.add(`${name.toLowerCase()}:${address.port}`);
	return {
		url: `http://0.0.0.0:${address.port}${prefix}`,
		accessUrls: [...hosts]
			.filter((host) => !host.startsWith("0.0.0.0:") && !host.startsWith("localhost:"))
			.map((host) => `http://${host}${prefix}`),
		close: () =>
			new Promise<void>((resolve, reject) => {
				server.close((error) => (error ? reject(error) : resolve()));
				server.closeAllConnections();
			}),
	};
}

function listen(server: Server): Promise<void> {
	return new Promise((resolve, reject) => {
		server.once("error", reject);
		server.listen(0, "0.0.0.0", () => {
			server.removeListener("error", reject);
			resolve();
		});
	});
}
