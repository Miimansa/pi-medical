// Reveals the Miimansa wordmark once, then settles into the normal claims header.
import type { Theme } from "@earendil-works/pi-coding-agent";
import { type Component, type TUI, truncateToWidth } from "@earendil-works/pi-tui";
import { MIIMANSA_WORDMARKS } from "./wordmark.ts";

const WORDMARK = "Miimansa-Pi";
const HINTS = "Claims investigation  /  /claims-setup  /claims-view";
const DURATION_MS = 1800;
const DRAW_MS = 1100;
const FRAME_MS = 40;

/** Plays a nonblocking brand reveal and releases its timer on completion or disposal. */
export function createStartupHeader(tui: TUI, theme: Theme): Component & { dispose(): void } {
	// Environment is the terminal preference boundary; terminals have no motion media query.
	const animate = process.stdout.isTTY && process.env.TERM !== "dumb" && process.env.PI_MOTION !== "0";
	const started = performance.now();
	let finished = !animate;
	const timer = animate
		? setInterval(() => {
				if (performance.now() - started >= DURATION_MS) {
					finished = true;
					clearInterval(timer);
				}
				tui.requestRender();
			}, FRAME_MS)
		: undefined;
	timer?.unref();

	return {
		render(width) {
			if (finished) {
				return [
					truncateToWidth(theme.fg("accent", theme.bold(WORDMARK)), width),
					truncateToWidth(theme.fg("muted", HINTS), width),
				];
			}
			const progress = Math.min(1, (performance.now() - started) / DRAW_MS);
			const logo = MIIMANSA_WORDMARKS.find((variant) => variant.columns <= width - 4);
			const rows = logo?.rows ?? [WORDMARK];
			const columns = logo?.columns ?? WORDMARK.length;
			const inset = " ".repeat(Math.max(0, Math.floor((width - columns) / 2)));
			const revealed = Math.floor((1 - (1 - progress) ** 2) * columns);
			return [
				"",
				...rows.map((line) =>
					truncateToWidth(
						inset + theme.fg("accent", line.slice(0, revealed)) + " ".repeat(columns - revealed),
						width,
					),
				),
				"",
				truncateToWidth(`${inset}${theme.fg("muted", "Claims investigation")}`, width),
				"",
			];
		},
		invalidate() {},
		dispose() {
			clearInterval(timer);
		},
	};
}
