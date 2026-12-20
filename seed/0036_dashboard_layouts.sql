-- Preview data for Phase 10: Iris (115) has customized her dashboard (Messages first and wide,
-- Forums and Polls turned on, Alliance updates hidden). Everyone else has the standard layout.
INSERT OR IGNORE INTO dashboard_layouts (user_id, layout_json) VALUES
  (115, '[{"key":"messages","size":"wide","hidden":false},{"key":"assigned","size":"narrow","hidden":false},{"key":"events","size":"narrow","hidden":false},{"key":"forums","size":"narrow","hidden":false},{"key":"polls","size":"narrow","hidden":false},{"key":"alliance","size":"narrow","hidden":true},{"key":"circles","size":"narrow","hidden":true},{"key":"agenda","size":"narrow","hidden":true},{"key":"reminders","size":"narrow","hidden":true}]');
