import {
	CheckCircle2,
	Clock,
	Ear,
	Flame,
	Headphones,
	Keyboard,
	Lock,
	Play,
	Repeat,
	RotateCcw,
	Shuffle,
	Sliders,
	Square,
	Trophy,
} from "lucide-react";
import type React from "react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
	BEAT_PATTERNS,
	type BeatPattern,
	getComplementaryPattern,
	useAudioEngine,
} from "@/components/audio/AudioEngine";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { useToast } from "@/hooks/use-toast";
import {
	computeMatchScore,
	computePhaseAlignment,
	formatDirectionalFeedback,
} from "@/lib/scoring";
import {
	clearStats,
	DIFFICULTY_PRESETS,
	type DifficultyPreset,
	loadStats,
	type PracticeStats,
	type RoundSummary,
	recordRoundStat,
	saveStats,
} from "@/lib/stats";
import { generateRandomTempo } from "@/lib/tempo";
import { cn } from "@/lib/utils";
import { DECK_IDS, type DeckId } from "@/types/deck";
import { Deck } from "./Deck";
import { Footer } from "./Footer";
import { MidiController } from "./MidiController";
import { Input } from "./ui/input";

interface DeckState {
	tempo: number;
	tempoOffset: number;
	jogWheelOffset: number;
	volume: number;
	lowKill: boolean;
}

interface GameState {
	phase: "setup" | "playing" | "finished";
	sessionMode: "single" | "endless";
	selectedPattern: BeatPattern;
	deckBPattern: BeatPattern;
	independentPatterns: boolean;
	decks: Record<DeckId, DeckState>;
	crossfaderPosition: number;
	splitCue: boolean;
	autoLock: boolean;
	timeLimitSec: number | null;
	alignmentMs: number | null;
	signedAlignmentMs: number | null;
	elapsedSec: number;
	setRounds: RoundSummary[];
	earTraining: boolean;
	maxBpmVariation: number;
}

const INITIAL_STATE: GameState = {
	phase: "setup",
	sessionMode: "single",
	selectedPattern: BEAT_PATTERNS[0],
	deckBPattern: BEAT_PATTERNS[0],
	independentPatterns: false,
	decks: {
		A: {
			tempo: 120,
			tempoOffset: 0,
			jogWheelOffset: 0,
			volume: 1,
			lowKill: false,
		},
		B: {
			tempo: 120,
			tempoOffset: 0,
			jogWheelOffset: 0,
			volume: 1,
			lowKill: false,
		},
	},
	crossfaderPosition: 0.5,
	splitCue: false,
	autoLock: false,
	timeLimitSec: null,
	alignmentMs: null,
	signedAlignmentMs: null,
	elapsedSec: 0,
	setRounds: [],
	earTraining: true,
	maxBpmVariation: 6,
};

const TEMPO_PRESETS = [
	{ bpm: 120, label: "House" },
	{ bpm: 128, label: "Techno" },
	{ bpm: 140, label: "Breaks" },
	{ bpm: 174, label: "DnB" },
];

const VARIATION_OPTIONS = [6, 8, 10, 12, 16, 20];
const TIME_LIMIT_OPTIONS: { value: number | null; label: string }[] = [
	{ value: null, label: "Off" },
	{ value: 60, label: "60s" },
	{ value: 30, label: "30s" },
];

const formatDuration = (seconds: number) => {
	const clamped = Math.max(0, Math.floor(seconds));
	const mins = Math.floor(clamped / 60);
	const secs = clamped % 60;
	return `${mins}:${secs.toString().padStart(2, "0")}`;
};

