import { useCallback, useEffect, useRef, useState } from "react";
import { Clap } from "@/components/audio/Clap";
import { Hat } from "@/components/audio/Hat";
import type { Instrument } from "@/components/audio/Instrument";
import { Kick } from "@/components/audio/Kick";
import { Snare } from "@/components/audio/Snare";

export type Beat = "kick" | "snare" | "hat" | "clap" | Beat[] | false;
export type DeckKit = "A" | "B";

export interface BeatPattern {
	id: string;
	name: string;
	pattern: Beat[]; // Array of 16 beats (4/4 time)
	description: string;
}

export const BEAT_PATTERNS: BeatPattern[] = [
	{
		id: "four-on-floor",
		name: "4 on the Floor",
		pattern: [
			"kick",
			false,
			false,
			false,
			"kick",
			false,
			false,
			false,
			"kick",
			false,
			false,
			false,
			"kick",
			false,
			false,
			false,
		],
		description: "Classic house/techno kick pattern",
	},
	{
		id: "house-groove",
		name: "House Groove",
		pattern: [
			"kick",
			false,
			"hat",
			false,
			["kick", "clap"],
			false,
			"hat",
			false,
			"kick",
			false,
			"hat",
			false,
			["kick", "clap"],
			false,
			"hat",
			false,
		],
		description: "Kick, claps, and crisp off-beat hi-hats",
	},
	{
		id: "four-on-floor-clap",
		name: "4 on the Floor with clap",
		pattern: [
			"kick",
			false,
			false,
			false,
			["kick", "clap"],
			false,
			false,
			false,
			"kick",
			false,
			false,
			false,
			["kick", "clap"],
			false,
			false,
			false,
		],
		description: "4 on the floor with claps",
	},
	{
		id: "dnb",
		name: "Drum & Bass",
		pattern: [
			["kick", "hat"],
			false,
			"hat",
			false,
			["snare", "hat"],
			false,
			"hat",
			false,
			"hat",
			false,
			["kick", "hat"],
			false,
			["snare", "hat"],
			false,
			"hat",
			false,
		],
		description: "2-step DnB break with driving hats",
	},
	{
		id: "uk-garage",
		name: "UK Garage",
		pattern: [
			"kick",
			false,
			"hat",
			false,
			"snare",
			false,
			"hat",
			"kick",
			false,
			false,
			["kick", "hat"],
			false,
			"snare",
			false,
			"hat",
			false,
		],
		description: "Syncopated 2-step kick, snare & hats",
	},
	{
		id: "minimal",
		name: "Minimal",
		pattern: [
			"kick",
			false,
			"hat",
			false,
			false,
			false,
			"hat",
			false,
			"kick",
			false,
			"hat",
			false,
			false,
			false,
			"hat",
			false,
		],
		description: "Sparse kick with steady off-beat hats",
	},
];

export const getComplementaryPattern = (primary: BeatPattern): BeatPattern => {
	const index = BEAT_PATTERNS.findIndex((p) => p.id === primary.id);
	if (index === -1 || BEAT_PATTERNS.length < 2) return primary;
	return BEAT_PATTERNS[(index + 1) % BEAT_PATTERNS.length];
};

export class AudioEngine {
	private audioContext: AudioContext;
	private nextNoteTime = 0;
	private scheduleAheadTime = 0.1; // 100ms scheduling
	private tempo = 120;
	private currentNote = 0;
	private pattern: Beat[] = [];
	private timerWorker: Worker;
	private output: GainNode;
	private lowKillFilter: BiquadFilterNode | null = null;
	private lowKill = false;
	private panner: StereoPannerNode | null = null;
	private pan = 0;
	private playing = false;
	private disposed = false;
	private playbackVersion = 0;
	private scheduledBeats: { beat: number; time: number }[] = [];
	private audibleBeat = 0;
	private audibleStepTime: number | undefined;
	private instruments: Record<"kick" | "snare" | "hat" | "clap", Instrument>;
	private readonly kit: DeckKit;

