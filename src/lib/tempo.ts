export const generateRandomTempo = (
	baseTempo: number,
	maxBpmVariation: number,
	minDelta = 0.5,
): number => {
	const min = Math.max(60, baseTempo - maxBpmVariation);
	const max = Math.min(200, baseTempo + maxBpmVariation);

	// Exclude the trivial deadzone around baseTempo when valid range exists.
	const lowerMax = Math.min(max, baseTempo - minDelta);
	const upperMin = Math.max(min, baseTempo + minDelta);
	const lowerSpan = Math.max(0, lowerMax - min);
	const upperSpan = Math.max(0, max - upperMin);
	const totalSpan = lowerSpan + upperSpan;

	if (totalSpan > 0) {
		const pick = Math.random() * totalSpan;
		const raw = pick < lowerSpan ? min + pick : upperMin + (pick - lowerSpan);
		const rounded = Math.round(raw * 10) / 10;
		return Math.max(min, Math.min(max, rounded));
	}

	return Math.round((Math.random() * (max - min) + min) * 10) / 10;
};
