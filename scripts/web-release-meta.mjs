// Identify the actual deployed web source. Keep version sync and packaged Android untouched.
export function webReleaseMeta(env, html) {
  const commit = String(env.COMMIT_REF || '');
  if (env.NETLIFY !== 'true' || !/^[\da-f]{40}$/i.test(commit)) return html;
  return {
    html,
    tags: [{
      tag: 'meta',
      attrs: { name: 'tb-web-release', content: commit.slice(0, 7).toLowerCase() },
      injectTo: 'head-prepend',
    }],
  };
}
