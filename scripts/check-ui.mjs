import { spawn } from 'node:child_process';

try { const response = await fetch('http://localhost:5173'); if (!response.ok) throw new Error(); }
catch { throw new Error('Start the local web app with yarn dev on port 5173 before running the UI checks.'); }
const suites = [
  'route-loading',
  'checkin-assets', 'checkin', 'checkin-delete', 'public-pages', 'documentation', 'regional-pages', 'contact-chat', 'places-navigation', 'groups', 'stickers', 'profile',
  'privacy', 'profile-follow', 'profile-guest', 'profile-controls', 'gifs', 'forward', 'appearance', 'actions',
  'compose', 'article', 'bio', 'press', 'lists', 'members', 'photos', 'profile-tabs',
  'group-row', 'profile-catalog', 'discovery', 'matches', 'posts', 'empty-states',
  'view-once', 'media-devices', 'transitions', 'protected-chat-media', 'media-upload',
  'tip-dialog', 'wallet-emoji', 'wallet-deposit', 'wallet-withdrawal', 'premium', 'notifications',
];
const requested = process.argv.slice(2);
for (const suite of requested) if (!suites.includes(suite)) throw new Error(`Unknown UI suite: ${suite}`);
for (const suite of requested.length ? requested : suites) {
 const status = await new Promise(resolve => {
  const child = spawn(process.execPath, [`scripts/ui/${suite}.mjs`], { stdio: 'inherit', env: process.env });
  child.on('error', () => resolve(1)); child.on('exit', code => resolve(code ?? 1));
 });
 if (status !== 0) process.exit(status);
}
console.log('UI fixtures passed. Live services and real-device behavior are separate checks.');
