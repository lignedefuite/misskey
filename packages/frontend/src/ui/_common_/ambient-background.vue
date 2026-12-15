<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div v-if="wallpaper" :class="$style.wallpaper" :style="wallpaperStyle" aria-hidden="true"></div>
<canvas v-if="ambientEnabled" ref="canvasEl" :class="$style.canvas" aria-hidden="true"></canvas>
</template>

<script lang="ts" setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { prefer } from '@/preferences.js';
import { i18n } from '@/i18n.js';
import * as os from '@/os.js';

/*
 * The fragment shader below is adapted from ChromaFlow by Lucien van Wyk,
 * licensed under the MIT License. The original is a Wallpaper Engine web
 * wallpaper: https://steamcommunity.com/sharedfiles/filedetails/?id=3708533048
 */

const props = withDefaults(defineProps<{
	wallpaper?: string | null;
}>(), {
	wallpaper: null,
});

const ambientEnabled = computed(() => prefer.r.ambientBackground.value && props.wallpaper == null);
const surfaceEnabled = computed(() => prefer.r.ambientBackground.value || props.wallpaper != null);
const wallpaperStyle = computed(() => props.wallpaper == null ? {} : { backgroundImage: `url(${JSON.stringify(props.wallpaper)})` });

const canvasEl = ref<HTMLCanvasElement | null>(null);

let gl: WebGLRenderingContext | null = null;
let program: WebGLProgram | null = null;
let uniformTime: WebGLUniformLocation | null = null;
let uniformResolution: WebGLUniformLocation | null = null;
let uniformColor1: WebGLUniformLocation | null = null;
let uniformColor2: WebGLUniformLocation | null = null;
let uniformColor3: WebGLUniformLocation | null = null;
let uniformColor4: WebGLUniformLocation | null = null;
let uniformAudioBass: WebGLUniformLocation | null = null;
let uniformAudioMid: WebGLUniformLocation | null = null;
let uniformMoveAudio: WebGLUniformLocation | null = null;
let uniformLightAudio: WebGLUniformLocation | null = null;
let uniformLightIntensity: WebGLUniformLocation | null = null;
let uniformLightMode: WebGLUniformLocation | null = null;
let uniformPageAlpha: WebGLUniformLocation | null = null;
let uniformPageColor: WebGLUniformLocation | null = null;

let rafId: number | null = null;
let mounted = false;
let shaderTime = 0.0;
let currentBass = 0.0;
let currentMid = 0.0;
let targetBass = 0.0;
let targetMid = 0.0;

let palette = {
	bg: 'rgb(6, 9, 17)',
	accent: 'rgb(34, 211, 238)',
	mention: 'rgb(167, 139, 250)',
	renote: 'rgb(52, 211, 153)',
	fg: 'rgb(249, 249, 249)',
};
let shaderColors: [number[], number[], number[], number[]] = [
	[1, 1, 1],
	[0.055, 0.055, 0.055],
	[0.129, 0.129, 0.129],
	[0, 0, 0],
];
let pageColor: number[] = [1, 1, 1];

let fallbackCtx: CanvasRenderingContext2D | null = null;
let resizeObserver: ResizeObserver | null = null;
let themeObserver: MutationObserver | null = null;
let colorRefreshTimer: number | null = null;

let audioStream: MediaStream | null = null;
let audioContext: AudioContext | null = null;
let analyser: AnalyserNode | null = null;
let audioData: Uint8Array<ArrayBuffer> | null = null;
let audioActive = false;
let audioRequestId = 0;

const vertexSource = `
attribute vec2 position;
void main() {
	gl_Position = vec4(position, 0.0, 1.0);
}
`;

