/* Rechnungssystem – Kernlogik (Berechnung, Texte, PDF- und Word-Erzeugung) */
(function (root) {
'use strict';

const DEFAULT_SETTINGS = {
  firma: {
    name: 'Automobilzentrum Rhein-Main',
    strasse: 'Schleifweg 19',
    plzort: '64569 Nauheim',
    tel: '+49 6152 978831013',
    mobil: '+49 173 1758630',
    email: 'Azm-rm@gmx.de',
    bank: 'Volksbank Mainspitze',
    iban: 'DE46 5086 2903 0000 1205 45',
    bic: 'GENODE51GIN',
    ustid: 'DE368906979',
    gf: 'Redouan Boufoussan',
    unterzeichner: 'Redouan Boufoussan'
  },
  nextNr: 169,
  nrJahr: 2026,
  kautionProzent: 19,
  kautionFristTage: 60,
  agbAnhaengen: true
};

const EU = ['Belgien','Bulgarien','Dänemark','Estland','Finnland','Frankreich','Griechenland','Irland','Italien','Kroatien','Lettland','Litauen','Luxemburg','Malta','Niederlande','Österreich','Polen','Portugal','Rumänien','Schweden','Slowakei','Slowenien','Spanien','Tschechien','Ungarn','Zypern'];
const DRITTLAND = ['Marokko','Algerien','Tunesien','Libyen','Ägypten','Türkei','Schweiz','Norwegen','Vereinigtes Königreich','Serbien','Albanien','Kosovo','Bosnien und Herzegowina','Nordmazedonien','Montenegro','Ukraine','Moldau','Georgien','Armenien','Aserbaidschan','Libanon','Jordanien','Syrien','Irak','Vereinigte Arabische Emirate','Saudi-Arabien','Kasachstan','Senegal','Nigeria','Ghana','Kamerun'];

const TYPES = {
  inland19:  { kurz: 'Inland 19 % MwSt',     mode: 'regel',   region: 'inland' },
  inland25a: { kurz: 'Inland §25a',          mode: 'diff',    region: 'inland' },
  eu_netto:  { kurz: 'EU-Händler netto',     mode: 'igl',     region: 'eu', kaution: true },
  eu_privat: { kurz: 'EU mit 19 % MwSt',     mode: 'regel',   region: 'eu' },
  eu_25a:    { kurz: 'EU §25a',              mode: 'diff',    region: 'eu' },
  export:    { kurz: 'Drittland Export netto', mode: 'ausfuhr', region: 'drittland', kaution: false }
};

function regionOf(land) {
  const l = (land || '').trim().toLowerCase();
  if (!l || l === 'deutschland' || l === 'germany') return 'inland';
  if (EU.some(e => e.toLowerCase() === l)) return 'eu';
  return 'drittland';
}
function suggestType(land, kundentyp) {
  const r = regionOf(land);
  if (r === 'inland') return 'inland19';
  if (r === 'eu') return kundentyp === 'gewerbe' ? 'eu_netto' : 'eu_privat';
  return 'export';
}

const cents = v => {
  if (typeof v === 'number') return Math.round(v * 100);
  const s = String(v || '').replace(/\s|€/g, '');
  if (!s) return 0;
  // "50.285,71" oder "50285.71" oder "59840"
  let n;
  if (s.includes(',')) n = parseFloat(s.replace(/\./g, '').replace(',', '.'));
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) n = parseFloat(s.replace(/\./g, ''));
  else n = parseFloat(s);
  return isNaN(n) ? 0 : Math.round(n * 100);
};
const eur = c => (c / 100).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €';
function dateDE(iso) {
  if (!iso) return '';
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('de-DE', { day: 'numeric', month: 'long', year: 'numeric' });
}
function dateShort(iso) {
  if (!iso) return '';
  const [y, m, d] = iso.split('-');
  return `${d}.${m}.${y}`;
}
function addDays(iso, n) {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(y, m - 1, d + n);
  return dt.getFullYear() + '-' + String(dt.getMonth() + 1).padStart(2, '0') + '-' + String(dt.getDate()).padStart(2, '0');
}
function todayISO() {
  const d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
function monthsBetween(ezStr, refIso) {
  // ez: "1/2023" oder "01.2023" oder "15.01.2023"
  const m = String(ezStr || '').match(/(?:(\d{1,2})[./])?(\d{1,2})[./](\d{4})/);
  if (!m) return null;
  const [ry, rm] = refIso.split('-').map(Number);
  return (ry - Number(m[3])) * 12 + (rm - Number(m[2]));
}

function fileBase(inv) {
  const parts = [inv.nr, inv.fz.marke, inv.fz.modell, inv.kunde.land || 'Deutschland'];
  return parts.filter(Boolean).join(' ').replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, ' ').trim();
}

/* ---------- Berechnung + Texte ---------- */
function calc(inv, S) {
  const T = TYPES[inv.typ];
  const F = S.firma;
  const land = inv.kunde.land || 'Deutschland';
  const warn = [];

  const pos = [];
  const fzRows = [['Marke:', inv.fz.marke], ['Modell:', inv.fz.modell], ['Kilometerstand:', inv.fz.km ? inv.fz.km + ' km' : ''],
    ['Fahrgestellnr.:', inv.fz.fin], ['Erstzulassung:', inv.fz.ez], ['Farbe:', inv.fz.farbe]].filter(r => r[1]);
  if (inv.fz.ausstattung) fzRows.push(['Ausstattung:', inv.fz.ausstattung]);
  pos.push(fzRows.length ? { rows: fzRows, betrag: cents(inv.fz.preis) } : { rows: [['Fahrzeug', '']], betrag: cents(inv.fz.preis), single: true });
  (inv.extras || []).forEach(e => { if (e.bez || e.betrag) pos.push({ rows: [[e.bez || '', '']], betrag: cents(e.betrag), single: true }); });

  const sum = pos.reduce((a, p) => a + p.betrag, 0);
  let netto = sum, ust = 0, brutto = sum;
  const totals = [];
  let rate = 0;
  if (T.mode === 'regel') {
    rate = 19;
    const factor = 1 + rate / 100;
    if (inv.preisModus === 'brutto') {
      // Positionen als Netto darstellen
      pos.forEach(p => { p.netto = Math.round(p.betrag / factor); });
      brutto = sum; netto = Math.round(brutto / factor); ust = brutto - netto;
    } else {
      pos.forEach(p => { p.netto = p.betrag; });
      netto = sum; ust = Math.round(netto * rate / 100); brutto = netto + ust;
    }
    totals.push(['Netto', eur(netto)], ['zzgl. 19 % USt', eur(ust)], ['Brutto', eur(brutto), true]);
  } else {
    pos.forEach(p => { p.netto = p.betrag; });
    if (T.mode === 'diff') {
      totals.push(['Gesamtbetrag', eur(brutto), true]);
    } else {
      totals.push(['Netto', eur(netto)], ['USt 0 % (steuerfrei)', eur(0)], ['Gesamtbetrag', eur(brutto), true]);
    }
  }

  const anz = cents(inv.anzahlung);
  const kautionAn = !!(inv.kaution && inv.kaution.an) && (T.mode === 'igl' || T.mode === 'ausfuhr');
  const kautionBetrag = kautionAn ? cents(inv.kaution.betrag) : 0;
  const kautionNr = inv.nr + '-K';
  if (anz) totals.push(['abzgl. Anzahlung', '− ' + eur(anz)], ['Restbetrag', eur(brutto - anz), true]);
  if (kautionAn) totals.push(['zzgl. Kaution (separater Beleg)', eur(kautionBetrag)], ['Zu zahlen gesamt', eur(brutto - anz + kautionBetrag), true]);

  // Texte
  const items = [];
  const ov = inv.texte || {};
  const LABELS = { anrede: 'Anrede', intro: 'Einleitung', steuer: 'Steuerhinweis', pflicht: 'Pflichten des Käufers', gewaehr: 'Gewährleistung', zustand: 'Zustand / Unfall', bemerkung: 'Eigene Bemerkung', kaution: 'Hinweis Kaution', zahlung: 'Zahlungsbedingung', gruss: 'Schlusssatz' };
  const add = (k, t, fixed) => items.push({ k, label: LABELS[k], std: t, t: (!fixed && typeof ov[k] === 'string') ? ov[k] : t, changed: !fixed && typeof ov[k] === 'string' && ov[k] !== t, fixed: !!fixed });
  add('anrede', inv.kunde.anrede || 'Sehr geehrte Damen und Herren,');
  add('intro', 'hiermit stellen wir Ihnen folgendes Fahrzeug in Rechnung:');
  if (T.mode === 'regel') {
    if (T.region === 'eu') add('steuer', `Lieferung an eine Privatperson mit Wohnsitz in ${land}. Die Lieferung wird in Deutschland mit 19 % Umsatzsteuer besteuert.`);
  } else if (T.mode === 'diff') {
    add('steuer', 'Gebrauchtgegenstände / Sonderregelung. Differenzbesteuerung gemäß § 25a UStG. Die Umsatzsteuer wird nicht gesondert ausgewiesen und berechtigt nicht zum Vorsteuerabzug.');
  } else if (T.mode === 'igl') {
    add('steuer', `Steuerfreie innergemeinschaftliche Lieferung gemäß § 4 Nr. 1 Buchst. b i. V. m. § 6a UStG. Der Erwerb unterliegt in ${land} der Erwerbsbesteuerung durch den Käufer. USt-IdNr. Verkäufer: ${F.ustid} · USt-IdNr. Käufer: ${inv.kunde.ustid || '—'}`);
    add('pflicht', `Der Käufer versichert, das Fahrzeug nach ${land} zu verbringen und dort zuzulassen, und bestätigt den Erhalt mit der Gelangensbestätigung.`);
  } else if (T.mode === 'ausfuhr') {
    add('steuer', `Steuerfreie Ausfuhrlieferung gemäß § 4 Nr. 1 Buchst. a i. V. m. § 6 UStG. Bestimmungsland: ${land} (Drittland).`);
    add('pflicht', `Der Käufer verpflichtet sich, das Fahrzeug unverzüglich nach ${land} auszuführen und uns den Ausfuhrnachweis (Ausgangsvermerk der Zollstelle) zu übergeben. Zoll, Einfuhrabgaben, Steuern und Zulassung im Bestimmungsland trägt der Käufer.`);
  }

  // Gewährleistung
  const vorbehalt = 'Unberührt bleiben Ansprüche wegen Vorsatz, grober Fahrlässigkeit sowie wegen Verletzung von Leben, Körper oder Gesundheit.';
  let gesondert = false;
  if (inv.kundentyp === 'gewerbe') {
    add('gewaehr', `Der Käufer ist Unternehmer im Sinne des § 14 BGB. Das Fahrzeug wird unter Ausschluss jeglicher Gewährleistung verkauft. ${vorbehalt}`);
  } else if (T.mode === 'ausfuhr') {
    add('gewaehr', `Verkauf zum Export in ein Drittland. Die Gewährleistung ist ausgeschlossen, soweit gesetzlich zulässig. ${vorbehalt}`);
  } else {
    add('gewaehr', 'Die Verjährungsfrist für Mängelansprüche wird auf ein Jahr ab Übergabe verkürzt. Der Käufer wurde vor Vertragsschluss eigens hierüber in Kenntnis gesetzt; die Verkürzung wird ausdrücklich und gesondert vereinbart (§ 476 Abs. 2 BGB). ' + vorbehalt);
    gesondert = true;
  }
  if (inv.hinweisUnfall) add('zustand', 'Das Fahrzeug ist ein Gebrauchtfahrzeug und wird wie besichtigt und Probe gefahren verkauft. Unfallschäden (auch reparierte), Vorschäden und Nachlackierungen können vorhanden sein und sind im Kaufpreis berücksichtigt.');
  if (inv.bemerkung) add('bemerkung', inv.bemerkung, true);

  const zahlung = {
    ueberweisung: 'Zahlungsbedingungen: Zahlung sofort nach Rechnungseingang ohne Abzüge auf das unten genannte Konto.',
    bar: 'Der Rechnungsbetrag wurde in bar erhalten.',
    bezahlt: 'Der Rechnungsbetrag wurde vollständig bezahlt.'
  }[inv.zahlart || 'ueberweisung'];
  
  if (kautionAn) add('kaution', `Zusätzlich wird eine Kaution in Höhe von ${eur(kautionBetrag)} gemäß Kautionsrechnung Nr. ${kautionNr} fällig. Sie wird nach Vorlage der Nachweise zurückerstattet.`);
  add('zahlung', zahlung);
  add('gruss', 'Bei Rückfragen stehen wir selbstverständlich jederzeit gerne zur Verfügung.\nMit freundlichen Grüßen');
  const get = k => { const it = items.find(i => i.k === k); return it ? it.t : ''; };
  const texte = items.filter(i => !['anrede', 'intro', 'zahlung', 'gruss'].includes(i.k)).map(i => i.t).filter(t => t && t.trim());

  // Warnungen
  if (!inv.kunde.name && !inv.kunde.firma) warn.push('Kundenname fehlt.');
  if (!inv.fz.fin) warn.push('Fahrgestellnummer fehlt.');
  if (!sum) warn.push('Preis fehlt.');
  if (T.region !== regionOf(land)) warn.push(`Verkaufsart „${T.kurz}“ passt nicht zum Land „${land}“.`);
  if (T.mode === 'igl') {
    if (!inv.kunde.ustid) warn.push('EU-Händler netto: USt-IdNr. des Käufers fehlt. Ohne gültige USt-IdNr. keine steuerfreie Lieferung.');
    else warn.push('USt-IdNr. des Käufers vor Übergabe beim BZSt (qualifizierte Bestätigungsabfrage) prüfen und Ausdruck ablegen.');
    if (inv.kundentyp !== 'gewerbe') warn.push('EU netto ist nur an Unternehmer möglich. Bei Privatkunden „EU mit 19 % MwSt“ wählen.');
  }
  if (T.region === 'eu' && T.mode !== 'igl' && inv.kundentyp === 'privat') {
    const mon = monthsBetween(inv.fz.ez, inv.datum);
    const km = parseInt(String(inv.fz.km || '').replace(/\D/g, ''), 10);
    if ((mon !== null && mon <= 6) || (!isNaN(km) && km <= 6000)) warn.push('Achtung: Fahrzeug gilt evtl. als Neufahrzeug (≤ 6 Monate oder ≤ 6.000 km). Dann wird es im Bestimmungsland besteuert (§ 1b UStG), Steuerberater fragen.');
  }
  if (inv.zahlart === 'bar' && brutto >= 1000000) warn.push('Barzahlung ab 10.000 €: Käufer nach Geldwäschegesetz identifizieren (Ausweis kopieren).');

  return {
    inv, T, F, land, pos, sum, netto, ust, brutto, rate, totals, texte, zahlung: get('zahlung'), gesondert,
    kautionAn, kautionBetrag, kautionNr, warn, items, anrede: get('anrede'), intro: get('intro'), gruss: get('gruss'),
    frist: kautionAn ? addDays(inv.datum, Number(inv.kaution.fristTage || S.kautionFristTage)) : null
  };
}

/* ---------- PDF (pdfmake) ---------- */
const BLUE = '#1F7BC0', HEAD = '#5B8FD6', GREY = '#9a9a9a';

function pdfFooter(F, icons) {
  const cell = (i, lines) => ({ stack: [{ image: icons[i], width: 22, alignment: 'center', margin: [0, 0, 0, 3] }, { text: lines.join('\n'), alignment: 'center', fontSize: 7 }] });
  return {
    margin: [40, 0, 40, 0],
    stack: [
      { canvas: [{ type: 'line', x1: 0, y1: 11, x2: 515, y2: 11, lineWidth: 1.2, lineColor: BLUE }], margin: [0, 0, 0, -11] },
      { columns: [
        cell(0, [F.name, F.strasse, F.plzort]),
        cell(1, [F.tel, F.mobil, F.email]),
        cell(2, [F.bank, F.iban, 'BIC: ' + F.bic]),
        cell(3, ['USt-IdNr.: ' + F.ustid, 'Geschäftsführer:', F.gf])
      ] }
    ]
  };
}

function kundeLines(inv) {
  const k = inv.kunde;
  const l = [];
  if (k.firma) l.push(k.firma);
  if (k.name) l.push(k.name);
  if (k.strasse) l.push(k.strasse);
  if (k.plzort) l.push(k.plzort);
  l.push(k.land || 'Deutschland');
  if (k.ustid) l.push('USt-IdNr.: ' + k.ustid);
  return l;
}

function pdfHead(m, title, nrLabel, nr) {
  const inv = m.inv, F = m.F;
  const meta = [[nrLabel, nr], [title === 'KAUTION' ? 'Datum:' : 'Rechnungsdatum:', dateShort(inv.datum)]];
  if (title === 'RECHNUNG') meta.push(['Lieferdatum:', dateShort(inv.lieferdatum || inv.datum)]);
  if (inv.kunde.kdnr) meta.push(['Kunden-Nr.:', inv.kunde.kdnr]);
  return [
    { text: title, fontSize: 26, color: GREY, margin: [0, 0, 0, 2] },
    { canvas: [{ type: 'line', x1: 0, y1: 0, x2: 515, y2: 0, lineWidth: 1.5, lineColor: BLUE }], margin: [0, 0, 0, 12] },
    { text: `${F.name} – ${F.strasse} - ${F.plzort}`, fontSize: 6.5, bold: true, color: BLUE, margin: [0, 0, 0, 6] },
    { columns: [
      { width: '*', stack: kundeLines(inv).map(t => ({ text: t, fontSize: 9.5, margin: [0, 0, 0, 2] })) },
      { width: 'auto', table: { body: meta.map(r => [{ text: r[0], bold: true, alignment: 'right', fontSize: 9 }, { text: r[1], fontSize: 9 }]) }, layout: 'noBorders' }
    ] },
    { text: dateDE(inv.datum), alignment: 'right', fontSize: 9, margin: [0, 6, 0, 6] }
  ];
}

function pdfInvoiceContent(m) {
  const inv = m.inv;
  const c = [];
  c.push(...pdfHead(m, 'RECHNUNG', 'Rechnung Nr.:', inv.nr));
  c.push({ text: 'RECHNUNG NR. ' + inv.nr, bold: true, color: BLUE, fontSize: 11.5, margin: [0, 0, 0, 6] });
  c.push({ text: m.anrede, fontSize: 9.5, margin: [0, 0, 0, 3] });
  c.push({ text: m.intro, fontSize: 9.5, margin: [0, 0, 0, 6] });

  const showNetto = m.T.mode === 'regel';
  const hdr = ['Pos.', 'Bezeichnung', 'Menge', showNetto ? 'E-Preis netto' : 'E-Preis', 'Gesamt'].map((t, i) => ({ text: t, bold: true, color: 'white', fillColor: i >= 3 ? '#d9d9d9' : HEAD, alignment: i === 1 ? 'center' : (i >= 2 ? 'right' : 'left'), fontSize: 9, ...(i >= 3 ? { color: '#000' } : {}) }));
  const body = [hdr];
  m.pos.forEach((p, i) => {
    const desc = p.single ? { text: p.rows[0][0], fontSize: 9 } : { table: { widths: [72, '*'], body: p.rows.map(r => [{ text: r[0], fontSize: 9 }, { text: r[1], fontSize: 9 }]) }, layout: { defaultBorder: false, paddingTop: () => 1, paddingBottom: () => 1, paddingLeft: () => 0 } };
    const v = eur(showNetto ? p.netto : p.betrag);
    body.push([{ text: String(i + 1), fontSize: 9, alignment: 'center' }, desc, { text: '1', fontSize: 9, alignment: 'right' }, { text: v, fontSize: 9, alignment: 'right' }, { text: v, fontSize: 9, alignment: 'right' }]);
  });
  c.push({ table: { headerRows: 1, widths: [28, '*', 40, 75, 75], body }, layout: { hLineWidth: (i, n) => (i === 1 || i === n.table.body.length) ? 1 : 0, vLineWidth: () => 0, paddingTop: () => 3, paddingBottom: () => 3 } });

  const lastB = m.totals.map(t => !!t[2]).lastIndexOf(true);
  c.push({ columns: [{ width: '*', text: '' }, { width: 230, table: { widths: ['*', 'auto'], body: m.totals.map((t, i) => [
    { text: t[0], fontSize: 9, bold: !!t[2], color: i === lastB ? 'white' : '#000', fillColor: i === lastB ? HEAD : null },
    { text: t[1], fontSize: 9, bold: !!t[2], alignment: 'right', color: i === lastB ? 'white' : '#000', fillColor: i === lastB ? HEAD : null }]) }, layout: { defaultBorder: false, paddingTop: () => 2, paddingBottom: () => 2 } }], margin: [0, 6, 0, 6] });

  m.texte.forEach(t => c.push({ text: t, fontSize: 8, margin: [0, 0, 0, 2] }));
  if (m.zahlung.trim()) c.push({ text: m.zahlung, fontSize: 8, margin: [0, 0, 0, 2] });
  c.push({ text: m.gruss, fontSize: 8, margin: [0, 1, 0, 0] });
  c.push({ text: m.F.name + '\n' + m.F.unterzeichner, fontSize: 8.5, margin: [0, 8, 0, 0] });
  return c;
}

function pdfSign(m) {
  const line = (label) => ({ stack: [{ canvas: [{ type: 'line', x1: 0, y1: 0, x2: 200, y2: 0, lineWidth: 0.6 }], margin: [0, 18, 0, 2] }, { text: label, fontSize: 7.5, color: '#555' }] });
  const cols = { columns: [
    { width: '*', stack: [{ text: m.F.name + '\n' + m.F.unterzeichner, fontSize: 8.5, margin: [0, 4, 0, 0] }, line('Verkäufer')] },
    { width: '*', stack: [{ text: ' \n ', fontSize: 8.5, margin: [0, 4, 0, 0] }, line(m.gesondert ? 'Käufer (auch für die gesonderte Vereinbarung zur Gewährleistung)' : 'Käufer')] }
  ], unbreakable: true };
  return cols;
}

function pdfAgb(agb) {
  const items = agb.map(p => ({ text: p.t, fontSize: p.h ? 6 : 5.5, bold: p.h, margin: [0, p.h ? 2.5 : 0, 0, 1], alignment: 'justify', lineHeight: 1.0 }));
  return [{ text: 'Allgemeine Geschäftsbedingungen für den Verkauf von Kraftfahrzeugen', bold: true, fontSize: 8.5, margin: [0, 0, 0, 5], pageBreak: 'before' },
    { columns: [{ stack: items.slice(0, SPLIT(agb)) }, { stack: items.slice(SPLIT(agb)) }], columnGap: 14 }];
}
function SPLIT(agb) {
  const total = agb.reduce((a, p) => a + p.t.length + 60, 0); let acc = 0;
  for (let i = 0; i < agb.length; i++) { acc += agb[i].t.length + 60; if (acc > total / 2) return i + 1; }
  return agb.length;
}

function pdfDoc(content, m, icons) {
  return {
    pageSize: 'A4', pageMargins: [40, 30, 40, 72],
    info: { title: 'Rechnung ' + m.inv.nr, author: m.F.name },
    defaultStyle: { font: 'Roboto', fontSize: 9, lineHeight: 1.1 },
    footer: () => pdfFooter(m.F, icons),
    content
  };
}

function buildInvoicePdf(m, S, icons, agb) {
  const content = pdfInvoiceContent(m);
  if (S.agbAnhaengen && agb) content.push(...pdfAgb(agb));
  return pdfDoc(content, m, icons);
}

function kautionTexte(m) {
  const inv = m.inv, F = m.F;
  const l = [];
  l.push(`Bezug: Rechnung Nr. ${inv.nr} vom ${dateShort(inv.datum)} · ${inv.fz.marke || ''} ${inv.fz.modell || ''} · FIN ${inv.fz.fin || '—'}`);
  l.push('Die Kaution ist eine Sicherheitsleistung und unterliegt nicht der Umsatzsteuer. Sie sichert die Umsatzsteuer, die anfällt, wenn die steuerfreie Lieferung nicht nachgewiesen wird.');
  const nach = m.T.mode === 'igl'
    ? [`Foto oder Kopie der neuen Zulassungsbescheinigung aus ${m.land} (mit Fahrgestellnummer ${inv.fz.fin || ''})`, 'die unterschriebene Gelangensbestätigung (Anlage)']
    : ['den Ausfuhrnachweis (Ausgangsvermerk der Zollstelle / ATLAS)', `Foto oder Kopie der Zulassung bzw. Verzollung in ${m.land} (falls vorhanden)`];
  return {
    intro: l,
    nachweise: nach,
    frist: `Bitte senden Sie die Nachweise bis spätestens ${dateDE(m.frist)} an ${F.email} oder per WhatsApp an ${F.mobil}. Die Kaution wird nach Eingang der vollständigen Nachweise in voller Höhe auf das Konto des Käufers zurückerstattet.`,
    folge: 'Liegen die Nachweise bis zu diesem Datum nicht vor, wird die Lieferung als steuerpflichtig behandelt. Die Kaution wird dann mit der geschuldeten Umsatzsteuer verrechnet und die Rechnung entsprechend berichtigt.',
    konto: `Erstattung auf IBAN: ${inv.kunde.iban || '______________________________________'}   Kontoinhaber: ${inv.kunde.kontoinhaber || inv.kunde.name || inv.kunde.firma || '____________________'}`
  };
}

function gbTexte(m) {
  const inv = m.inv;
  return {
    titel: 'Gelangensbestätigung / Entry Certificate',
    sub: 'Bestätigung über das Gelangen des Gegenstands einer innergemeinschaftlichen Lieferung in einen anderen EU-Mitgliedstaat (§ 17b Abs. 2 Nr. 2 UStDV)\nCertification of the entry of the object of an intra-Community supply into another EU Member State',
    rows: [
      ['Name und Anschrift des Abnehmers / Name and address of the customer', kundeLines(inv).join(', ')],
      ['Menge und handelsübliche Bezeichnung / Quantity and trade description', `1 Fahrzeug / vehicle: ${inv.fz.marke || ''} ${inv.fz.modell || ''}, FIN/VIN ${inv.fz.fin || ''}, EZ ${inv.fz.ez || ''}, ${inv.fz.km || ''} km`],
      ['Rechnung / Invoice', `Nr. ${inv.nr} vom ${dateShort(inv.datum)}, Verkäufer: ${m.F.name}, ${m.F.strasse}, ${m.F.plzort}`],
      ['Ich bestätige als Abnehmer, dass ich den Gegenstand erhalten habe bzw. dass er gelangt ist / I as the customer hereby certify my receipt / the entry of the object', ''],
      ['Ort des Erhalts im Mitgliedstaat / Place of receipt in the Member State', m.land + ', ______________________________'],
      ['Monat und Jahr des Erhalts / Month and year of receipt', '______________'],
      ['Datum der Ausstellung der Bestätigung / Date of issue of the certificate', '______________'],
      ['Unterschrift des Abnehmers bzw. Vertretungsberechtigten / Signature of the customer or authorised representative', '\n\n______________________________']
    ]
  };
}

function buildKautionPdf(m, S, icons) {
  const inv = m.inv;
  const k = kautionTexte(m);
  const c = pdfHead(m, 'KAUTION', 'Kaution Nr.:', m.kautionNr);
  c.push({ text: 'KAUTIONSRECHNUNG NR. ' + m.kautionNr, bold: true, color: BLUE, fontSize: 11.5, margin: [0, 0, 0, 10] });
  k.intro.forEach(t => c.push({ text: t, fontSize: 9, margin: [0, 0, 0, 5] }));
  c.push({ table: { widths: [28, '*', 90], body: [
    ['Pos.', 'Bezeichnung', 'Betrag'].map((t, i) => ({ text: t, bold: true, color: 'white', fillColor: HEAD, fontSize: 9, alignment: i === 2 ? 'right' : 'left' })),
    [{ text: '1', fontSize: 9 }, { text: `Kaution (Sicherheitsleistung) zu Rechnung Nr. ${inv.nr}, nicht umsatzsteuerbar`, fontSize: 9 }, { text: eur(m.kautionBetrag), fontSize: 9, alignment: 'right' }],
    [{ text: '', fillColor: HEAD }, { text: 'Kaution gesamt', bold: true, color: 'white', fillColor: HEAD, fontSize: 9 }, { text: eur(m.kautionBetrag), bold: true, color: 'white', fillColor: HEAD, fontSize: 9, alignment: 'right' }]
  ] }, layout: { defaultBorder: false, paddingTop: () => 4, paddingBottom: () => 4 }, margin: [0, 6, 0, 12] });
  c.push({ text: 'Die Kaution wird zurückerstattet, sobald uns folgende Nachweise vorliegen:', bold: true, fontSize: 9, margin: [0, 0, 0, 4] });
  c.push({ ol: k.nachweise.map(t => ({ text: t, fontSize: 9 })), margin: [0, 0, 0, 6] });
  [k.frist, k.folge, k.konto].forEach(t => c.push({ text: t, fontSize: 9, margin: [0, 0, 0, 6] }));
  c.push(pdfSign({ ...m, gesondert: false }));
  if (m.T.mode === 'igl') {
    const g = gbTexte(m);
    c.push({ text: g.titel, bold: true, fontSize: 13, color: BLUE, pageBreak: 'before', margin: [0, 0, 0, 4] });
    c.push({ text: g.sub, fontSize: 8, color: '#444', margin: [0, 0, 0, 12] });
    c.push({ table: { widths: [200, '*'], body: g.rows.map(r => [{ text: r[0], fontSize: 8.5, bold: true }, { text: r[1], fontSize: 9 }]) }, layout: { hLineColor: () => '#bbb', vLineColor: () => '#bbb', paddingTop: () => 6, paddingBottom: () => 6 } });
  }
  return pdfDoc(c, m, icons);
}

/* ---------- Word (docx) ---------- */
function buildDocxCommon(D, m, icons) {
  const { Paragraph, TextRun, Table, TableRow, TableCell, WidthType, AlignmentType, BorderStyle, ShadingType, ImageRun, Footer, TabStopType } = D;
  const F = m.F;
  const NB = { top: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' }, bottom: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' }, left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' }, right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' } };
  const noBorders = { ...NB, insideHorizontal: NB.top, insideVertical: NB.top };
  const P = (text, o = {}) => new Paragraph({ alignment: o.align, spacing: { after: o.after ?? 60, before: o.before ?? 0 }, keepNext: o.keepNext,
    children: String(text).split('\n').map((t, i) => new TextRun({ text: t, break: i ? 1 : 0, bold: o.bold, color: o.color, size: o.size ?? 18, font: 'Arial' })) });
  const cell = (children, o = {}) => new TableCell({ children: Array.isArray(children) ? children : [children], width: o.w ? { size: o.w, type: WidthType.DXA } : undefined,
    shading: o.fill ? { type: ShadingType.CLEAR, color: 'auto', fill: o.fill } : undefined, borders: o.borders || NB, margins: { top: 50, bottom: 50, left: 80, right: 80 } });
  const b64 = s => s.split(',')[1];
  const iconData = icons.map(i => {
    const bin = typeof atob === 'function' ? atob(b64(i)) : Buffer.from(b64(i), 'base64').toString('binary');
    const u = new Uint8Array(bin.length); for (let j = 0; j < bin.length; j++) u[j] = bin.charCodeAt(j); return u;
  });
  const fcell = (i, lines) => cell([new Paragraph({ alignment: AlignmentType.CENTER, children: [new ImageRun({ type: 'png', data: iconData[i], transformation: { width: 26, height: 26 } })] }),
    ...lines.map(t => P(t, { align: AlignmentType.CENTER, size: 14, after: 0 }))], { w: 2400 });
  const footer = new Footer({ children: [
    new Paragraph({ border: { top: { style: BorderStyle.SINGLE, size: 10, color: '1F7BC0', space: 1 } }, spacing: { after: 0 }, children: [] }),
    new Table({ width: { size: 9600, type: WidthType.DXA }, borders: noBorders, rows: [new TableRow({ children: [
      fcell(0, [F.name, F.strasse, F.plzort]), fcell(1, [F.tel, F.mobil, F.email]), fcell(2, [F.bank, F.iban, 'BIC: ' + F.bic]), fcell(3, ['USt-IdNr.: ' + F.ustid, 'Geschäftsführer:', F.gf])
    ] })] })
  ] });

  function head(title, nrLabel, nr) {
    const inv = m.inv;
    const meta = [[nrLabel, nr], [title === 'KAUTION' ? 'Datum:' : 'Rechnungsdatum:', dateShort(inv.datum)]];
    if (title === 'RECHNUNG') meta.push(['Lieferdatum:', dateShort(inv.lieferdatum || inv.datum)]);
    if (inv.kunde.kdnr) meta.push(['Kunden-Nr.:', inv.kunde.kdnr]);
    const kl = kundeLines(inv);
    const rows = Math.max(kl.length, meta.length);
    return [
      new Paragraph({ spacing: { after: 60 }, border: { bottom: { style: BorderStyle.SINGLE, size: 12, color: '1F7BC0', space: 4 } }, children: [new TextRun({ text: title, size: 60, color: '9A9A9A', font: 'Arial' })] }),
      P(`${F.name} – ${F.strasse} - ${F.plzort}`, { bold: true, color: '1F7BC0', size: 13, before: 240, after: 120 }),
      new Table({ width: { size: 9600, type: WidthType.DXA }, borders: noBorders, rows: Array.from({ length: rows }, (_, i) => new TableRow({ children: [
        cell(P(kl[i] || '', { size: 19 }), { w: 5600 }),
        cell(P(meta[i] ? meta[i][0] : '', { bold: true, align: AlignmentType.RIGHT }), { w: 2200 }),
        cell(P(meta[i] ? meta[i][1] : ''), { w: 1800 })
      ] })) }),
      P(dateDE(inv.datum), { align: AlignmentType.RIGHT, before: 240, after: 200 })
    ];
  }
  function sign(gesondert) {
    const t = new Table({ width: { size: 9600, type: WidthType.DXA }, borders: noBorders, rows: [
      new TableRow({ children: [cell(P(F.name + '\n' + F.unterzeichner, { size: 18 }), { w: 4800 }), cell(P(''), { w: 4800 })] }),
      new TableRow({ children: [cell(P('\n\n'), { w: 4800 }), cell(P('\n\n'), { w: 4800 })] }),
      new TableRow({ children: [
        cell(P('Verkäufer', { size: 15, color: '555555' }), { w: 4800, borders: { ...NB, top: { style: BorderStyle.SINGLE, size: 4, color: '000000' } } }),
        cell(P(gesondert ? 'Käufer (auch für die gesonderte Vereinbarung zur Gewährleistung)' : 'Käufer', { size: 15, color: '555555' }), { w: 4800, borders: { ...NB, top: { style: BorderStyle.SINGLE, size: 4, color: '000000' } } })
      ] })
    ] });
    return t;
  }
  return { P, cell, NB, noBorders, footer, head, sign };
}

