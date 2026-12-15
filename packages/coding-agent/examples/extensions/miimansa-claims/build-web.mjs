// Bundles the offline React workbench and shadcn primitives into a served browser asset.
import { build } from "esbuild";
import { fileURLToPath } from "node:url";

await build({
	entryPoints: [fileURLToPath(new URL("./web/workbench.jsx", import.meta.url))],
	outfile: fileURLToPath(new URL("./web/workbench.js", import.meta.url)),
	bundle: true,
	format: "esm",
	platform: "browser",
	target: "es2022",
	minify: true,
	legalComments: "inline",
	define: { "process.env.NODE_ENV": '"production"' },
});

await build({
	entryPoints: [fileURLToPath(new URL("./portfolio.ts", import.meta.url))],
	outfile: fileURLToPath(new URL("./web/portfolio.js", import.meta.url)),
	bundle: true,
	format: "esm",
	platform: "browser",
	target: "es2022",
});
