import { describe, it, expect, vi } from 'vitest';
import { makeBatchedTranslate } from './batchTranslate';

describe('makeBatchedTranslate', () => {
  it('gom lời gọi đồng thời thành 1 lượt AI, đúng thứ tự', async () => {
    const chat = vi.fn(async () => '["một","hai"]');
    const t = makeBatchedTranslate(chat);
    expect(await Promise.all([t('one'), t('two')])).toEqual(['một', 'hai']);
    expect(chat).toHaveBeenCalledTimes(1);
  });
  it('AI lỗi → trả bản gốc', async () => {
    const t = makeBatchedTranslate(async () => { throw new Error('429'); });
    expect(await t('one')).toBe('one');
  });
});
