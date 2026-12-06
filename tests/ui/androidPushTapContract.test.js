import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('Android remote notification tap contract', () => {
  const manifest = readFileSync('android/app/src/main/AndroidManifest.xml', 'utf8');
  const sender = readFileSync('supabase/functions/send-mobile-notification/index.ts', 'utf8');
  const activity = manifest.match(/<activity\b[^>]*android:name="\.MainActivity"[\s\S]*?<\/activity>/)?.[0] || '';
  const filters = activity.match(/<intent-filter>[\s\S]*?<\/intent-filter>/g) || [];
  const builder = sender.match(/function fcmBody\([\s\S]*?\n}\n/)?.[0] || '';

  it('opens the same exported main activity from the launcher and the previous push action', () => {
    expect(activity).toContain('android:exported="true"');
    expect(activity).toContain('android:launchMode="singleTask"');
    const launcher = filters.find(filter => filter.includes('android.intent.action.MAIN'));
    expect(launcher).toContain('android.intent.category.LAUNCHER');
    const legacy = filters.find(filter => filter.includes('android:name="OPEN_TRAVELBUDGET"'));
    expect(legacy).toContain('android.intent.category.DEFAULT');
    expect(legacy).not.toMatch(/<data|BROWSABLE/);
  });

  it('uses the default launcher for the default launcher and restricts announcements and Partage pushes to Play', () => {
    expect(builder).toContain('restricted_package_name: "fr.pecloud.travelbudget"');
    expect(builder).toContain('playOnly ? { tag: notificationKey } : {}');
    expect(builder).toContain('data,');
    expect(builder).not.toMatch(/\bclick_action\b|OPEN_TRAVELBUDGET/);
  });
});