const DOCX_PAGE = { page: { size: { width: 11906, height: 16838 }, margin: { top: 720, bottom: 1500, left: 1150, right: 1150, footer: 300 } } };

function buildInvoiceDocx(D, m, S, icons, agb) {
  const { Document, Table, TableRow, WidthType, AlignmentType, BorderStyle, Paragraph, TextRun } = D;
  const X = buildDocxCommon(D, m, icons);
  const { P, cell, NB, noBorders } = X;
  const inv = m.inv;
  const ch = [];
  ch.push(...X.head('RECHNUNG', 'Rechnung Nr.:', inv.nr));
  ch.push(P('RECHNUNG NR. ' + inv.nr, { bold: true, color: '1F7BC0', size: 23, after: 160 }));
  ch.push(P(m.anrede, { size: 20, after: 100 }));
  ch.push(P(m.intro, { size: 20, after: 160 }));
  const showNetto = m.T.mode === 'regel';
  const W = [600, 5400, 800, 1400, 1400];
  const hdr = new TableRow({ tableHeader: true, children: ['Pos.', 'Bezeichnung', 'Menge', showNetto ? 'E-Preis netto' : 'E-Preis', 'Gesamt'].map((t, i) =>
    cell(P(t, { bold: true, color: i >= 3 ? '000000' : 'FFFFFF', align: i >= 2 ? AlignmentType.RIGHT : (i === 1 ? AlignmentType.CENTER : AlignmentType.LEFT) }), { w: W[i], fill: i >= 3 ? 'D9D9D9' : '5B8FD6', borders: { ...NB, bottom: { style: BorderStyle.SINGLE, size: 8, color: '000000' } } })) });
  const rows = [hdr];
  m.pos.forEach((p, i) => {
    const v = eur(showNetto ? p.netto : p.betrag);
    const desc = p.single ? [P(p.rows[0][0])] : p.rows.map(r => new Paragraph({ spacing: { after: 40 }, tabStops: [{ type: 'left', position: 1600 }], children: [new TextRun({ text: r[0], size: 18, font: 'Arial' }), new TextRun({ text: '\t' + r[1], size: 18, font: 'Arial' })] }));
    rows.push(new TableRow({ children: [cell(P(String(i + 1), { align: AlignmentType.CENTER }), { w: W[0] }), cell(desc, { w: W[1] }), cell(P('1', { align: AlignmentType.RIGHT }), { w: W[2] }), cell(P(v, { align: AlignmentType.RIGHT }), { w: W[3] }), cell(P(v, { align: AlignmentType.RIGHT }), { w: W[4] })] }));
  });
  ch.push(new Table({ width: { size: 9600, type: WidthType.DXA }, borders: { ...noBorders, bottom: { style: BorderStyle.SINGLE, size: 8, color: '000000' } }, rows }));
  ch.push(P('', { after: 120 }));
  ch.push(new Table({ width: { size: 4600, type: WidthType.DXA }, alignment: AlignmentType.RIGHT, borders: noBorders, rows: m.totals.map((t, i, all) => { const L = i === all.map(x => !!x[2]).lastIndexOf(true); return new TableRow({ children: [
    cell(P(t[0], { bold: !!t[2], color: L ? 'FFFFFF' : '000000' }), { w: 2800, fill: L ? '5B8FD6' : undefined }),
    cell(P(t[1], { bold: !!t[2], color: L ? 'FFFFFF' : '000000', align: AlignmentType.RIGHT }), { w: 1800, fill: L ? '5B8FD6' : undefined })] }); }) }));
  ch.push(P('', { after: 120 }));
  m.texte.forEach(t => ch.push(P(t, { size: 17, after: 50 })));
  if (m.zahlung.trim()) ch.push(P(m.zahlung, { size: 17, after: 50 }));
  ch.push(P(m.gruss, { size: 17, after: 120 }));
  ch.push(P(m.F.name + '\n' + m.F.unterzeichner, { size: 18, before: 120 }));
  const sections = [{ properties: DOCX_PAGE, footers: { default: X.footer }, children: ch }];
  if (S.agbAnhaengen && agb) {
    const a = [P('Allgemeine Geschäftsbedingungen für den Verkauf von Kraftfahrzeugen', { bold: true, size: 18, after: 100 })];
    agb.forEach(p => a.push(new Paragraph({ alignment: AlignmentType.JUSTIFIED, spacing: { after: 10, before: p.h ? 40 : 0, line: 128, lineRule: 'exact' }, children: [new TextRun({ text: p.t, size: p.h ? 11 : 10, bold: p.h, font: 'Arial' })] })));
    sections.push({ properties: { ...DOCX_PAGE, column: { space: 280, count: 2 } }, footers: { default: X.footer }, children: a });
  }
  return new Document({ creator: m.F.name, title: 'Rechnung ' + inv.nr, styles: { default: { document: { run: { font: 'Arial', size: 18 } } } }, sections });
}