const fragmentSource = `
precision highp float;
uniform float u_time;
uniform vec2 u_resolution;

uniform vec3 u_color1;
uniform vec3 u_color2;
uniform vec3 u_color3;
uniform vec3 u_color4;

uniform float u_audio_bass;
uniform float u_audio_mid;

uniform float u_move_audio;
uniform float u_light_audio;
uniform float u_light_intensity;
uniform float u_light_mode;
uniform float u_page_alpha;
uniform vec3 u_page_color;

const float scale = 0.4;
const float ax = 5.0;
const float ay = 7.0;
const float az = 9.0;
const float aw = 13.0;
const float bx = 1.0;
const float by = 1.0;

vec3 rgb2hsl(vec3 c) {
	float maxC = max(max(c.r, c.g), c.b);
	float minC = min(min(c.r, c.g), c.b);
	float h = 0.0;
	float s = 0.0;
	float l = (maxC + minC) * 0.5;
	float d = maxC - minC;
	if (d > 0.00001) {
		s = l > 0.5 ? d / (2.0 - maxC - minC) : d / (maxC + minC);
		if (maxC == c.r) {
			h = (c.g - c.b) / d + (c.g < c.b ? 6.0 : 0.0);
		} else if (maxC == c.g) {
			h = (c.b - c.r) / d + 2.0;
		} else {
			h = (c.r - c.g) / d + 4.0;
		}
		h /= 6.0;
	}
	return vec3(h, s, l);
}

float hue2rgb(float p, float q, float t) {
	if (t < 0.0) t += 1.0;
	if (t > 1.0) t -= 1.0;
	if (t < 1.0 / 6.0) return p + (q - p) * 6.0 * t;
	if (t < 1.0 / 2.0) return q;
	if (t < 2.0 / 3.0) return p + (q - p) * (2.0 / 3.0 - t) * 6.0;
	return p;
}

vec3 hsl2rgb(vec3 hsl) {
	if (hsl.y <= 0.0) return vec3(hsl.z);
	float q = hsl.z < 0.5 ? hsl.z * (1.0 + hsl.y) : hsl.z + hsl.y - hsl.z * hsl.y;
	float p = 2.0 * hsl.z - q;
	return vec3(
		hue2rgb(p, q, hsl.x + 1.0 / 3.0),
		hue2rgb(p, q, hsl.x),
		hue2rgb(p, q, hsl.x - 1.0 / 3.0)
	);
}

float cheapNoise(vec3 stp) {
	vec3 p = stp;
	vec4 a = vec4(ax, ay, az, aw);
	return mix(
		sin(p.z + p.x * a.x + cos(p.x * a.x - p.z)) * cos(p.z + p.y * a.y + cos(p.y * a.x + p.z)),
		sin(1.0 + p.x * a.z + p.z + cos(p.y * a.w - p.z)) * cos(1.0 + p.y * a.w + p.z + cos(p.x * a.x + p.z)),
		0.436
	);
}

void main() {
	vec2 vUv = gl_FragCoord.xy / u_resolution.xy;
	vec2 aR = vec2(u_resolution.x / u_resolution.y, 1.0);

	vec2 st = vUv * aR * (scale - (u_audio_bass * 0.016 * u_move_audio));

	float S = sin(u_time * 0.005);
	float C = cos(u_time * 0.005);

	vec2 v1 = vec2(cheapNoise(vec3(st, 2.0)), cheapNoise(vec3(st, 1.0)));
	vec2 v2 = vec2(
		cheapNoise(vec3(st + bx * v1 + vec2(C * 1.7, S * 9.2), 0.15 * u_time)),
		cheapNoise(vec3(st + by * v1 + vec2(S * 8.3, C * 2.8), 0.126 * u_time))
	);

	float n = 0.5 + 0.5 * cheapNoise(vec3(st + v2, 0.0));

	float mix12 = clamp((n * n) * 8.0, 0.0, 1.0);
	float mix23 = clamp(length(v1), 0.0, 1.0);
	float shadowStrength = clamp(length(v2.x), 0.0, 1.0);

	vec3 color = mix(u_color1, u_color2, mix12);
	color = mix(color, u_color3, mix23);
	color = mix(color, u_color4, shadowStrength);

	color /= n * n + n * 7.0;

	float flashMask = 1.0;
	flashMask = mix(flashMask, 0.5, mix12);
	flashMask = mix(flashMask, 0.5, mix23);
	flashMask = mix(flashMask, 0.0, shadowStrength);

	float flashIntensity = u_audio_mid * 3.0 * u_light_audio * u_light_intensity;
	vec3 saturatedGlow = (color * 1.5) + (u_color1 * 0.5);
	color += (saturatedGlow * flashIntensity) * flashMask;

	vec2 uv = gl_FragCoord.xy / u_resolution.xy;
	float dist = distance(uv, vec2(0.5));
	float vignette = smoothstep(0.85, 0.25, dist);

	if (u_light_mode > 0.5) {
		// Light mode: keep the fluid's hue/texture, but rebuild it on a
		// luminous white base instead of darkening the palette.
		vec3 hsl = rgb2hsl(clamp(color, 0.0, 1.0));
		hsl.y = clamp(hsl.y * 1.35, 0.0, 1.0);
		hsl.z = 0.62 + hsl.z * 0.20;
		color = hsl2rgb(hsl);
		color *= mix(0.78, 1.0, vignette);
	} else {
		color *= vignette;
	}

	// Shared page veil: every column sees the same base layer, then panels
	// blend on top of it. This prevents the center column from having an
	// extra opaque page background that the widgets do not have.
	color = mix(color, u_page_color, u_page_alpha);

	gl_FragColor = vec4(color, 1.0);
}
`;