	constructor(kit: DeckKit = "A") {
		this.kit = kit;
		this.audioContext =
			new //biome-ignore lint/suspicious/noExplicitAny: Need to check for webkitAudioContext
			(window.AudioContext || (window as any).webkitAudioContext)();

		this.createOutput();

		// Create timer worker for precise scheduling
		const workerBlob = new Blob(
			[
				`
      let timerID = null;

      self.onmessage = function(e) {
        if (e.data === "start" && !timerID) {
          timerID = setInterval(() => self.postMessage("tick"), 25);
        } else if (e.data === "stop") {
          clearInterval(timerID);
          timerID = null;
        }
      };
    `,
			],
			{ type: "application/javascript" },
		);

		const workerUrl = URL.createObjectURL(workerBlob);
		try {
			this.timerWorker = new Worker(workerUrl);
		} catch (error) {
			this.lowKillFilter?.disconnect();
			this.output.disconnect();
			this.panner?.disconnect();
			void this.audioContext.close();
			throw error;
		} finally {
			URL.revokeObjectURL(workerUrl);
		}
		this.timerWorker.onmessage = () => {
			this.scheduler();
		};
	}

	private createOutput() {
		this.output = this.audioContext.createGain();
		if (typeof this.audioContext.createStereoPanner === "function") {
			this.panner = this.audioContext.createStereoPanner();
			this.panner.pan.value = this.pan;
			this.output.connect(this.panner);
			this.panner.connect(this.audioContext.destination);
		} else {
			this.panner = null;
			this.output.connect(this.audioContext.destination);
		}

		let instrumentDest: AudioNode = this.output;
		if (typeof this.audioContext.createBiquadFilter === "function") {
			this.lowKillFilter = this.audioContext.createBiquadFilter();
			this.lowKillFilter.type = "highpass";
			this.lowKillFilter.frequency.value = this.lowKill ? 280 : 10;
			this.lowKillFilter.Q.value = Math.SQRT1_2;
			this.lowKillFilter.connect(this.output);
			instrumentDest = this.lowKillFilter;
		} else {
			this.lowKillFilter = null;
		}

		const kick = new Kick(this.audioContext, instrumentDest);
		const snare = new Snare(this.audioContext, instrumentDest);
		const hat = new Hat(this.audioContext, instrumentDest);
		const clap = new Clap(this.audioContext, instrumentDest);

		// Give Deck A and Deck B distinct sonic character so DJs can tell them apart by ear
		if (this.kit === "A") {
			kick.tone = 148;
			kick.decay = 0.3;
			snare.tone = 110;
			hat.tone = 260;
			clap.tone = 125;
		} else {
			kick.tone = 192;
			kick.decay = 0.22;
			kick.fxAmount = 12;
			snare.tone = 155;
			hat.tone = 340;
			hat.decay = 0.075;
			clap.tone = 175;
		}

		this.instruments = { kick, snare, hat, clap };
	}

	setTempo(tempo: number) {
		if (!Number.isFinite(tempo) || tempo <= 0) return;
		this.tempo = tempo;
	}

	setPattern(pattern: Beat[]) {
		this.pattern = pattern;
	}

	setVolume(volume: number) {
		if (Number.isFinite(volume)) {
			this.output.gain.value = Math.max(0, Math.min(1, volume));
		}
	}

	setPan(pan: number) {
		if (!Number.isFinite(pan)) return;
		this.pan = Math.max(-1, Math.min(1, pan));
		if (this.panner) {
			this.panner.pan.value = this.pan;
		}
	}

	setLowKill(enabled: boolean) {
		this.lowKill = enabled;
		if (this.lowKillFilter) {
			const targetFreq = enabled ? 280 : 10;
			if (typeof this.lowKillFilter.frequency.setTargetAtTime === "function") {
				this.lowKillFilter.frequency.setTargetAtTime(
					targetFreq,
					this.audioContext.currentTime,
					0.015,
				);
			} else {
				this.lowKillFilter.frequency.value = targetFreq;
			}
		}
	}