function buildKautionDocx(D, m, S, icons) {
  const { Document, Table, TableRow, WidthType, AlignmentType, BorderStyle } = D;
  const X = buildDocxCommon(D, m, icons);
  const { P, cell, NB, noBorders } = X;
  const inv = m.inv, k = kautionTexte(m);
  const ch = [...X.head('KAUTION', 'Kaution Nr.:', m.kautionNr)];
  ch.push(P('KAUTIONSRECHNUNG NR. ' + m.kautionNr, { bold: true, color: '1F7BC0', size: 23, after: 160 }));
  k.intro.forEach(t => ch.push(P(t, { after: 80 })));
  const W = [600, 7200, 1800];
  ch.push(new Table({ width: { size: 9600, type: WidthType.DXA }, borders: noBorders, rows: [
    new TableRow({ children: ['Pos.', 'Bezeichnung', 'Betrag'].map((t, i) => cell(P(t, { bold: true, color: 'FFFFFF', align: i === 2 ? AlignmentType.RIGHT : AlignmentType.LEFT }), { w: W[i], fill: '5B8FD6' })) }),
    new TableRow({ children: [cell(P('1'), { w: W[0] }), cell(P(`Kaution (Sicherheitsleistung) zu Rechnung Nr. ${inv.nr}, nicht umsatzsteuerbar`), { w: W[1] }), cell(P(eur(m.kautionBetrag), { align: AlignmentType.RIGHT }), { w: W[2] })] }),
    new TableRow({ children: [cell(P(''), { w: W[0], fill: '5B8FD6' }), cell(P('Kaution gesamt', { bold: true, color: 'FFFFFF' }), { w: W[1], fill: '5B8FD6' }), cell(P(eur(m.kautionBetrag), { bold: true, color: 'FFFFFF', align: AlignmentType.RIGHT }), { w: W[2], fill: '5B8FD6' })] })
  ] }));
  ch.push(P('Die Kaution wird zurückerstattet, sobald uns folgende Nachweise vorliegen:', { bold: true, before: 200 }));
  k.nachweise.forEach((t, i) => ch.push(P(`${i + 1}. ${t}`)));
  [k.frist, k.folge, k.konto].forEach(t => ch.push(P(t, { before: 80 })));
  ch.push(X.sign(false));
  const sections = [{ properties: DOCX_PAGE, footers: { default: X.footer }, children: ch }];
  if (m.T.mode === 'igl') {
    const g = gbTexte(m);
    const gc = [P(g.titel, { bold: true, color: '1F7BC0', size: 26, after: 80 }), P(g.sub, { size: 15, color: '444444', after: 200 })];
    const bd = { style: BorderStyle.SINGLE, size: 4, color: 'BBBBBB' };
    const B = { top: bd, bottom: bd, left: bd, right: bd };
    gc.push(new Table({ width: { size: 9600, type: WidthType.DXA }, rows: g.rows.map(r => new TableRow({ children: [cell(P(r[0], { bold: true, size: 17 }), { w: 3800, borders: B }), cell(P(r[1]), { w: 5800, borders: B })] })) }));
    sections.push({ properties: DOCX_PAGE, footers: { default: X.footer }, children: gc });
  }
  return new Document({ creator: m.F.name, title: 'Kaution ' + m.kautionNr, styles: { default: { document: { run: { font: 'Arial', size: 18 } } } }, sections });
}

const API = { DEFAULT_SETTINGS, EU, DRITTLAND, TYPES, regionOf, suggestType, cents, eur, dateDE, dateShort, addDays, todayISO, fileBase, calc,
  buildInvoicePdf, buildKautionPdf, buildInvoiceDocx, buildKautionDocx };
if (typeof module !== 'undefined' && module.exports) module.exports = API; else root.RS = API;
})(typeof window !== 'undefined' ? window : globalThis);
