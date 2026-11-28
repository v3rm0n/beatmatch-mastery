export interface PhaseAlignmentResult {
	alignmentMs: number;
	signedAlignmentMs: number;
	direction: "on" | "early" | "late";
}

export interface MatchScoreResult {
	score: number;
	label: string;
	tone: string;
}

/**
 * Computes beat phase alignment between Deck A (reference) and Deck B (incoming).
 * Positive signedAlignmentMs means Deck B's beat is ahead (early) relative to Deck A.
 * Negative signedAlignmentMs means Deck B's beat is behind (late) relative to Deck A.
 */
export const computePhaseAlignment = (
	phaseA: number,
	phaseB: number,
	referenceBpm: number,
): PhaseAlignmentResult => {
	// Wrap difference into [-0.5, 0.5]
	let delta = (phaseB - phaseA) % 1;
	if (delta > 0.5) delta -= 1;
	if (delta < -0.5) delta += 1;

	const msPerBeat = 60_000 / referenceBpm;
	const signedAlignmentMs = delta * msPerBeat;
	const alignmentMs = Math.abs(signedAlignmentMs);

	const direction: "on" | "early" | "late" =
		Math.round(alignmentMs) <= 5
			? "on"
			: signedAlignmentMs > 0
				? "early"
				: "late";

	return { alignmentMs, signedAlignmentMs, direction };
};

/**
 * Computes a combined 0–100 beatmatch score weighting both tempo lock (60%)
 * and phase alignment (40%), preventing phase-crossing at the wrong BPM from
 * earning a top rating.
 */
export const computeMatchScore = (
	alignmentMs: number,
	tempoDifference: number,
): MatchScoreResult => {
	const tempoScore = Math.max(0, 1 - tempoDifference / 2.0);
	const phaseScore = Math.max(0, 1 - alignmentMs / 150);
	const score = Math.round((tempoScore * 0.6 + phaseScore * 0.4) * 100);

	if (alignmentMs <= 15 && tempoDifference <= 0.2) {
		return {
			score,
			label: "Locked In",
			tone: "text-emerald-400 border-emerald-500/40 bg-emerald-500/10",
		};
	}
	if (alignmentMs <= 35 && tempoDifference <= 0.5) {
		return {
			score,
			label: "Tight Match",
			tone: "text-primary border-primary/40 bg-primary/10",
		};
	}
	if (alignmentMs <= 75 && tempoDifference <= 1.2) {
		return {
			score,
			label: "Close",
			tone: "text-accent border-accent/40 bg-accent/10",
		};
	}
	return {
		score,
		label: "Off Grid",
		tone: "text-muted-foreground border-white/15 bg-white/[0.04]",
	};
};

export const formatDirectionalFeedback = (
	signedTempoDiff: number,
	signedAlignmentMs: number,
): string => {
	const absTempo = Math.abs(signedTempoDiff);
	const absMs = Math.round(Math.abs(signedAlignmentMs));

	const tempoPart =
		absTempo < 0.05
			? "Spot-on tempo"
			: `Deck B was ${absTempo.toFixed(2)} BPM too ${signedTempoDiff > 0 ? "fast" : "slow"}`;

	const phasePart =
		absMs <= 5
			? "locked in phase"
			: `${absMs} ms ${signedAlignmentMs > 0 ? "early" : "late"}`;

	return `${tempoPart}, ${phasePart}.`;
};
