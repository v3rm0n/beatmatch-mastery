import { describe, expect, it, vi } from "vitest";
import {
	computeMatchScore,
	computePhaseAlignment,
	formatDirectionalFeedback,
} from "@/lib/scoring";
import { generateRandomTempo } from "@/lib/tempo";

describe("scoring and phase diagnostics", () => {
	it("computes signed early/late phase alignment across the beat wrap boundary", () => {
		// At 120 BPM, 1 beat = 500 ms
		const early = computePhaseAlignment(0.95, 0.05, 120);
		expect(early.alignmentMs).toBeCloseTo(50);
		expect(early.signedAlignmentMs).toBeCloseTo(50);
		expect(early.direction).toBe("early");

		const late = computePhaseAlignment(0.05, 0.95, 120);
		expect(late.alignmentMs).toBeCloseTo(50);
		expect(late.signedAlignmentMs).toBeCloseTo(-50);
		expect(late.direction).toBe("late");

		const onGrid = computePhaseAlignment(0.5, 0.505, 120);
		expect(onGrid.direction).toBe("on");
	});

	it("penalizes phase-crossing at the wrong tempo and rewards locked matches", () => {
		const locked = computeMatchScore(8, 0.1);
		expect(locked.label).toBe("Locked In");
		expect(locked.score).toBeGreaterThanOrEqual(90);

		const phaseCrossing = computeMatchScore(5, 2.0);
		expect(phaseCrossing.label).toBe("Off Grid");
		expect(phaseCrossing.score).toBeLessThan(50);
	});

	it("formats clear directional feedback for tempo and phase", () => {
		expect(formatDirectionalFeedback(0.4, 32)).toBe(
			"Deck B was 0.40 BPM too fast, 32 ms early.",
		);
		expect(formatDirectionalFeedback(-0.25, -18)).toBe(
			"Deck B was 0.25 BPM too slow, 18 ms late.",
		);
		expect(formatDirectionalFeedback(0, 2)).toBe(
			"Spot-on tempo, locked in phase.",
		);
	});

	it("excludes the trivial deadzone around baseTempo in generateRandomTempo", () => {
		for (const random of [0, 0.25, 0.49, 0.5, 0.75, 0.999999]) {
			vi.spyOn(Math, "random").mockReturnValue(random);
			const tempo = generateRandomTempo(120, 6);
			expect(Math.abs(tempo - 120)).toBeGreaterThanOrEqual(0.5);
		}
		vi.restoreAllMocks();
	});
});
