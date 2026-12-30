/*
 * Looking after the online game: who leads the most areas, and removing somebody who cheats.
 *   npm run players                        the players with the most areas and their newest wins
 *   npm run player:remove -- <id>          shows that player; nothing changes
 *   npm run player:remove -- <id> --yes    removes them: their areas get their generated leader back
 * <id> is the 12-character id other players' phones see (never the secret one). Add --local for the test database.
 * A removed player can join again with a new account; the workouts they used stay used.
 */
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

function who(pub) {
  if (!/^[a-f0-9]{12}$/.test(String(pub))) throw new Error('A player id is 12 characters, 0-9 and a-f. See: npm run players');
  return `(SELECT id FROM players WHERE pub = '${pub}')`;
}
// The same rows as leaving online play (remove() in api.mjs), the player last because the others look them up.
export function removal(pub) {
  const id = who(pub);
  return [
    `DELETE FROM areas WHERE player = ${id}`,
    `DELETE FROM takes WHERE loser = ${id}`,
    `UPDATE takes SET winner = NULL, winner_name = '' WHERE winner = ${id}`,
    `UPDATE used SET player = '' WHERE player = ${id}`,
    `DELETE FROM players WHERE pub = '${pub}'`,
    'DELETE FROM shared'
  ].join('; ') + ';';
}
const LIST = 'SELECT p.pub AS id, p.name, COUNT(a.id) AS areas, MAX(a.score) AS best, datetime(MAX(a.since) / 1000, \'unixepoch\') AS newest FROM players p JOIN areas a ON a.player = p.id';

function run(sql, local) {
  // Wrangler is started through node itself, so no shell reads the SQL.
  const wrangler = fileURLToPath(new URL('../node_modules/wrangler/bin/wrangler.js', import.meta.url));
  const r = spawnSync(process.execPath, [wrangler, 'd1', 'execute', 'fitmon', local ? '--local' : '--remote', '--yes', '--command', sql], { stdio: 'inherit' });
  process.exitCode = r.status === null ? 1 : r.status;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const args = process.argv.slice(2), local = args.includes('--local'), pub = args.find(a => !a.startsWith('--'));
  try {
    if (!pub) run(LIST + ' GROUP BY p.id ORDER BY areas DESC LIMIT 30;', local);
    else if (args.includes('--yes')) run(removal(pub), local);
    else {
      who(pub);
      run(LIST + ` WHERE p.pub = '${pub}' GROUP BY p.id;`, local);
      console.log('Nothing changed. To remove this player, add --yes.');
    }
  } catch (e) { console.error(e.message); process.exitCode = 1; }
}
