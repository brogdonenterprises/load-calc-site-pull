/**
 * Load Calc backups. Lives in the owner's own Google account, away from the app.
 * The app has no way in here. This script reads one copy from the app and keeps it in a private Drive folder.
 * Runs by itself: collect() every 6 hours. Needs the "Drive API" service turned on (appsscript.json does that),
 * so an old copy is really erased instead of sitting in Drive's trash for another month.
 * Settings (Project Settings > Script properties): APP, READ_KEY, REPORT_KEY, EMAIL. The owner runs makeKeys() once, copies the
 * two keys into Cloudflare himself (READ_KEY goes in as BACKUP_KEY), then runs turnOn() once. The keys are never printed.
 */
var APP_ADDRESS = ''; // filled in only on the owner's own copy, because this file is public
var DAY = 86400000, KEEP_DAYS = 29; // checked every 6 hours, so a copy is gone before its 30th day ends

/* Run once. Running it again never changes a key that's already there. */
function makeKeys() {
  var p = PropertiesService.getScriptProperties();
  if (!p.getProperty('APP')) { if (!/^https:\/\/[^\/]+$/.test(APP_ADDRESS)) throw new Error('The app\'s address is missing at the top of this script.'); p.setProperty('APP', APP_ADDRESS); }
  if (!p.getProperty('EMAIL')) p.setProperty('EMAIL', Session.getEffectiveUser().getEmail());
  ['READ_KEY', 'REPORT_KEY'].forEach(function (k) { if (!p.getProperty(k)) p.setProperty(k, Utilities.getUuid() + Utilities.getUuid()); });
  console.log('Both keys are made. They are in Project Settings, under Script properties.');
}
/* Makes one backup now. Only if that worked does it start running by itself. */
function turnOn() {
  var p = PropertiesService.getScriptProperties(), t = Date.now();
  collect();
  if (Number(p.getProperty('LAST_GOOD') || 0) < t) throw new Error('The first backup did not work, so nothing was turned on. The reason is in your email.');
  if (!ScriptApp.getProjectTriggers().some(function (g) { return g.getHandlerFunction() === 'collect'; })) ScriptApp.newTrigger('collect').timeBased().everyHours(6).create();
  console.log('The first backup worked. It now runs every 6 hours.');
}
function collect() {
  var p = PropertiesService.getScriptProperties(), now = Date.now(), problem = '';
  try {
    clean_(p);
    var data = getCopy_(p, Number(p.getProperty('LOG_AT') || 0)), moved = '';
    if (data && data.db && Array.isArray(data.log) && Array.isArray(data.gone) && p.getProperty('DB')) {
      if (data.db !== p.getProperty('DB')) moved = 'The app has a new database';
      // Every good answer has at least one new log line. None, or a shorter erase list, means the same database was put back to an earlier day.
      else if (Number(p.getProperty('LOG_AT') || 0) && !data.log.length || data.gone.length < Number(p.getProperty('LAST_GONE') || 0)) moved = 'The app\'s database was put back to an earlier day';
    }
    var before = Number(p.getProperty('LAST_COUNT') || 0);
    if (moved) data = getCopy_(p, 0); // the old counts don't apply
    var bad = whyBad_(data, p, !!moved);
    if (bad) throw new Error(bad);
    if (moved) {
      var newest = copies_(p)[0];
      // If the new one holds fewer houses, the last copy from before stays until he says otherwise.
      if (newest && data.count < before && !p.getProperty('KEEPER')) { p.setProperty('KEEPER', newest.file.getName()); p.setProperty('KEEPER_COUNT', String(before)); }
      p.setProperty('SPLIT', day_(now) + '|' + tag_(p, day_(now)));
      p.setProperty('MOVED', moved + ' with ' + data.count + (data.count === 1 ? ' record' : ' records') + '. The last copy before that had ' + before + '. If you did not just restore a backup or undo something in Cloudflare, open the app and check your catalog now.'); // emailed until it really goes out
      p.deleteProperty('LOG_AT');
    }
    if (data.log.length) {
      saveLog_(p, data.log, now);
      p.setProperty('LOG_AT', String(data.log[data.log.length - 1].id));
    }
    if (p.getProperty('KEEPER') && data.count >= Number(p.getProperty('KEEPER_COUNT') || 0)) { p.deleteProperty('KEEPER'); p.deleteProperty('KEEPER_COUNT'); }
    var body = JSON.stringify({ made: data.made, count: data.count, house: data.house, field: data.field, pull: data.pull, search: data.search, gone: data.gone });
    // A copy of a new database never takes the place of an older database's copy from the same day.
    var split = String(p.getProperty('SPLIT') || '').split('|');
    p.setProperty('DB', String(data.db || '')); // before the save, so a run cut off here doesn't look like another new database
    saveCopy_(p, 'load-calc-' + day_(now) + (split[0] === day_(now) ? split[1] : '') + '.json', body);
    p.setProperty('LAST_COUNT', String(data.count)); p.setProperty('LAST_GOOD', String(now)); p.setProperty('LAST_GONE', String(data.gone.length)); p.setProperty('LAST_FIELD', String(data.field.length));
    tidy_(p, now);
    if (p.getProperty('MOVED')) {
      var keep = p.getProperty('KEEPER');
      MailApp.sendEmail(p.getProperty('EMAIL'), 'Load Calc: check your catalog', p.getProperty('MOVED') + ' Older copies stay in Drive until they are 30 days old.' + (keep ? ' The one named ' + keep + ' stays until you delete it yourself.' : '') + '\n');
      p.deleteProperty('MOVED');
    }
    report_(p, { lastGood: now, copies: copies_(p).length, problem: '' });
    // Told to the app only after the email really went out. If the app didn't hear it last time, it's told again without a second email.
    var told = String(p.getProperty('MAILED') || '').split(','), short = function (id) { return String(id).slice(0, 8); };
    var sent = warn_(p, data.warn.filter(function (id) { return told.indexOf(short(id)) < 0; }), Number(data.lateWarn || 0));
    if (data.warn.length) {
      p.setProperty('MAILED', data.warn.slice(0, 900).map(short).join(','));
      report_(p, { emailed: data.warn });
    }
    p.deleteProperty('MAILED');
    p.deleteProperty('TOLD');
    if (data.count && now - Number(data.daily || data.began || now) > 2 * DAY) tell_(p, now, 'Backups work, but the app\'s daily erase check ' + (data.daily ? 'has not run since ' + new Date(data.daily).toDateString() : 'has never run') + '. Old houses and gate codes may be staying too long.', 'TOLD_DAILY');
  } catch (e) {
    problem = String(e.message || e);
    try { tidy_(p, now); } catch (e3) { problem += ' Old copies could not be cleared either.'; } // copies still age out while backups fail; the newest one always stays
    try { report_(p, { problem: 'The last backup run had a problem: ' + problem }); } catch (e2) { problem += ' The app could not be told either.'; }
    tell_(p, now, problem);
  }
}
function day_(now) { return Utilities.formatDate(new Date(now), 'America/Denver', 'yyyy-MM-dd'); }
/* The first name not used yet today: -new, -new2, -new3. */
function tag_(p, day) {
  var used = copies_(p).map(function (c) { return c.day; }), n = 1;
  while (used.indexOf(day + '-new' + (n > 1 ? n : '')) >= 0) n++;
  return '-new' + (n > 1 ? n : '');
}
function getCopy_(p, last) {
  var r = UrlFetchApp.fetch(p.getProperty('APP') + '/backup/export?log=' + last, { headers: { Authorization: 'Bearer ' + p.getProperty('READ_KEY') }, muteHttpExceptions: true, followRedirects: false });
  if (r.getResponseCode() !== 200) throw new Error('The app answered ' + r.getResponseCode() + '.');
  return JSON.parse(r.getContentText());
}
/* A copy only counts as good if it is whole. Fewer houses is fine only when the erase list explains it. */
function whyBad_(d, p, moved) {
  var lastCount = Number(p.getProperty('LAST_COUNT') || 0), lastGone = Number(p.getProperty('LAST_GONE') || 0), lastField = Number(p.getProperty('LAST_FIELD') || 0);
  if (!d || d.app !== 'load-calc' || ['house', 'field', 'pull', 'search', 'gone', 'log', 'warn'].some(function (k) { return !Array.isArray(d[k]); })) return 'The copy is missing parts.';
  if (d.count !== d.house.length) return 'The copy has the wrong house count.';
  if (moved) return ''; // the rest compares it with the last copy
  if (d.gone.length < lastGone) return 'The erase list got shorter.';
  if (d.count < lastCount - (d.gone.length - lastGone)) return 'The copy has ' + d.count + ' houses, and the last one had ' + lastCount + '. The erase list does not explain it.';
  if (lastField && !d.field.length && d.gone.length === lastGone) return 'The copy has no notes or checks, and the last one did.';
  return '';
}
/* One folder, remembered by its ID. A folder with the same name from somebody else is never used. */
function folder_(p) {
  var id = p.getProperty('FOLDER'), f;
  if (!id) { f = DriveApp.createFolder('Load Calc backups'); p.setProperty('FOLDER', f.getId()); return f; }
  f = DriveApp.getFolderById(id);
  if (f.isTrashed()) throw new Error('The backup folder is in the Drive trash. Put it back.');
  if (f.getSharingAccess() !== DriveApp.Access.PRIVATE || f.getEditors().length || f.getViewers().length) throw new Error('The backup folder is shared with someone. Stop sharing it. No copy was saved.');
  return f;
}
function files_(p) { var i = folder_(p).getFiles(), out = []; while (i.hasNext()) out.push(i.next()); return out; }
/* Erases for good. Drive's trash would keep an erased house another 30 days. */
function remove_(f) { Drive.Files.remove(f.getId()); }
function copies_(p) {
  return files_(p).map(function (f) { var m = f.getName().match(/^load-calc-(\d{4}-\d\d-\d\d)(-new\d*)?\.json$/); return m && { day: m[1] + (m[2] || ''), at: new Date(m[1] + 'T12:00:00Z').getTime(), file: f }; })
    .filter(Boolean).sort(function (a, b) { return a.day < b.day ? 1 : -1; });
}
/* A copy that was never finished holds the same private data as a good one, so it goes. */
function clean_(p) { files_(p).forEach(function (f) { if (/\.new$/.test(f.getName())) remove_(f); }); }
/* Saves under a temporary name, reads it back, and only then replaces today's earlier copy. */
function saveCopy_(p, name, body) {
  var made = folder_(p).createFile(name + '.new', body, 'application/json');
  if (made.getBlob().getDataAsString() !== body) { remove_(made); throw new Error('The saved copy did not read back right.'); }
  var old = copies_(p).filter(function (c) { return c.file.getName() === name; });
  made.setName(name); old.forEach(function (c) { remove_(c.file); });
}
/* The newest copy always stays, and so does the last one from before a smaller new database. */
function tidy_(p, now) {
  var keep = p.getProperty('KEEPER');
  copies_(p).slice(1).forEach(function (c) { if (c.file.getName() !== keep && now - c.at > KEEP_DAYS * DAY) remove_(c.file); });
  files_(p).forEach(function (f) { var m = f.getName().match(/^log-(\d{4})-(\d\d)\.csv$/); if (m && now - Date.UTC(+m[1], +m[2], 1) > 366 * DAY) remove_(f); });
}
function saveLog_(p, rows, now) {
  var name = 'log-' + Utilities.formatDate(new Date(now), 'America/Denver', 'yyyy-MM') + '.csv', had = files_(p).filter(function (f) { return f.getName() === name; })[0];
  var f = had || folder_(p).createFile(name, 'number,when,what,record\n', 'text/csv');
  f.setContent(f.getBlob().getDataAsString() + rows.map(function (r) { return [r.id, new Date(r.at).toISOString(), r.event, r.house].join(','); }).join('\n') + '\n');
}
/* A count and a link. Never an address. Reports a house as warned only after the email went out. */
function warn_(p, ids, late) {
  if (!ids.length) return [];
  MailApp.sendEmail(p.getProperty('EMAIL'), 'Load Calc: ' + ids.length + (ids.length === 1 ? ' house erases' : ' houses erase') + ' in 30 days', ids.length + (ids.length === 1 ? ' saved house has' : ' saved houses have') + ' not been opened in almost 3 years. Open the app to see which, and tap Keep or Hold to stop it.' + (late ? ' This warning is late. Nothing erases until 30 days from today.' : '') + '\n\n' + p.getProperty('APP') + '\n');
  return ids;
}
function report_(p, body) {
  var r = UrlFetchApp.fetch(p.getProperty('APP') + '/backup/report', { method: 'post', contentType: 'application/json', payload: JSON.stringify(body), headers: { Authorization: 'Bearer ' + p.getProperty('REPORT_KEY') }, muteHttpExceptions: true, followRedirects: false });
  if (r.getResponseCode() !== 200) throw new Error('The app did not take the report (' + r.getResponseCode() + ').');
}
/* One email a day at most about the same trouble. */
function tell_(p, now, problem, note) {
  note = note || 'TOLD';
  if (now - Number(p.getProperty(note) || 0) < DAY) return;
  var kept = 'I could not check for older copies.';
  try { var c = copies_(p); kept = c.length ? 'The newest copy in your Drive folder "Load Calc backups" is from ' + c[0].day.slice(0, 10) + '.' : 'There is no good copy in your Drive yet.'; } catch (e) { /* the words above still fit */ }
  try {
    MailApp.sendEmail(p.getProperty('EMAIL'), 'Load Calc: the backup needs a look', problem + '\n\n' + kept + '\n');
    p.setProperty(note, String(now));
  } catch (e) { console.log('Email failed: ' + e); } // tried again next run; the app also shows it
}
