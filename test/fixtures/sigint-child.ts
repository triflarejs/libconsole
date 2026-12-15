// Runs a live block and waits, so the parent test can send a real SIGINT.
import { createRenderer } from '../../src/render/renderer.ts';

const renderer = createRenderer({ mode: 'compact', colorDepth: 'ansi16', interactive: true, columns: 80 });
const live = renderer.live();
live.setRows(['first', 'second', 'third']);
live.paint();

process.stdout.write('READY\n');
setInterval(() => {}, 1000);
