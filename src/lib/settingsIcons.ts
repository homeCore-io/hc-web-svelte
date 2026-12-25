/** The symbol each Settings item goes by: on Settings itself and in its sidebar. */
import type { Component } from 'svelte';
import RadioTower from '@lucide/svelte/icons/radio-tower';
import Cpu from '@lucide/svelte/icons/cpu';
import DoorOpen from '@lucide/svelte/icons/door-open';
import Sparkles from '@lucide/svelte/icons/sparkles';
import Shuffle from '@lucide/svelte/icons/shuffle';
import SunMoon from '@lucide/svelte/icons/sun-moon';
import Timer from '@lucide/svelte/icons/timer';
import Workflow from '@lucide/svelte/icons/workflow';
import TriangleAlert from '@lucide/svelte/icons/triangle-alert';
import Monitor from '@lucide/svelte/icons/monitor';
import MessageCircleQuestion from '@lucide/svelte/icons/message-circle-question';
import Palette from '@lucide/svelte/icons/palette';
import Images from '@lucide/svelte/icons/images';
import Plug from '@lucide/svelte/icons/plug';
import Puzzle from '@lucide/svelte/icons/puzzle';
import Users from '@lucide/svelte/icons/users';
import SlidersHorizontal from '@lucide/svelte/icons/sliders-horizontal';
import Send from '@lucide/svelte/icons/send';
import Archive from '@lucide/svelte/icons/archive';
import ScrollText from '@lucide/svelte/icons/scroll-text';
import Activity from '@lucide/svelte/icons/activity';
import ClipboardList from '@lucide/svelte/icons/clipboard-list';
import Server from '@lucide/svelte/icons/server';

export const SETTINGS_ICONS: Record<string, Component> = {
	devices: Cpu,
	mqtt: RadioTower,
	rooms: DoorOpen,
	scenes: Sparkles,
	rotations: Shuffle,
	modes: SunMoon,
	helpers: Timer,
	automations: Workflow,
	alerts: TriangleAlert,
	displays: Monitor,
	asking: MessageCircleQuestion,
	look: Palette,
	pictures: Images,
	plugins: Plug,
	extensions: Puzzle,
	people: Users,
	configuration: SlidersHorizontal,
	notifications: Send,
	data: Archive,
	logs: ScrollText,
	events: Activity,
	audit: ClipboardList,
	system: Server
};
