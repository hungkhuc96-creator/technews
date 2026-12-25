import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createChat } from './llmClient';

const ok = (text: string) =>
  new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] }));
const err = (status: number, body = '') => new Response(body, { status });

function setup(replies: Response[]) {
  let t = 0;
  const calls: { url: string; at: number; body: any }[] = [];
  const fetchImpl = vi.fn(async (url: any, init: any) => {
    calls.push({ url: String(url), at: t, body: JSON.parse(init.body) });
    return replies.shift()!;
  }) as unknown as typeof fetch;
  const chat = createChat({
    fetchImpl, now: () => t, sleep: async (ms) => { t += ms; }, models: ['a', 'b'],
  });
  return { chat, calls };
}

describe('createChat (Gemini miễn phí)', () => {
  beforeEach(() => { process.env.GEMINI_API_KEY = 'gia'; });

  it('trả text và giãn nhịp giữa 2 lượt', async () => {
    const { chat, calls } = setup([ok('một'), ok('hai')]);
    expect(await chat('x')).toBe('một');
    expect(await chat('y')).toBe('hai');
    expect(calls[1].at - calls[0].at).toBeGreaterThanOrEqual(4000);
  });

  it('429 → chuyển mô hình dự phòng, lượt sau bỏ qua mô hình đang nghỉ', async () => {
    const { chat, calls } = setup([err(429, 'PerDay'), ok('dự phòng'), ok('tiếp')]);
    expect(await chat('x')).toBe('dự phòng');
    expect(await chat('y')).toBe('tiếp');
    expect(calls.map((c) => c.url.match(/models\/(\w+)/)![1])).toEqual(['a', 'b', 'b']);
  });

  it('mọi mô hình hết hạn mức → ném lỗi', async () => {
    const { chat } = setup([err(429), err(503)]);
    await expect(chat('x')).rejects.toThrow('503');
  });

  it('khoá sai (400) → ném lỗi ngay, không thử mô hình khác', async () => {
    const { chat, calls } = setup([err(400, 'API key not valid')]);
    await expect(chat('x')).rejects.toThrow('400');
    expect(calls).toHaveLength(1);
  });

  it('prompt đòi JSON → ép định dạng JSON', async () => {
    const { chat, calls } = setup([ok('[]'), ok('yes')]);
    await chat('Chỉ trả về JSON');
    await chat('yes hay no');
    expect(calls[0].body.generationConfig.responseMimeType).toBe('application/json');
    expect(calls[1].body.generationConfig.responseMimeType).toBeUndefined();
  });
});
