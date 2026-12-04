import { describe, expect, it, vi } from 'vitest';
import { runAnnouncementPushBatch } from '../../../supabase/functions/_shared/announcement-push-worker.mjs';

describe('Android announcement dispatch', () => {
  it('keeps the payload neutral, sends each admitted recipient once and records ambiguous outcomes without retry', async () => {
    const rows = ['sent', 'skipped', 'failed', 'timeout', 'notrecorded'].map(user_id => ({ user_id, campaign_id: 'synthetic-campaign', title: 'Private title', body: 'Private data', link: 'https://example.test' }));
    const claim = vi.fn(async () => rows);
    const send = vi.fn(async ({ user_id }) => {
      if (user_id === 'timeout') throw new Error('timeout');
      return { ok: true, sent: user_id === 'sent' ? 1 : 0, failed: user_id === 'failed' ? 1 : 0 };
    });
    const finish = vi.fn(async (row) => row.user_id !== 'notrecorded');
    expect(await runAnnouncementPushBatch({ claim, send, finish })).toEqual({ claimed: 5, accepted: 1, skipped: 2, failed: 1, uncertain: 1, unrecorded: 1 });
    expect(claim).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledTimes(5);
    for (const [payload] of send.mock.calls) {
      expect(payload).toMatchObject({ view: 'notifications', source: 'admin_announcement', title: 'TravelBudget', data: { announcement_id: 'synthetic-campaign' } });
      expect(JSON.stringify(payload)).not.toMatch(/Private|example.test/);
    }
    expect(finish).toHaveBeenCalledWith(rows[3], 'uncertain');
  });
});
