// Reserved Netlify event route: the platform rejects requests without its valid event signature.
import { normalizeEnrollment, openEnrollmentArchive, storeEnrollment } from '../lib/enrollment-archive.js';

export function createSubmissionHandler(openArchive = openEnrollmentArchive, clock = Date.now) {
  return async request => {
    if (request.method !== 'POST') return new Response(null,{ status:405 });
    try {
      const event = await request.json();
      const row = normalizeEnrollment(event?.payload, clock());
      if (!row) return new Response(null,{ status:204 });
      const archive = await openArchive();
      if (!archive) {
        console.warn('support_enrollment_archive_not_configured');
        return new Response(null,{ status:503 });
      }
      await storeEnrollment(archive,row);
      return new Response(null,{ status:204 });
    } catch {
      console.error('support_enrollment_archive_write_failed');
      return new Response(null,{ status:502 });
    }
  };
}

export default createSubmissionHandler();