function readPalette() {
	const style = getComputedStyle(window.document.documentElement);
	const read = (name: string, fallback: string) => style.getPropertyValue(name).trim() || fallback;
	return {
		bg: read('--MI_THEME-bg', 'rgb(6, 9, 17)'),
		accent: read('--MI_THEME-accent', 'rgb(34, 211, 238)'),
		mention: read('--MI_THEME-mention', 'rgb(167, 139, 250)'),
		renote: read('--MI_THEME-renote', 'rgb(52, 211, 153)'),
		fg: read('--MI_THEME-fg', 'rgb(249, 249, 249)'),
	};
}

function parseColor(value: string, fallback: number[]): number[] {
	const rgb = value.match(/rgba?\(\s*([\d.]+)[ ,]+([\d.]+)[ ,]+([\d.]+)/i);
	if (rgb) return [Number(rgb[1]) / 255, Number(rgb[2]) / 255, Number(rgb[3]) / 255];
	const hex = value.match(/^#([0-9a-f]{6})$/i);
	if (hex) {
		return [
			parseInt(hex[1].slice(0, 2), 16) / 255,
			parseInt(hex[1].slice(2, 4), 16) / 255,
			parseInt(hex[1].slice(4, 6), 16) / 255,
		];
	}
	const srgb = value.match(/color\(srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)/i);
	if (srgb) return [Number(srgb[1]), Number(srgb[2]), Number(srgb[3])];
	return fallback;
}

function isDark(color: number[]) {
	const luminance = color[0] * 0.299 + color[1] * 0.587 + color[2] * 0.114;
	return luminance < 0.5;
}

function refreshPalette() {
	palette = readPalette();
	const bg = parseColor(palette.bg, [0.02, 0.03, 0.06]);
	const fg = parseColor(palette.fg, [0.9, 0.9, 0.9]);
	const accent = parseColor(palette.accent, [0.13, 0.83, 0.93]);
	const mention = parseColor(palette.mention, [0.65, 0.55, 0.98]);
	const renote = parseColor(palette.renote, [0.2, 0.83, 0.6]);
	pageColor = bg;
	shaderColors = [
		accent,
		mention,
		renote,
		isDark(bg) ? bg : fg,
	];
}

function createShader(type: number, source: string) {
	if (!gl) return null;
	const shader = gl.createShader(type);
	if (!shader) return null;
	gl.shaderSource(shader, source);
	gl.compileShader(shader);
	if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
		console.error(gl.getShaderInfoLog(shader));
		gl.deleteShader(shader);
		return null;
	}
	return shader;
}

function initWebGL() {
	const canvas = canvasEl.value;
	if (!canvas) return false;
	gl = canvas.getContext('webgl', {
		alpha: false,
		antialias: false,
		depth: false,
		stencil: false,
		premultipliedAlpha: false,
		preserveDrawingBuffer: false,
		powerPreference: 'high-performance',
	});
	if (!gl) return false;

	const vertexShader = createShader(gl.VERTEX_SHADER, vertexSource);
	const fragmentShader = createShader(gl.FRAGMENT_SHADER, fragmentSource);
	if (!vertexShader || !fragmentShader) return false;

	const nextProgram = gl.createProgram();
	if (!nextProgram) return false;
	gl.attachShader(nextProgram, vertexShader);
	gl.attachShader(nextProgram, fragmentShader);
	gl.linkProgram(nextProgram);
	gl.deleteShader(vertexShader);
	gl.deleteShader(fragmentShader);
	if (!gl.getProgramParameter(nextProgram, gl.LINK_STATUS)) {
		console.error(gl.getProgramInfoLog(nextProgram));
		return false;
	}

	program = nextProgram;
	gl.useProgram(program);

	const buffer = gl.createBuffer();
	gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
	gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([
		-1.0, -1.0, 1.0, -1.0, -1.0, 1.0,
		-1.0, 1.0, 1.0, -1.0, 1.0, 1.0,
	]), gl.STATIC_DRAW);
	const position = gl.getAttribLocation(program, 'position');
	gl.enableVertexAttribArray(position);
	gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);

	uniformTime = gl.getUniformLocation(program, 'u_time');
	uniformResolution = gl.getUniformLocation(program, 'u_resolution');
	uniformColor1 = gl.getUniformLocation(program, 'u_color1');
	uniformColor2 = gl.getUniformLocation(program, 'u_color2');
	uniformColor3 = gl.getUniformLocation(program, 'u_color3');
	uniformColor4 = gl.getUniformLocation(program, 'u_color4');
	uniformAudioBass = gl.getUniformLocation(program, 'u_audio_bass');
	uniformAudioMid = gl.getUniformLocation(program, 'u_audio_mid');
	uniformMoveAudio = gl.getUniformLocation(program, 'u_move_audio');
	uniformLightAudio = gl.getUniformLocation(program, 'u_light_audio');
	uniformLightIntensity = gl.getUniformLocation(program, 'u_light_intensity');
	uniformLightMode = gl.getUniformLocation(program, 'u_light_mode');
	uniformPageAlpha = gl.getUniformLocation(program, 'u_page_alpha');
	uniformPageColor = gl.getUniformLocation(program, 'u_page_color');

	return true;
}

