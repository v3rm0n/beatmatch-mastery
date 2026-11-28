import {
	ChevronLeft,
	ChevronRight,
	EyeOff,
	Minus,
	Pause,
	Play,
	Plus,
	RotateCcw,
	SkipBack,
	SlidersVertical,
	Volume2,
} from "lucide-react";
import type React from "react";
import { useRef, useState } from "react";
import type { Beat } from "@/components/audio/AudioEngine";
import { OffsetSlider } from "@/components/ui/offset-slider";
import { Slider } from "@/components/ui/slider";
import { cn } from "@/lib/utils";
import type { DeckId } from "@/types/deck";

interface DeckProps {
	disabled?: boolean;
	deckId: DeckId;
	maxBpmVariation: number;
	isPlaying: boolean;
	jogOffset: number;
	tempo: number;
	tempoOffset: number;
	volume: number;
	lowKill?: boolean;
	currentBeat: number;
	showTiming: boolean;
	onNudge: (seconds: number) => void;
	pattern: Beat[];
	patternName: string;
	isHidden?: boolean;
	onPlay: () => void;
	onCue: () => void;
	onStop: () => void;
	onTempoOffsetChange: (offset: number) => void;
	onVolumeChange: (volume: number) => void;
	onLowKillToggle?: () => void;
}

const formatSignedOffset = (value: number) => {
	const rounded = Math.round(value * 10) / 10;
	if (Object.is(rounded, -0) || rounded === 0) return "0.0";
	return `${rounded > 0 ? "+" : ""}${rounded.toFixed(1)}`;
};

const getBeatMeta = (beat: Beat): { active: boolean; accent: boolean } => {
	if (!beat) return { active: false, accent: false };
	if (Array.isArray(beat)) {
		return {
			active: beat.length > 0,
			accent: beat.includes("clap") || beat.includes("snare"),
		};
	}
	return {
		active: true,
		accent: beat === "clap" || beat === "snare",
	};
};

