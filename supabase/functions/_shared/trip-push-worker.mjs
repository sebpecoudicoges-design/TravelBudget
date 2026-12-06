const text = {
  invitation: "Tu as une invitation à rejoindre un partage.",
  joined: "Un participant a rejoint ton partage.",
  payment_pending: 'Une dépense attend ta validation.',
  payment_confirmed: 'Le payeur a validé la dépense.',
  payment_declined: 'Le payeur a refusé la dépense.',
  link_issue: 'Une liaison avec tes transactions est à vérifier.',
  dispute_open: 'Une part a été contestée.',
  dispute_agree: 'Une correction a été acceptée. Elle reste à faire.',
  dispute_complete: 'Une correction a été déclarée effectuée.',
  dispute_disagree: 'Une correction a été refusée.',
  dispute_withdraw: 'Une contestation a été retirée.',
};

export async function runTripPushBatch({ claim, send, finish }) {
  const rows = await claim();
  return Promise.all(rows.map(async row => {
    let outcome = 'skipped';
    try {
      if (Object.hasOwn(text, row.kind)) {
        const result = await send({
          user_id: row.user_id, title: 'What’s Left · Partage', body: text[row.kind],
          source: 'trip_pilot', view: row.kind === 'payment_pending' ? 'inbox' : 'trip',
          notification_key: `trip-pilot:${row.id}`, data: { kind:'trip_pilot', trip_event:row.kind },
        });
        outcome = result?.sent > 0 ? 'sent' : result?.failed > 0 ? 'failed' : 'skipped';
      }
    } catch (_) { outcome = 'failed'; }
    await finish(row.id, outcome);
    return outcome;
  }));
}
