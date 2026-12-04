<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<canvas v-if="enabled" ref="canvasEl" :class="$style.canvas" aria-hidden="true"></canvas>
</template>

<script lang="ts" setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { prefer } from '@/preferences.js';
import { i18n } from '@/i18n.js';
import * as os from '@/os.js';

const enabled = computed(() => prefer.s.ambientBackground);

const canvasEl = ref<HTMLCanvasElement | null>(null);

let ctx: CanvasRenderingContext2D | null = null;
let rafId: number | null = null;
let mounted = false;
let lastFrame = 0;
let palette = {
	bg: 'rgb(6, 9, 17)',
	accent: 'rgb(34, 211, 238)',
	mention: 'rgb(167, 139, 250)',
	renote: 'rgb(52, 211, 153)',
	link: 'rgb(103, 232, 249)',
};
let resizeObserver: ResizeObserver | null = null;
let themeObserver: MutationObserver | null = null;
let colorRefreshTimer: number | null = null;

let audioStream: MediaStream | null = null;
let audioContext: AudioContext | null = null;
let analyser: AnalyserNode | null = null;
let audioData: Uint8Array<ArrayBuffer> | null = null;
let audioActive = false;
let audioRequestId = 0;

const blobs = [
	{ colorIndex: 0, phase: 0.2, speed: 0.13, x: 0.18, y: 0.28, radius: 0.34, wobble: 0.12 },
	{ colorIndex: 1, phase: 2.4, speed: 0.09, x: 0.76, y: 0.2, radius: 0.3, wobble: 0.16 },
	{ colorIndex: 2, phase: 4.2, speed: 0.11, x: 0.58, y: 0.7, radius: 0.42, wobble: 0.1 },
	{ colorIndex: 3, phase: 1.3, speed: 0.07, x: 0.26, y: 0.78, radius: 0.28, wobble: 0.18 },
	{ colorIndex: 0, phase: 5.1, speed: 0.06, x: 0.88, y: 0.64, radius: 0.24, wobble: 0.14 },
];

function readPalette() {
	const style = getComputedStyle(window.document.documentElement);
	const read = (name: string, fallback: string) => style.getPropertyValue(name).trim() || fallback;
	return {
		bg: read('--MI_THEME-bg', 'rgb(6, 9, 17)'),
		accent: read('--MI_THEME-accent', 'rgb(34, 211, 238)'),
		mention: read('--MI_THEME-mention', 'rgb(167, 139, 250)'),
		renote: read('--MI_THEME-renote', 'rgb(52, 211, 153)'),
		link: read('--MI_THEME-link', 'rgb(103, 232, 249)'),
	};
}

function refreshPalette() {
	palette = readPalette();
}

function isDarkColor(color: string) {
	const match = color.match(/(\d+(?:\.\d+)?)/g);
	if (match == null || match.length < 3) return true;
	const r = Number(match[0]);
	const g = Number(match[1]);
	const b = Number(match[2]);
	return (r * 299 + g * 587 + b * 114) / 1000 < 128;
}

