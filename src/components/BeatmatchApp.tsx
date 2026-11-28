import {
	CheckCircle2,
	Ear,
	Headphones,
	Play,
	RotateCcw,
	Shuffle,
	Sliders,
	Trophy,
} from "lucide-react";
import type React from "react";
import { useEffect, useRef, useState } from "react";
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
}

interface GameState {
	phase: "setup" | "playing" | "finished";
	selectedPattern: BeatPattern;
	deckBPattern: BeatPattern;
	independentPatterns: boolean;
	decks: Record<DeckId, DeckState>;
	crossfaderPosition: number;
	splitCue: boolean;
	alignmentMs: number | null;
	signedAlignmentMs: number | null;
	earTraining: boolean;
	maxBpmVariation: number;
}

const INITIAL_STATE: GameState = {
	phase: "setup",
	selectedPattern: BEAT_PATTERNS[0],
	deckBPattern: BEAT_PATTERNS[0],
	independentPatterns: false,
	decks: {
		A: { tempo: 120, tempoOffset: 0, jogWheelOffset: 0, volume: 1 },
		B: { tempo: 120, tempoOffset: 0, jogWheelOffset: 0, volume: 1 },
	},
	crossfaderPosition: 0.5,
	splitCue: false,
	alignmentMs: null,
	signedAlignmentMs: null,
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

export const BeatmatchApp: React.FC = () => {
	const { toast } = useToast();
	const jogWheelTimeouts = useRef<
		Record<DeckId, ReturnType<typeof setTimeout> | null>
	>({ A: null, B: null });

	useEffect(() => {
		return () => {
			for (const deckId of DECK_IDS) {
				clearTimeout(jogWheelTimeouts.current[deckId]);
			}
		};
	}, []);

	const decks = {
		A: useAudioEngine("A"),
		B: useAudioEngine("B"),
	};

	const [gameState, setGameState] = useState<GameState>(INITIAL_STATE);
	const { A: deckA, B: deckB } = gameState.decks;
	const signedTempoDifference =
		deckB.tempo + deckB.tempoOffset - (deckA.tempo + deckA.tempoOffset);
	const tempoDifference = Math.abs(signedTempoDifference);

	const updateDeck = (deckId: DeckId, changes: Partial<DeckState>) => {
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
	};

	useEffect(() => {
		decks.A.setTempo(deckA.tempo + deckA.tempoOffset);
		decks.B.setTempo(deckB.tempo + deckB.tempoOffset);
	}, [decks.A, decks.B, deckA, deckB]);

	useEffect(() => {
		decks.A.setPan?.(gameState.splitCue ? -0.85 : 0);
		decks.B.setPan?.(gameState.splitCue ? 0.85 : 0);
	}, [decks.A, decks.B, gameState.splitCue]);

	const startSession = () => {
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

		setGameState((prev) => ({
			...prev,
			phase: "playing",
			deckBPattern,
			decks: {
				...prev.decks,
				A: { ...prev.decks.A, jogWheelOffset: 0 },
				B: { ...prev.decks.B, tempo: randomTempo, jogWheelOffset: 0 },
			},
			alignmentMs: null,
			signedAlignmentMs: null,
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
			title: "Session live",
			description:
				"Match Deck B's tempo and phase to Deck A by ear. Deck B's BPM is hidden.",
		});
	};

	const finishSession = () => {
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

		decks.A.stop();
		decks.B.stop();
		setGameState((prev) => ({
			...prev,
			phase: "finished",
			alignmentMs,
			signedAlignmentMs,
		}));
	};

	const resetSession = () => {
		decks.A.stop();
		decks.B.stop();
		for (const deckId of DECK_IDS)
			clearTimeout(jogWheelTimeouts.current[deckId]);
		setGameState((prev) => ({
			...INITIAL_STATE,
			selectedPattern: prev.selectedPattern,
			deckBPattern: prev.selectedPattern,
			independentPatterns: prev.independentPatterns,
			earTraining: prev.earTraining,
			splitCue: prev.splitCue,
			maxBpmVariation: prev.maxBpmVariation,
			decks: {
				A: { ...INITIAL_STATE.decks.A, tempo: prev.decks.A.tempo },
				B: { ...INITIAL_STATE.decks.B, tempo: prev.decks.A.tempo },
			},
		}));
	};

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
							<div className="flex items-center gap-2">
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
											? "Live"
											: "Scored"}
								</span>
							</div>
							<p className="text-xs text-muted-foreground">
								{gameState.phase === "setup"
									? "Ear-training deck console for manual tempo & phase matching"
									: `${gameState.selectedPattern.name}${gameState.independentPatterns ? ` vs ${gameState.deckBPattern.name}` : ""} · ${deckA.tempo} ±${gameState.maxBpmVariation} BPM`}
							</p>
						</div>
					</div>

					<div className="flex items-center gap-2">
						{gameState.phase === "setup" && (
							<Button onClick={startSession} size="default" className="px-5">
								<Play className="h-4 w-4 fill-current" />
								<span>Start Session</span>
							</Button>
						)}

						{gameState.phase === "playing" && (
							<Button
								onClick={finishSession}
								disabled={!decks.A.isPlaying || !decks.B.isPlaying}
								variant="default"
								size="default"
								className="px-5"
							>
								<Trophy className="h-4 w-4" />
								<span>Finish & Score</span>
							</Button>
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

				{(decks.A.error || decks.B.error) && (
					<Alert variant="destructive">
						<AlertDescription>
							{decks.A.error || decks.B.error}
						</AlertDescription>
					</Alert>
				)}

				{/* Setup Console */}
				{gameState.phase === "setup" && (
					<section
						aria-label="Session setup"
						className="hardware-panel rounded-xl border border-white/[0.08] p-5 sm:p-6"
					>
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

							{/* Right: Tempo, Range & Practice Options */}
							<div className="flex flex-col justify-between gap-5 border-t border-white/[0.06] pt-5 lg:col-span-5 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-6">
								{/* Base Tempo */}
								<div className="space-y-2.5">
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

								{/* Pitch Fader Range */}
								<div className="space-y-2">
									<div className="flex items-center justify-between">
										<span className="hardware-label">Pitch Range</span>
										<span className="font-mono text-xs text-foreground/80">
											±{gameState.maxBpmVariation} BPM
										</span>
									</div>
									<div className="grid grid-cols-6 gap-1.5">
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
													"rounded-md border py-1.5 font-mono text-xs font-medium transition-colors",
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

								{/* Practice Toggles */}
								<div className="space-y-2">
									<label className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-white/[0.07] bg-[#101217] px-3.5 py-2.5 transition-colors hover:border-white/15">
										<div className="flex items-center gap-2.5">
											<Ear className="h-4 w-4 shrink-0 text-primary" />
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

									<label className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-white/[0.07] bg-[#101217] px-3.5 py-2.5 transition-colors hover:border-white/15">
										<div className="flex items-center gap-2.5">
											<Headphones className="h-4 w-4 shrink-0 text-accent" />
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

									<label className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-white/[0.07] bg-[#101217] px-3.5 py-2.5 transition-colors hover:border-white/15">
										<div className="flex items-center gap-2.5">
											<Shuffle className="h-4 w-4 shrink-0 text-muted-foreground" />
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
								</div>
							</div>
						</div>
					</section>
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
									<span className="hardware-label">Session Readout</span>
									<h2 className="mt-0.5 text-lg font-bold tracking-tight">
										Beatmatch Results
									</h2>
									<p className="mt-0.5 text-xs text-muted-foreground">
										{formatDirectionalFeedback(
											signedTempoDifference,
											gameState.signedAlignmentMs,
										)}
									</p>
								</div>
								<div className="flex items-center gap-2.5">
									<span className="font-mono text-2xl font-bold tabular-nums text-foreground">
										{scoreResult.score}%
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
								<div className="relative h-7 rounded bg-[#0a0b0e] border border-white/[0.05]">
									{/* ±25ms target lock zone */}
									<div
										className="absolute inset-y-0 left-1/2 -translate-x-1/2 bg-emerald-500/15 border-x border-emerald-500/35"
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
								<div className="mt-1.5 flex items-center justify-between text-[10px] font-mono text-muted-foreground/75">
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
									Play both decks, match their speed, then nudge the beats into
									alignment. Keep both playing when you score.
								</span>
								<span className="font-mono text-[11px] text-foreground/70">
									{decks.A.isPlaying && decks.B.isPlaying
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
