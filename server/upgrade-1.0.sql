-- Once, on a database made before FitMon 1.0, BEFORE db:init: npm run db:upgrade
-- (Running it again fails on the first line and changes nothing.)
ALTER TABLE takes ADD COLUMN winner TEXT;
-- Players used to type their names, and phones sent the titles of areas. Names are picked by the server now
-- (a code from phone/names.js: 40 x 40 words, 10 to 99), and phones name areas themselves. So everyone gets a new name.
UPDATE players SET name = '#' || (abs(random()) % 40) || '.' || (abs(random()) % 40) || '.' || (10 + abs(random()) % 90);
UPDATE takes SET winner_name = '', title = NULL;
UPDATE areas SET title = NULL;
