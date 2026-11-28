import { Disc3, Pause, Play, SkipBack, Volume2 } from "lucide-react";
import type React from "react";
import type { Beat } from "@/components/audio/AudioEngine";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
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
}

export const Deck: React.FC<DeckProps> = ({
	disabled = false,
	deckId,
	maxBpmVariation,
	isPlaying,
	jogOffset,
	tempo,
	tempoOffset,
	volume,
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
}) => {
	return (
		<Card className="bg-gradient-deck border-border/50 shadow-deck min-w-0 p-4 sm:p-6">
			<div className="space-y-6">
				{/* Deck Header */}
				<div className="flex items-center justify-between gap-3">
					<div className="flex min-w-0 items-center gap-3">
						<div
							className={cn(
								"w-12 h-12 shrink-0 rounded-full flex items-center justify-center text-2xl font-bold",
								deckId === "A"
									? "bg-primary text-primary-foreground"
									: "bg-accent text-accent-foreground",
							)}
						>
							{deckId}
						</div>
						<div className="min-w-0">
							<h3 className="text-lg font-semibold">Deck {deckId}</h3>
							<Badge
								variant="secondary"
								className="block max-w-full truncate"
								title={patternName}
							>
								{patternName}
							</Badge>
						</div>
					</div>

					<div className="flex shrink-0 items-center gap-2">
						<Disc3
							className={cn(
								"w-8 h-8 transition-transform",
								isPlaying && "animate-spin",
								jogOffset !== 0 && "animate-wiggle",
							)}
						/>
						<div
							className={cn(
								"w-3 h-3 rounded-full",
								isPlaying ? "bg-success animate-pulse" : "bg-muted",
							)}
						/>
					</div>
				</div>

				{/* Beat Pattern Visualization */}
				<div className="space-y-2">
					<label className="text-sm font-medium text-muted-foreground">
						Beat Pattern
					</label>
					<div className="grid grid-cols-16 gap-1">
						{pattern.map((beat, index) => (
							<div
								// biome-ignore lint: Beat is a boolean
								key={index}
								className={cn(
									"h-8 rounded border transition-all duration-100",
									beat
										? "bg-beat-active border-beat-active"
										: "bg-beat-inactive border-beat-inactive",
									showTiming &&
										isPlaying &&
										currentBeat === index &&
										"ring-2 ring-primary-glow scale-110",
								)}
							/>
						))}
					</div>
				</div>

				{/* Transport Controls */}
				<div className="flex items-center justify-center gap-4">
					<Button
						disabled={disabled}
						onClick={onCue}
						variant="secondary"
						size="lg"
						className="px-4 sm:px-8"
					>
						<SkipBack className="w-5 h-5 mr-2" />
						Cue
					</Button>
					<Button
						disabled={disabled}
						onClick={isPlaying ? onStop : onPlay}
						variant={isPlaying ? "destructive" : "default"}
						size="lg"
						className="px-4 sm:px-8"
					>
						{isPlaying ? (
							<Pause className="w-5 h-5 mr-2" />
						) : (
							<Play className="w-5 h-5 mr-2" />
						)}
						{isPlaying ? "Stop" : "Play"}
					</Button>
				</div>

				<div className="flex flex-wrap justify-center gap-2">
					<Button
						type="button"
						variant="outline"
						disabled={disabled || !isPlaying}
						aria-label={`Nudge Deck ${deckId} earlier`}
						onClick={() => onNudge(-0.02)}
					>
						Nudge earlier
					</Button>
					<Button
						type="button"
						variant="outline"
						disabled={disabled || !isPlaying}
						aria-label={`Nudge Deck ${deckId} later`}
						onClick={() => onNudge(0.02)}
					>
						Nudge later
					</Button>
				</div>

				{/* Tempo Control */}
				<div className="space-y-3">
					<div className="flex items-center justify-between">
						<label className="text-sm font-medium">
							{isHidden ? "Tempo offset(BPM)" : "Tempo (BPM)"}
						</label>
						<div className="text-xl font-mono font-bold">
							{isHidden
								? tempoOffset.toFixed(1)
								: (tempo + tempoOffset).toFixed(1)}
						</div>
					</div>
					<OffsetSlider
						disabled={disabled}
						aria-label={`Deck ${deckId} tempo offset`}
						value={[tempoOffset]}
						onValueChange={(value) => onTempoOffsetChange(value[0])}
						min={-maxBpmVariation}
						max={maxBpmVariation}
						step={0.1}
						className="w-full"
					/>
				</div>

				{/* Volume Control */}
				<div className="space-y-3">
					<div className="flex items-center gap-2">
						<Volume2 className="w-4 h-4" />
						<label className="text-sm font-medium">Volume</label>
					</div>
					<Slider
						disabled={disabled}
						aria-label={`Deck ${deckId} volume`}
						value={[volume * 100]}
						onValueChange={(value) => onVolumeChange(value[0] / 100)}
						min={0}
						max={100}
						step={1}
						className="w-full"
					/>
				</div>
			</div>
		</Card>
	);
};
