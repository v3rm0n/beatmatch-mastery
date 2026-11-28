import {
	AlertTriangle,
	ChevronDown,
	ChevronUp,
	ExternalLink,
	SlidersHorizontal,
} from "lucide-react";
import { useState } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";
import {
	type MidiControllerCallbacks,
	useMidiController,
} from "@/hooks/use-midi-controller";
import { cn } from "@/lib/utils";

interface MidiControllerProps extends MidiControllerCallbacks {
	gameStarted: boolean;
}

export const MidiController = (props: MidiControllerProps) => {
	const {
		mappingError,
		selectedMapping,
		midiDevices,
		midiMapping,
		midiMappings,
		selectedDevice,
		isConnected,
		handleDeviceSelection,
		loadMapping,
		isSupported,
	} = useMidiController(props);

	const [manualOpen, setManualOpen] = useState(false);
	const isOpen =
		manualOpen ||
		Boolean(mappingError) ||
		(isConnected && !midiMapping && !props.gameStarted);

	const connectedDevices = midiDevices.filter(
		(device) => device.input?.state === "connected",
	);

	return (
		<div className="rounded-xl border border-white/[0.08] bg-card/80 shadow-[inset_0_1px_0_rgba(255,255,255,0.03)]">
			<button
				type="button"
				onClick={() => setManualOpen((prev) => !prev)}
				aria-expanded={isOpen}
				className="flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left transition-colors hover:bg-white/[0.02]"
			>
				<div className="flex min-w-0 items-center gap-2.5">
					<SlidersHorizontal className="h-4 w-4 shrink-0 text-muted-foreground" />
					<span className="hardware-label text-foreground/85">
						MIDI Controller
					</span>
					<span className="h-3 w-px bg-white/10" aria-hidden="true" />
					<span className="flex min-w-0 items-center gap-2 text-xs text-muted-foreground">
						<span
							className={cn(
								"h-2 w-2 shrink-0 rounded-full",
								isSupported && isConnected
									? "bg-success shadow-[0_0_6px_hsl(var(--success))]"
									: "bg-white/20",
							)}
						/>
						<span className="truncate">
							{!isSupported
								? "Web MIDI unavailable in this browser"
								: isConnected && selectedDevice
									? `${selectedDevice.name}${midiMapping ? ` · ${midiMapping.info.name}` : ""}`
									: connectedDevices.length > 0
										? `${connectedDevices.length} device${connectedDevices.length === 1 ? "" : "s"} detected`
										: "No hardware connected — using on-screen controls"}
						</span>
					</span>
				</div>

				<span className="flex shrink-0 items-center gap-1 font-mono text-[11px] uppercase tracking-wider text-muted-foreground">
					{isOpen ? "Hide" : "Setup"}
					{isOpen ? (
						<ChevronUp className="h-3.5 w-3.5" />
					) : (
						<ChevronDown className="h-3.5 w-3.5" />
					)}
				</span>
			</button>

			{isOpen && (
				<div className="space-y-4 border-t border-white/[0.06] px-4 py-4">
					{!isSupported && (
						<div className="flex items-start gap-3 rounded-lg border border-white/10 bg-[#12141a] p-3 text-xs text-muted-foreground">
							<AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
							<div className="space-y-1">
								<p className="font-medium text-foreground">
									Web MIDI API not supported
								</p>
								<p>
									Use Chrome, Edge, Firefox, or Opera to connect a hardware DJ
									controller. You can practice with the on-screen decks in any
									browser.{" "}
									<a
										href="https://caniuse.com/midi"
										target="_blank"
										rel="noopener noreferrer"
										className="inline-flex items-center gap-1 text-primary underline underline-offset-2 hover:brightness-110"
									>
										Browser support
										<ExternalLink className="h-3 w-3" />
									</a>
								</p>
							</div>
						</div>
					)}

					{mappingError && (
						<Alert variant="destructive">
							<AlertDescription>{mappingError}</AlertDescription>
						</Alert>
					)}

					{isSupported && (
						<>
							{connectedDevices.length === 0 ? (
								<p className="text-xs text-muted-foreground">
									Plug in a USB MIDI DJ controller to map its jog wheels, pitch
									faders, and crossfader automatically via Mixxx presets.
								</p>
							) : (
								<div className="grid gap-4 sm:grid-cols-2">
									<div className="space-y-1.5">
										<label
											htmlFor="midi-device"
											className="hardware-label block"
										>
											MIDI Device
										</label>
										<Select
											value={selectedDevice?.id ?? ""}
											onValueChange={handleDeviceSelection}
										>
											<SelectTrigger id="midi-device" className="bg-[#0e1014]">
												<SelectValue placeholder="Choose a MIDI device" />
											</SelectTrigger>
											<SelectContent>
												{connectedDevices.map((device) => (
													<SelectItem key={device.id} value={device.id}>
														{device.name} ({device.state})
													</SelectItem>
												))}
											</SelectContent>
										</Select>
									</div>

									{selectedDevice && midiMappings.length > 0 && (
										<div className="space-y-1.5">
											<label
												htmlFor="midi-mapping"
												className="hardware-label block"
											>
												Controller Mapping
											</label>
											<Select
												onValueChange={loadMapping}
												value={selectedMapping}
											>
												<SelectTrigger
													id="midi-mapping"
													className="bg-[#0e1014]"
												>
													<SelectValue placeholder="Choose a controller mapping" />
												</SelectTrigger>
												<SelectContent>
													{midiMappings.map((mapping) => (
														<SelectItem
															key={mapping.filename}
															value={mapping.filename}
														>
															{mapping.name}
														</SelectItem>
													))}
												</SelectContent>
											</Select>
											<p className="text-[11px] text-muted-foreground">
												Listed mappings pass an automated load check; hardware
												behavior varies by controller.
											</p>
										</div>
									)}
								</div>
							)}

							{midiMapping?.info.description && (
								<p className="text-xs text-muted-foreground">
									{midiMapping.info.description}
								</p>
							)}

							{isConnected && !props.gameStarted && (
								<div className="rounded-lg border border-primary/25 bg-primary/[0.06] px-3.5 py-2.5 text-xs text-foreground/90">
									<span className="font-semibold text-primary">
										Pre-flight check:
									</span>{" "}
									Set both volume faders to max, center both tempo faders (0%),
									and center the crossfader before starting.
								</div>
							)}
						</>
					)}
				</div>
			)}
		</div>
	);
};