	nudge(seconds: number) {
		if (!this.playing || !Number.isFinite(seconds)) return;
		const lastStep =
			this.scheduledBeats[this.scheduledBeats.length - 1]?.time ??
			this.audibleStepTime;
		if (lastStep === undefined) return;
		const step = 15 / this.tempo;
		const earliest = Math.max(
			this.audioContext.currentTime,
			lastStep + step / 2,
		);
		const latest = Math.max(earliest, lastStep + step * 1.5);
		this.nextNoteTime = Math.min(
			latest,
			Math.max(earliest, this.nextNoteTime + seconds),
		);
	}

	// Fraction of a quarter note elapsed on the audible beat grid.
	getBeatPhase(): number | undefined {
		if (!this.playing || this.audioContext.state !== "running") return;
		const now = this.audioContext.currentTime;
		this.getCurrentBeat();
		if (this.audibleStepTime === undefined) return;
		const next = this.scheduledBeats[0]?.time ?? this.nextNoteTime;
		if (next <= now) return;
		const progress =
			(now - this.audibleStepTime) / (next - this.audibleStepTime);
		return ((this.audibleBeat % 4) + progress) / 4;
	}

	private nextNote() {
		const secondsPerBeat = 60.0 / this.tempo;
		this.nextNoteTime += 0.25 * secondsPerBeat; // 16th note
		this.currentNote = (this.currentNote + 1) % this.pattern.length;
	}

	private scheduleBeat(beat: Beat, time: number) {
		if (Array.isArray(beat)) {
			for (const part of beat) this.scheduleBeat(part, time);
		} else if (typeof beat === "string") {
			this.instruments[beat]?.trigger(time);
		}
	}

	private scheduleNote(beatNumber: number, time: number) {
		this.scheduledBeats.push({ beat: beatNumber, time });
		const beat = this.pattern[beatNumber];
		if (Array.isArray(beat)) {
			beat.forEach((b) => this.scheduleBeat(b, time));
			return;
		}
		this.scheduleBeat(beat, time);
	}

	private scheduler() {
		if (!this.playing || this.disposed || !this.pattern.length) return;
		// Skip missed notes after a suspended/background tab instead of playing a burst.
		if (this.nextNoteTime < this.audioContext.currentTime) {
			const step = 15 / this.tempo;
			const missed = Math.ceil(
				(this.audioContext.currentTime - this.nextNoteTime) / step,
			);
			this.currentNote = (this.currentNote + missed) % this.pattern.length;
			this.nextNoteTime += missed * step;
		}
		this.getCurrentBeat();
		while (
			this.nextNoteTime <
			this.audioContext.currentTime + this.scheduleAheadTime
		) {
			this.scheduleNote(this.currentNote, this.nextNoteTime);
			this.nextNote();
		}
	}

	async prepare(): Promise<boolean> {
		if (this.disposed) return false;
		if (this.audioContext.state !== "running") await this.audioContext.resume();
		return !this.disposed && this.audioContext.state === "running";
	}

	async start(): Promise<boolean> {
		if (this.disposed || !this.pattern.length) return false;
		if (this.playing) this.stop();
		const version = ++this.playbackVersion;
		try {
			if (!(await this.prepare())) return false;
			if (this.disposed || version !== this.playbackVersion) return false;
			this.playing = true;
			this.currentNote = 0;
			this.scheduledBeats = [];
			this.nextNoteTime = this.audioContext.currentTime;
			this.scheduler();
			this.timerWorker.postMessage("start");
			return true;
		} catch (error) {
			this.stop();
			console.error("Failed to start audio engine:", error);
			return false;
		}
	}

	stop() {
		++this.playbackVersion;
		this.playing = false;
		this.timerWorker.postMessage("stop");
		this.scheduledBeats = [];
		this.audibleBeat = 0;
		this.audibleStepTime = undefined;
		// Disconnect queued notes and tails, including when immediately cueing again.
		const volume = this.output.gain.value;
		this.lowKillFilter?.disconnect();
		this.output.disconnect();
		this.panner?.disconnect();
		if (!this.disposed) {
			this.createOutput();
			this.setVolume(volume);
		}
	}

