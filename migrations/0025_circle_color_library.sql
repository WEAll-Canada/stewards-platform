-- Migrate legacy circle-named colour tokens to the 20-colour library.
UPDATE circles SET color_token = 'charcoal' WHERE color_token = 'central';
UPDATE circles SET color_token = 'sky' WHERE color_token IN ('knowledge', 'master');
UPDATE circles SET color_token = 'cobalt' WHERE color_token = 'policy';
UPDATE circles SET color_token = 'tangerine' WHERE color_token = 'liberating';
UPDATE circles SET color_token = 'emerald' WHERE color_token = 'grassroots';
