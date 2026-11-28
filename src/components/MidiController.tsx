import {
	AlertTriangle,
	ExternalLink,
	Gamepad2,
	Zap,
	ZapOff,
} from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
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

	return (
		<Card className="p-4">
			<div className="space-y-4">
				<div className="flex items-center gap-2">
					<Gamepad2 className="w-5 h-5" />
					<h3 className="font-semibold">MIDI Controller</h3>
					{isSupported && isConnected ? (
						<Badge variant="default" className="bg-success">
							<Zap className="w-3 h-3 mr-1" />
							Connected
						</Badge>
					) : isSupported ? (
						<Badge variant="destructive">
							<ZapOff className="w-3 h-3 mr-1" />
							Disconnected
						</Badge>
					) : (
						<Badge variant="destructive">
							<AlertTriangle className="w-3 h-3 mr-1" />
							Unsupported
						</Badge>
					)}
				</div>

				{!isSupported && (
					<Alert variant="destructive">
						<AlertTriangle className="h-4 w-4" />
						<AlertDescription>
							<strong>Web MIDI API not supported</strong>
							<div className="mt-2 text-sm">
								Your browser doesn't support the Web MIDI API. Use a current
								browser with Web MIDI support, such as Chrome, Edge, Firefox, or
								Opera. You can still practice using the on-screen controls.
								<div className="mt-2 flex items-center gap-1 text-xs">
									<span>
										Availability depends on your browser and operating system.
									</span>
									<a
										href="https://caniuse.com/midi"
										target="_blank"
										rel="noopener noreferrer"
										className="inline-flex items-center gap-1 text-blue-500 hover:text-blue-600 underline"
									>
										Learn more
										<ExternalLink className="w-3 h-3" />
									</a>
								</div>
							</div>
						</AlertDescription>
					</Alert>
				)}

				{mappingError && (
					<Alert variant="destructive">
						<AlertDescription>{mappingError}</AlertDescription>
					</Alert>
				)}

				{isSupported && (
					<>
						{midiDevices.length > 0 && (
							<div className="space-y-2">
								<label htmlFor="midi-device" className="text-sm font-medium">
									Select Device
								</label>
								<Select
									value={selectedDevice?.id ?? ""}
									onValueChange={handleDeviceSelection}
								>
									<SelectTrigger id="midi-device">
										<SelectValue placeholder="Choose a MIDI device" />
									</SelectTrigger>
									<SelectContent>
										{midiDevices
											.filter((device) => device.input?.state === "connected")
											.map((device) => (
												<SelectItem key={device.id} value={device.id}>
													{device.name} ({device.state})
												</SelectItem>
											))}
									</SelectContent>
								</Select>
							</div>
						)}

						{selectedDevice && (
							<div className="space-y-2">
								<div className="text-sm">
									<strong>Active Device:</strong> {selectedDevice.name}
								</div>
							</div>
						)}

						{selectedDevice && midiMappings.length > 0 && (
							<div className="space-y-2">
								<label htmlFor="midi-mapping" className="text-sm font-medium">
									Select Mapping
								</label>
								<Select onValueChange={loadMapping} value={selectedMapping}>
									<SelectTrigger id="midi-mapping">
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
								<p className="text-xs text-muted-foreground">
									Listed mappings pass an automated load check. Hardware
									behavior varies by controller.
								</p>
							</div>
						)}

						{midiMapping && (
							<div className="text-xs text-muted-foreground">
								{midiMapping.info.description && (
									<div className="mt-1">{midiMapping.info.description}</div>
								)}
							</div>
						)}

						{isConnected && !props.gameStarted && (
							<Alert>
								<AlertTriangle className="h-4 w-4" />
								<AlertDescription>
									<strong>Setup Required:</strong> Before starting, please set
									your controller to the initial position:
									<ul className="mt-1 ml-4 list-disc text-xs">
										<li>Move both volume faders to maximum position</li>
										<li>Center both tempo/pitch faders (0% position)</li>
										<li>Set crossfader to center position</li>
									</ul>
								</AlertDescription>
							</Alert>
						)}
					</>
				)}
			</div>
		</Card>
	);
};
