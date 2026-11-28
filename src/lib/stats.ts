export interface PracticeStats {
	totalRounds: number;
	currentStreak: number;
	bestStreak: number;
	avgAlignmentMs: number;
	avgTempoDiff: number;
	avgTimeSec: number;
	bestAlignmentMs: number | null;
	fastestLockSec: number | null;
}

export interface RoundSummary {
	alignmentMs: number;
	tempoDiff: number;
	elapsedSec: number;
	score: number;
	label: string;
}

export interface DifficultyPreset {
	id: "beginner" | "club" | "pro";
	label: string;
	description: string;
	maxBpmVariation: number;
	earTraining: boolean;
	splitCue: boolean;
	independentPatterns: boolean;
	timeLimitSec: number | null;
}

export const DIFFICULTY_PRESETS: DifficultyPreset[] = [
	{
		id: "beginner",
		label: "Beginner",
		description: "±6 BPM · Split Cue · Visuals",
		maxBpmVariation: 6,
		earTraining: false,
		splitCue: true,
		independentPatterns: false,
		timeLimitSec: null,
	},
	{
		id: "club",
		label: "Club",
		description: "±10 BPM · Ear Training · 60s",
		maxBpmVariation: 10,
		earTraining: true,
		splitCue: false,
		independentPatterns: false,
		timeLimitSec: 60,
	},
	{
		id: "pro",
		label: "Pro",
		description: "±16 BPM · Diff Grooves · 30s",
		maxBpmVariation: 16,
		earTraining: true,
		splitCue: false,
		independentPatterns: true,
		timeLimitSec: 30,
	},
];

const STORAGE_KEY = "beatmatch-mastery:stats:v1";

export const EMPTY_STATS: PracticeStats = {
	totalRounds: 0,
	currentStreak: 0,
	bestStreak: 0,
	avgAlignmentMs: 0,
	avgTempoDiff: 0,
	avgTimeSec: 0,
	bestAlignmentMs: null,
	fastestLockSec: null,
};

export const recordRoundStat = (
	prev: PracticeStats,
	round: RoundSummary,
): PracticeStats => {
	const totalRounds = prev.totalRounds + 1;
	const isStreakHit =
		round.label === "Locked In" || round.label === "Tight Match";
	const currentStreak = isStreakHit ? prev.currentStreak + 1 : 0;
	const bestStreak = Math.max(prev.bestStreak, currentStreak);

	const avgAlignmentMs =
		(prev.avgAlignmentMs * prev.totalRounds + round.alignmentMs) / totalRounds;
	const avgTempoDiff =
		(prev.avgTempoDiff * prev.totalRounds + round.tempoDiff) / totalRounds;
	const avgTimeSec =
		(prev.avgTimeSec * prev.totalRounds + round.elapsedSec) / totalRounds;

	const bestAlignmentMs =
		prev.bestAlignmentMs === null
			? round.alignmentMs
			: Math.min(prev.bestAlignmentMs, round.alignmentMs);

	const fastestLockSec = isStreakHit
		? prev.fastestLockSec === null
			? round.elapsedSec
			: Math.min(prev.fastestLockSec, round.elapsedSec)
		: prev.fastestLockSec;

	return {
		totalRounds,
		currentStreak,
		bestStreak,
		avgAlignmentMs,
		avgTempoDiff,
		avgTimeSec,
		bestAlignmentMs,
		fastestLockSec,
	};
};

export const loadStats = (): PracticeStats => {
	try {
		const raw = window.localStorage.getItem(STORAGE_KEY);
		if (!raw) return EMPTY_STATS;
		const parsed = JSON.parse(raw) as Partial<PracticeStats>;
		if (typeof parsed.totalRounds !== "number") return EMPTY_STATS;
		return { ...EMPTY_STATS, ...parsed };
	} catch {
		return EMPTY_STATS;
	}
};

export const saveStats = (stats: PracticeStats): void => {
	try {
		window.localStorage.setItem(STORAGE_KEY, JSON.stringify(stats));
	} catch {
		// Ignore storage quota or private browsing errors
	}
};

export const clearStats = (): PracticeStats => {
	try {
		window.localStorage.removeItem(STORAGE_KEY);
	} catch {
		// Ignore storage errors
	}
	return EMPTY_STATS;
};
