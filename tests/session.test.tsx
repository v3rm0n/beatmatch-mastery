import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { BeatmatchApp } from "@/components/BeatmatchApp";
import type { MidiControllerCallbacks } from "@/hooks/use-midi-controller";
import { generateRandomTempo } from "@/lib/tempo";

const engines = vi.hoisted(() =>
	[0, 1].map(() => ({
		prepare: vi.fn(async () => true),
		error: null,
		start: vi.fn(),
		stop: vi.fn(),
		setTempo: vi.fn(),
		setPattern: vi.fn(),
		setVolume: vi.fn(),
		setPan: vi.fn(),
		setLowKill: vi.fn(),
		isPlaying: false,
		currentBeat: 0,
		getBeatPhase: vi.fn<() => number | undefined>(),
		nudge: vi.fn(),
	})),
);
let callbacks: MidiControllerCallbacks;
vi.mock("@/components/MidiController", () => ({
	MidiController: (props: MidiControllerCallbacks) => {
		callbacks = props;
		return null;
	},
}));
vi.mock("@/components/audio/AudioEngine", async (importOriginal) => {
	const original =
		await importOriginal<typeof import("@/components/audio/AudioEngine")>();
	let index = 0;
	return { ...original, useAudioEngine: () => engines[index++ % 2] };
});
beforeEach(() => {
	for (const engine of engines) {
		engine.isPlaying = false;
		engine.start.mockClear();
		engine.getBeatPhase.mockReset();
	}
	vi.stubGlobal(
		"ResizeObserver",
		class {
			observe() {}
			unobserve() {}
			disconnect() {}
		},
	);
});
afterEach(() => {
	cleanup();
	vi.unstubAllGlobals();
});

it.each([60, 61, 79, 120, 181, 199, 200])(
	"keeps generated tempo near base %s and within the supported range",
	(base) => {
		for (const random of [0, 0.5, 0.999999]) {
			vi.spyOn(Math, "random").mockReturnValue(random);
			const tempo = generateRandomTempo(base, 6);
			expect(tempo).toBeGreaterThanOrEqual(Math.max(60, base - 6));
			expect(tempo).toBeLessThanOrEqual(Math.min(200, base + 6));
		}
	},
);

it("blocks MIDI transport outside a session and freezes scored results", () => {
	vi.spyOn(Math, "random").mockReturnValue(0.5);
	const view = render(<BeatmatchApp />);
	callbacks.onPlay("A");
	expect(engines[0].start).not.toHaveBeenCalled();
	fireEvent.click(screen.getByRole("button", { name: /Start Session/ }));
	callbacks.onPlay("A");
	expect(engines[0].start).toHaveBeenCalledOnce();
	const finish = screen.getByRole<HTMLButtonElement>("button", {
		name: /Finish & Score/,
	});
	expect(finish.disabled).toBe(true);
	engines[0].isPlaying = true;
	engines[1].isPlaying = true;
	engines[0].getBeatPhase.mockReturnValue(0);
	engines[1].getBeatPhase.mockReturnValue(0.5);
	view.rerender(<BeatmatchApp />);
	fireEvent.click(screen.getByRole("button", { name: "Nudge Deck B earlier" }));
	expect(engines[1].nudge).toHaveBeenLastCalledWith(-0.02);
	// The transport mock does not update playback state when stopped.
	engines[0].isPlaying = false;
	engines[1].isPlaying = false;
	fireEvent.click(finish);
	expect(screen.getByText("250 ms")).toBeTruthy();
	expect(screen.getByText("Tempo difference: 0.50 BPM")).toBeTruthy();
	const before = screen.getByText(/Tempo difference:/).textContent;
	act(() => callbacks.onRateChange("B", 1));
	expect(screen.getByText(/Tempo difference:/).textContent).toBe(before);
	expect(
		screen
			.getAllByRole("button", { name: "Play" })
			.every((button) => (button as HTMLButtonElement).disabled),
	).toBe(true);
	fireEvent.click(screen.getByRole("button", { name: /New Session/ }));
	expect(
		screen
			.getByRole("spinbutton", { name: "Base Tempo" })
			.getAttribute("value"),
	).toBe("120");
});

