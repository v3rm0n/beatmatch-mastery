import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	clearStats,
	EMPTY_STATS,
	loadStats,
	recordRoundStat,
	saveStats,
} from "@/lib/stats";

describe("practice stats and streak persistence", () => {
	beforeEach(() => {
		const store = new Map<string, string>();
		vi.stubGlobal("localStorage", {
			getItem: (key: string) => store.get(key) ?? null,
			setItem: (key: string, value: string) => {
				store.set(key, value);
			},
			removeItem: (key: string) => {
				store.delete(key);
			},
		});
	});

	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it("tracks streaks, rolling averages, and personal bests", () => {
		let stats = recordRoundStat(EMPTY_STATS, {
			alignmentMs: 12,
			tempoDiff: 0.1,
			elapsedSec: 18,
			score: 94,
			label: "Locked In",
		});
		expect(stats.totalRounds).toBe(1);
		expect(stats.currentStreak).toBe(1);
		expect(stats.bestStreak).toBe(1);
		expect(stats.bestAlignmentMs).toBe(12);
		expect(stats.fastestLockSec).toBe(18);

		stats = recordRoundStat(stats, {
			alignmentMs: 90,
			tempoDiff: 1.5,
			elapsedSec: 30,
			score: 31,
			label: "Off Grid",
		});
		expect(stats.totalRounds).toBe(2);
		expect(stats.currentStreak).toBe(0);
		expect(stats.bestStreak).toBe(1);
		expect(stats.avgAlignmentMs).toBe(51);
		expect(stats.bestAlignmentMs).toBe(12);
		expect(stats.fastestLockSec).toBe(18);

		saveStats(stats);
		expect(loadStats()).toEqual(stats);
		expect(clearStats()).toEqual(EMPTY_STATS);
		expect(loadStats()).toEqual(EMPTY_STATS);
	});
});
