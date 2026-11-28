import type { Instrument } from "@/components/audio/Instrument";

export class Kick implements Instrument {
	private ctx: AudioContext;
	public tone: number;
	public decay: number;
	private osc: OscillatorNode;
	private gain: GainNode;
	public volume: number;
	private distortion: WaveShaperNode;
	private distortionCurve: Float32Array;
	private distortionAmount: number;
	public fxAmount: number;

	constructor(
		ctx: AudioContext,
		private readonly destination: AudioNode = ctx.destination,
	) {
		this.ctx = ctx;
		this.tone = 155;
		this.decay = 0.28;
		this.volume = 1;
		this.fxAmount = 0;
	}

	makeDistortionCurve(amount: number) {
		const k = amount / 4;
		const nSamples = 44100;
		const curve = new Float32Array(nSamples);
		const deg = Math.PI / 180;
		for (let i = 0; i < nSamples; ++i) {
			const x = (i * 2) / nSamples - 1;
			curve[i] = ((3 + k) * x * 20 * deg) / (Math.PI + k * Math.abs(x));
		}
		return curve;
	}

	setup() {
		this.osc = this.ctx.createOscillator();
		this.osc.type = "sine";
		this.gain = this.ctx.createGain();
		this.distortion = this.ctx.createWaveShaper();
		if (!this.distortionCurve || this.distortionAmount !== this.fxAmount) {
			this.distortionCurve = this.makeDistortionCurve(this.fxAmount);
			this.distortionAmount = this.fxAmount;
		}
		this.distortion.curve = this.distortionCurve;

		this.osc.connect(this.gain);
		this.gain.connect(this.distortion);
		this.distortion.connect(this.destination);
	}

	trigger(time: number) {
		if (this.volume === 0) {
			return;
		}
		this.setup();

		// Tight 3ms attack transient for crisp, audible beat alignment
		this.osc.frequency.setValueAtTime(this.tone, time);
		this.osc.frequency.exponentialRampToValueAtTime(38, time + 0.075);
		this.osc.frequency.exponentialRampToValueAtTime(24, time + this.decay);

		this.gain.gain.setValueAtTime(0, time);
		this.gain.gain.linearRampToValueAtTime(this.volume, time + 0.003);
		this.gain.gain.exponentialRampToValueAtTime(
			0.01 * this.volume,
			time + this.decay,
		);
		this.gain.gain.linearRampToValueAtTime(0, time + this.decay + 0.015);

		const nodes = [this.osc, this.gain, this.distortion];
		this.osc.onended = () => {
			for (const node of nodes) node.disconnect();
		};
		this.osc.start(time);

		this.osc.stop(time + this.decay + 0.02);
	}

	setVolume = (vol: number) => {
		this.volume = vol;
	};
}