it("preserves custom base tempo across rounds and routes Split Cue stereo pan", () => {
	const view = render(<BeatmatchApp />);
	fireEvent.click(screen.getByRole("button", { name: /174/ }));
	fireEvent.click(
		screen.getByRole("checkbox", {
			name: /Split Cue headphones/,
		}),
	);
	expect(engines[0].setPan).toHaveBeenLastCalledWith(-0.85);
	expect(engines[1].setPan).toHaveBeenLastCalledWith(0.85);

	fireEvent.click(screen.getByRole("button", { name: /Start Session/ }));
	engines[0].isPlaying = true;
	engines[1].isPlaying = true;
	engines[0].getBeatPhase.mockReturnValue(0.2);
	engines[1].getBeatPhase.mockReturnValue(0.2);
	view.rerender(<BeatmatchApp />);
	fireEvent.click(screen.getByRole("button", { name: /Finish & Score/ }));
	fireEvent.click(screen.getByRole("button", { name: /New Session/ }));
	expect(
		screen
			.getByRole("spinbutton", { name: "Base Tempo" })
			.getAttribute("value"),
	).toBe("174");
});

it("supports Low-Kill toggle, keyboard shortcuts, and Endless Set transitions", () => {
	const view = render(<BeatmatchApp />);
	fireEvent.click(screen.getByRole("button", { name: /Endless Set/ }));
	fireEvent.click(screen.getByRole("button", { name: /Start Session/ }));

	// Keyboard shortcut 'b' toggles Deck B Low Kill
	fireEvent.keyDown(window, { key: "b" });
	expect(engines[1].setLowKill).toHaveBeenLastCalledWith(true);

	// Score & Next keeps Deck A running and queues next track on Deck B
	engines[0].isPlaying = true;
	engines[1].isPlaying = true;
	engines[0].getBeatPhase.mockReturnValue(0.1);
	engines[1].getBeatPhase.mockReturnValue(0.1);
	view.rerender(<BeatmatchApp />);
	engines[0].stop.mockClear();
	engines[1].stop.mockClear();

	fireEvent.click(screen.getByRole("button", { name: /Score & Next/ }));
	expect(engines[0].stop).not.toHaveBeenCalled();
	expect(engines[1].stop).toHaveBeenCalledOnce();
	expect(screen.getByText(/Track #2/)).toBeTruthy();
});

it("unlocks both audio engines when the user starts a session", () => {
	for (const engine of engines) engine.prepare.mockClear();
	render(<BeatmatchApp />);
	fireEvent.click(screen.getByRole("button", { name: /Start Session/ }));
	for (const engine of engines) expect(engine.prepare).toHaveBeenCalledOnce();
});

it("bounds extreme MIDI jog nudges and ignores invalid values", () => {
	render(<BeatmatchApp />);
	fireEvent.click(screen.getByRole("button", { name: /Start Session/ }));
	act(() => callbacks.onJogWheel("A", -10000));
	expect(callbacks.getControlValue("[Channel1]", "jog")).toBe(-6);
	expect(engines[0].nudge).toHaveBeenLastCalledWith(0.03);
	act(() => callbacks.onJogWheel("A", Number.NaN));
	expect(Number.isFinite(callbacks.getControlValue("[Channel1]", "jog"))).toBe(
		true,
	);
});

it.each([true, false])(
	"applies the timing visibility preference (%s)",
	(earTraining) => {
		const { container } = render(<BeatmatchApp />);
		const toggle = screen.getByRole<HTMLInputElement>("checkbox", {
			name: "Hide timing indicators during practice",
		});
		expect(toggle.checked).toBe(true);
		if (!earTraining) fireEvent.click(toggle);
		engines[0].isPlaying = true;
		engines[1].isPlaying = true;
		fireEvent.click(screen.getByRole("button", { name: /Start Session/ }));
		expect(container.querySelectorAll(".ring-primary-glow")).toHaveLength(
			earTraining ? 0 : 2,
		);
	},
);
