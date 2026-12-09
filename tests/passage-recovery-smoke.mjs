import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { TranslationCache, TranslationService } from '../extension/lib/translator.js';

const Core = globalThis.YTAICore;
const sample = JSON.parse(await readFile(new URL('./fixtures/hy-passage-fallback.json', import.meta.url), 'utf8'));
const baseURL = Core.normalizeBaseURL(process.env.YTAI_LOCAL_API || 'http://127.0.0.1:1234');
assert.ok(Core.isLocalAPI(baseURL), 'This check only connects to a loopback API');
const inventoryResponse = await fetch(new URL('/api/v0/models', baseURL), { signal: AbortSignal.timeout(15000) });
assert.ok(inventoryResponse.ok, 'LM Studio model inventory must be available');
const inventory = await inventoryResponse.json();
const loaded = inventory.data.filter(item => item.type === 'llm' && item.state === 'loaded' && Core.isHyMTModel(item.id));
const model = process.env.YTAI_LOCAL_MODEL || loaded[0]?.id;
assert.ok(loaded.some(item => item.id === model), 'Load a Hy-MT2 model first; this script never loads or switches models');
const config = Core.normalizeConfig({ baseURL, model, contextBatchSize: 32, useContext: true });
const data = {}, rawReplies = [];
const service = new TranslationService(new TranslationCache({
  async get(key) { return structuredClone({ [key]: data[key] }); },
  async set(values) { Object.assign(data, structuredClone(values)); }
}), { fetcher: async (url, options) => {
  const prompt = JSON.parse(options.body).messages[0].content;
  const ids = [...prompt.matchAll(/^\[(\d+)\]/gm)].map(match => Number(match[1]));
  const response = await fetch(url, options);
  const body = await response.clone().json();
  rawReplies.push({ ids, prompt, content: body.choices?.[0]?.message?.content });
  return response;
} });
const payload = { videoId: 'contextdemo', trackId: 'en:fragmented-dialogue', videoTitle: sample.videoTitle,
  lines: sample.lines, context_before: [], context_after: [] };
const started = performance.now();
const result = await service.translate(config, payload, AbortSignal.timeout(120000));
const elapsedMs = Math.round(performance.now() - started);
const repeated = await service.translate(config, payload, AbortSignal.timeout(120000));
const summary = { model, elapsedMs, translated: result.translations.length, error: result.error,
  requestSizes: rawReplies.map(reply => reply.ids.length), cached: repeated.cached, repeatRequests: repeated.requests };
await mkdir(new URL('../artifacts/', import.meta.url), { recursive: true });
await writeFile(new URL('../artifacts/passage-recovery-real-model-results.json', import.meta.url), JSON.stringify({
  date: new Date().toISOString(), ...summary, result, rawReplies,
  limits: 'Reconstructed dialogue fragments with the reported topic, not the original source request or a full-video quality evaluation.'
}, null, 2));
console.log(JSON.stringify(summary));
assert.equal(result.error, null);
assert.deepEqual(result.translations.map(line => line.id), sample.lines.map(line => line.id));
assert.ok(rawReplies.every(reply => reply.ids.length >= 2), 'No isolated one-line recovery requests');
for (const reply of rawReplies) {
  const background = JSON.parse(reply.prompt.split('\n')[1]);
  assert.equal(background.视频标题, sample.videoTitle);
  if (reply.ids.length < sample.lines.length) assert.equal(background.完整原段落, sample.lines.map(line => line.text).join(' '));
}
assert.equal(repeated.requests, 0);
assert.equal(repeated.cached, 32);