export const BeatmatchApp: React.FC = () => {
	const { toast } = useToast();
	const jogWheelTimeouts = useRef<
		Record<DeckId, ReturnType<typeof setTimeout> | null>
	>({ A: null, B: null });
	const lockHoldMsRef = useRef(0);
	const roundStartRef = useRef<number>(Date.now());

	useEffect(() => {
		return () => {
			for (const deckId of DECK_IDS) {
				clearTimeout(jogWheelTimeouts.current[deckId]);
			}
		};
	}, []);

	const deckAEngine = useAudioEngine("A");
	const deckBEngine = useAudioEngine("B");
	const decks = useMemo(
		() => ({ A: deckAEngine, B: deckBEngine }),
		[deckAEngine, deckBEngine],
	);

	const [gameState, setGameState] = useState<GameState>(INITIAL_STATE);
	const [stats, setStats] = useState<PracticeStats>(() => loadStats());
	const [showShortcuts, setShowShortcuts] = useState(false);
	const [lockProgress, setLockProgress] = useState(0);
	const [liveElapsedSec, setLiveElapsedSec] = useState(0);

	const { A: deckA, B: deckB } = gameState.decks;
	const signedTempoDifference =
		deckB.tempo + deckB.tempoOffset - (deckA.tempo + deckA.tempoOffset);
	const tempoDifference = Math.abs(signedTempoDifference);

	const updateDeck = useCallback(
		(deckId: DeckId, changes: Partial<DeckState>) => {
			setGameState((prev) =>
				prev.phase === "finished"
					? prev
					: {
							...prev,
							decks: {
								...prev.decks,
								[deckId]: { ...prev.decks[deckId], ...changes },
							},
						},
			);
		},
		[],
	);

	useEffect(() => {
		decks.A.setTempo(deckA.tempo + deckA.tempoOffset);
		decks.B.setTempo(deckB.tempo + deckB.tempoOffset);
	}, [decks.A, decks.B, deckA, deckB]);

	useEffect(() => {
		decks.A.setPan?.(gameState.splitCue ? -0.85 : 0);
		decks.B.setPan?.(gameState.splitCue ? 0.85 : 0);
	}, [decks.A, decks.B, gameState.splitCue]);

	useEffect(() => {
		decks.A.setLowKill?.(deckA.lowKill);
		decks.B.setLowKill?.(deckB.lowKill);
	}, [decks.A, decks.B, deckA.lowKill, deckB.lowKill]);

	const persistRound = useCallback((round: RoundSummary) => {
		setStats((prev) => {
			const next = recordRoundStat(prev, round);
			saveStats(next);
			return next;
		});
	}, []);

	const applyPreset = (preset: DifficultyPreset) => {
		setGameState((prev) => ({
			...prev,
			maxBpmVariation: preset.maxBpmVariation,
			earTraining: preset.earTraining,
			splitCue: preset.splitCue,
			independentPatterns: preset.independentPatterns,
			timeLimitSec: preset.timeLimitSec,
		}));
	};

	const startSession = useCallback(() => {
		if (!gameState.selectedPattern) {
			toast({
				title: "Select a beat pattern",
				description: "Please choose a beat pattern before starting.",
				variant: "destructive",
			});
			return;
		}

		if (
			!Number.isFinite(deckA.tempo) ||
			deckA.tempo < 60 ||
			deckA.tempo > 200
		) {
			toast({
				title: "Invalid tempo",
				description: "Base tempo must be between 60 and 200 BPM.",
				variant: "destructive",
			});
			return;
		}

		const randomTempo = generateRandomTempo(
			deckA.tempo,
			gameState.maxBpmVariation,
		);
		const deckBPattern = gameState.independentPatterns
			? getComplementaryPattern(gameState.selectedPattern)
			: gameState.selectedPattern;

		roundStartRef.current = Date.now();
		lockHoldMsRef.current = 0;
		setLockProgress(0);
		setLiveElapsedSec(0);

		setGameState((prev) => ({
			...prev,
			phase: "playing",
			deckBPattern,
			decks: {
				...prev.decks,
				A: { ...prev.decks.A, jogWheelOffset: 0, lowKill: false },
				B: {
					...prev.decks.B,
					tempo: randomTempo,
					jogWheelOffset: 0,
					lowKill: false,
				},
			},
			alignmentMs: null,
			signedAlignmentMs: null,
			elapsedSec: 0,
			setRounds: [],
		}));

		for (const deckId of DECK_IDS) {
			// Unlock both contexts inside the Start button's browser activation.
			void decks[deckId].prepare();
			decks[deckId].setTempo(
				(deckId === "A" ? deckA.tempo : randomTempo) +
					gameState.decks[deckId].tempoOffset,
			);
			decks[deckId].setPattern(
				deckId === "A"
					? gameState.selectedPattern.pattern
					: deckBPattern.pattern,
			);
		}

		toast({
			title:
				gameState.sessionMode === "endless"
					? "Endless Set live"
					: "Session live",
			description:
				"Match Deck B's tempo and phase to Deck A by ear. Deck B's BPM is hidden.",
		});
	}, [
		deckA.tempo,
		decks,
		gameState.decks,
		gameState.independentPatterns,
		gameState.maxBpmVariation,
		gameState.selectedPattern,
		gameState.sessionMode,
		toast,
	]);

	const scoreCurrentMatch = useCallback(() => {
		const phaseA = decks.A.getBeatPhase();
		const phaseB = decks.B.getBeatPhase();
		if (phaseA === undefined || phaseB === undefined) {
			toast({
				title: "Play both decks before scoring",
				description: "Keep both decks playing and try again.",
			});
			return;
		}
		const { alignmentMs, signedAlignmentMs } = computePhaseAlignment(
			phaseA,
			phaseB,
			deckA.tempo + deckA.tempoOffset,
		);
		const elapsedSec = Math.max(
			1,
			Math.round((Date.now() - roundStartRef.current) / 1000),
		);
		const match = computeMatchScore(alignmentMs, tempoDifference);
		const roundSummary: RoundSummary = {
			alignmentMs,
			tempoDiff: tempoDifference,
			elapsedSec,
			score: match.score,
			label: match.label,
		};

		persistRound(roundSummary);

		if (gameState.sessionMode === "endless") {
			// Keep Deck A running, stop only Deck B and load the next hidden tempo
			const nextTempo = generateRandomTempo(
				deckA.tempo + deckA.tempoOffset,
				gameState.maxBpmVariation,
			);
			const nextDeckBPattern = gameState.independentPatterns
				? getComplementaryPattern(gameState.deckBPattern)
				: gameState.selectedPattern;

			decks.B.stop();
			decks.B.setTempo(nextTempo);
			decks.B.setPattern(nextDeckBPattern.pattern);
			roundStartRef.current = Date.now();
			lockHoldMsRef.current = 0;
			setLockProgress(0);
			setLiveElapsedSec(0);

			setGameState((prev) => ({
				...prev,
				deckBPattern: nextDeckBPattern,
				setRounds: [...prev.setRounds, roundSummary],
				decks: {
					...prev.decks,
					B: {
						...prev.decks.B,
						tempo: nextTempo,
						tempoOffset: 0,
						jogWheelOffset: 0,
						lowKill: false,
					},
				},
			}));

			toast({
				title: `Track #${gameState.setRounds.length + 1}: ${match.score}% (${match.label})`,
				description: `${Math.round(alignmentMs)} ms · ${tempoDifference.toFixed(2)} BPM diff. Next track cued on Deck B.`,
			});
			return;
		}

		decks.A.stop();
		decks.B.stop();
		lockHoldMsRef.current = 0;
		setLockProgress(0);
		setGameState((prev) => ({
			...prev,
			phase: "finished",
			alignmentMs,
			signedAlignmentMs,
			elapsedSec,
		}));
	}, [
		deckA.tempo,
		deckA.tempoOffset,
		decks,
		gameState.deckBPattern,
		gameState.independentPatterns,
		gameState.maxBpmVariation,
		gameState.selectedPattern,
		gameState.sessionMode,
		gameState.setRounds.length,
		persistRound,
		tempoDifference,
		toast,
	]);

	const endEndlessSet = useCallback(() => {
		decks.A.stop();
		decks.B.stop();
		lockHoldMsRef.current = 0;
		setLockProgress(0);
		setGameState((prev) => {
			if (prev.setRounds.length === 0) {
				return {
					...INITIAL_STATE,
					sessionMode: prev.sessionMode,
					selectedPattern: prev.selectedPattern,
					deckBPattern: prev.selectedPattern,
					independentPatterns: prev.independentPatterns,
					earTraining: prev.earTraining,
					splitCue: prev.splitCue,
					autoLock: prev.autoLock,
					timeLimitSec: prev.timeLimitSec,
					maxBpmVariation: prev.maxBpmVariation,
					decks: {
						A: { ...INITIAL_STATE.decks.A, tempo: prev.decks.A.tempo },
						B: { ...INITIAL_STATE.decks.B, tempo: prev.decks.A.tempo },
					},
				};
			}
			const last = prev.setRounds[prev.setRounds.length - 1];
			return {
				...prev,
				phase: "finished",
				alignmentMs: last.alignmentMs,
				signedAlignmentMs: 0,
				elapsedSec: prev.setRounds.reduce((sum, r) => sum + r.elapsedSec, 0),
			};
		});
	}, [decks]);

	const resetSession = useCallback(() => {
		decks.A.stop();
		decks.B.stop();
		for (const deckId of DECK_IDS)
			clearTimeout(jogWheelTimeouts.current[deckId]);
		lockHoldMsRef.current = 0;
		setLockProgress(0);
		setLiveElapsedSec(0);
		setGameState((prev) => ({
			...INITIAL_STATE,
			sessionMode: prev.sessionMode,
			selectedPattern: prev.selectedPattern,
			deckBPattern: prev.selectedPattern,
			independentPatterns: prev.independentPatterns,
			earTraining: prev.earTraining,
			splitCue: prev.splitCue,
			autoLock: prev.autoLock,
			timeLimitSec: prev.timeLimitSec,
			maxBpmVariation: prev.maxBpmVariation,
			decks: {
				A: { ...INITIAL_STATE.decks.A, tempo: prev.decks.A.tempo },
				B: { ...INITIAL_STATE.decks.B, tempo: prev.decks.A.tempo },
			},
		}));
	}, [decks]);

	// Live stopwatch + optional Mix-Out countdown
	useEffect(() => {
		if (gameState.phase !== "playing") return;
		const id = setInterval(() => {
			const elapsed = Math.floor((Date.now() - roundStartRef.current) / 1000);
			setLiveElapsedSec(elapsed);
			if (
				gameState.timeLimitSec !== null &&
				elapsed >= gameState.timeLimitSec
			) {
				if (decks.A.isPlaying && decks.B.isPlaying) {
					scoreCurrentMatch();
				} else {
					toast({
						title: "Time's up!",
						description:
							"Mix-Out countdown ended before both decks were locked.",
						variant: "destructive",
					});
					resetSession();
				}
			}
		}, 250);
		return () => clearInterval(id);
	}, [
		decks.A.isPlaying,
		decks.B.isPlaying,
		gameState.phase,
		gameState.timeLimitSec,
		resetSession,
		scoreCurrentMatch,
		toast,
	]);

	// Hands-free Hold-to-Lock auto-scoring (2 bars = 8 beats)
	useEffect(() => {
		if (
			!gameState.autoLock ||
			gameState.phase !== "playing" ||
			!decks.A.isPlaying ||
			!decks.B.isPlaying
		) {
			lockHoldMsRef.current = 0;
			setLockProgress(0);
			return;
		}
		const effectiveBpmA = deckA.tempo + deckA.tempoOffset;
		const targetHoldMs = (8 * 60_000) / Math.max(60, effectiveBpmA);
		const id = setInterval(() => {
			const phaseA = decks.A.getBeatPhase();
			const phaseB = decks.B.getBeatPhase();
			if (phaseA === undefined || phaseB === undefined) {
				lockHoldMsRef.current = 0;
				setLockProgress(0);
				return;
			}
			const { alignmentMs } = computePhaseAlignment(
				phaseA,
				phaseB,
				effectiveBpmA,
			);
			if (tempoDifference <= 0.25 && alignmentMs <= 25) {
				lockHoldMsRef.current += 100;
				const pct = Math.min(100, (lockHoldMsRef.current / targetHoldMs) * 100);
				setLockProgress(pct);
				if (lockHoldMsRef.current >= targetHoldMs) {
					lockHoldMsRef.current = 0;
					setLockProgress(0);
					scoreCurrentMatch();
				}
			} else {
				lockHoldMsRef.current = 0;
				setLockProgress(0);
			}
		}, 100);
		return () => clearInterval(id);
	}, [
		deckA.tempo,
		deckA.tempoOffset,
		decks.A,
		decks.B,
		gameState.autoLock,
		gameState.phase,
		scoreCurrentMatch,
		tempoDifference,
	]);

	// Keyboard shortcuts for fluid practice
	useEffect(() => {
		const onKeyDown = (event: KeyboardEvent) => {
			if (event.metaKey || event.ctrlKey || event.altKey) return;
			const target = event.target as HTMLElement | null;
			if (
				target &&
				(target.tagName === "INPUT" ||
					target.tagName === "TEXTAREA" ||
					target.tagName === "SELECT" ||
					target.isContentEditable)
			) {
				return;
			}

			const key = event.key.toLowerCase();

			if (key === " " || key === "enter") {
				if (target?.tagName === "BUTTON") return;
				event.preventDefault();
				if (gameState.phase === "setup") {
					startSession();
				} else if (
					gameState.phase === "playing" &&
					decks.A.isPlaying &&
					decks.B.isPlaying
				) {
					scoreCurrentMatch();
				} else if (gameState.phase === "finished") {
					resetSession();
				}
				return;
			}

			if (gameState.phase !== "playing") return;

			if (key === "q") {
				if (decks.A.isPlaying) decks.A.stop();
				else void decks.A.start();
			} else if (key === "a") {
				void decks.A.start();
			} else if (key === "z" && decks.A.isPlaying) {
				decks.A.nudge(-0.02);
			} else if (key === "x" && decks.A.isPlaying) {
				decks.A.nudge(0.02);
			} else if (key === "p") {
				if (decks.B.isPlaying) decks.B.stop();
				else void decks.B.start();
			} else if (key === "l") {
				void decks.B.start();
			} else if (
				(key === "," || event.key === "ArrowLeft") &&
				decks.B.isPlaying
			) {
				event.preventDefault();
				decks.B.nudge(-0.02);
			} else if (
				(key === "." || event.key === "ArrowRight") &&
				decks.B.isPlaying
			) {
				event.preventDefault();
				decks.B.nudge(0.02);
			} else if (event.key === "ArrowUp" || event.key === "ArrowDown") {
				event.preventDefault();
				const step = event.shiftKey ? 0.5 : 0.1;
				const delta = event.key === "ArrowUp" ? step : -step;
				const next = Math.max(
					-gameState.maxBpmVariation,
					Math.min(
						gameState.maxBpmVariation,
						Math.round((deckB.tempoOffset + delta) * 10) / 10,
					),
				);
				updateDeck("B", { tempoOffset: next });
			} else if (key === "b") {
				updateDeck("B", { lowKill: !deckB.lowKill });
			}
		};

		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, [
		deckB.lowKill,
		deckB.tempoOffset,
		decks.A,
		decks.B,
		gameState.maxBpmVariation,
		gameState.phase,
		resetSession,
		scoreCurrentMatch,
		startSession,
		updateDeck,
	]);

	const applyCrossfader = (
		deckAVolume: number,
		deckBVolume: number,
		position: number,
	) => {
		// Both decks retain full volume at the center of the crossfader.
		decks.A.setVolume(deckAVolume * (position <= 0.5 ? 1 : 2 * (1 - position)));
		decks.B.setVolume(deckBVolume * (position >= 0.5 ? 1 : 2 * position));
	};

	const handleCrossfaderChange = (position: number) => {
		setGameState((prev) => ({ ...prev, crossfaderPosition: position }));
	};

	//biome-ignore lint/correctness/useExhaustiveDependencies: Includes everything that applyCrossfader depends on
	useEffect(() => {
		applyCrossfader(deckA.volume, deckB.volume, gameState.crossfaderPosition);
	}, [deckA.volume, deckB.volume, gameState.crossfaderPosition]);

	const scoreResult =
		gameState.alignmentMs !== null
			? computeMatchScore(gameState.alignmentMs, tempoDifference)
			: null;

	const phaseMarkerPercent =
		gameState.signedAlignmentMs !== null
			? Math.max(4, Math.min(96, 50 - (gameState.signedAlignmentMs / 120) * 46))
			: 50;

	const remainingSec =
		gameState.timeLimitSec !== null
			? Math.max(0, gameState.timeLimitSec - liveElapsedSec)
			: null;

	const endlessAverageScore =
		gameState.setRounds.length > 0
			? Math.round(
					gameState.setRounds.reduce((sum, r) => sum + r.score, 0) /
						gameState.setRounds.length,
				)
			: null;

	return (
		<div className="min-h-screen px-4 py-5 sm:px-6">
			<div className="mx-auto flex max-w-6xl flex-col gap-5">
				{/* Top Console Bar */}
				<header className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] pb-4">
					<div className="flex items-center gap-3">
						<div className="flex h-9 w-9 items-center justify-center rounded-lg border border-primary/35 bg-primary/10 font-mono text-sm font-bold text-primary shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]">
							BM
						</div>
						<div>
							<div className="flex flex-wrap items-center gap-2">
								<h1 className="text-base font-bold tracking-tight text-foreground sm:text-lg">
									Beatmatch Mastery
								</h1>
								<span
									className={cn(
										"rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider",
										gameState.phase === "playing"
											? "bg-success/15 text-emerald-300 ring-1 ring-success/35"
											: gameState.phase === "finished"
												? "bg-primary/15 text-primary ring-1 ring-primary/35"
												: "bg-white/[0.06] text-muted-foreground",
									)}
								>
									{gameState.phase === "setup"
										? "Ready"
										: gameState.phase === "playing"
											? gameState.sessionMode === "endless"
												? `Set · Track #${gameState.setRounds.length + 1}`
												: "Live"
											: "Scored"}
								</span>
								{gameState.phase === "playing" && (
									<span
										className={cn(
											"inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-mono text-[11px] tabular-nums",
											remainingSec !== null && remainingSec <= 10
												? "bg-destructive/20 text-red-200 ring-1 ring-destructive/50"
												: "bg-white/[0.05] text-foreground/80",
										)}
									>
										<Clock className="h-3 w-3" />
										{remainingSec !== null
											? formatDuration(remainingSec)
											: formatDuration(liveElapsedSec)}
									</span>
								)}
							</div>
							<p className="text-xs text-muted-foreground">
								{gameState.phase === "setup"
									? "Ear-training deck console for manual tempo & phase matching"
									: `${gameState.selectedPattern.name}${gameState.independentPatterns ? ` vs ${gameState.deckBPattern.name}` : ""} · ${deckA.tempo} ±${gameState.maxBpmVariation} BPM`}
							</p>
						</div>
					</div>

					<div className="flex items-center gap-2">
						<button
							type="button"
							aria-expanded={showShortcuts}
							onClick={() => setShowShortcuts((prev) => !prev)}
							title="Keyboard shortcuts"
							className="inline-flex h-10 items-center gap-1.5 rounded-md border border-white/10 bg-[#15181e] px-3 font-mono text-xs text-muted-foreground transition-colors hover:border-white/20 hover:text-foreground"
						>
							<Keyboard className="h-3.5 w-3.5" />
							<span className="hidden sm:inline">Keys</span>
						</button>

						{gameState.phase === "setup" && (
							<Button onClick={startSession} size="default" className="px-5">
								<Play className="h-4 w-4 fill-current" />
								<span>Start Session</span>
							</Button>
						)}

						{gameState.phase === "playing" &&
							gameState.sessionMode === "single" && (
								<Button
									onClick={scoreCurrentMatch}
									disabled={!decks.A.isPlaying || !decks.B.isPlaying}
									variant="default"
									size="default"
									className="px-5"
								>
									<Trophy className="h-4 w-4" />
									<span>Finish & Score</span>
								</Button>
							)}

						{gameState.phase === "playing" &&
							gameState.sessionMode === "endless" && (
								<>
									<Button
										onClick={scoreCurrentMatch}
										disabled={!decks.A.isPlaying || !decks.B.isPlaying}
										variant="default"
										size="default"
										className="px-4"
									>
										<Trophy className="h-4 w-4" />
										<span>Score & Next</span>
									</Button>
									<Button
										onClick={endEndlessSet}
										variant="outline"
										size="default"
									>
										<Square className="h-3.5 w-3.5" />
										<span>End Set</span>
									</Button>
								</>
							)}

						{gameState.phase === "finished" && (
							<Button
								onClick={resetSession}
								variant="default"
								size="default"
								className="px-5"
							>
								<RotateCcw className="h-4 w-4" />
								<span>New Session</span>
							</Button>
						)}
					</div>
				</header>

				{/* Collapsible Keyboard Shortcuts Legend */}
				{showShortcuts && (
					<div className="flex flex-wrap items-center gap-x-5 gap-y-2 rounded-xl border border-white/[0.08] bg-[#12141a] px-4 py-3 font-mono text-[11px] text-muted-foreground">
						<span>
							<strong className="text-primary">Deck A:</strong> Q Play · A Cue ·
							Z/X Nudge
						</span>
						<span>
							<strong className="text-accent">Deck B:</strong> P Play · L Cue ·
							←/→ Nudge · ↑/↓ Pitch (Shift ±0.5) · B Low Kill
						</span>
						<span>
							<strong className="text-foreground">Session:</strong> Space /
							Enter
						</span>
					</div>
				)}

				{(decks.A.error || decks.B.error) && (
					<Alert variant="destructive">
						<AlertDescription>
							{decks.A.error || decks.B.error}
						</AlertDescription>
					</Alert>
				)}

				{/* Setup Console */}
				{gameState.phase === "setup" && (
					<div className="space-y-4">
						{/* Persistent Stats Strip (when user has history) */}
						{stats.totalRounds > 0 && (
							<div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-card/80 px-4 py-2.5">
								<div className="flex flex-wrap items-center gap-x-5 gap-y-1 font-mono text-xs">
									<span className="inline-flex items-center gap-1.5 text-primary">
										<Flame className="h-3.5 w-3.5" />
										Streak: <strong>{stats.currentStreak}</strong>{" "}
										<span className="text-muted-foreground">
											(best {stats.bestStreak})
										</span>
									</span>
									<span className="text-muted-foreground">
										Rounds:{" "}
										<strong className="text-foreground">
											{stats.totalRounds}
										</strong>
									</span>
									<span className="text-muted-foreground">
										Avg:{" "}
										<strong className="text-foreground">
											{Math.round(stats.avgAlignmentMs)} ms
										</strong>
									</span>
									{stats.bestAlignmentMs !== null && (
										<span className="text-muted-foreground">
											Best:{" "}
											<strong className="text-emerald-400">
												{Math.round(stats.bestAlignmentMs)} ms
											</strong>
										</span>
									)}
								</div>
								<button
									type="button"
									onClick={() => setStats(clearStats())}
									className="font-mono text-[11px] text-muted-foreground transition-colors hover:text-foreground"
								>
									Reset stats
								</button>
							</div>
						)}

						<section
							aria-label="Session setup"
							className="hardware-panel rounded-xl border border-white/[0.08] p-5 sm:p-6"
						>
							{/* Difficulty Presets + Session Mode */}
							<div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.06] pb-4">
								<div className="flex flex-wrap items-center gap-2">
									<span className="hardware-label mr-1">Preset</span>
									{DIFFICULTY_PRESETS.map((preset) => (
										<button
											key={preset.id}
											type="button"
											onClick={() => applyPreset(preset)}
											title={preset.description}
											className="rounded-md border border-white/10 bg-[#101217] px-2.5 py-1 text-xs font-medium text-foreground/85 transition-colors hover:border-primary/50 hover:text-primary"
										>
											{preset.label}
										</button>
									))}
								</div>

								<div className="flex items-center gap-1 rounded-lg border border-white/[0.08] bg-[#0e1014] p-0.5">
									<button
										type="button"
										aria-pressed={gameState.sessionMode === "single"}
										onClick={() =>
											setGameState((prev) => ({
												...prev,
												sessionMode: "single",
											}))
										}
										className={cn(
											"rounded-md px-2.5 py-1 font-mono text-[11px] font-medium transition-colors",
											gameState.sessionMode === "single"
												? "bg-primary/20 text-primary"
												: "text-muted-foreground hover:text-foreground",
										)}
									>
										Single Round
									</button>
									<button
										type="button"
										aria-pressed={gameState.sessionMode === "endless"}
										onClick={() =>
											setGameState((prev) => ({
												...prev,
												sessionMode: "endless",
											}))
										}
										className={cn(
											"inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-mono text-[11px] font-medium transition-colors",
											gameState.sessionMode === "endless"
												? "bg-accent/20 text-accent"
												: "text-muted-foreground hover:text-foreground",
										)}
									>
										<Repeat className="h-3 w-3" />
										Endless Set
									</button>
								</div>
							</div>

							<div className="grid gap-6 lg:grid-cols-12">
								{/* Left: Visual Beat Pattern Selector */}
								<div className="space-y-3 lg:col-span-7">
									<div className="flex items-center justify-between">
										<span className="hardware-label">Beat Pattern</span>
										<span className="font-mono text-[11px] text-muted-foreground">
											16-step · 4/4
										</span>
									</div>

									<div className="grid gap-2.5 sm:grid-cols-2">
										{BEAT_PATTERNS.map((pattern) => {
											const isSelected =
												gameState.selectedPattern.id === pattern.id;
											return (
												<button
													key={pattern.id}
													type="button"
													aria-pressed={isSelected}
													onClick={() =>
														setGameState((prev) => ({
															...prev,
															selectedPattern: pattern,
														}))
													}
													className={cn(
														"flex flex-col justify-between gap-3 rounded-lg border p-3.5 text-left transition-all",
														isSelected
															? "border-primary/60 bg-primary/[0.07] shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]"
															: "border-white/[0.07] bg-[#101217] hover:border-white/15 hover:bg-[#14171e]",
													)}
												>
													<div className="flex items-start justify-between gap-2">
														<div>
															<div className="text-sm font-semibold text-foreground">
																{pattern.name}
															</div>
															<div className="mt-0.5 text-xs text-muted-foreground">
																{pattern.description}
															</div>
														</div>
														{isSelected && (
															<CheckCircle2 className="h-4 w-4 shrink-0 text-primary" />
														)}
													</div>

													{/* Mini 16-step pattern preview */}
													<div className="grid grid-cols-16 gap-0.5">
														{pattern.pattern.map((beat, idx) => (
															<span
																// biome-ignore lint/suspicious/noArrayIndexKey: Fixed 16-step preview
																key={idx}
																className={cn(
																	"h-2 rounded-[1px]",
																	beat
																		? isSelected
																			? "bg-primary"
																			: "bg-foreground/60"
																		: idx % 4 === 0
																			? "bg-white/12"
																			: "bg-white/[0.04]",
																)}
															/>
														))}
													</div>
												</button>
											);
										})}
									</div>
								</div>

								{/* Right: Tempo, Range, Timer & Practice Options */}
								<div className="flex flex-col justify-between gap-4 border-t border-white/[0.06] pt-5 lg:col-span-5 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-6">
									{/* Base Tempo */}
									<div className="space-y-2">
										<div className="flex items-center justify-between">
											<label htmlFor="base-tempo" className="hardware-label">
												Base Tempo
											</label>
											<span className="font-mono text-[11px] text-muted-foreground">
												60–200 BPM
											</span>
										</div>

										<div className="relative">
											<Input
												id="base-tempo"
												type="number"
												min="60"
												max="200"
												step="0.1"
												value={deckA.tempo === 0 ? "" : deckA.tempo}
												onChange={(e) => {
													const value = e.target.value;
													if (value === "") {
														updateDeck("A", { tempo: 0 });
														return;
													}
													const tempo = parseFloat(value);
													if (!Number.isNaN(tempo)) {
														updateDeck("A", { tempo });
													}
												}}
												onBlur={(e) => {
													const tempo = parseFloat(e.target.value);
													if (
														Number.isNaN(tempo) ||
														tempo < 60 ||
														tempo > 200 ||
														e.target.value === ""
													) {
														updateDeck("A", { tempo: 120 });
													}
												}}
												placeholder="120"
												className="h-11 bg-[#0b0c0f] pr-14 font-mono text-lg font-semibold tabular-nums"
											/>
											<span className="pointer-events-none absolute inset-y-0 right-3 flex items-center font-mono text-xs text-muted-foreground">
												BPM
											</span>
										</div>

										<div className="grid grid-cols-4 gap-1.5">
											{TEMPO_PRESETS.map((preset) => (
												<button
													key={preset.bpm}
													type="button"
													onClick={() => updateDeck("A", { tempo: preset.bpm })}
													className={cn(
														"rounded-md border px-2 py-1.5 text-center transition-colors",
														deckA.tempo === preset.bpm
															? "border-primary/50 bg-primary/15 text-primary"
															: "border-white/[0.07] bg-[#101217] text-muted-foreground hover:border-white/15 hover:text-foreground",
													)}
												>
													<div className="font-mono text-xs font-semibold">
														{preset.bpm}
													</div>
													<div className="text-[10px] opacity-75">
														{preset.label}
													</div>
												</button>
											))}
										</div>
									</div>

									{/* Pitch Fader Range & Mix-Out Timer */}
									<div className="grid grid-cols-2 gap-3">
										<div className="space-y-1.5">
											<span className="hardware-label block">Pitch Range</span>
											<div className="grid grid-cols-3 gap-1">
												{VARIATION_OPTIONS.map((bpm) => (
													<button
														key={bpm}
														type="button"
														onClick={() =>
															setGameState((prev) => ({
																...prev,
																maxBpmVariation: bpm,
															}))
														}
														className={cn(
															"rounded border py-1 font-mono text-[11px] font-medium transition-colors",
															gameState.maxBpmVariation === bpm
																? "border-primary/60 bg-primary/15 text-primary"
																: "border-white/[0.07] bg-[#101217] text-muted-foreground hover:border-white/15 hover:text-foreground",
														)}
													>
														±{bpm}
													</button>
												))}
											</div>
										</div>

										<div className="space-y-1.5">
											<span className="hardware-label block">
												Mix-Out Timer
											</span>
											<div className="grid grid-cols-3 gap-1">
												{TIME_LIMIT_OPTIONS.map((opt) => (
													<button
														key={opt.label}
														type="button"
														onClick={() =>
															setGameState((prev) => ({
																...prev,
																timeLimitSec: opt.value,
															}))
														}
														className={cn(
															"rounded border py-1 font-mono text-[11px] font-medium transition-colors",
															gameState.timeLimitSec === opt.value
																? "border-primary/60 bg-primary/15 text-primary"
																: "border-white/[0.07] bg-[#101217] text-muted-foreground hover:border-white/15 hover:text-foreground",
														)}
													>
														{opt.label}
													</button>
												))}
											</div>
										</div>
									</div>

									{/* Practice Toggles */}
									<div className="space-y-1.5">
										<label className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-white/[0.07] bg-[#101217] px-3 py-2 transition-colors hover:border-white/15">
											<div className="flex items-center gap-2">
												<Ear className="h-3.5 w-3.5 shrink-0 text-primary" />
												<span className="text-xs font-medium text-foreground">
													Hide timing indicators during practice
												</span>
											</div>
											<input
												type="checkbox"
												checked={gameState.earTraining}
												onChange={(event) => {
													const earTraining = event.target.checked;
													setGameState((prev) => ({ ...prev, earTraining }));
												}}
												className="h-4 w-4 accent-amber-500"
											/>
										</label>

										<label className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-white/[0.07] bg-[#101217] px-3 py-2 transition-colors hover:border-white/15">
											<div className="flex items-center gap-2">
												<Headphones className="h-3.5 w-3.5 shrink-0 text-accent" />
												<span className="text-xs font-medium text-foreground">
													Split Cue headphones (Deck A left / Deck B right)
												</span>
											</div>
											<input
												type="checkbox"
												checked={gameState.splitCue}
												onChange={(event) => {
													const splitCue = event.target.checked;
													setGameState((prev) => ({ ...prev, splitCue }));
												}}
												className="h-4 w-4 accent-sky-400"
											/>
										</label>

										<label className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-white/[0.07] bg-[#101217] px-3 py-2 transition-colors hover:border-white/15">
											<div className="flex items-center gap-2">
												<Shuffle className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
												<span className="text-xs font-medium text-foreground">
													Different groove on Deck B
												</span>
											</div>
											<input
												type="checkbox"
												checked={gameState.independentPatterns}
												onChange={(event) => {
													const independentPatterns = event.target.checked;
													setGameState((prev) => ({
														...prev,
														independentPatterns,
													}));
												}}
												className="h-4 w-4 accent-amber-500"
											/>
										</label>

										<label className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-white/[0.07] bg-[#101217] px-3 py-2 transition-colors hover:border-white/15">
											<div className="flex items-center gap-2">
												<Lock className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
												<span className="text-xs font-medium text-foreground">
													Hold-to-Lock auto-score (hands-free 2 bars)
												</span>
											</div>
											<input
												type="checkbox"
												checked={gameState.autoLock}
												onChange={(event) => {
													const autoLock = event.target.checked;
													setGameState((prev) => ({ ...prev, autoLock }));
												}}
												className="h-4 w-4 accent-emerald-500"
											/>
										</label>
									</div>
								</div>
							</div>
						</section>
					</div>
				)}

				{/* Results Scoreboard */}
				{gameState.phase === "finished" &&
					gameState.alignmentMs !== null &&
					gameState.signedAlignmentMs !== null &&
					scoreResult && (
						<section
							aria-label="Session results"
							className="hardware-panel rounded-xl border border-white/[0.1] p-5 sm:p-6"
						>
							<div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.06] pb-4">
								<div>
									<span className="hardware-label">
										{gameState.sessionMode === "endless" &&
										gameState.setRounds.length > 0
											? `Endless Set Summary · ${gameState.setRounds.length} Tracks`
											: `Session Readout · ${formatDuration(gameState.elapsedSec)}`}
									</span>
									<h2 className="mt-0.5 text-lg font-bold tracking-tight">
										Beatmatch Results
									</h2>
									<p className="mt-0.5 text-xs text-muted-foreground">
										{gameState.sessionMode === "endless" &&
										endlessAverageScore !== null
											? `Average match score across ${gameState.setRounds.length} transitions: ${endlessAverageScore}%`
											: formatDirectionalFeedback(
													signedTempoDifference,
													gameState.signedAlignmentMs,
												)}
									</p>
								</div>
								<div className="flex items-center gap-2.5">
									<span className="font-mono text-2xl font-bold tabular-nums text-foreground">
										{endlessAverageScore ?? scoreResult.score}%
									</span>
									<span
										className={cn(
											"rounded-md border px-2.5 py-1 font-mono text-xs font-semibold uppercase tracking-wider",
											scoreResult.tone,
										)}
									>
										{scoreResult.label}
									</span>
								</div>
							</div>

							<div className="mt-4 grid gap-3 sm:grid-cols-3">
								<div className="hardware-well rounded-lg border border-white/[0.06] p-4">
									<div className="hardware-label">Beat Alignment Error</div>
									<div className="mt-1 font-mono text-3xl font-bold tabular-nums text-primary">
										{Math.round(gameState.alignmentMs)} ms
									</div>
									<div className="mt-2 font-mono text-xs text-muted-foreground">
										{Math.round(gameState.alignmentMs) <= 5
											? "On the grid"
											: gameState.signedAlignmentMs > 0
												? "Deck B ahead (early)"
												: "Deck B behind (late)"}
									</div>
								</div>

								<div className="hardware-well rounded-lg border border-white/[0.06] p-4">
									<div className="hardware-label">Your Match</div>
									<div className="mt-1 font-mono text-2xl font-bold tabular-nums text-foreground">
										{(
											deckA.tempo +
											deckA.tempoOffset -
											deckB.tempoOffset
										).toFixed(1)}{" "}
										<span className="text-xs font-normal text-muted-foreground">
											BPM
										</span>
									</div>
									<div className="mt-2 font-mono text-xs text-muted-foreground">
										Tempo difference: {tempoDifference.toFixed(2)} BPM
									</div>
								</div>

								<div className="hardware-well rounded-lg border border-white/[0.06] p-4">
									<div className="hardware-label">Actual Deck B Tempo</div>
									<div className="mt-1 font-mono text-2xl font-bold tabular-nums text-accent">
										{deckB.tempo.toFixed(1)}{" "}
										<span className="text-xs font-normal text-muted-foreground">
											BPM
										</span>
									</div>
									<div className="mt-2 font-mono text-xs text-muted-foreground">
										Deck A base: {deckA.tempo.toFixed(1)} BPM
									</div>
								</div>
							</div>

							{/* Visual Phase Offset Diagram */}
							<div className="hardware-well mt-4 rounded-lg border border-white/[0.06] px-4 py-3">
								<div className="mb-2 flex items-center justify-between font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
									<span>← Deck B Early</span>
									<span>Phase Offset (Deck A = 0 ms)</span>
									<span>Deck B Late →</span>
								</div>
								<div className="relative h-7 rounded border border-white/[0.05] bg-[#0a0b0e]">
									{/* ±25ms target lock zone */}
									<div
										className="absolute inset-y-0 left-1/2 -translate-x-1/2 border-x border-emerald-500/35 bg-emerald-500/15"
										style={{ width: "19%" }}
										aria-hidden="true"
									/>
									{/* Deck A center reference marker */}
									<div
										className="absolute inset-y-1 left-1/2 w-1 -translate-x-1/2 rounded-full bg-primary"
										title="Deck A (0 ms)"
									/>
									{/* Deck B actual offset marker */}
									<div
										className="absolute inset-y-1 w-1.5 -translate-x-1/2 rounded-full bg-accent shadow-[0_0_8px_hsl(var(--accent))]"
										style={{ left: `${phaseMarkerPercent}%` }}
										title={`Deck B (${Math.round(gameState.alignmentMs)} ms)`}
									/>
								</div>
								<div className="mt-1.5 flex items-center justify-between font-mono text-[10px] text-muted-foreground/75">
									<span>-120 ms</span>
									<span className="flex items-center gap-3">
										<span className="inline-flex items-center gap-1">
											<span className="h-2 w-2 rounded-full bg-primary" />A
										</span>
										<span className="inline-flex items-center gap-1">
											<span className="h-2 w-2 rounded-full bg-accent" />B
										</span>
									</span>
									<span>+120 ms</span>
								</div>
							</div>
						</section>
					)}

				{/* MIDI Controller Strip */}
				<MidiController
					gameStarted={gameState.phase === "playing"}
					onPlay={(deckId) => {
						if (gameState.phase === "playing") void decks[deckId].start();
					}}
					onStop={(deckId) => decks[deckId].stop()}
					onCue={(deckId) => {
						if (gameState.phase === "playing") void decks[deckId].start();
					}}
					onJogWheel={(deckId, offset) => {
						if (gameState.phase !== "playing" || !Number.isFinite(offset))
							return;
						clearTimeout(jogWheelTimeouts.current[deckId]);
						const jogWheelOffset = Math.max(
							-gameState.maxBpmVariation,
							Math.min(gameState.maxBpmVariation, offset),
						);
						decks[deckId].nudge(-jogWheelOffset * 0.005);
						updateDeck(deckId, { jogWheelOffset });
						jogWheelTimeouts.current[deckId] = setTimeout(() => {
							updateDeck(deckId, { jogWheelOffset: 0 });
						}, 60);
					}}
					onCrossfaderChange={handleCrossfaderChange}
					onRateChange={(deckId, rate) => {
						const tempoOffset =
							Math.round(-rate * gameState.maxBpmVariation * 10) / 10;
						updateDeck(deckId, { tempoOffset });
					}}
					onVolumeChange={(deckId, volume) => updateDeck(deckId, { volume })}
					isPlaying={(deckId) => decks[deckId].isPlaying}
					getControlValue={(group, key) => {
						if (group === "[Master]" || group === "[Main]")
							return key === "crossfader"
								? gameState.crossfaderPosition * 2 - 1
								: undefined;
						const deck =
							group === "[Channel1]"
								? deckA
								: group === "[Channel2]"
									? deckB
									: undefined;
						if (!deck) return undefined;
						return {
							volume: deck.volume,
							rate: -deck.tempoOffset / gameState.maxBpmVariation,
							jog: deck.jogWheelOffset,
							bpm: deck.tempo + deck.tempoOffset,
							rateRange: gameState.maxBpmVariation / deck.tempo,
						}[key];
					}}
				/>

				{/* Active Console: Dual Decks + Crossfader Mixer */}
				{gameState.selectedPattern && gameState.phase !== "setup" && (
					<div className="space-y-4">
						{gameState.phase === "playing" && (
							<div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/[0.06] bg-white/[0.02] px-3.5 py-2 text-xs text-muted-foreground">
								<span>
									Play both decks, match their speed, then drag the platter or
									nudge into phase.
								</span>
								<span className="font-mono text-[11px] text-foreground/75">
									{gameState.autoLock &&
									!gameState.earTraining &&
									lockProgress > 0
										? `Locking · ${Math.round(lockProgress)}%`
										: gameState.autoLock
											? "Hold locked for 2 bars to auto-score"
											: decks.A.isPlaying && decks.B.isPlaying
												? "Ready to score"
												: "Start both decks to unlock scoring"}
								</span>
							</div>
						)}

						<div className="grid gap-5 lg:grid-cols-2">
							{DECK_IDS.map((deckId) => {
								const deckPattern =
									deckId === "A"
										? gameState.selectedPattern
										: gameState.deckBPattern;
								return (
									<Deck
										key={deckId}
										deckId={deckId}
										maxBpmVariation={gameState.maxBpmVariation}
										isPlaying={decks[deckId].isPlaying}
										jogOffset={gameState.decks[deckId].jogWheelOffset}
										tempo={gameState.decks[deckId].tempo}
										tempoOffset={gameState.decks[deckId].tempoOffset}
										volume={gameState.decks[deckId].volume}
										lowKill={gameState.decks[deckId].lowKill}
										currentBeat={decks[deckId].currentBeat}
										showTiming={
											gameState.phase !== "playing" || !gameState.earTraining
										}
										onNudge={decks[deckId].nudge}
										pattern={deckPattern.pattern}
										patternName={deckPattern.name}
										isHidden={deckId === "B" && gameState.phase === "playing"}
										disabled={gameState.phase === "finished"}
										onPlay={decks[deckId].start}
										onCue={decks[deckId].start}
										onStop={decks[deckId].stop}
										onTempoOffsetChange={(tempoOffset) =>
											updateDeck(deckId, { tempoOffset })
										}
										onVolumeChange={(volume) => updateDeck(deckId, { volume })}
										onLowKillToggle={() =>
											updateDeck(deckId, {
												lowKill: !gameState.decks[deckId].lowKill,
											})
										}
									/>
								);
							})}
						</div>

						{/* Master Crossfader & Split Cue Strip */}
						<div className="hardware-panel rounded-xl border border-white/[0.08] px-5 py-3.5">
							<div className="flex flex-col items-center justify-between gap-4 sm:flex-row">
								<div className="flex w-full max-w-md flex-1 flex-col gap-1.5">
									<div className="flex items-center justify-between">
										<span className="font-mono text-xs font-bold text-primary">
											A
										</span>
										<button
											type="button"
											disabled={
												gameState.phase === "finished" ||
												gameState.crossfaderPosition === 0.5
											}
											onClick={() => handleCrossfaderChange(0.5)}
											className="hardware-label flex items-center gap-1.5 transition-colors hover:text-foreground disabled:opacity-50"
										>
											<Sliders className="h-3 w-3" />
											Crossfader
										</button>
										<span className="font-mono text-xs font-bold text-accent">
											B
										</span>
									</div>
									<Slider
										disabled={gameState.phase === "finished"}
										accent="neutral"
										centerMark
										aria-label="Crossfader"
										value={[gameState.crossfaderPosition * 100]}
										onValueChange={(value) =>
											handleCrossfaderChange(value[0] / 100)
										}
										min={0}
										max={100}
										step={1}
										className="w-full"
									/>
								</div>

								<button
									type="button"
									aria-pressed={gameState.splitCue}
									onClick={() =>
										setGameState((prev) => ({
											...prev,
											splitCue: !prev.splitCue,
										}))
									}
									className={cn(
										"inline-flex shrink-0 items-center gap-2 rounded-lg border px-3.5 py-2 font-mono text-xs font-semibold uppercase tracking-wider transition-all",
										gameState.splitCue
											? "border-accent/60 bg-accent/15 text-accent"
											: "border-white/10 bg-[#14171e] text-muted-foreground hover:border-white/20 hover:text-foreground",
									)}
								>
									<Headphones className="h-3.5 w-3.5" />
									<span>
										{gameState.splitCue ? "Split Cue: L/R" : "Cue: Mix"}
									</span>
								</button>
							</div>
						</div>
					</div>
				)}

				<Footer />
			</div>
		</div>
	);
};