	getCurrentBeat(): number {
		while (this.scheduledBeats[0]?.time <= this.audioContext.currentTime) {
			const step = this.scheduledBeats.shift();
			this.audibleBeat = step.beat;
			this.audibleStepTime = step.time;
		}
		return this.audibleBeat;
	}

	dispose() {
		if (this.disposed) return;
		this.disposed = true;
		this.stop();
		this.timerWorker.terminate();
		void this.audioContext.close();
	}
}

export const useAudioEngine = (kit: DeckKit = "A") => {
	const audioEngineRef = useRef<AudioEngine | null>(null);
	const playbackVersion = useRef(0);
	const [error, setError] = useState<string | null>(null);
	const [isPlaying, setIsPlaying] = useState(false);
	const [currentBeat, setCurrentBeat] = useState(0);

	useEffect(() => {
		try {
			audioEngineRef.current = new AudioEngine(kit);
		} catch {
			setError(
				"Audio is unavailable in this browser. Check your audio permissions or try another browser.",
			);
		}

		return () => {
			++playbackVersion.current;
			audioEngineRef.current?.dispose();
			audioEngineRef.current = null;
		};
	}, [kit]);

	useEffect(() => {
		let animationFrameId: number;

		const updateBeat = () => {
			if (audioEngineRef.current) {
				setCurrentBeat(audioEngineRef.current.getCurrentBeat());
			}
			if (isPlaying) {
				animationFrameId = requestAnimationFrame(updateBeat);
			}
		};

		if (isPlaying) {
			updateBeat();
		}

		return () => {
			if (animationFrameId) {
				cancelAnimationFrame(animationFrameId);
			}
		};
	}, [isPlaying]);

	const prepare = useCallback(async () => {
		const engine = audioEngineRef.current;
		if (!engine) return false;
		try {
			const ready = await engine.prepare();
			if (audioEngineRef.current === engine)
				setError(
					ready
						? null
						: "Audio could not start. Check your browser's audio permissions and try again.",
				);
			return ready;
		} catch {
			if (audioEngineRef.current === engine)
				setError(
					"Audio could not start. Check your browser's audio permissions and try again.",
				);
			return false;
		}
	}, []);

	const start = useCallback(async () => {
		const engine = audioEngineRef.current;
		const version = ++playbackVersion.current;
		if (!engine) return;
		const playing = await engine.start();
		if (
			audioEngineRef.current !== engine ||
			version !== playbackVersion.current
		)
			return;
		setIsPlaying(playing);
		setError(
			playing
				? null
				: "Audio could not start. Check your browser's audio permissions and try again.",
		);
	}, []);

	const stop = useCallback(() => {
		++playbackVersion.current;
		if (audioEngineRef.current) {
			audioEngineRef.current.stop();
			setIsPlaying(false);
			setCurrentBeat(0);
		}
	}, []);

	return {
		error,
		prepare,
		isPlaying,
		currentBeat,
		start,
		stop,
		getBeatPhase: useCallback(() => audioEngineRef.current?.getBeatPhase(), []),
		nudge: useCallback(
			(seconds: number) => audioEngineRef.current?.nudge(seconds),
			[],
		),
		setTempo: useCallback(
			(tempo: number) => audioEngineRef.current?.setTempo(tempo),
			[],
		),
		setPattern: useCallback(
			(pattern: Beat[]) => audioEngineRef.current?.setPattern(pattern),
			[],
		),
		setVolume: useCallback(
			(volume: number) => audioEngineRef.current?.setVolume(volume),
			[],
		),
		setPan: useCallback(
			(pan: number) => audioEngineRef.current?.setPan(pan),
			[],
		),
		setLowKill: useCallback(
			(enabled: boolean) => audioEngineRef.current?.setLowKill(enabled),
			[],
		),
	};
};
