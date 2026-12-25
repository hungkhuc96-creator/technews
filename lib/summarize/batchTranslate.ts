import type { ChatFn } from './summarizeCluster';
import { safeTranslated } from './translateSafety';

// Dịch tối đa ngần này tiêu đề mỗi lần gọi. Lô lớn dễ tràn max_tokens → JSON cụt →
// dịch hỏng (trả về bản gốc tiếng Anh). Chia nhỏ để mỗi lần gọi luôn đủ chỗ.
const CHUNK = 8;

// Tạo hàm dịch CẢ LÔ tiêu đề (tự chia nhỏ thành nhiều lần gọi Claude, ghép lại theo
// đúng thứ tự). Lô con nào lỗi → giữ nguyên bản gốc lô đó. Dùng chung báo chí + YouTube.
export function makeTitleTranslator(chat: ChatFn): (titles: string[]) => Promise<string[]> {
  const translateChunk = async (titles: string[]): Promise<string[]> => {
    if (!titles.length) return titles;
    const prompt =
      'Dịch danh sách tiêu đề công nghệ sau sang tiếng Việt tự nhiên, gọn, ' +
      'GIỮ NGUYÊN tên riêng/tên sản phẩm/thuật ngữ (vd iPhone, RTX 5090, M4). ' +
      'Nếu một mục chỉ là ký hiệu/số/emoji/mẩu cụt không dịch được, GIỮ NGUYÊN mục đó, ' +
      'TUYỆT ĐỐI không giải thích hay hỏi lại. ' +
      'CHỈ trả về một mảng JSON các chuỗi đã dịch, ĐÚNG THỨ TỰ và ĐÚNG SỐ LƯỢNG, ' +
      'không thêm bất kỳ chữ nào khác.\n\n' + JSON.stringify(titles);
    try {
      const raw = await chat(prompt);
      const m = raw.match(/\[[\s\S]*\]/);
      if (m) {
        const arr = JSON.parse(m[0]);
        // safeTranslated: nếu AI lỡ trả câu từ chối/hỏi lại cho mục nào → giữ bản gốc mục đó.
        if (Array.isArray(arr) && arr.length === titles.length)
          return arr.map((x, i) => safeTranslated(String(x), titles[i]));
      }
    } catch {
      /* dịch lỗi → giữ tiêu đề gốc */
    }
    return titles;
  };

  return async (titles: string[]): Promise<string[]> => {
    const chunks: string[][] = [];
    for (let i = 0; i < titles.length; i += CHUNK) chunks.push(titles.slice(i, i + CHUNK));
    // Song song CÓ GIỚI HẠN (5 lô/đợt): nhanh nhưng không dội trăm request một lúc
    // khi backfill hàng trăm tiêu đề (tránh rate limit).
    const out: string[] = [];
    for (let i = 0; i < chunks.length; i += 5) {
      const wave = await Promise.all(chunks.slice(i, i + 5).map((ch) => translateChunk(ch)));
      out.push(...wave.flat());
    }
    return out;
  };
}

// Hàm dịch TỪNG tiêu đề nhưng tự GOM các lời gọi đồng thời thành lô — HN/Reddit/X
// dịch song song nhiều bài, gọi AI từng bài sẽ đốt sạch hạn mức Gemini miễn phí.
export function makeBatchedTranslate(chat: ChatFn): (text: string) => Promise<string> {
  const translateAll = makeTitleTranslator(chat);
  let queue: { text: string; done: (vi: string) => void }[] = [];
  return (text) =>
    new Promise<string>((done) => {
      queue.push({ text, done });
      if (queue.length > 1) return;
      setTimeout(async () => {
        const batch = queue;
        queue = [];
        const vi = await translateAll(batch.map((b) => b.text)); // không ném: lỗi → bản gốc
        batch.forEach((b, i) => b.done(vi[i]));
      }, 0);
    });
}