function resizeCanvas() {
	const canvas = canvasEl.value;
	if (!canvas) return;
	const dpr = Math.min(window.devicePixelRatio || 1, 2);
	const width = Math.max(1, Math.floor(window.innerWidth * dpr));
	const height = Math.max(1, Math.floor(window.innerHeight * dpr));
	if (canvas.width !== width || canvas.height !== height) {
		canvas.width = width;
		canvas.height = height;
	}
	ctx = canvas.getContext('2d', { alpha: true });
	if (ctx) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

function getAudioEnergy(): number {
	if (!audioActive || analyser == null || audioData == null) return 0.18;
	analyser.getByteFrequencyData(audioData);
	let bass = 0;
	let mid = 0;
	const len = audioData.length;
	for (let i = 0; i < len; i++) {
		const value = audioData[i] / 255;
		if (i < len * 0.18) bass += value;
		else if (i < len * 0.55) mid += value;
	}
	bass /= Math.max(1, len * 0.18);
	mid /= Math.max(1, len * 0.37);
	return Math.min(1, bass * 0.9 + mid * 0.25);
}

function drawFrame(time: number) {
	const canvas = canvasEl.value;
	if (!ctx || !canvas) return;
	const width = window.innerWidth;
	const height = window.innerHeight;
	const seconds = time / 1000;
	const energy = getAudioEnergy();
	const breathe = 0.5 + Math.sin(seconds * 0.45) * 0.5;
	const intensity = Math.min(1, energy + 0.08);
	const colors = [palette.accent, palette.mention, palette.renote, palette.link];

	ctx.globalCompositeOperation = 'source-over';
	ctx.globalAlpha = 1;
	ctx.fillStyle = palette.bg;
	ctx.fillRect(0, 0, width, height);

	const dark = isDarkColor(palette.bg);
	ctx.globalCompositeOperation = dark ? 'lighter' : 'source-over';
	for (const blob of blobs) {
		const driftX = Math.sin(seconds * blob.speed + blob.phase) * blob.wobble;
		const driftY = Math.cos(seconds * blob.speed * 0.8 + blob.phase) * blob.wobble * 0.7;
		const x = (blob.x + driftX) * width;
		const y = (blob.y + driftY) * height;
		const radius = Math.min(width, height) * blob.radius * (0.72 + intensity * 0.5 + breathe * 0.06);
		const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius);
		gradient.addColorStop(0, colors[blob.colorIndex % colors.length]);
		gradient.addColorStop(0.45, colors[blob.colorIndex % colors.length]);
		gradient.addColorStop(1, 'transparent');
		ctx.globalAlpha = (dark ? 0.22 : 0.38) + intensity * 0.12;
		ctx.fillStyle = gradient;
		ctx.beginPath();
		ctx.arc(x, y, radius, 0, Math.PI * 2);
		ctx.fill();
	}

	// Thin luminous ribbons make the motion legible even on small screens.
	ctx.globalCompositeOperation = dark ? 'screen' : 'source-over';
	ctx.globalAlpha = (dark ? 0.12 : 0.22) + intensity * 0.07;
	for (let layer = 0; layer < 3; layer++) {
		const yBase = height * (0.26 + layer * 0.24);
		const amplitude = height * (0.035 + layer * 0.018) * (0.7 + intensity);
		ctx.beginPath();
		for (let x = 0; x <= width; x += 24) {
			const y = yBase + Math.sin(x / width * Math.PI * 2 + seconds * (0.22 + layer * 0.08) + layer) * amplitude;
			if (x === 0) ctx.moveTo(x, y);
			else ctx.lineTo(x, y);
		}
		ctx.strokeStyle = colors[(layer + 1) % colors.length];
		ctx.lineWidth = 1;
		ctx.stroke();
	}

	ctx.globalCompositeOperation = 'source-over';
	ctx.globalAlpha = 1;
}

function stopLoop() {
	if (rafId != null) {
		cancelAnimationFrame(rafId);
		rafId = null;
	}
}

function startLoop() {
	if (!enabled.value || !canvasEl.value || rAFDisabled()) return;
	stopLoop();
	const tick = (time: number) => {
		if (!enabled.value || window.document.hidden) {
			rafId = null;
			return;
		}
		if (time - lastFrame >= 33) {
			lastFrame = time;
			drawFrame(time);
		}
		rafId = requestAnimationFrame(tick);
	};
	rafId = requestAnimationFrame(tick);
}

function rAFDisabled() {
	return !prefer.s.animation;
}

function drawStatic() {
	drawFrame(0);
}

function onVisibilityChange() {
	if (window.document.hidden) {
		stopLoop();
	} else {
		startLoop();
	}
}

function onAudioTrackEnded() {
	stopAudio();
	prefer.commit('ambientBackgroundAudio', false);
}

