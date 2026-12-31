import { SorobanEventStreamer, sep41 } from '../../src/index.js';
const s = new SorobanEventStreamer('https://example.com');
const n: Promise<number> = s.getLatestLedger();
void n; void sep41;