function resizeCanvas() {
	const canvas = canvasEl.value;
	if (!canvas) return;
	const width = Math.max(1, window.innerWidth);
	const height = Math.max(1, window.innerHeight);
	canvas.width = width;
	canvas.height = height;
	if (gl) {
		gl.viewport(0, 0, width, height);
		if (uniformResolution) gl.uniform2f(uniformResolution, width, height);
	}
}

function drawFallback() {
	const canvas = canvasEl.value;
	if (!fallbackCtx || !canvas) return;
	const width = window.innerWidth;
	const height = window.innerHeight;
	fallbackCtx.globalCompositeOperation = 'source-over';
	fallbackCtx.globalAlpha = 1;
	fallbackCtx.fillStyle = palette.bg;
	fallbackCtx.fillRect(0, 0, width, height);
	fallbackCtx.globalCompositeOperation = 'lighter';
	for (let i = 0; i < 5; i++) {
		const x = width * (0.2 + i * 0.17 + Math.sin(shaderTime / 1000 + i) * 0.08);
		const y = height * (0.3 + Math.sin(shaderTime / 1300 + i * 1.7) * 0.24);
		const radius = Math.min(width, height) * (0.32 + currentBass * 0.1);
		const gradient = fallbackCtx.createRadialGradient(x, y, 0, x, y, radius);
		gradient.addColorStop(0, i % 2 === 0 ? palette.accent : palette.mention);
		gradient.addColorStop(1, 'transparent');
		fallbackCtx.globalAlpha = 0.18;
		fallbackCtx.fillStyle = gradient;
		fallbackCtx.beginPath();
		fallbackCtx.arc(x, y, radius, 0, Math.PI * 2);
		fallbackCtx.fill();
	}
	fallbackCtx.globalCompositeOperation = 'source-over';
	fallbackCtx.globalAlpha = 1;
}

function drawFrame() {
	const canvas = canvasEl.value;
	if (!canvas) return;
	if (!gl || !program) {
		drawFallback();
		return;
	}

	if (gl.isContextLost && gl.isContextLost()) return;
	shaderTime += 16.0 + currentBass * 250.0;
	gl.uniform1f(uniformTime, shaderTime * 0.0005);
	gl.uniform3f(uniformColor1, shaderColors[0][0], shaderColors[0][1], shaderColors[0][2]);
	gl.uniform3f(uniformColor2, shaderColors[1][0], shaderColors[1][1], shaderColors[1][2]);
	gl.uniform3f(uniformColor3, shaderColors[2][0], shaderColors[2][1], shaderColors[2][2]);
	gl.uniform3f(uniformColor4, shaderColors[3][0], shaderColors[3][1], shaderColors[3][2]);
	gl.uniform1f(uniformAudioBass, currentBass);
	gl.uniform1f(uniformAudioMid, currentMid);
	gl.uniform1f(uniformMoveAudio, 1.0);
	gl.uniform1f(uniformLightAudio, 1.0);
	gl.uniform1f(uniformLightIntensity, 1.0);
	gl.uniform1f(uniformLightMode, window.document.documentElement.dataset.colorScheme === 'dark' ? 0.0 : 1.0);
	gl.uniform1f(uniformPageAlpha, prefer.s.ambientPageOpacity / 100);
	gl.uniform3f(uniformPageColor, pageColor[0], pageColor[1], pageColor[2]);
	gl.drawArrays(gl.TRIANGLES, 0, 6);
}

function updateAudioTargets() {
	if (!audioActive || analyser == null || audioData == null) {
		targetBass = 0.0;
		targetMid = 0.0;
		return;
	}
	analyser.getByteFrequencyData(audioData);
	let bass = 0;
	let mid = 0;
	for (let i = 0; i < 4; i++) bass += audioData[i] + audioData[i + 64];
	for (let i = 15; i < 30; i++) mid += audioData[i] + audioData[i + 64];
	targetBass = bass / 8 / 255;
	targetMid = mid / 30 / 255;
}