async function startAudio() {
	if (audioActive) return;
	if (!navigator.mediaDevices) throw new Error('mediaDevices unavailable');

	const source = prefer.s.ambientBackgroundAudioSource;
	let stream: MediaStream;
	if (source === 'display') {
		if (navigator.mediaDevices.getDisplayMedia == null) throw new Error('display capture unavailable');
		stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true });
		if (stream.getAudioTracks().length === 0) {
			stream.getTracks().forEach(track => track.stop());
			throw new Error('no audio track');
		}
		stream.getVideoTracks().forEach(track => track.stop());
	} else {
		stream = await navigator.mediaDevices.getUserMedia({
			audio: {
				echoCancellation: false,
				noiseSuppression: false,
				autoGainControl: false,
			},
		});
	}

	audioStream = stream;
	const context = new AudioContext();
	audioContext = context;
	await context.resume();
	const sourceNode = context.createMediaStreamSource(stream);
	const nextAnalyser = context.createAnalyser();
	nextAnalyser.fftSize = 256;
	nextAnalyser.smoothingTimeConstant = 0.82;
	sourceNode.connect(nextAnalyser);
	analyser = nextAnalyser;
	audioData = new Uint8Array(new ArrayBuffer(nextAnalyser.frequencyBinCount));
	audioActive = true;
	stream.getTracks().forEach(track => track.addEventListener('ended', onAudioTrackEnded, { once: true }));
}

function stopAudio() {
	audioActive = false;
	analyser = null;
	audioData = null;
	if (audioStream) {
		audioStream.getTracks().forEach(track => track.stop());
		audioStream = null;
	}
	if (audioContext) {
		void audioContext.close().catch(() => {});
		audioContext = null;
	}
}

async function syncAudio() {
	if (!mounted) return;
	const requestId = ++audioRequestId;
	if (!enabled.value || !prefer.s.ambientBackgroundAudio) {
		stopAudio();
		return;
	}
	stopAudio();
	try {
		await startAudio();
		if (requestId !== audioRequestId || !enabled.value || !prefer.s.ambientBackgroundAudio) {
			stopAudio();
		}
	} catch {
		stopAudio();
		if (requestId !== audioRequestId) return;
		prefer.commit('ambientBackgroundAudio', false);
		os.alert({
			type: 'error',
			text: i18n.ts._ambientBackground.audioDenied,
		});
	}
}

function syncDocumentFlag() {
	const root = window.document.documentElement;
	if (enabled.value) {
		root.dataset.ambientBackground = 'true';
	} else {
		delete root.dataset.ambientBackground;
	}
}

function applyEnabledState() {
	syncDocumentFlag();
	resizeCanvas();
	if (!enabled.value) {
		stopLoop();
		return;
	}
	refreshPalette();
	if (rAFDisabled()) {
		drawStatic();
	} else {
		startLoop();
	}
}

onMounted(() => {
	mounted = true;
	resizeCanvas();
	applyEnabledState();
	window.addEventListener('resize', applyEnabledState, { passive: true });
	window.document.addEventListener('visibilitychange', onVisibilityChange);
	resizeObserver = new ResizeObserver(() => {
		resizeCanvas();
		if (rAFDisabled()) drawStatic();
	});
	if (canvasEl.value) resizeObserver.observe(canvasEl.value);
	themeObserver = new MutationObserver(() => {
		if (colorRefreshTimer != null) return;
		colorRefreshTimer = window.setTimeout(() => {
			colorRefreshTimer = null;
			refreshPalette();
			if (rAFDisabled()) drawStatic();
		}, 80);
	});
	themeObserver.observe(window.document.documentElement, { attributes: true, attributeFilter: ['style', 'class', 'data-theme', 'data-ui-style'] });
	if (prefer.s.ambientBackgroundAudio) void syncAudio();
});

onBeforeUnmount(() => {
	mounted = false;
	delete window.document.documentElement.dataset.ambientBackground;
	stopLoop();
	stopAudio();
	window.removeEventListener('resize', applyEnabledState);
	window.document.removeEventListener('visibilitychange', onVisibilityChange);
	resizeObserver?.disconnect();
	themeObserver?.disconnect();
	if (colorRefreshTimer != null) window.clearTimeout(colorRefreshTimer);
});

watch(enabled, async () => {
	await nextTick();
	applyEnabledState();
}, { flush: 'post' });

watch(() => prefer.s.animation, () => {
	applyEnabledState();
});

watch(() => [prefer.s.ambientBackgroundAudio, prefer.s.ambientBackgroundAudioSource], () => {
	void syncAudio();
});
</script>

<style lang="scss" module>
.canvas {
	position: fixed;
	inset: 0;
	width: 100%;
	height: 100%;
	z-index: -1;
	display: block;
	pointer-events: none;
}
</style>
