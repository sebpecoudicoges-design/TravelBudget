// This worker receives already-claimed rows. Do not retry a push on timeout:
// FCM has no client-provided idempotency key for acceptance.
export async function runAnnouncementPushBatch({ claim, send, finish }) {
  const rows = await claim();
  const counts = { claimed: rows.length, accepted: 0, skipped: 0, failed: 0, uncertain: 0, unrecorded: 0 };
  for (let offset = 0; offset < rows.length; offset += 4) {
    await Promise.all(rows.slice(offset, offset + 4).map(async row => {
      let outcome = "uncertain";
      try {
        const out = await send({
          user_id: row.user_id,
          title: "TravelBudget",
          body: "Une nouvelle annonce est disponible. Consulte les annonces dans TravelBudget.",
          source: "admin_announcement",
          view: "notifications",
          notification_key: `announcement:${row.campaign_id}`,
          data: { announcement_id: row.campaign_id },
        });
        if (out?.ok !== true) throw new Error("unknown provider result");
        outcome = Number(out.sent) > 0 ? "sent" : Number(out.failed) > 0 ? "failed" : "skipped";
      } catch (_) { /* Ambiguous acceptance is intentionally not retried. */ }
      counts[outcome === "sent" ? "accepted" : outcome]++;
      try { if (!await finish(row, outcome)) counts.unrecorded++; } catch (_) { counts.unrecorded++; }
    }));
  }
  return counts;
}
