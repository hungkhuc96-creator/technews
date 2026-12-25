import type { ChatFn } from './summarizeCluster';

// Client AI chữ (dịch/tóm tắt/so khớp) qua Gemini GÓI MIỄN PHÍ — mục tiêu 0 đồng.
// Gói free tính hạn mức RIÊNG cho từng mô hình (đo thật 12/2026: 15 lượt/phút), nên:
//   • giãn nhịp để không vượt trần mỗi phút;
//   • mô hình đầu hết hạn mức/quá tải → chuyển sang mô hình kế tiếp.
const MODELS = ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-2.5-flash'];
const GAP_MS = 4_300; // ~14 lượt/phút, dưới trần 15
const TIMEOUT_MS = 25_000;

export interface ChatDeps {
  fetchImpl?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
  models?: string[];
}

export function createChat(deps: ChatDeps = {}): ChatFn {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new Error('Thiếu GEMINI_API_KEY');
  const fetchImpl = deps.fetchImpl ?? fetch;
  const sleep = deps.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const now = deps.now ?? Date.now;
  const models = deps.models ?? MODELS;
  const blockedUntil = new Map<string, number>();
  let nextAt = 0;

  return async (prompt: string) => {
    let lastErr = 'mọi mô hình đang tạm nghỉ vì hết hạn mức';
    for (const model of models) {
      if ((blockedUntil.get(model) ?? 0) > now()) continue;

      // Xếp hàng: lượt đầu đi ngay, các lượt gọi song song tự giãn ra.
      const startAt = Math.max(now(), nextAt);
      nextAt = startAt + GAP_MS;
      if (startAt > now()) await sleep(startAt - now());
      if ((blockedUntil.get(model) ?? 0) > now()) continue; // bị chặn trong lúc chờ

      try {
        const res = await fetchImpl(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
          {
            method: 'POST',
            headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
            signal: AbortSignal.timeout(TIMEOUT_MS),
            body: JSON.stringify({
              contents: [{ parts: [{ text: prompt }] }],
              generationConfig: {
                temperature: 0.2,
                maxOutputTokens: 4096,
                // Prompt đòi JSON → ép Gemini trả JSON hợp lệ (không ép thì thi thoảng hỏng).
                ...(/JSON/.test(prompt) ? { responseMimeType: 'application/json' } : {}),
              },
            }),
          },
        );
        if (!res.ok) {
          const detail = await res.text();
          lastErr = `Gemini ${model} HTTP ${res.status}: ${detail.slice(0, 200)}`;
          // Hết hạn mức NGÀY → nghỉ 1 giờ; hết hạn mức phút/quá tải → nghỉ 1 phút.
          if (res.status === 429 || res.status >= 500 || res.status === 404) {
            const long = res.status === 404 || /PerDay|per day/i.test(detail);
            blockedUntil.set(model, now() + (long ? 3_600_000 : 60_000));
            continue;
          }
          throw new Error(lastErr); // khoá sai, prompt sai... → đổi mô hình cũng vô ích
        }
        const data = (await res.json()) as {
          candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] } }[];
        };
        const text = (data.candidates?.[0]?.content?.parts ?? [])
          .filter((p) => !p.thought)
          .map((p) => p.text ?? '')
          .join('')
          .trim();
        if (text) return text;
        lastErr = `Gemini ${model} trả về rỗng`;
      } catch (err) {
        const name = (err as Error).name;
        if (name !== 'TimeoutError' && name !== 'TypeError') throw err;
        lastErr = `Gemini ${model}: ${(err as Error).message}`; // mạng/quá giờ → thử mô hình kế
      }
    }
    throw new Error(lastErr);
  };
}
