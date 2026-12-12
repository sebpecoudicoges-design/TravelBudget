import { expireEnrollment, openEnrollmentArchive } from '../lib/enrollment-archive.js';

export const config = { schedule:'37 4 * * *' };

export default async () => {
  const archive = await openEnrollmentArchive();
  if (archive) await expireEnrollment(archive);
  return new Response(null,{ status:204 });
};