function renderFrame() {
	updateAudioTargets();
	currentBass += (targetBass - currentBass) * 0.08;
	currentMid += (targetMid - currentMid) * 0.15;
	drawFrame();
}

function renderOnce() {
	updateAudioTargets();
	currentBass += (targetBass - currentBass) * 0.08;
	currentMid += (targetMid - currentMid) * 0.15;
	drawFrame();
}

function stopLoop() {
	if (rafId != null) {
		cancelAnimationFrame(rafId);
		rafId = null;
	}
}

function startLoop() {
	if (!ambientEnabled.value || !canvasEl.value) return;
	stopLoop();
	if (!prefer.s.animation) {
		renderOnce();
		return;
	}
	const tick = () => {
		if (!ambientEnabled.value || window.document.hidden) {
			rafId = null;
			return;
		}
		renderFrame();
		rafId = requestAnimationFrame(tick);
	};
	rafId = requestAnimationFrame(tick);
}

function syncDocumentFlag() {
	const root = window.document.documentElement;
	if (surfaceEnabled.value) {
		root.dataset.ambientBackground = 'true';
	} else {
		delete root.dataset.ambientBackground;
	}
}

function syncSurfaceAlpha() {
	const root = window.document.documentElement;
	root.style.setProperty('--MI-ambient-panel-alpha', `${props.wallpaper != null ? prefer.r.wallpaperPanelOpacity.value : prefer.r.ambientPanelOpacity.value}%`);
	root.style.setProperty('--MI-ambient-page-alpha', `${prefer.r.ambientPageOpacity.value}%`);
}

function applyEnabledState() {
	syncDocumentFlag();
	if (!ambientEnabled.value) {
		stopLoop();
		gl = null;
		program = null;
		fallbackCtx = null;
		return;
	}
	refreshPalette();
	resizeCanvas();
	if (!gl && !initWebGL()) {
		fallbackCtx = canvasEl.value?.getContext('2d') ?? null;
	} else {
		resizeCanvas();
	}
	startLoop();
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
	if (!ambientEnabled.value || !prefer.s.ambientBackgroundAudio) {
		stopAudio();
		return;
	}
	stopAudio();
	try {
		await startAudio();
		if (requestId !== audioRequestId || !ambientEnabled.value || !prefer.s.ambientBackgroundAudio) {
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

onMounted(() => {
	mounted = true;
	syncSurfaceAlpha();
	resizeCanvas();
	applyEnabledState();
	window.addEventListener('resize', applyEnabledState, { passive: true });
	window.document.addEventListener('visibilitychange', onVisibilityChange);
	resizeObserver = new ResizeObserver(() => {
		resizeCanvas();
		if (!prefer.s.animation) renderOnce();
	});
	if (canvasEl.value) resizeObserver.observe(canvasEl.value);
	themeObserver = new MutationObserver(() => {
		if (colorRefreshTimer != null) return;
		colorRefreshTimer = window.setTimeout(() => {
			colorRefreshTimer = null;
			refreshPalette();
			if (!prefer.s.animation) renderOnce();
		}, 80);
	});
	themeObserver.observe(window.document.documentElement, { attributes: true, attributeFilter: ['style', 'class', 'data-theme', 'data-ui-style', 'data-color-scheme'] });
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

watch(() => [prefer.r.ambientBackground.value, props.wallpaper], async () => {
	await nextTick();
	if (canvasEl.value) {
		resizeObserver?.disconnect();
		resizeObserver?.observe(canvasEl.value);
	}
	applyEnabledState();
	syncSurfaceAlpha();
	void syncAudio();
}, { flush: 'post' });

watch(() => prefer.r.animation.value, () => {
	applyEnabledState();
});

watch(() => [prefer.r.ambientBackgroundAudio.value, prefer.r.ambientBackgroundAudioSource.value], () => {
	void syncAudio();
});

watch(() => [prefer.r.ambientPanelOpacity.value, prefer.r.ambientPageOpacity.value, prefer.r.wallpaperPanelOpacity.value], () => {
	syncSurfaceAlpha();
});
</script>

<style lang="scss" module>
.wallpaper {
	position: fixed;
	inset: 0;
	z-index: -1;
	width: 100%;
	height: 100%;
	background-position: center;
	background-size: cover;
	background-repeat: no-repeat;
	pointer-events: none;
}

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