export const Deck: React.FC<DeckProps> = ({
	disabled = false,
	deckId,
	maxBpmVariation,
	isPlaying,
	jogOffset,
	tempo,
	tempoOffset,
	volume,
	lowKill = false,
	currentBeat,
	showTiming,
	onNudge,
	pattern,
	patternName,
	isHidden = false,
	onPlay,
	onCue,
	onStop,
	onTempoOffsetChange,
	onVolumeChange,
	onLowKillToggle,
}) => {
	const isDeckA = deckId === "A";
	const accent = isDeckA ? "amber" : "ice";
	const dragLastX = useRef<number | null>(null);
	const [isScrubbing, setIsScrubbing] = useState(false);

	const adjustTempo = (delta: number) => {
		const next = Math.max(
			-maxBpmVariation,
			Math.min(maxBpmVariation, Math.round((tempoOffset + delta) * 10) / 10),
		);
		onTempoOffsetChange(next);
	};

	const handlePlatterPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
		if (disabled || !isPlaying) return;
		dragLastX.current = e.clientX;
		setIsScrubbing(true);
		e.currentTarget.setPointerCapture?.(e.pointerId);
	};

	const handlePlatterPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
		if (dragLastX.current === null || disabled || !isPlaying) return;
		const dx = e.clientX - dragLastX.current;
		if (Math.abs(dx) >= 4) {
			// Dragging right pushes the platter forward (nudges earlier); dragging left pulls back (later)
			onNudge(-dx * 0.0012);
			dragLastX.current = e.clientX;
		}
	};

	const handlePlatterPointerUp = () => {
		dragLastX.current = null;
		setIsScrubbing(false);
	};

	const handlePlatterWheel = (e: React.WheelEvent<HTMLDivElement>) => {
		if (disabled || !isPlaying) return;
		e.preventDefault();
		onNudge(e.deltaY > 0 ? 0.008 : -0.008);
	};

	const effectiveTempo = tempo + tempoOffset;
	const platterDurationSec =
		effectiveTempo > 0 ? Math.max(0.8, 240 / effectiveTempo) : 2;

	return (
		<section
			aria-label={`Deck ${deckId}`}
			className="hardware-panel relative flex min-w-0 flex-col justify-between gap-5 rounded-xl border border-white/[0.08] p-4 sm:p-5"
		>
			{/* Top channel accent bar */}
			<div
				className={cn(
					"pointer-events-none absolute inset-x-5 top-0 h-[2px] rounded-b-full opacity-80",
					isDeckA ? "bg-primary" : "bg-accent",
				)}
				aria-hidden="true"
			/>

			{/* Deck Header + OLED Display */}
			<div className="space-y-3">
				<div className="flex items-center justify-between gap-2">
					<div className="flex min-w-0 items-center gap-2.5">
						<div
							className={cn(
								"flex h-7 w-7 shrink-0 items-center justify-center rounded font-mono text-sm font-bold",
								isDeckA
									? "bg-primary/15 text-primary ring-1 ring-primary/40"
									: "bg-accent/15 text-accent ring-1 ring-accent/40",
							)}
						>
							{deckId}
						</div>
						<div className="min-w-0">
							<div className="flex items-center gap-2">
								<h3 className="text-sm font-semibold tracking-tight text-foreground">
									Deck {deckId}
								</h3>
								<span className="hardware-label rounded bg-white/[0.04] px-1.5 py-0.5 text-[10px]">
									{isDeckA ? "REF" : isHidden ? "HIDDEN" : "TARGET"}
								</span>
							</div>
							<p
								className="truncate text-xs text-muted-foreground"
								title={patternName}
							>
								{patternName}
							</p>
						</div>
					</div>

					<div className="flex shrink-0 items-center gap-2">
						<span className="hardware-label text-[10px]">
							{isPlaying ? "ON AIR" : "STANDBY"}
						</span>
						<span
							className={cn(
								"h-2.5 w-2.5 rounded-full transition-all",
								isPlaying
									? "bg-success shadow-[0_0_8px_hsl(var(--success))]"
									: "bg-white/15",
							)}
						/>
					</div>
				</div>

				{/* Recessed OLED BPM Readout */}
				<div className="hardware-well flex items-end justify-between gap-3 rounded-lg border border-white/[0.06] px-4 py-3">
					<div>
						<div className="hardware-label mb-1 flex items-center gap-1.5">
							{isHidden ? (
								<>
									<EyeOff className="h-3 w-3 text-accent" />
									<span>Tempo Offset</span>
								</>
							) : (
								<span>Tempo</span>
							)}
						</div>
						<div className="flex items-baseline gap-1.5">
							<span
								className={cn(
									"font-mono text-3xl font-bold tracking-tight tabular-nums sm:text-4xl",
									isDeckA ? "text-primary" : "text-accent",
								)}
							>
								{isHidden
									? formatSignedOffset(tempoOffset)
									: effectiveTempo.toFixed(1)}
							</span>
							<span className="font-mono text-xs font-medium text-muted-foreground">
								BPM
							</span>
						</div>
					</div>

					<div className="text-right">
						<div className="hardware-label mb-1">Pitch</div>
						<div className="font-mono text-sm font-semibold tabular-nums text-foreground/85">
							{formatSignedOffset(tempoOffset)}
						</div>
					</div>
				</div>
			</div>

			{/* 16-Step Pattern Grid */}
			<div className="space-y-1.5">
				<div className="flex items-center justify-between">
					<span className="hardware-label">Beat Grid</span>
					{!showTiming && (
						<span className="inline-flex items-center gap-1 font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
							<EyeOff className="h-3 w-3" />
							Phase hidden
						</span>
					)}
				</div>
				<div className="hardware-well rounded-lg border border-white/[0.05] p-2">
					<div className="mb-1 grid grid-cols-4 gap-1 px-0.5 font-mono text-[10px] text-muted-foreground/60">
						<span>1</span>
						<span>2</span>
						<span>3</span>
						<span>4</span>
					</div>
					<div className="grid grid-cols-16 gap-1">
						{pattern.map((beat, index) => {
							const { active, accent: isAccentHit } = getBeatMeta(beat);
							const isCurrent =
								showTiming && isPlaying && currentBeat === index;
							const isDownbeat = index % 4 === 0;
							return (
								<div
									// biome-ignore lint/suspicious/noArrayIndexKey: Fixed 16-step grid
									key={index}
									className={cn(
										"h-6 rounded-[3px] border transition-transform duration-75",
										active
											? isAccentHit
												? "border-white/40 bg-white/85"
												: isDeckA
													? "border-primary/80 bg-primary/85"
													: "border-accent/80 bg-accent/85"
											: isDownbeat
												? "border-white/[0.08] bg-white/[0.06]"
												: "border-white/[0.04] bg-white/[0.025]",
										isCurrent &&
											"scale-110 ring-2 ring-primary-glow shadow-[0_0_10px_rgba(255,255,255,0.5)]",
									)}
								/>
							);
						})}
					</div>
				</div>
			</div>

			{/* Interactive Tactile Platter + Phase Nudge */}
			<div className="flex items-center justify-between gap-2 sm:gap-3">
				<button
					type="button"
					disabled={disabled || !isPlaying}
					aria-label={`Nudge Deck ${deckId} earlier`}
					onClick={() => onNudge(-0.02)}
					className="flex h-14 flex-1 flex-col items-center justify-center rounded-lg border border-white/10 bg-[#15181e] px-2 text-xs font-medium text-foreground/90 shadow-[inset_0_1px_0_rgba(255,255,255,0.05)] transition-all hover:border-white/20 hover:bg-[#1c2028] active:translate-y-px disabled:pointer-events-none disabled:opacity-35"
				>
					<span className="flex items-center gap-0.5 font-mono text-xs font-semibold">
						<ChevronLeft className="h-3.5 w-3.5" />
						-20ms
					</span>
					<span className="hardware-label mt-0.5 text-[9px]">Earlier</span>
				</button>

				{/* Draggable / Scrollable Hardware Platter */}
				<div
					role="application"
					aria-label={`Deck ${deckId} jog platter`}
					title={
						isPlaying && !disabled
							? "Drag or scroll to nudge beat phase"
							: `Deck ${deckId} platter`
					}
					onPointerDown={handlePlatterPointerDown}
					onPointerMove={handlePlatterPointerMove}
					onPointerUp={handlePlatterPointerUp}
					onPointerCancel={handlePlatterPointerUp}
					onWheel={handlePlatterWheel}
					className={cn(
						"relative flex h-24 w-24 shrink-0 touch-none select-none items-center justify-center sm:h-28 sm:w-28",
						isPlaying && !disabled
							? "cursor-grab active:cursor-grabbing"
							: "cursor-default",
					)}
				>
					<div
						className={cn(
							"relative flex h-full w-full items-center justify-center rounded-full border-2 bg-[radial-gradient(circle_at_35%_30%,#272b35_0%,#14161c_58%,#0b0c10_100%)] shadow-[0_6px_18px_rgba(0,0,0,0.75),inset_0_1px_1px_rgba(255,255,255,0.12)] transition-colors",
							isScrubbing
								? "border-white/70"
								: isPlaying
									? isDeckA
										? "border-primary/60"
										: "border-accent/60"
									: "border-white/12",
							jogOffset !== 0 && "animate-wiggle",
						)}
					>
						{/* Rotating platter grooves + cue marker */}
						<div
							className={cn(
								"relative flex h-[84%] w-[84%] items-center justify-center rounded-full border border-white/[0.08]",
								isPlaying && "animate-platter",
							)}
							style={
								isPlaying
									? { animationDuration: `${platterDurationSec.toFixed(2)}s` }
									: undefined
							}
						>
							<div className="h-[68%] w-[68%] rounded-full border border-white/[0.06]" />
							{/* Cue position line */}
							<span
								className={cn(
									"absolute top-1 left-1/2 h-3.5 w-1 -translate-x-1/2 rounded-full",
									isDeckA ? "bg-primary" : "bg-accent",
								)}
							/>
						</div>

						{/* Center spindle cap */}
						<div className="absolute flex h-8 w-8 items-center justify-center rounded-full border border-white/15 bg-[#12141a] font-mono text-xs font-bold text-foreground/85 shadow-inner">
							{deckId}
						</div>
					</div>
				</div>

				<button
					type="button"
					disabled={disabled || !isPlaying}
					aria-label={`Nudge Deck ${deckId} later`}
					onClick={() => onNudge(0.02)}
					className="flex h-14 flex-1 flex-col items-center justify-center rounded-lg border border-white/10 bg-[#15181e] px-2 text-xs font-medium text-foreground/90 shadow-[inset_0_1px_0_rgba(255,255,255,0.05)] transition-all hover:border-white/20 hover:bg-[#1c2028] active:translate-y-px disabled:pointer-events-none disabled:opacity-35"
				>
					<span className="flex items-center gap-0.5 font-mono text-xs font-semibold">
						+20ms
						<ChevronRight className="h-3.5 w-3.5" />
					</span>
					<span className="hardware-label mt-0.5 text-[9px]">Later</span>
				</button>
			</div>

			{/* Transport Pads */}
			<div className="grid grid-cols-2 gap-3">
				<button
					type="button"
					disabled={disabled}
					onClick={onCue}
					className="group relative flex h-12 items-center justify-center gap-2 rounded-lg border border-primary/35 bg-[#1b1915] font-mono text-xs font-bold uppercase tracking-widest text-primary shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_2px_8px_rgba(0,0,0,0.45)] transition-all hover:border-primary/70 hover:bg-[#242018] active:translate-y-px disabled:pointer-events-none disabled:opacity-40"
				>
					<SkipBack className="h-4 w-4" />
					Cue
				</button>

				<button
					type="button"
					disabled={disabled}
					onClick={isPlaying ? onStop : onPlay}
					className={cn(
						"group relative flex h-12 items-center justify-center gap-2 rounded-lg border font-mono text-xs font-bold uppercase tracking-widest shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_2px_8px_rgba(0,0,0,0.45)] transition-all active:translate-y-px disabled:pointer-events-none disabled:opacity-40",
						isPlaying
							? "border-destructive/70 bg-destructive/20 text-red-200 hover:bg-destructive/30"
							: "border-success/55 bg-success/15 text-emerald-300 hover:border-success/80 hover:bg-success/25",
					)}
				>
					{isPlaying ? (
						<Pause className="h-4 w-4" />
					) : (
						<Play className="h-4 w-4 fill-current" />
					)}
					{isPlaying ? "Stop" : "Play"}
				</button>
			</div>

			{/* Precision Pitch Fader */}
			<div className="space-y-2 border-t border-white/[0.06] pt-4">
				<div className="flex items-center justify-between gap-2">
					<span className="hardware-label">
						{isHidden ? "Tempo Offset (BPM)" : "Pitch Fader (BPM)"}
					</span>
					<div className="flex items-center gap-1">
						<button
							type="button"
							disabled={disabled || tempoOffset <= -maxBpmVariation}
							onClick={() => adjustTempo(-0.1)}
							aria-label={`Decrease Deck ${deckId} tempo by 0.1 BPM`}
							className="flex h-6 w-6 items-center justify-center rounded border border-white/10 bg-[#15181e] text-muted-foreground transition-colors hover:border-white/25 hover:text-foreground disabled:pointer-events-none disabled:opacity-35"
						>
							<Minus className="h-3 w-3" />
						</button>
						<button
							type="button"
							disabled={disabled || tempoOffset === 0}
							onClick={() => onTempoOffsetChange(0)}
							aria-label={`Reset Deck ${deckId} tempo offset`}
							title="Reset to 0.0"
							className="flex h-6 items-center gap-1 rounded border border-white/10 bg-[#15181e] px-1.5 font-mono text-[10px] text-muted-foreground transition-colors hover:border-white/25 hover:text-foreground disabled:pointer-events-none disabled:opacity-35"
						>
							<RotateCcw className="h-2.5 w-2.5" />
							0.0
						</button>
						<button
							type="button"
							disabled={disabled || tempoOffset >= maxBpmVariation}
							onClick={() => adjustTempo(0.1)}
							aria-label={`Increase Deck ${deckId} tempo by 0.1 BPM`}
							className="flex h-6 w-6 items-center justify-center rounded border border-white/10 bg-[#15181e] text-muted-foreground transition-colors hover:border-white/25 hover:text-foreground disabled:pointer-events-none disabled:opacity-35"
						>
							<Plus className="h-3 w-3" />
						</button>
					</div>
				</div>

				<OffsetSlider
					disabled={disabled}
					accent={accent}
					aria-label={`Deck ${deckId} tempo offset`}
					value={[tempoOffset]}
					onValueChange={(value) => onTempoOffsetChange(value[0])}
					min={-maxBpmVariation}
					max={maxBpmVariation}
					step={0.1}
					className="w-full"
				/>

				<div className="flex justify-between font-mono text-[10px] text-muted-foreground/70">
					<span>-{maxBpmVariation}</span>
					<span>0</span>
					<span>+{maxBpmVariation}</span>
				</div>
			</div>

			{/* Channel Volume & Low-Kill EQ */}
			<div className="space-y-1.5">
				<div className="flex items-center justify-between gap-2">
					<span className="hardware-label flex items-center gap-1.5">
						<Volume2 className="h-3.5 w-3.5" />
						Channel Gain
					</span>
					<div className="flex items-center gap-2">
						{onLowKillToggle && (
							<button
								type="button"
								disabled={disabled}
								aria-pressed={lowKill}
								aria-label={`Toggle Deck ${deckId} low kill`}
								onClick={onLowKillToggle}
								className={cn(
									"inline-flex items-center gap-1 rounded border px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider transition-colors disabled:pointer-events-none disabled:opacity-40",
									lowKill
										? "border-destructive/70 bg-destructive/20 text-red-200"
										: "border-white/10 bg-[#15181e] text-muted-foreground hover:border-white/25 hover:text-foreground",
								)}
							>
								<SlidersVertical className="h-2.5 w-2.5" />
								Low Kill
							</button>
						)}
						<span className="font-mono text-xs tabular-nums text-muted-foreground">
							{Math.round(volume * 100)}%
						</span>
					</div>
				</div>
				<Slider
					disabled={disabled}
					accent={accent}
					aria-label={`Deck ${deckId} volume`}
					value={[volume * 100]}
					onValueChange={(value) => onVolumeChange(value[0] / 100)}
					min={0}
					max={100}
					step={1}
					className="w-full"
				/>
			</div>
		</section>
	);
};
