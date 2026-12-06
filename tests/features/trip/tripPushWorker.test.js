import { describe, expect, it, vi } from 'vitest';
import { runTripPushBatch } from '../../../supabase/functions/_shared/trip-push-worker.mjs';

describe('Partage mobile push queue', () => {
  it('sends only supported events and never includes private transaction details', async () => {
    const send=vi.fn().mockResolvedValue({sent:1});
    const finish=vi.fn();
    await expect(runTripPushBatch({
      claim:async()=>[
        {id:'1',user_id:'p',kind:'dispute_open',reason:'PRIVATE'},
        {id:'2',user_id:'a',kind:'dispute_complete'},
        {id:'3',user_id:'a',kind:'constructor'},
      ],send,finish,
    })).resolves.toEqual(['sent','sent','skipped']);
    expect(send).toHaveBeenCalledTimes(2);
    expect(send.mock.calls[0][0]).toMatchObject({source:'trip_pilot',user_id:'p',view:'trip',notification_key:'trip-pilot:1'});
    expect(JSON.stringify(send.mock.calls)).not.toContain('PRIVATE');
    expect(finish).toHaveBeenCalledWith('3','skipped');
  });

  it('records delivery failures and disabled devices without a retry loop',async()=>{
    const send=vi.fn().mockRejectedValueOnce(Error('timeout')).mockResolvedValueOnce({sent:0});
    const finish=vi.fn();
    await expect(runTripPushBatch({claim:async()=>[
      {id:'4',user_id:'p',kind:'payment_pending'},{id:'5',user_id:'a',kind:'link_issue'},
    ],send,finish})).resolves.toEqual(['failed','skipped']);
    expect(send.mock.calls[0][0].view).toBe('inbox');
    expect(send).toHaveBeenCalledTimes(2);
  });
});
