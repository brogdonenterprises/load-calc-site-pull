/**
 * Load Calc backups. Lives in Matt's own Google account, away from the app.
 * The app has no way in here. This script reads one copy from the app and keeps it in a private Drive folder.
 * Runs by itself: collect() every 6 hours.
 * Settings (Project Settings > Script properties), typed by Matt: APP, READ_KEY, REPORT_KEY, EMAIL
 */
var DAY = 86400000, KEEP_DAYS = 30;

function collect() {
  var p = PropertiesService.getScriptProperties(), now = Date.now(), problem = '';
  try {
    var last = Number(p.getProperty('LOG_AT') || 0), data = getCopy_(p, last);
    var bad = whyBad_(data, Number(p.getProperty('LAST_COUNT') || 0), lastGone_(p));
    if (bad) throw new Error(bad);
    if (data.log.length) {
      saveLog_(data.log, now);
      p.setProperty('LOG_AT', String(data.log[data.log.length - 1].id));
    }
    var day = Utilities.formatDate(new Date(now), 'America/Denver', 'yyyy-MM-dd');
    var body = JSON.stringify({ made: data.made, count: data.count, house: data.house, field: data.field, pull: data.pull, search: data.search, gone: data.gone });
    var file = saveCopy_('load-calc-' + day + '.json', body);
    // Read it back before trusting it.
    if (JSON.parse(file.getBlob().getDataAsString()).count !== data.count) throw new Error('The saved copy did not read back right.');
    p.setProperty('LAST_COUNT', String(data.count)); p.setProperty('LAST_GOOD', String(now)); p.setProperty('LAST_GONE', String(data.gone.length));
    tidy_(now);
    report_(p, { lastGood: now, copies: copies_().length, problem: '' });
    // Told to the app only after the email really went out.
    var sent = warn_(p, data.warn);
    if (sent.length) report_(p, { emailed: sent });
    p.deleteProperty('TOLD');
  } catch (e) {
    problem = String(e.message || e);
    try { report_(p, { problem: 'The last backup run had a problem: ' + problem }); } catch (e2) { problem += ' The app could not be told either.'; }
    tell_(p, now, problem);
  }
}
function getCopy_(p, last) {
  var r = UrlFetchApp.fetch(p.getProperty('APP') + '/backup/export?log=' + last, { headers: { Authorization: 'Bearer ' + p.getProperty('READ_KEY') }, muteHttpExceptions: true, followRedirects: false });
  if (r.getResponseCode() !== 200) throw new Error('The app answered ' + r.getResponseCode() + '.');
  return JSON.parse(r.getContentText());
}
/* A copy only counts as good if it is whole. Fewer houses is fine only when the erase list explains it. */
function whyBad_(d, lastCount, lastGone) {
  if (!d || d.app !== 'load-calc' || !Array.isArray(d.house) || !Array.isArray(d.field) || !Array.isArray(d.pull) || !Array.isArray(d.gone) || !Array.isArray(d.log) || !Array.isArray(d.warn)) return 'The copy is missing parts.';
  if (d.count !== d.house.length) return 'The copy has the wrong house count.';
  if (d.gone.length < lastGone) return 'The erase list got shorter.';
  if (d.count < lastCount - (d.gone.length - lastGone)) return 'The copy has ' + d.count + ' houses, and the last one had ' + lastCount + '. The erase list does not explain it.';
  return '';
}
function lastGone_(p) { return Number(p.getProperty('LAST_GONE') || 0); }
function folder_() { var i = DriveApp.getFoldersByName('Load Calc backups'); return i.hasNext() ? i.next() : DriveApp.createFolder('Load Calc backups'); }
function copies_() { var i = folder_().getFiles(), out = []; while (i.hasNext()) { var f = i.next(), m = f.getName().match(/^load-calc-(\d{4}-\d\d-\d\d)\.json$/); if (m) out.push({ day: m[1], file: f }); } return out.sort(function (a, b) { return a.day < b.day ? 1 : -1; }); }
function saveCopy_(name, body) {
  var made = folder_().createFile(name + '.new', body, 'application/json'), old = copies_().filter(function (c) { return c.file.getName() === name; });
  made.setName(name); old.forEach(function (c) { if (c.file.getId() !== made.getId()) c.file.setTrashed(true); });
  return made;
}
/* Only runs after a new good copy is saved, and the newest copy always stays. */
function tidy_(now) {
  copies_().slice(1).forEach(function (c) { if (now - new Date(c.day + 'T12:00:00Z').getTime() > KEEP_DAYS * DAY) c.file.setTrashed(true); });
  var i = folder_().getFiles(); while (i.hasNext()) { var f = i.next(), m = f.getName().match(/^log-(\d{4})-(\d\d)\.csv$/); if (m && now - Date.UTC(+m[1], +m[2], 1) > 366 * DAY) f.setTrashed(true); }
}
function saveLog_(rows, now) {
  var name = 'log-' + Utilities.formatDate(new Date(now), 'America/Denver', 'yyyy-MM') + '.csv', i = folder_().getFilesByName(name);
  var f = i.hasNext() ? i.next() : folder_().createFile(name, 'number,when,what,record\n', 'text/csv');
  f.setContent(f.getBlob().getDataAsString() + rows.map(function (r) { return [r.id, new Date(r.at).toISOString(), r.event, r.house].join(','); }).join('\n') + '\n');
}
/* A count and a link. Never an address. Reports a house as warned only after the email went out. */
function warn_(p, ids) {
  if (!ids.length) return [];
  MailApp.sendEmail(p.getProperty('EMAIL'), 'Load Calc: ' + ids.length + (ids.length === 1 ? ' house erases' : ' houses erase') + ' in 30 days', ids.length + (ids.length === 1 ? ' saved house has' : ' saved houses have') + ' not been opened in almost 3 years. Open the app to see which, and tap Keep or Hold to stop it.\n\n' + p.getProperty('APP') + '\n');
  return ids;
}
function report_(p, body) {
  var r = UrlFetchApp.fetch(p.getProperty('APP') + '/backup/report', { method: 'post', contentType: 'application/json', payload: JSON.stringify(body), headers: { Authorization: 'Bearer ' + p.getProperty('REPORT_KEY') }, muteHttpExceptions: true, followRedirects: false });
  if (r.getResponseCode() !== 200) throw new Error('The app did not take the report (' + r.getResponseCode() + ').');
}
/* One email a day at most while backups are failing. */
function tell_(p, now, problem) {
  if (now - Number(p.getProperty('TOLD') || 0) < DAY) return;
  try {
    MailApp.sendEmail(p.getProperty('EMAIL'), 'Load Calc: the backup did not work', problem + '\n\nThe last good copy is still in your Drive folder "Load Calc backups". Nothing was removed.\n');
    p.setProperty('TOLD', String(now));
  } catch (e) { console.log('Email failed: ' + e); } // tried again next run; the app also shows it
}
