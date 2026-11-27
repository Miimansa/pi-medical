// Completes a whole filesystem path in claims setup using the standard Pi editor.
import { readdir, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import { type AutocompleteProvider, Editor, Text } from "@earendil-works/pi-tui";

/** Provides literal path completion, preserving spaces without shell quoting. */
export function createPathAutocomplete(cwd: string): AutocompleteProvider {
	return {
		shouldTriggerFileCompletion: () => true,
		async getSuggestions(lines, cursorLine, cursorCol, options) {
			const prefix = lines[cursorLine].slice(0, cursorCol);
			const slash = prefix.lastIndexOf("/");
			const parent = prefix.slice(0, slash + 1);
			const fragment = prefix.slice(slash + 1);
			const directory = resolve(cwd, expandHome(parent || "."));
			try {
				const entries = await readdir(directory, { withFileTypes: true });
				const matches = await Promise.all(
					entries
						.filter((entry) => entry.name.startsWith(fragment))
						.map(async (entry) => {
							// Symlink targets are filesystem input; follow them only to determine folder completion.
							const isDirectory =
								entry.isDirectory() ||
								(entry.isSymbolicLink() &&
									(await stat(join(directory, entry.name)).then(
										(value) => value.isDirectory(),
										() => false,
									)));
							const value = `${entry.name}${isDirectory ? "/" : ""}`;
							return {
								value,
								label: `${entry.name}${isDirectory ? "/" : ""}`,
								description: isDirectory ? "Folder" : "File",
							};
						}),
				);
				if (options.signal.aborted || !matches.length) return null;
				// A basename prefix keeps the editor out of slash-command completion/submission mode.
				return { prefix: fragment, items: matches.sort((a, b) => a.value.localeCompare(b.value)) };
			} catch {
				return null;
			}
		},
		applyCompletion(lines, cursorLine, cursorCol, item, prefix) {
			const line = lines[cursorLine];
			const start = cursorCol - prefix.length;
			const next = [...lines];
			next[cursorLine] = line.slice(0, start) + item.value + line.slice(cursorCol);
			return { lines: next, cursorLine, cursorCol: start + item.value.length };
		},
	};
}

/** Prompts for one editable path with configurable completion, submit and cancel keys. */
export async function inputPath(title: string, previous: string, ctx: ExtensionContext): Promise<string | undefined> {
	if (ctx.mode !== "tui") return ctx.ui.input(title, previous);
	return ctx.ui.custom<string | undefined>((tui, theme, keys, done) => {
		const provider = createPathAutocomplete(ctx.cwd);
		const editor = new Editor(tui, {
			borderColor: (text) => theme.fg("borderAccent", text),
			selectList: {
				selectedPrefix: (text) => theme.fg("accent", text),
				selectedText: (text) => theme.fg("accent", text),
				description: (text) => theme.fg("muted", text),
				scrollInfo: (text) => theme.fg("dim", text),
				noMatch: (text) => theme.fg("warning", text),
			},
		});
		editor.setAutocompleteProvider(provider);
		editor.setText(previous);
		editor.onSubmit = (value) => done(expandHome(value.trim()));
		const heading = new Text(theme.fg("accent", title));
		const hints = new Text(
			theme.fg(
				"muted",
				`${keys.getKeys("tui.input.tab").join("/")} complete path · ${keys.getKeys("tui.input.submit").join("/")} submit · ${keys.getKeys("tui.select.cancel").join("/")} cancel`,
			),
		);
		return {
			get focused() {
				return editor.focused;
			},
			set focused(value: boolean) {
				editor.focused = value;
			},
			capturesViewportInput: true,
			render: (width) => [...heading.render(width), ...editor.render(width), ...hints.render(width)],
			invalidate() {
				heading.invalidate();
				editor.invalidate();
				hints.invalidate();
			},
			handleInput(data) {
				if (keys.matches(data, "tui.select.cancel") && !editor.isShowingAutocomplete()) done(undefined);
				else editor.handleInput(data);
				tui.requestRender();
			},
			dispose() {
				editor.setAutocompleteProvider(provider);
			},
		};
	});
}

function expandHome(path: string): string {
	return path === "~" ? homedir() : path.startsWith("~/") ? join(homedir(), path.slice(2)) : path;
}
