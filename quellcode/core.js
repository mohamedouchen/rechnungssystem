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

// Gehört immer dazu, wenn die Gewährleistung ausgeschlossen ist
const KEINE = {
  de: 'keine Sachmängelhaftung, keine Rücknahme, keine mündlichen Vereinbarungen.',
  fr: 'pas de garantie des vices, pas de reprise, pas d’accord verbal.',
  en: 'no liability for defects, no returns, no verbal agreements.'
};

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
  if (inv.belegart === 'bestellung') {   // keine Nummer: Datum, Auto, Kunde und FIN-Ende halten die Dateinamen auseinander
    const p = ['Bestellung', inv.datum, inv.fz.marke, inv.fz.modell, inv.kunde.firma || inv.kunde.name, String(inv.fz.fin || '').slice(-6)];
    return p.filter(Boolean).join(' ').replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, ' ').trim();
  }
  const parts = [inv.nr, inv.fz.marke, inv.fz.modell, inv.belegart === 'pkv' ? 'Privatkaufvertrag' : (inv.kunde.land || 'Deutschland'), inv.belegart === 'vermittlung' ? 'Vermittlung' : inv.belegart === 'provision' ? 'Provision' : ''];
  return parts.filter(Boolean).join(' ').replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, ' ').trim();
}

/* ---------- Sprachen (zweisprachige Belege) ---------- */
const SPRACHEN = { de: 'Deutsch', fr: 'Deutsch + Français', en: 'Deutsch + English' };
const LAND_X = {
  'Belgien': ['Belgique', 'Belgium'], 'Frankreich': ['France', 'France'], 'Luxemburg': ['Luxembourg', 'Luxembourg'], 'Niederlande': ['Pays-Bas', 'Netherlands'],
  'Italien': ['Italie', 'Italy'], 'Spanien': ['Espagne', 'Spain'], 'Portugal': ['Portugal', 'Portugal'], 'Österreich': ['Autriche', 'Austria'], 'Polen': ['Pologne', 'Poland'],
  'Tschechien': ['Tchéquie', 'Czech Republic'], 'Rumänien': ['Roumanie', 'Romania'], 'Bulgarien': ['Bulgarie', 'Bulgaria'], 'Griechenland': ['Grèce', 'Greece'], 'Kroatien': ['Croatie', 'Croatia'],
  'Dänemark': ['Danemark', 'Denmark'], 'Schweden': ['Suède', 'Sweden'], 'Ungarn': ['Hongrie', 'Hungary'], 'Litauen': ['Lituanie', 'Lithuania'], 'Lettland': ['Lettonie', 'Latvia'],
  'Marokko': ['Maroc', 'Morocco'], 'Algerien': ['Algérie', 'Algeria'], 'Tunesien': ['Tunisie', 'Tunisia'], 'Libyen': ['Libye', 'Libya'], 'Ägypten': ['Égypte', 'Egypt'],
  'Türkei': ['Turquie', 'Turkey'], 'Schweiz': ['Suisse', 'Switzerland'], 'Norwegen': ['Norvège', 'Norway'], 'Vereinigtes Königreich': ['Royaume-Uni', 'United Kingdom'],
  'Serbien': ['Serbie', 'Serbia'], 'Albanien': ['Albanie', 'Albania'], 'Kosovo': ['Kosovo', 'Kosovo'], 'Ukraine': ['Ukraine', 'Ukraine'], 'Georgien': ['Géorgie', 'Georgia'],
  'Libanon': ['Liban', 'Lebanon'], 'Jordanien': ['Jordanie', 'Jordan'], 'Senegal': ['Sénégal', 'Senegal'], 'Deutschland': ['Allemagne', 'Germany']
};
const LBL = {
  'RECHNUNG': ['FACTURE', 'INVOICE'], 'VERBINDLICHE BESTELLUNG': ['BON DE COMMANDE FERME', 'BINDING ORDER'], 'Anzahlung': ['Acompte', 'Down payment'], 'Rest bei Übergabe': ['Solde à la remise', 'Balance on handover'],
  'Gesamtpreis': ['Prix total', 'Total price'], 'STORNORECHNUNG': ['ANNULATION', 'CANCELLATION'], 'GUTSCHRIFT': ['AVOIR', 'CREDIT NOTE'], 'KAUTION': ['CAUTION', 'DEPOSIT'], 'ERSTATTUNG': ['REMBOURSEMENT', 'REFUND'],
  'Rechnung Nr.:': ['Facture n° :', 'Invoice no.:'], 'Storno Nr.:': ['Annulation n° :', 'Cancellation no.:'], 'Gutschrift Nr.:': ['Avoir n° :', 'Credit note no.:'], 'Kaution Nr.:': ['Caution n° :', 'Deposit no.:'],
  'Rechnungsdatum:': ['Date :', 'Date:'], 'Datum:': ['Date :', 'Date:'], 'Lieferdatum:': ['Livraison :', 'Delivery:'],
  'Pos.': ['Pos.', 'Item'], 'Bezeichnung': ['Désignation', 'Description'], 'Menge': ['Qté', 'Qty'], 'E-Preis netto': ['P.U. HT', 'Unit net'], 'E-Preis': ['P.U.', 'Unit price'], 'Gesamt': ['Total', 'Total'], 'Betrag': ['Montant', 'Amount'],
  'Marke:': ['Marque :', 'Make:'], 'Modell:': ['Modèle :', 'Model:'], 'Kilometerstand:': ['Kilométrage :', 'Mileage:'], 'Fahrgestellnr.:': ['N° de châssis :', 'VIN:'],
  'Erstzulassung:': ['1re immat. :', 'First reg.:'], 'Farbe:': ['Couleur :', 'Colour:'], 'Ausstattung:': ['Équipement :', 'Equipment:'], 'Grund:': ['Motif :', 'Reason:'], 'Fahrzeug': ['Véhicule', 'Vehicle'],
  'Netto': ['Montant HT', 'Net'], 'zzgl. 19 % USt': ['TVA 19 %', 'VAT 19 %'], 'Brutto': ['Montant TTC', 'Gross total'], 'Gesamtbetrag': ['Montant total', 'Total amount'],
  'USt 0 % (steuerfrei)': ['TVA 0 % (exonéré)', 'VAT 0 % (exempt)'], 'abzgl. Anzahlung': ['Acompte reçu', 'Less down payment'], 'Restbetrag': ['Solde à payer', 'Balance due'],
  'zzgl. Kaution (separater Beleg)': ['Caution (doc. séparé)', 'Security deposit (separate)'], 'Zu zahlen gesamt': ['Total à payer', 'Total payable'],
  'Erstattungsbetrag': ['Montant remboursé', 'Amount refunded'],
  'VERMITTLUNGSRECHNUNG': ['FACTURE DE COURTAGE', 'BROKERAGE INVOICE'], 'Verkäufer:': ['Vendeur :', 'Seller:'],
  'Kaufpreis Fahrzeug (für den Verkäufer)': ['Prix du véhicule (pour le vendeur)', 'Vehicle price (on behalf of seller)'],
  'Vermittlungsprovision netto': ['Commission de courtage HT', 'Brokerage commission net'], 'zzgl. 19 % USt auf Provision': ['TVA 19 % sur commission', 'VAT 19 % on commission'],
  'USt 0 % (Reverse Charge)': ['TVA 0 % (autoliquidation)', 'VAT 0 % (reverse charge)'], 'USt 0 % (nicht steuerbar)': ['TVA 0 % (hors champ)', 'VAT 0 % (not taxable)'],
  'Vermittlungsprovision': ['Commission de courtage', 'Brokerage commission'], 'Kaution gesamt': ['Caution totale', 'Total deposit'], 'Verkäufer': ['Vendeur', 'Seller'], 'Käufer': ['Acheteur', 'Buyer'],
  'Leistung:': ['Prestation :', 'Service:'], 'Leistungsdatum:': ['Date de prestation :', 'Date of service:']
};
const LI = { fr: 0, en: 1 };
function mkLang(lang) {
  const on = lang === 'fr' || lang === 'en';
  const x = de => (on && LBL[de]) ? LBL[de][LI[lang]] : null;
  return {
    lang, on,
    L: de => { const t = x(de); return t ? `${de.replace(/:$/, '')} / ${t}` : de; },      // "Netto / Montant HT"
    L2: de => { const t = x(de); return t ? `${de}\n${t}` : de; },     // zweizeilig für schmale Spalten
    X: o => on ? o[lang] : null,                                       // Übersetzung eines Satzes
    land: l => (on && LAND_X[l]) ? LAND_X[l][LI[lang]] : l
  };
}

/* ---------- Berechnung + Texte ---------- */
function calc(inv, S) {
  if (inv.belegart === 'vermittlung') return calcVermittlung(inv, S);
  if (inv.belegart === 'pkv') return calcPkv(inv, S);
  if (inv.belegart === 'provision') return calcProvision(inv, S);
  if (inv.belegart === 'bestellung') return calcBestellung(inv, S);
  const T = TYPES[inv.typ];
  const F = S.firma;
  const land = inv.kunde.land || 'Deutschland';
  const G = mkLang(inv.sprache || 'de');
  const lx = G.land(land);
  const X = G.X;
  const warn = [];
  const art = inv.storno ? inv.storno.art : null;          // 'storno' | 'gutschrift' | null
  const sg = art ? -1 : 1;

  const pos = [];
  const fzRows = [['Marke:', inv.fz.marke], ['Modell:', inv.fz.modell], ['Kilometerstand:', inv.fz.km ? inv.fz.km + ' km' : ''],
    ['Fahrgestellnr.:', inv.fz.fin], ['Erstzulassung:', inv.fz.ez], ['Farbe:', inv.fz.farbe]].filter(r => r[1]);
  if (inv.fz.ausstattung) fzRows.push(['Ausstattung:', inv.fz.ausstattung]);
  if (art === 'gutschrift' && inv.storno.grund) fzRows.unshift(['Grund:', inv.storno.grund]);
  pos.push(fzRows.length ? { rows: fzRows, betrag: sg * cents(inv.fz.preis) } : { rows: [[G.L('Fahrzeug'), '']], betrag: sg * cents(inv.fz.preis), single: true });
  (inv.extras || []).forEach(e => { if (e.bez || e.betrag) pos.push({ rows: [[e.bez || '', '']], betrag: sg * cents(e.betrag), single: true }); });

  const sum = pos.reduce((a, p) => a + p.betrag, 0);
  let netto = sum, ust = 0, brutto = sum;
  const totals = [];
  let rate = 0;
  if (T.mode === 'regel') {
    rate = 19;
    const factor = 1 + rate / 100;
    if (inv.preisModus === 'brutto') {
      pos.forEach(p => { p.netto = Math.round(p.betrag / factor); });
      brutto = sum; netto = Math.round(brutto / factor); ust = brutto - netto;
    } else {
      pos.forEach(p => { p.netto = p.betrag; });
      netto = sum; ust = Math.round(netto * rate / 100); brutto = netto + ust;
    }
    totals.push([G.L('Netto'), eur(netto)], [G.L('zzgl. 19 % USt'), eur(ust)], [G.L('Brutto'), eur(brutto), true]);
  } else {
    pos.forEach(p => { p.netto = p.betrag; });
    if (T.mode === 'diff') totals.push([G.L('Gesamtbetrag'), eur(brutto), true]);
    else totals.push([G.L('Netto'), eur(netto)], [G.L('USt 0 % (steuerfrei)'), eur(0)], [G.L('Gesamtbetrag'), eur(brutto), true]);
  }

  const anz = art ? 0 : cents(inv.anzahlung);
  const kautionAn = !art && !!(inv.kaution && inv.kaution.an) && (T.mode === 'igl' || T.mode === 'ausfuhr');
  const kautionBetrag = kautionAn ? cents(inv.kaution.betrag) : 0;
  const kautionNr = inv.nr + '-K';
  if (anz) totals.push([G.L('abzgl. Anzahlung'), '− ' + eur(anz)], [G.L('Restbetrag'), eur(brutto - anz), true]);
  if (kautionAn) totals.push([G.L('zzgl. Kaution (separater Beleg)'), eur(kautionBetrag)], [G.L('Zu zahlen gesamt'), eur(brutto - anz + kautionBetrag), true]);

  // Texte (jeder Text einzeln pro Rechnung überschreibbar; Übersetzung entfällt, sobald geändert)
  const items = [];
  const ov = inv.texte || {};
  const LABELS = { storno: 'Bezug', anrede: 'Anrede', intro: 'Einleitung', steuer: 'Steuerhinweis', pflicht: 'Pflichten des Käufers', gewaehr: 'Gewährleistung', zustand: 'Zustand / Unfall', bemerkung: 'Eigene Bemerkung', kaution: 'Hinweis Kaution', zahlung: 'Zahlungsbedingung', gruss: 'Schlusssatz' };
  const add = (k, t, xo, fixed) => {
    const has = !fixed && typeof ov[k] === 'string';
    const changed = has && ov[k] !== t;
    items.push({ k, label: LABELS[k], std: t, t: has ? ov[k] : t, x: changed ? null : X(xo || {}), changed, fixed: !!fixed });
  };
  const zuNr = art ? inv.storno.zuNr : '', zuD = art ? dateShort(inv.storno.zuDatum) : '';
  if (art === 'storno') add('storno', `Stornorechnung zu Rechnung Nr. ${zuNr} vom ${zuD}. Die ursprüngliche Rechnung wird hiermit vollständig storniert.`,
    { fr: `Annulation de la facture n° ${zuNr} du ${zuD}. La facture initiale est annulée dans son intégralité.`, en: `Cancellation of invoice no. ${zuNr} dated ${zuD}. The original invoice is hereby cancelled in full.` });
  if (art === 'gutschrift') add('storno', `Gutschrift / Rechnungskorrektur zu Rechnung Nr. ${zuNr} vom ${zuD}.`,
    { fr: `Avoir / correction de la facture n° ${zuNr} du ${zuD}.`, en: `Credit note / correction of invoice no. ${zuNr} dated ${zuD}.` });
  add('anrede', inv.kunde.anrede || 'Sehr geehrte Damen und Herren,', { fr: 'Madame, Monsieur,', en: 'Dear Sir or Madam,' });
  if (art === 'storno') add('intro', 'hiermit stornieren wir folgende Rechnung:', { fr: 'nous annulons par la présente la facture suivante :', en: 'we hereby cancel the following invoice:' });
  else if (art === 'gutschrift') add('intro', 'hiermit schreiben wir Ihnen folgenden Betrag gut:', { fr: 'nous vous créditons par la présente du montant suivant :', en: 'we hereby credit you with the following amount:' });
  else add('intro', 'hiermit stellen wir Ihnen folgendes Fahrzeug in Rechnung:', { fr: 'nous vous facturons par la présente le véhicule suivant :', en: 'we hereby invoice you for the following vehicle:' });

  if (T.mode === 'regel') {
    if (T.region === 'eu') add('steuer', `Lieferung an eine Privatperson mit Wohnsitz in ${land}. Die Lieferung wird in Deutschland mit 19 % Umsatzsteuer besteuert.`,
      { fr: `Livraison à un particulier domicilié en/au ${lx}. La livraison est soumise à la TVA allemande de 19 %.`, en: `Supply to a private individual resident in ${lx}. The supply is subject to German VAT at 19 %.` });
  } else if (T.mode === 'diff') {
    add('steuer', 'Gebrauchtgegenstände / Sonderregelung. Differenzbesteuerung gemäß § 25a UStG. Die Umsatzsteuer wird nicht gesondert ausgewiesen und berechtigt nicht zum Vorsteuerabzug.',
      { fr: 'Biens d’occasion / régime particulier. Régime de la marge (§ 25a UStG). La TVA n’est pas indiquée séparément et n’ouvre pas droit à déduction.', en: 'Second-hand goods / special arrangements. Margin scheme (Sec. 25a German VAT Act). VAT is not shown separately and is not deductible.' });
  } else if (T.mode === 'igl') {
    const k = inv.kunde.ustid || '—';
    add('steuer', `Steuerfreie innergemeinschaftliche Lieferung gemäß § 4 Nr. 1 Buchst. b i. V. m. § 6a UStG. Der Erwerb unterliegt in ${land} der Erwerbsbesteuerung durch den Käufer. USt-IdNr. Verkäufer: ${F.ustid} · USt-IdNr. Käufer: ${k}`,
      { fr: `Livraison intracommunautaire exonérée (art. 138 directive 2006/112/CE ; § 4 n° 1 b, § 6a UStG). L’acquisition est imposable en/au ${lx} par l’acquéreur. N° TVA vendeur : ${F.ustid} · N° TVA acquéreur : ${k}`,
        en: `Tax-exempt intra-Community supply (Art. 138 Directive 2006/112/EC; Sec. 4 No. 1b, 6a German VAT Act). The acquisition is subject to VAT in ${lx}, payable by the buyer. VAT ID seller: ${F.ustid} · VAT ID buyer: ${k}` });
    if (!art) add('pflicht', `Der Käufer versichert, das Fahrzeug nach ${land} zu verbringen und dort zuzulassen, und bestätigt den Erhalt mit der Gelangensbestätigung.`,
      { fr: `L’acheteur s’engage à transporter le véhicule en/au ${lx} et à l’y immatriculer, et confirme sa réception par l’attestation d’arrivée (Gelangensbestätigung).`, en: `The buyer undertakes to transport the vehicle to ${lx} and register it there, and confirms receipt by signing the entry certificate (Gelangensbestätigung).` });
  } else if (T.mode === 'ausfuhr') {
    add('steuer', `Steuerfreie Ausfuhrlieferung gemäß § 4 Nr. 1 Buchst. a i. V. m. § 6 UStG. Bestimmungsland: ${land} (Drittland).`,
      { fr: `Livraison à l’exportation exonérée de TVA (§ 4 n° 1 a, § 6 UStG). Pays de destination : ${lx} (pays tiers).`, en: `Tax-exempt export supply (Sec. 4 No. 1a, 6 German VAT Act). Country of destination: ${lx} (non-EU country).` });
    if (!art) add('pflicht', `Der Käufer verpflichtet sich, das Fahrzeug unverzüglich nach ${land} auszuführen und uns den Ausfuhrnachweis (Ausgangsvermerk der Zollstelle) zu übergeben. Zoll, Einfuhrabgaben, Steuern und Zulassung im Bestimmungsland trägt der Käufer.`,
      { fr: `L’acheteur s’engage à exporter sans délai le véhicule vers ${lx} et à nous remettre la preuve d’exportation (visa de sortie de la douane). Les droits de douane, taxes à l’importation, impôts et frais d’immatriculation dans le pays de destination sont à la charge de l’acheteur.`,
        en: `The buyer undertakes to export the vehicle to ${lx} without delay and to provide us with proof of export (customs exit endorsement). Customs duties, import charges, taxes and registration in the country of destination are borne by the buyer.` });
  }

  let gesondert = false;
  if (!art) {
    const mitAgb = !!(S && S.agbAnhaengen);   // Ausnahmen stehen dann im Kleingedruckten (AGB Abschnitt VI)
    const vb = mitAgb ? '(Ausnahmen siehe AGB, Abschnitt VI.)' : 'Ausgenommen sind Vorsatz, grobe Fahrlässigkeit und Personenschäden.';
    const vbx = mitAgb ? { fr: '(Exceptions : voir CGV, section VI.)', en: '(Exceptions: see terms and conditions, section VI.)' } : { fr: 'Sauf faute intentionnelle, faute lourde et dommages corporels.', en: 'Except for intent, gross negligence and personal injury.' };
    if (inv.kundentyp === 'gewerbe') {
      add('gewaehr', `Der Käufer ist Unternehmer im Sinne des § 14 BGB. Das Fahrzeug wird unter Ausschluss jeglicher Gewährleistung verkauft: ${KEINE.de} ${vb}`,
        { fr: `L’acheteur est un professionnel au sens du § 14 BGB. Le véhicule est vendu sans aucune garantie : ${KEINE.fr} ${vbx.fr}`, en: `The buyer is a business customer within the meaning of Sec. 14 German Civil Code. The vehicle is sold without any warranty: ${KEINE.en} ${vbx.en}` });
    } else if (T.mode === 'ausfuhr') {
      add('gewaehr', `Verkauf zum Export in ein Drittland. Die Gewährleistung ist ausgeschlossen, soweit gesetzlich zulässig: ${KEINE.de} ${vb}`,
        { fr: `Vente pour l’exportation vers un pays tiers. Toute garantie est exclue dans la mesure permise par la loi : ${KEINE.fr} ${vbx.fr}`, en: `Sale for export to a non-EU country. Any warranty is excluded to the extent permitted by law: ${KEINE.en} ${vbx.en}` });
    } else {
      add('gewaehr', 'Die Gewährleistung wird auf 12 Monate verkürzt. Der Käufer wurde vorher gesondert darauf hingewiesen und ist ausdrücklich einverstanden (§ 476 Abs. 2 BGB). ' + vb,
        { fr: `La garantie est réduite à 12 mois. L’acheteur en a été informé séparément au préalable et l’accepte expressément (§ 476 al. 2 BGB). ${vbx.fr}`,
          en: `The warranty is reduced to 12 months. The buyer was informed of this separately in advance and expressly agrees (Sec. 476(2) German Civil Code). ${vbx.en}` });
      gesondert = true;
    }
    if (inv.hinweisUnfall) add('zustand', 'Das Fahrzeug ist ein Gebrauchtfahrzeug und wird wie besichtigt und Probe gefahren verkauft. Unfallschäden (auch reparierte), Vorschäden und Nachlackierungen können vorhanden sein und sind im Kaufpreis berücksichtigt.',
      { fr: 'Le véhicule est un véhicule d’occasion vendu en l’état, tel que vu et essayé. Des dommages d’accident (même réparés), des dommages antérieurs et des retouches de peinture peuvent être présents et sont pris en compte dans le prix.',
        en: 'This is a used vehicle sold as inspected and test-driven. Accident damage (including repaired damage), previous damage and repainting may be present and are reflected in the price.' });
  }
  if (inv.bemerkung) add('bemerkung', inv.bemerkung, null, true);
  if (kautionAn) add('kaution', `Zusätzlich wird eine Kaution in Höhe von ${eur(kautionBetrag)} gemäß Kautionsrechnung Nr. ${kautionNr} fällig. Sie wird nach Vorlage der Nachweise zurückerstattet.`,
    { fr: `En outre, une caution de ${eur(kautionBetrag)} est due selon la facture de caution n° ${kautionNr}. Elle sera remboursée sur présentation des justificatifs.`, en: `In addition, a security deposit of ${eur(kautionBetrag)} is payable as per deposit invoice no. ${kautionNr}. It will be refunded upon presentation of the required proof.` });
  if (art) add('zahlung', 'Der Betrag wird auf Ihr Konto erstattet bzw. mit offenen Forderungen verrechnet.', { fr: 'Le montant sera remboursé sur votre compte ou compensé avec des créances ouvertes.', en: 'The amount will be refunded to your account or offset against outstanding receivables.' });
  else add('zahlung', {
    ueberweisung: 'Zahlungsbedingungen: Zahlung sofort nach Rechnungseingang ohne Abzüge auf das unten genannte Konto.',
    bar: 'Der Rechnungsbetrag wurde in bar erhalten.',
    karte: 'Der Rechnungsbetrag wurde per Karte (EC- bzw. Kreditkarte) bezahlt.',
    bezahlt: 'Der Rechnungsbetrag wurde vollständig bezahlt.'
  }[inv.zahlart || 'ueberweisung'], {
    ueberweisung: { fr: 'Conditions de paiement : paiement immédiat à réception de la facture, sans déduction, sur le compte indiqué ci-dessous.', en: 'Payment terms: payable immediately upon receipt of invoice without deduction to the account below.' },
    bar: { fr: 'Le montant de la facture a été reçu en espèces.', en: 'The invoice amount has been received in cash.' },
    karte: { fr: 'Le montant de la facture a été réglé par carte bancaire.', en: 'The invoice amount has been paid by card.' },
    bezahlt: { fr: 'Le montant de la facture a été intégralement payé.', en: 'The invoice amount has been paid in full.' }
  }[inv.zahlart || 'ueberweisung']);
  add('gruss', 'Bei Rückfragen stehen wir selbstverständlich jederzeit gerne zur Verfügung.\nMit freundlichen Grüßen', { fr: 'Nous restons à votre disposition pour toute question.\nVeuillez agréer nos salutations distinguées.', en: 'Please do not hesitate to contact us if you have any questions.\nKind regards' });
  const get = k => items.find(i => i.k === k) || { t: '', x: null };
  const texte = items.filter(i => !['anrede', 'intro', 'zahlung', 'gruss'].includes(i.k)).filter(i => i.t && i.t.trim());

  // Warnungen
  if (!inv.kunde.name && !inv.kunde.firma) warn.push('Kundenname fehlt.');
  if (!inv.fz.fin && !art) warn.push('Fahrgestellnummer fehlt.');
  if (!sum) warn.push(art === 'gutschrift' ? 'Betrag der Gutschrift fehlt (Feld „Verkaufspreis“).' : 'Preis fehlt.');
  if (T.region !== regionOf(land)) warn.push(`Verkaufsart „${T.kurz}“ passt nicht zum Land „${land}“.`);
  if (T.mode === 'igl' && !art) {
    if (!inv.kunde.ustid) warn.push('EU-Händler netto: USt-IdNr. des Käufers fehlt. Ohne gültige USt-IdNr. keine steuerfreie Lieferung.');
    else warn.push('USt-IdNr. des Käufers vor Übergabe beim BZSt (qualifizierte Bestätigungsabfrage) prüfen und Ausdruck ablegen.');
    if (inv.kundentyp !== 'gewerbe') warn.push('EU netto ist nur an Unternehmer möglich. Bei Privatkunden „EU mit 19 % MwSt“ wählen.');
  }
  if (T.region === 'eu' && T.mode !== 'igl' && inv.kundentyp === 'privat' && !art) {
    const mon = monthsBetween(inv.fz.ez, inv.datum);
    const km = parseInt(String(inv.fz.km || '').replace(/\D/g, ''), 10);
    if ((mon !== null && mon <= 6) || (!isNaN(km) && km <= 6000)) warn.push('Achtung: Fahrzeug gilt evtl. als Neufahrzeug (≤ 6 Monate oder ≤ 6.000 km). Dann wird es im Bestimmungsland besteuert (§ 1b UStG), Steuerberater fragen.');
  }
  if (inv.zahlart === 'bar' && brutto >= 1000000) warn.push('Barzahlung ab 10.000 €: Käufer nach Geldwäschegesetz identifizieren (Ausweis kopieren).');

  const title = art === 'storno' ? 'STORNORECHNUNG' : art === 'gutschrift' ? 'GUTSCHRIFT' : 'RECHNUNG';
  const nrLabel = art === 'storno' ? 'Storno Nr.:' : art === 'gutschrift' ? 'Gutschrift Nr.:' : 'Rechnung Nr.:';
  return {
    inv, T, F, G, land, art, title, nrLabel, pos, sum, netto, ust, brutto, rate, totals, texte, gesondert,
    anrede: get('anrede'), intro: get('intro'), zahlung: get('zahlung'), gruss: get('gruss'),
    kautionAn, kautionBetrag, kautionNr, warn, items,
    frist: kautionAn ? addDays(inv.datum, Number(inv.kaution.fristTage || S.kautionFristTage)) : null
  };
}

/* ---------- Verbindliche Bestellung (keine Rechnung: ohne Nummer, ohne ausgewiesene USt, § 14c UStG) ---------- */
const BINDUNG_TAGE = 10;
const SCHADEN_PROZENT = 10;   // höchste Pauschale, die der BGH bei Gebrauchtwagen gebilligt hat (14.04.2010, VIII ZR 123/09); mehr nur mit Nachweis
function calcBestellung(inv, S) {
  const m = calc({ ...inv, belegart: 'rechnung', nr: '', storno: undefined, bemerkung: '', zahlart: 'ueberweisung' }, S);
  const { G, T, F, land } = m, X = G.X, lx = G.land(land), ov = inv.texte || {}, b = inv.bst || {};
  const privat = inv.kundentyp !== 'gewerbe', online = b.abschluss === 'online';
  Object.assign(m, { inv, bestellung: true, title: 'VERBINDLICHE BESTELLUNG', nrLabel: '', privat, widerruf: privat && online, zusatz: privat, verkuerzt: m.gesondert });
  // Preise als Endpreis zeigen, keine Netto- und keine USt-Zeile
  if (T.mode === 'regel' && inv.preisModus === 'netto') {
    m.pos.forEach(p => { p.betrag = Math.round(p.betrag * 1.19); });
    m.pos[m.pos.length - 1].betrag += m.brutto - m.pos.reduce((a, p) => a + p.betrag, 0);   // Rundungscent
  }
  m.showNetto = false;
  const anz = cents(inv.anzahlung), kaution = m.kautionAn ? m.kautionBetrag : 0, rest = m.brutto - anz + kaution;
  m.schaden = Math.round(m.pos[0].betrag * SCHADEN_PROZENT / 100);
  m.totals = [[G.L('Gesamtpreis'), eur(m.brutto), true]];
  if (kaution) m.totals.push([G.L('zzgl. Kaution (separater Beleg)'), eur(kaution)], [G.L('Zu zahlen gesamt'), eur(m.brutto + kaution), true]);
  if (anz) m.totals.push([G.L('Anzahlung'), eur(anz)], [G.L('Rest bei Übergabe'), eur(rest), true]);
  m.kautionAn = false; m.frist = null;   // die Kautionsrechnung entsteht erst mit der Rechnung

  const alt = {}; m.items.forEach(i => { alt[i.k] = i; });
  const items = [];
  const add = (k, label, t, xo, fixed) => {
    const has = !fixed && typeof ov[k] === 'string', changed = has && ov[k] !== t;
    items.push({ k, label, std: t, t: has ? ov[k] : t, x: changed ? null : X(xo || {}), changed, fixed: !!fixed });
  };
  const nimm = k => { if (alt[k]) items.push(alt[k]); };
  add('intro', 'Einleitung', `Der Käufer bestellt beim ${F.name} verbindlich folgendes gebrauchtes Fahrzeug:`, { fr: `L’acheteur commande de manière ferme auprès de ${F.name} le véhicule d’occasion suivant :`, en: `The buyer places a binding order with ${F.name} for the following used vehicle:` });
  add('maengel', 'Bekannte Mängel', `Bekannte Mängel und Unfallschäden: ${String(b.maengel || '').trim() || '________________________________________'}`, { fr: 'Défauts et dommages d’accident connus : voir ci-dessus', en: 'Known defects and accident damage: see above' }, true);
  // online hat der Käufer das Auto oft nicht gesehen, „wie besichtigt“ wäre dann falsch
  if (alt.zustand && b.abschluss === 'online') add('zustand', 'Zustand / Unfall', 'Das Fahrzeug ist ein Gebrauchtfahrzeug und wird in gebrauchtem Zustand verkauft. Unfallschäden (auch reparierte), Vorschäden und Nachlackierungen können vorhanden sein und sind im Kaufpreis berücksichtigt.',
    { fr: 'Le véhicule est un véhicule d’occasion vendu en l’état d’usage. Des dommages d’accident (même réparés), des dommages antérieurs et des retouches de peinture peuvent être présents et sont pris en compte dans le prix.', en: 'This is a used vehicle sold in used condition. Accident damage (including repaired damage), previous damage and repainting may be present and are reflected in the price.' });
  else nimm('zustand');
  if (inv.bemerkung) add('bemerkung', 'Eigene Bemerkung', inv.bemerkung, null, true);
  if (T.mode === 'regel') add('steuer', 'Steuerhinweis', 'Der Preis enthält die deutsche Umsatzsteuer. Sie wird erst auf der Rechnung ausgewiesen.', { fr: 'Le prix comprend la TVA allemande. Elle ne sera indiquée que sur la facture.', en: 'The price includes German VAT. It will only be shown on the invoice.' });
  else if (T.mode === 'diff') add('steuer', 'Steuerhinweis', 'Verkauf mit Differenzbesteuerung gemäß § 25a UStG (Gebrauchtgegenstände / Sonderregelung). Die Umsatzsteuer wird auch auf der Rechnung nicht gesondert ausgewiesen.', { fr: 'Vente sous le régime de la marge (§ 25a UStG, biens d’occasion). La TVA ne sera pas non plus indiquée séparément sur la facture.', en: 'Sale under the margin scheme (Sec. 25a German VAT Act, second-hand goods). VAT will not be shown separately on the invoice either.' });
  else nimm('steuer');
  nimm('pflicht');
  if (m.verkuerzt) add('gewaehrKurz', 'Gewährleistung', 'Gewährleistungsverkürzung auf 12 Monate, siehe gesonderte Vereinbarung.', { fr: 'Garantie réduite à 12 mois, voir l’accord séparé.', en: 'Warranty reduced to 12 months, see separate agreement.' });
  else nimm('gewaehr');
  if (kaution) add('kaution', 'Hinweis Kaution', `Zusätzlich wird eine Kaution in Höhe von ${eur(kaution)} fällig. Der Käufer erhält dafür mit der Rechnung einen eigenen Beleg. Die Kaution wird nach Vorlage der Nachweise zurückerstattet.`,
    { fr: `En outre, une caution de ${eur(kaution)} est due. Un document séparé sera remis avec la facture. Elle sera remboursée sur présentation des justificatifs.`, en: `In addition, a security deposit of ${eur(kaution)} is payable. A separate document will be issued with the invoice. It will be refunded upon presentation of the required proof.` });
  const zweck = [inv.kunde.firma || inv.kunde.name, [inv.fz.marke, inv.fz.modell].filter(Boolean).join(' '), inv.fz.fin && 'FIN ' + inv.fz.fin].filter(Boolean).join(', ') || '—';
  const konto = `${F.name}, ${F.bank}, IBAN ${F.iban}, BIC ${F.bic}`, za = ['bar', 'karte'].includes(inv.zahlart) ? inv.zahlart : 'ueberweisung';
  const anzT = anz ? [`Die Anzahlung von ${eur(anz)} ist nach Bestätigung der Bestellung fällig. `, `L’acompte de ${eur(anz)} est dû après confirmation de la commande. `, `The down payment of ${eur(anz)} is due once the order has been confirmed. `] : ['', '', ''];
  const kt = [`Konto: ${konto}. Verwendungszweck: ${zweck}`, `Compte : ${konto}. Motif : ${zweck}`, `Account: ${konto}. Reference: ${zweck}`];
  const Z = { ueberweisung: [`Zahlung per Überweisung nach Bestätigung der Bestellung, spätestens vor der Übergabe. ${kt[0]}`, `Paiement par virement après confirmation de la commande, au plus tard avant la remise. ${kt[1]}`, `Payment by bank transfer after confirmation of the order, at the latest before handover. ${kt[2]}`],
    bar: ['Zahlung in bar bei Übergabe des Fahrzeugs.' + (anz ? ' ' + kt[0] : ''), 'Paiement en espèces à la remise du véhicule.' + (anz ? ' ' + kt[1] : ''), 'Payment in cash on handover of the vehicle.' + (anz ? ' ' + kt[2] : '')],
    karte: ['Zahlung per Karte bei Übergabe des Fahrzeugs.' + (anz ? ' ' + kt[0] : ''), 'Paiement par carte à la remise du véhicule.' + (anz ? ' ' + kt[1] : ''), 'Payment by card on handover of the vehicle.' + (anz ? ' ' + kt[2] : '')] }[za];
  add('zahlung', 'Zahlung', anzT[0] + Z[0], { fr: anzT[1] + Z[1], en: anzT[2] + Z[2] });
  const bis = b.abholBis ? dateShort(b.abholBis) : '';
  add('abholung', 'Abholung', bis ? `Der Käufer holt das Fahrzeug bis spätestens ${bis} beim Verkäufer ab.` : 'Der Käufer holt das Fahrzeug innerhalb von 8 Tagen ab, nachdem der Verkäufer die Bereitstellung mitgeteilt hat.',
    { fr: bis ? `L’acheteur retire le véhicule chez le vendeur au plus tard le ${bis}.` : 'L’acheteur retire le véhicule dans les 8 jours suivant l’avis de mise à disposition.', en: bis ? `The buyer collects the vehicle from the seller by ${bis} at the latest.` : 'The buyer collects the vehicle within 8 days of being notified that it is ready.' });
  add('bindung', 'Bindung', `Der Käufer ist an diese Bestellung ${BINDUNG_TAGE} Tage gebunden. Der Kaufvertrag kommt zustande, wenn der Verkäufer die Bestellung innerhalb dieser Frist unterschreibt, in Textform (z. B. per E-Mail oder WhatsApp) bestätigt oder das Fahrzeug übergibt.`,
    { fr: `L’acheteur est lié par cette commande pendant ${BINDUNG_TAGE} jours. Le contrat de vente est conclu lorsque le vendeur, dans ce délai, signe la commande, la confirme par écrit (p. ex. par e-mail ou WhatsApp) ou remet le véhicule.`, en: `The buyer is bound by this order for ${BINDUNG_TAGE} days. The purchase contract is concluded when, within this period, the seller signs the order, confirms it in text form (e.g. by e-mail or WhatsApp) or hands over the vehicle.` });
  const wr = m.widerruf ? [' Das gesetzliche Widerrufsrecht bleibt davon unberührt.', ' Le droit légal de rétractation n’en est pas affecté.', ' The statutory right of withdrawal remains unaffected.'] : ['', '', ''];
  add('schaden', 'Schadensersatz', `Nimmt der Käufer das Fahrzeug nach Vertragsschluss trotz angemessener Nachfrist nicht ab und verlangt der Verkäufer Schadensersatz, beträgt dieser ${SCHADEN_PROZENT} % des Kaufpreises, hier ${eur(m.schaden)}. Der Betrag ist höher anzusetzen, wenn der Verkäufer einen höheren Schaden nachweist. Er ist niedriger anzusetzen oder entfällt, wenn der Käufer nachweist, dass ein geringerer oder überhaupt kein Schaden entstanden ist.${anz ? ' Eine geleistete Anzahlung wird auf den Schadensersatz angerechnet, ein Rest wird zurückgezahlt.' : ''}${wr[0]}`,
    { fr: `Si, après la conclusion du contrat, l’acheteur ne prend pas livraison du véhicule malgré un délai supplémentaire raisonnable et que le vendeur demande des dommages-intérêts, ceux-ci s’élèvent à ${SCHADEN_PROZENT} % du prix de vente, soit ${eur(m.schaden)}. Le montant est plus élevé si le vendeur prouve un préjudice supérieur. Il est réduit ou supprimé si l’acheteur prouve un préjudice inférieur ou l’absence de préjudice.${anz ? ' L’acompte versé est imputé sur les dommages-intérêts et le solde est remboursé.' : ''}${wr[1]}`,
      en: `If, after conclusion of the contract, the buyer fails to take delivery despite a reasonable additional period and the seller claims damages, these amount to ${SCHADEN_PROZENT} % of the purchase price, here ${eur(m.schaden)}. The amount is higher if the seller proves greater damage. It is lower or does not apply if the buyer proves that less damage or no damage at all was incurred.${anz ? ' A down payment already made is set off against the damages and any remainder is refunded.' : ''}${wr[2]}` });
  // neben der Pauschale nur, was das Gesetz ohnehin gibt (§§ 280, 286, 288, 304 BGB); nichts doppelt, sonst kippt die Pauschale
  add('verzug', 'Verzug', 'Zahlt der Käufer nicht rechtzeitig oder holt er das Fahrzeug nicht rechtzeitig ab, schuldet er nach den gesetzlichen Voraussetzungen zusätzlich Verzugszinsen und den Ersatz der erforderlichen Kosten für Unterstellung und Rechtsverfolgung, soweit sie nicht schon durch den Schadensersatz abgegolten sind.',
    { fr: 'En cas de retard de paiement ou d’enlèvement, l’acheteur doit en outre, dans les conditions légales, les intérêts de retard et les frais nécessaires de garde et de recouvrement, dans la mesure où ils ne sont pas déjà couverts par les dommages-intérêts.', en: 'If the buyer pays or collects late, the buyer also owes, subject to the statutory requirements, default interest and the necessary costs of storage and legal enforcement, insofar as these are not already covered by the damages.' });
  // Rechtswahl: UN-Kaufrecht gilt sonst bei ausländischen Firmen; bei Verbrauchern bleibt der Schutz des Heimatlands (Art. 6 Rom I, EuGH C-191/15), ein Gerichtsstand geht dort nicht
  const inland = T.region === 'inland';
  if (privat && !inland) add('recht', 'Recht', 'Es gilt deutsches Recht unter Ausschluss des UN-Kaufrechts. Zwingende Vorschriften zum Schutz der Verbraucher in dem Staat, in dem der Käufer seinen gewöhnlichen Aufenthalt hat, bleiben unberührt.',
    { fr: 'Le droit allemand s’applique, à l’exclusion de la CVIM. Les dispositions impératives de protection des consommateurs de l’État de résidence habituelle de l’acheteur restent applicables.', en: 'German law applies, excluding the UN Convention on Contracts for the International Sale of Goods (CISG). Mandatory consumer protection provisions of the country of the buyer’s habitual residence remain unaffected.' });
  if (!privat) add('recht', 'Recht und Gerichtsstand', `Es gilt deutsches Recht unter Ausschluss des UN-Kaufrechts. Erfüllungsort für Zahlung und Übergabe ist der Sitz des Verkäufers. ${inland ? 'Ist der Käufer Kaufmann, ist Gerichtsstand' : 'Ausschließlicher Gerichtsstand ist'} der Sitz des Verkäufers.`,
    { fr: `Le droit allemand s’applique, à l’exclusion de la CVIM. Le lieu d’exécution du paiement et de la remise est le siège du vendeur. Le tribunal ${inland ? 'compétent, si l’acheteur est commerçant,' : 'exclusivement compétent'} est celui du siège du vendeur.`, en: `German law applies, excluding the CISG. The place of performance for payment and handover is the seller’s registered office. ${inland ? 'If the buyer is a merchant, the place of jurisdiction is' : 'The exclusive place of jurisdiction is'} the seller’s registered office.` });
  add('hinweis', 'Hinweis', `Diese Bestellung ist keine Rechnung. Die Rechnung erhält der Käufer bei Übergabe des Fahrzeugs.${m.widerruf ? ' Die Widerrufsbelehrung und das Widerrufsformular sind beigefügt.' : ''}${S && S.agbAnhaengen ? ' Es gelten ergänzend die beigefügten AGB.' : ''}`,
    { fr: `Cette commande n’est pas une facture. La facture est remise avec le véhicule.${m.widerruf ? ' Les informations et le formulaire de rétractation sont joints.' : ''}${S && S.agbAnhaengen ? ' Les CGV jointes s’appliquent à titre complémentaire.' : ''}`,
      en: `This order is not an invoice. The buyer receives the invoice on handover of the vehicle.${m.widerruf ? ' The withdrawal instructions and form are attached.' : ''}${S && S.agbAnhaengen ? ' The attached terms and conditions apply in addition.' : ''}` }, true);
  m.items = items;
  m.intro = items[0]; m.texte = items.slice(1).filter(i => i.t && i.t.trim());
  const leer = { t: '', x: null }; m.anrede = leer; m.gruss = leer; m.zahlung = leer;

  m.warn = m.warn.filter(w => !/^USt-IdNr\. des Käufers vor Übergabe/.test(w));
  if (!inv.kunde.strasse || !inv.kunde.plzort) m.warn.push('Anschrift des Käufers fehlt.');
  if (!String(b.maengel || '').trim()) m.warn.push('Angabe zu bekannten Mängeln fehlt. Gibt es keine, trag „keine bekannt“ ein.');
  if (T.region !== 'inland' && !anz) m.warn.push('Käufer aus dem Ausland: Nimm eine Anzahlung von mindestens 10 %. Schadensersatz im Ausland einzutreiben ist schwer, mit der Anzahlung kannst du ihn verrechnen.');
  if (m.widerruf) {
    m.warn.push('Privatkunde online: Er kann bis 14 Tage nach Erhalt des Autos widerrufen. Dann gibt es keinen Schadensersatz.');
    if (!cents(b.rueck)) m.warn.push('Rücktransport leer: Bei einem Widerruf zahlst du den Rücktransport. Mit einem geschätzten Betrag zahlt ihn der Kunde.');
  }
  return m;
}

// AGB als Anlage der Bestellung: gleiche AGB, aber passend zur Bestellung (sonst widersprechen sich 15 % und 10 %)
function agbBestellung(agb) {
  const R = [['schriftlich bestätigt hat', 'in Textform bestätigt hat'], ['beträgt dieser 15% des', `beträgt dieser ${SCHADEN_PROZENT}% des`], ['oder der Käufer einen geringeren Schaden nachweist.', 'oder der Käufer einen geringeren oder keinen Schaden nachweist.'],
    ['wenn dies auf der Rechnung gesondert vereinbart ist', 'wenn dies gesondert vereinbart ist'], ['(in diesem Abschnitt und auf der Rechnung)', '(in diesem Abschnitt, in der Bestellung und auf der Rechnung)']];
  return agb.map(p => ({ ...p, t: R.reduce((t, [a, b]) => t.replace(a, b), p.t) }));
}
// Amtliches Muster (Anlage 1 und 2 EGBGB, Fassung ab 19.06.2026), Kauf einer Ware, ohne Online-Widerrufsfunktion. Wortlaut nicht ändern.
function widerrufTexte(m) {
  const F = m.F, l = m.G.lang, k = cents((m.inv.bst || {}).rueck), eurK = k ? eur(k).replace(' €', '') : '';
  const wer = `${F.name}, ${F.strasse}, ${F.plzort}, Tel. ${F.tel}, E-Mail: ${F.email}`;
  const de = { titel: 'Widerrufsbelehrung', teile: [['Widerrufsrecht', [
    'Sie haben das Recht, binnen vierzehn Tagen ohne Angabe von Gründen diesen Vertrag zu widerrufen.',
    'Die Widerrufsfrist beträgt vierzehn Tage ab dem Tag, an dem Sie oder ein von Ihnen benannter Dritter, der nicht der Beförderer ist, die Waren in Besitz genommen haben bzw. hat.',
    `Um Ihr Widerrufsrecht auszuüben, müssen Sie uns (${wer}) mittels einer eindeutigen Erklärung (z. B. ein mit der Post versandter Brief oder eine E-Mail) über Ihren Entschluss, diesen Vertrag zu widerrufen, informieren. Sie können dafür das beigefügte Muster-Widerrufsformular verwenden, das jedoch nicht vorgeschrieben ist.`,
    'Zur Wahrung der Widerrufsfrist reicht es aus, dass Sie die Mitteilung über die Ausübung des Widerrufsrechts vor Ablauf der Widerrufsfrist absenden.']],
  ['Folgen des Widerrufs', [
    'Wenn Sie diesen Vertrag widerrufen, haben wir Ihnen alle Zahlungen, die wir von Ihnen erhalten haben, einschließlich der Lieferkosten (mit Ausnahme der zusätzlichen Kosten, die sich daraus ergeben, dass Sie eine andere Art der Lieferung als die von uns angebotene, günstigste Standardlieferung gewählt haben), unverzüglich und spätestens binnen vierzehn Tagen ab dem Tag zurückzuzahlen, an dem die Mitteilung über Ihren Widerruf dieses Vertrags bei uns eingegangen ist. Für diese Rückzahlung verwenden wir dasselbe Zahlungsmittel, das Sie bei der ursprünglichen Transaktion eingesetzt haben, es sei denn, mit Ihnen wurde ausdrücklich etwas anderes vereinbart; in keinem Fall werden Ihnen wegen dieser Rückzahlung Entgelte berechnet.',
    'Wir können die Rückzahlung verweigern, bis wir die Waren wieder zurückerhalten haben oder bis Sie den Nachweis erbracht haben, dass Sie die Waren zurückgesandt haben, je nachdem, welches der frühere Zeitpunkt ist.',
    'Sie haben die Waren unverzüglich und in jedem Fall spätestens binnen vierzehn Tagen ab dem Tag, an dem Sie uns über den Widerruf dieses Vertrags unterrichten, an uns zurückzusenden oder zu übergeben. Die Frist ist gewahrt, wenn Sie die Waren vor Ablauf der Frist von vierzehn Tagen absenden.',
    k ? `Sie tragen die unmittelbaren Kosten der Rücksendung der Waren. Die Kosten werden auf höchstens etwa ${eurK} EUR geschätzt.` : 'Wir tragen die Kosten der Rücksendung der Waren.',
    'Sie müssen für einen etwaigen Wertverlust der Waren nur aufkommen, wenn dieser Wertverlust auf einen zur Prüfung der Beschaffenheit, Eigenschaften und Funktionsweise der Waren nicht notwendigen Umgang mit ihnen zurückzuführen ist.']]],
  form: ['Muster-Widerrufsformular', '(Wenn Sie den Vertrag widerrufen wollen, dann füllen Sie bitte dieses Formular aus und senden Sie es zurück.)', [
    `An ${F.name}, ${F.strasse}, ${F.plzort}, E-Mail: ${F.email}:`,
    'Hiermit widerrufe(n) ich/wir (*) den von mir/uns (*) abgeschlossenen Vertrag über den Kauf der folgenden Waren (*)/die Erbringung der folgenden Dienstleistung (*)', 'Bestellt am (*)/erhalten am (*)', 'Name des/der Verbraucher(s)', 'Anschrift des/der Verbraucher(s)', 'Unterschrift des/der Verbraucher(s) (nur bei Mitteilung auf Papier)', 'Datum'], '(*) Unzutreffendes streichen.'] };
  const en = { titel: 'Instructions on withdrawal', teile: [['Right of withdrawal', [
    'You have the right to withdraw from this contract within 14 days without giving any reason.',
    'The withdrawal period will expire after 14 days from the day on which you acquire, or a third party other than the carrier and indicated by you acquires, physical possession of the goods.',
    `To exercise the right of withdrawal, you must inform us (${wer}) of your decision to withdraw from this contract by an unequivocal statement (e.g. a letter sent by post or e-mail). You may use the attached model withdrawal form, but it is not obligatory.`,
    'To meet the withdrawal deadline, it is sufficient for you to send your communication concerning your exercise of the right of withdrawal before the withdrawal period has expired.']],
  ['Effects of withdrawal', [
    'If you withdraw from this contract, we shall reimburse to you all payments received from you, including the costs of delivery (with the exception of the supplementary costs resulting from your choice of a type of delivery other than the least expensive type of standard delivery offered by us), without undue delay and in any event not later than 14 days from the day on which we are informed about your decision to withdraw from this contract. We will carry out such reimbursement using the same means of payment as you used for the initial transaction, unless you have expressly agreed otherwise; in any event, you will not incur any fees as a result of such reimbursement.',
    'We may withhold reimbursement until we have received the goods back or you have supplied evidence of having sent back the goods, whichever is the earliest.',
    'You shall send back the goods or hand them over to us, without undue delay and in any event not later than 14 days from the day on which you communicate your withdrawal from this contract to us. The deadline is met if you send back the goods before the period of 14 days has expired.',
    k ? `You will have to bear the direct cost of returning the goods. The cost is estimated at a maximum of approximately ${eurK} EUR.` : 'We will bear the cost of returning the goods.',
    'You are only liable for any diminished value of the goods resulting from the handling other than what is necessary to establish the nature, characteristics and functioning of the goods.']]],
  form: ['Model withdrawal form', '(complete and return this form only if you wish to withdraw from the contract)', [
    `To ${F.name}, ${F.strasse}, ${F.plzort}, e-mail: ${F.email}:`, 'I/We (*) hereby give notice that I/We (*) withdraw from my/our (*) contract of sale of the following goods (*)/for the provision of the following service (*)', 'Ordered on (*)/received on (*)', 'Name of consumer(s)', 'Address of consumer(s)', 'Signature of consumer(s) (only if this form is notified on paper)', 'Date'], '(*) Delete as appropriate.'] };
  const fr = { titel: 'Informations concernant l’exercice du droit de rétractation', teile: [['Droit de rétractation', [
    'Vous avez le droit de vous rétracter du présent contrat sans donner de motif dans un délai de quatorze jours.',
    'Le délai de rétractation expire quatorze jours après le jour où vous-même, ou un tiers autre que le transporteur et désigné par vous, prend physiquement possession du bien.',
    `Pour exercer le droit de rétractation, vous devez nous notifier (${wer}) votre décision de rétractation du présent contrat au moyen d’une déclaration dénuée d’ambiguïté (par exemple, lettre envoyée par la poste ou courrier électronique). Vous pouvez utiliser le modèle de formulaire de rétractation mais ce n’est pas obligatoire.`,
    'Pour que le délai de rétractation soit respecté, il suffit que vous transmettiez votre communication relative à l’exercice du droit de rétractation avant l’expiration du délai de rétractation.']],
  ['Effets de la rétractation', [
    'En cas de rétractation de votre part du présent contrat, nous vous rembourserons tous les paiements reçus de vous, y compris les frais de livraison (à l’exception des frais supplémentaires découlant du fait que vous avez choisi, le cas échéant, un mode de livraison autre que le mode moins coûteux de livraison standard proposé par nous) sans retard excessif et, en tout état de cause, au plus tard quatorze jours à compter du jour où nous sommes informés de votre décision de rétractation du présent contrat. Nous procéderons au remboursement en utilisant le même moyen de paiement que celui que vous aurez utilisé pour la transaction initiale, sauf si vous convenez expressément d’un moyen différent ; en tout état de cause, ce remboursement n’occasionnera pas de frais pour vous.',
    'Nous pouvons différer le remboursement jusqu’à ce que nous ayons reçu le bien ou jusqu’à ce que vous ayez fourni une preuve d’expédition du bien, la date retenue étant celle du premier de ces faits.',
    'Vous devrez renvoyer ou rendre le bien à nous-mêmes, sans retard excessif et, en tout état de cause, au plus tard quatorze jours après que vous nous aurez communiqué votre décision de rétractation du présent contrat. Ce délai est réputé respecté si vous renvoyez le bien avant l’expiration du délai de quatorze jours.',
    k ? `Vous devrez prendre en charge les frais directs de renvoi du bien. Ces frais sont estimés à un maximum d’environ ${eurK} EUR.` : 'Nous prendrons en charge les frais de renvoi du bien.',
    'Votre responsabilité n’est engagée qu’à l’égard de la dépréciation du bien résultant de manipulations autres que celles nécessaires pour établir la nature, les caractéristiques et le bon fonctionnement de ce bien.']]],
  form: ['Modèle de formulaire de rétractation', '(Veuillez compléter et renvoyer le présent formulaire uniquement si vous souhaitez vous rétracter du contrat)', [
    `À l’attention de ${F.name}, ${F.strasse}, ${F.plzort}, e-mail : ${F.email} :`, 'Je/nous (*) vous notifie/notifions (*) par la présente ma/notre (*) rétractation du contrat portant sur la vente du bien (*)/pour la prestation de services (*) ci-dessous', 'Commandé le (*)/reçu le (*)', 'Nom du (des) consommateur(s)', 'Adresse du (des) consommateur(s)', 'Signature du (des) consommateur(s) (uniquement en cas de notification du présent formulaire sur papier)', 'Date'], '(*) Rayez la mention inutile.'] };
  return l === 'fr' ? [de, fr] : l === 'en' ? [de, en] : [de];
}
function buildBestellungPdf(m, S, icons, agb) {
  const inv = m.inv, G = m.G, b = inv.bst || {}, k = inv.kunde, fs = 8;
  const T2 = (de, fr, en) => ({ t: de, x: G.X({ fr, en }) });
  const fz = [inv.fz.marke, inv.fz.modell].filter(Boolean).join(' ') + (inv.fz.fin ? ' · FIN ' + inv.fz.fin : '');
  const linie = it => ({ stack: [{ canvas: [{ type: 'line', x1: 0, y1: 0, x2: 235, y2: 0, lineWidth: 0.6 }], margin: [0, 26, 0, 2] }, pt(it, 7.5)] });
  const kopf = (it, neu) => ({ stack: [{ text: it.t, bold: true, fontSize: 13, color: BLUE }, ...(it.x ? [{ text: it.x, fontSize: 9.5, italics: true, color: '#555' }] : [])], margin: [0, 0, 0, 8], ...(neu ? { pageBreak: 'before' } : {}) });
  const uKaeufer = T2('Ort, Datum, Unterschrift Käufer', 'Lieu, date, signature de l’acheteur', 'Place, date, signature of buyer');
  const c = pdfHead(m, m.title, '', '');
  const extra = [k.tel && 'Tel. ' + k.tel, k.email, k.ausweis && 'Ausweis-Nr. ' + k.ausweis, m.privat ? 'Privatperson (Verbraucher)' : 'Unternehmer'].filter(Boolean).join(' · ');
  c.push({ text: extra, fontSize: 8, color: '#444', margin: [0, 0, 0, 6] });
  c.push(pt(m.intro, 9.5, [0, 0, 0, 5]), pdfPosTabelle(m), pdfTotals(m, m.totals));
  // zweisprachig passt nicht alles auf eine Seite: Bedingungen ab der Abholung stehen dann zusammen mit den Unterschriften auf Seite 2
  const teil2 = G.on ? m.texte.findIndex(t => ['abholung', 'bindung', 'schaden'].includes(t.k)) : -1;
  m.texte.forEach((t, i) => {
    if (i === teil2) c.push(kopf(T2('Bedingungen der Bestellung', 'Conditions de la commande', 'Terms of the order'), true));
    c.push(pt(t, teil2 >= 0 && i >= teil2 ? 9.5 : fs, [0, 0, 0, teil2 >= 0 && i >= teil2 ? 6 : 2.5]));
  });
  c.push({ columns: [linie(uKaeufer), linie(T2(`Annahme durch ${m.F.name}: Ort, Datum, Unterschrift`, 'Acceptation par le vendeur : lieu, date, signature', 'Acceptance by the seller: place, date, signature'))], columnGap: 30, unbreakable: true });
  if (m.zusatz) {   // § 476 BGB: Käufer vorher eigens informieren, ausdrücklich und gesondert vereinbaren
    c.push(kopf(T2('Gesonderte Vereinbarung zur Bestellung', 'Accord séparé relatif à la commande', 'Separate agreement to the order'), true));
    c.push({ text: `${fz}\n${G.L('Käufer')}: ${[k.name, k.strasse, k.plzort].filter(Boolean).join(', ')}`, fontSize: 9.5, margin: [0, 0, 0, 10] });
    c.push(pt(T2('Der Käufer wird hiermit vor Abgabe der Bestellung eigens auf Folgendes hingewiesen:', 'Avant de passer commande, l’acheteur est spécialement informé de ce qui suit :', 'Before placing the order, the buyer is specifically informed of the following:'), 9.5, [0, 0, 0, 8]));
    let n = 1;
    c.push(pt(T2(`${n}. Bekannte Mängel und Unfallschäden. Das Fahrzeug weicht in folgenden Punkten von dem ab, was bei vergleichbaren Fahrzeugen üblich ist:`, 'Défauts et dommages connus. Le véhicule diffère sur les points suivants de ce qui est habituel pour des véhicules comparables :', 'Known defects and accident damage. The vehicle deviates in the following respects from what is usual for comparable vehicles:'), 9.5));
    c.push({ text: String(b.maengel || '').trim() || '________________________________________________________________', fontSize: 10, bold: true, margin: [12, 3, 0, 12] });
    if (m.verkuerzt) c.push(pt(T2(`${++n}. Gewährleistungsverkürzung auf 12 Monate. Gesetzlich verjähren Ansprüche wegen Mängeln in zwei Jahren ab Übergabe. Für dieses gebrauchte Fahrzeug wird die Frist auf ein Jahr ab Übergabe verkürzt. ${S && S.agbAnhaengen ? '(Ausnahmen siehe AGB, Abschnitt VI.)' : 'Ausgenommen sind Vorsatz, grobe Fahrlässigkeit, arglistig verschwiegene Mängel und Personenschäden.'}`,
      'Garantie réduite à 12 mois. La loi prévoit un délai de deux ans à compter de la remise. Pour ce véhicule d’occasion, il est réduit à un an à compter de la remise. (Exceptions : dol, faute lourde, vices dissimulés, dommages corporels.)', 'Warranty reduced to 12 months. By law, claims for defects become time-barred two years after handover. For this used vehicle the period is reduced to one year from handover. (Exceptions: intent, gross negligence, concealed defects, personal injury.)'), 9.5, [0, 0, 0, 12]));
    c.push(pt(T2('Der Käufer ist damit ausdrücklich einverstanden.', 'L’acheteur l’accepte expressément.', 'The buyer expressly agrees.'), 9.5));
    c.push({ ...linie(uKaeufer), unbreakable: true });
  }
  if (m.widerruf) widerrufTexte(m).forEach(w => {
    c.push(kopf({ t: w.titel }, true));
    w.teile.forEach(([h, l]) => { c.push({ text: h, bold: true, fontSize: 10, margin: [0, 2, 0, 3] }); l.forEach(t => c.push({ text: t, fontSize: 8.5, margin: [0, 0, 0, 4] })); });
    const [h, sub, z, stern] = w.form;
    c.push({ stack: [{ text: h, bold: true, fontSize: 11, color: BLUE, margin: [0, 8, 0, 2] }, { text: sub, fontSize: 8.5, margin: [0, 0, 0, 4] },
      ...z.map((t, i) => ({ text: '– ' + t + (i ? ' ______________________________' : ''), fontSize: 8.5, margin: [0, 0, 0, 6] })), { text: stern, fontSize: 7.5 }], unbreakable: true });
  });
  if (S.agbAnhaengen && agb) c.push(...pdfAgb(agbBestellung(agb)));
  return pdfDoc(c, m, icons, 'Verbindliche Bestellung');
}

/* ---------- Vermittlung (Agenturverkauf im Namen eines privaten Eigentümers) ---------- */
function calcVermittlung(inv, S) {
  const T = TYPES[inv.typ];
  const F = S.firma;
  const land = inv.kunde.land || 'Deutschland';
  const G = mkLang(inv.sprache || 'de');
  const lx = G.land(land), X = G.X;
  const vk = inv.verkaeufer || {};
  const vkName = vk.name || '—';
  const vkAdr = [vk.strasse, vk.plzort].filter(Boolean).join(', ');
  const warn = [];
  const art = inv.storno && inv.storno.art === 'storno' ? 'storno' : null, sg = art ? -1 : 1;
  // Steuer auf die Provision (Vermittlungsleistung)
  const gewerbe = inv.kundentyp === 'gewerbe';
  let provMode = 'ust';                         // ust | rc | nst
  if (gewerbe && T.region === 'eu') provMode = 'rc';
  if (gewerbe && T.region === 'drittland') provMode = 'nst';
  const fzRows = [['Marke:', inv.fz.marke], ['Modell:', inv.fz.modell], ['Kilometerstand:', inv.fz.km ? inv.fz.km + ' km' : ''],
    ['Fahrgestellnr.:', inv.fz.fin], ['Erstzulassung:', inv.fz.ez], ['Farbe:', inv.fz.farbe], ['Verkäufer:', vkName]].filter(r => r[1]);
  const kp = sg * cents(inv.fz.preis);
  const pos = [{ rows: fzRows, betrag: kp, netto: kp }];
  const dienst = cents(inv.provision) ? [{ rows: [[G.L('Vermittlungsprovision'), '']], betrag: sg * cents(inv.provision), single: true }] : [];
  (inv.extras || []).forEach(e => { if (e.bez || e.betrag) dienst.push({ rows: [[e.bez || '', '']], betrag: sg * cents(e.betrag), single: true }); });
  const dsum = dienst.reduce((a, p) => a + p.betrag, 0);
  let pn = dsum, pu = 0;
  if (provMode === 'ust') {
    if (inv.preisModus === 'brutto') { dienst.forEach(p => { p.netto = Math.round(p.betrag / 1.19); }); pn = Math.round(dsum / 1.19); pu = dsum - pn; }
    else { dienst.forEach(p => { p.netto = p.betrag; }); pu = Math.round(dsum * 0.19); }
  } else dienst.forEach(p => { p.netto = p.betrag; });
  pos.push(...dienst);
  const anz = art ? 0 : cents(inv.anzahlung);
  const gesamt = kp + pn + pu;
  const hasProv = dienst.length > 0;
  const totals = hasProv ? [[G.L('Kaufpreis Fahrzeug (für den Verkäufer)'), eur(kp)], [G.L('Vermittlungsprovision netto'), eur(pn)],
    provMode === 'ust' ? [G.L('zzgl. 19 % USt auf Provision'), eur(pu)] : provMode === 'rc' ? [G.L('USt 0 % (Reverse Charge)'), eur(0)] : [G.L('USt 0 % (nicht steuerbar)'), eur(0)],
    [G.L('Gesamtbetrag'), eur(gesamt), true]]
    : [[G.L('Gesamtbetrag'), eur(kp), true]];
  if (anz) totals.push([G.L('abzgl. Anzahlung'), '− ' + eur(anz)], [G.L('Restbetrag'), eur(gesamt - anz), true]);

  const items = [], ov = inv.texte || {};
  const LABELS = { storno: 'Bezug', anrede: 'Anrede', intro: 'Einleitung', vermittler: 'Vermittlung', steuer: 'Steuer Fahrzeug', steuerProv: 'Steuer Provision', pflicht: 'Pflichten des Käufers', gewaehr: 'Gewährleistung', zustand: 'Zustand / Unfall', bemerkung: 'Eigene Bemerkung', zahlung: 'Zahlungsbedingung', gruss: 'Schlusssatz' };
  const add = (k, t, xo, fixed) => { const has = !fixed && typeof ov[k] === 'string'; const changed = has && ov[k] !== t; items.push({ k, label: LABELS[k], std: t, t: has ? ov[k] : t, x: changed ? null : X(xo || {}), changed, fixed: !!fixed }); };
  add('anrede', inv.kunde.anrede || 'Sehr geehrte Damen und Herren,', { fr: 'Madame, Monsieur,', en: 'Dear Sir or Madam,' });
  if (art) add('storno', `Stornorechnung zu Vermittlungsrechnung Nr. ${inv.storno.zuNr} vom ${dateShort(inv.storno.zuDatum)}. Die ursprüngliche Rechnung wird hiermit vollständig storniert.`,
    { fr: `Facture d’annulation de la facture de courtage n° ${inv.storno.zuNr} du ${dateShort(inv.storno.zuDatum)}. La facture initiale est annulée intégralement.`, en: `Cancellation invoice for brokerage invoice no. ${inv.storno.zuNr} dated ${dateShort(inv.storno.zuDatum)}. The original invoice is hereby cancelled in full.` });
  if (art) add('intro', 'hiermit stornieren wir folgende Vermittlungsrechnung:', { fr: 'nous annulons par la présente la facture de courtage suivante :', en: 'we hereby cancel the following brokerage invoice:' });
  else if (hasProv) add('intro', 'für die Vermittlung des folgenden Fahrzeugs stellen wir Ihnen in Rechnung:', { fr: 'pour l’intermédiation du véhicule suivant, nous vous facturons :', en: 'for brokering the following vehicle we invoice you as follows:' });
  else add('intro', `im Namen und für Rechnung des Eigentümers ${vkName} stellen wir Ihnen folgendes Fahrzeug in Rechnung:`, { fr: `au nom et pour le compte du propriétaire ${vkName}, nous vous facturons le véhicule suivant :`, en: `in the name and on behalf of the owner ${vkName}, we invoice you for the following vehicle:` });
  add('vermittler', `Verkauf im Namen und für Rechnung von ${vkName}${vkAdr ? ', ' + vkAdr : ''} (Privatperson). Das ${F.name} handelt ausschließlich als Vermittler und wird nicht Vertragspartner des Kaufvertrags über das Fahrzeug. Der Kaufpreis wird treuhänderisch vereinnahmt und an den Verkäufer weitergeleitet.`,
    { fr: `Vente au nom et pour le compte de ${vkName} (particulier). ${F.name} agit uniquement en qualité d’intermédiaire et n’est pas partie au contrat de vente du véhicule. Le prix est encaissé à titre fiduciaire et reversé au vendeur.`,
      en: `Sale in the name and on behalf of ${vkName} (private individual). ${F.name} acts solely as an intermediary and is not a party to the purchase contract for the vehicle. The purchase price is collected in trust and passed on to the seller.` });
  add('steuer', 'Der Verkäufer ist Privatperson. Der Kaufpreis für das Fahrzeug unterliegt nicht der Umsatzsteuer.', { fr: 'Le vendeur est un particulier. Le prix du véhicule n’est pas soumis à la TVA.', en: 'The seller is a private individual. The vehicle price is not subject to VAT.' });
  if (!hasProv) { /* keine Provision auf dieser Rechnung */ } else if (provMode === 'rc') add('steuerProv', `Steuerschuldnerschaft des Leistungsempfängers (Reverse Charge) für die Vermittlungsprovision, § 3a Abs. 2 UStG, Art. 196 MwStSystRL. USt-IdNr. Leistender: ${F.ustid} · USt-IdNr. Leistungsempfänger: ${inv.kunde.ustid || '—'}`,
    { fr: `Autoliquidation par le preneur pour la commission de courtage (art. 196 directive 2006/112/CE). N° TVA prestataire : ${F.ustid} · N° TVA preneur : ${inv.kunde.ustid || '—'}`, en: `Reverse charge for the brokerage commission (Art. 196 Directive 2006/112/EC). VAT ID supplier: ${F.ustid} · VAT ID recipient: ${inv.kunde.ustid || '—'}` });
  else if (provMode === 'nst') add('steuerProv', 'Die Vermittlungsprovision ist in Deutschland nicht steuerbar (Leistungsort beim Leistungsempfänger, § 3a Abs. 2 UStG).', { fr: 'La commission de courtage n’est pas imposable en Allemagne (lieu de la prestation chez le preneur).', en: 'The brokerage commission is not taxable in Germany (place of supply at the recipient’s seat).' });
  if (T.region === 'drittland') add('pflicht', `Ausfuhr nach ${land}, Zoll, Einfuhrabgaben, Steuern und Zulassung im Bestimmungsland übernimmt der Käufer.`, { fr: `L’exportation vers ${lx}, les droits de douane, taxes et l’immatriculation dans le pays de destination sont à la charge de l’acheteur.`, en: `Export to ${lx}, customs duties, import taxes and registration in the country of destination are the buyer’s responsibility.` });
  if (T.region === 'eu') add('pflicht', `Überführung und Zulassung in ${land} übernimmt der Käufer.`, { fr: `Le transfert et l’immatriculation en/au ${lx} sont à la charge de l’acheteur.`, en: `Transfer and registration in ${lx} are the buyer’s responsibility.` });
  const vb = 'Ausgenommen sind Vorsatz, grobe Fahrlässigkeit, Arglist und Personenschäden.';
  add('gewaehr', `Das Fahrzeug wird vom privaten Verkäufer unter Ausschluss jeglicher Gewährleistung verkauft: ${KEINE.de} Der Vermittler übernimmt keine Gewährleistung für das Fahrzeug. ${vb}`,
    { fr: `Le véhicule est vendu par le vendeur particulier sans aucune garantie : ${KEINE.fr} L’intermédiaire n’assume aucune garantie pour le véhicule, sauf faute intentionnelle ou lourde, vice dissimulé ou atteinte à la vie, au corps ou à la santé.`, en: `The vehicle is sold by the private seller without any warranty: ${KEINE.en} The broker assumes no warranty for the vehicle, except for intent, gross negligence, fraudulently concealed defects or injury to life, body or health.` });
  if (inv.hinweisUnfall) add('zustand', 'Das Fahrzeug ist ein Gebrauchtfahrzeug und wird wie besichtigt und Probe gefahren verkauft. Unfallschäden (auch reparierte), Vorschäden und Nachlackierungen können vorhanden sein und sind im Kaufpreis berücksichtigt.',
    { fr: 'Le véhicule est un véhicule d’occasion vendu en l’état, tel que vu et essayé. Des dommages d’accident (même réparés), des dommages antérieurs et des retouches de peinture peuvent être présents et sont pris en compte dans le prix.', en: 'This is a used vehicle sold as inspected and test-driven. Accident damage (including repaired damage), previous damage and repainting may be present and are reflected in the price.' });
  if (inv.bemerkung) add('bemerkung', inv.bemerkung, null, true);
  add('zahlung', { ueberweisung: 'Zahlungsbedingungen: Zahlung sofort nach Rechnungseingang ohne Abzüge auf das unten genannte Konto.', bar: 'Der Rechnungsbetrag wurde in bar erhalten.', karte: 'Der Rechnungsbetrag wurde per Karte (EC- bzw. Kreditkarte) bezahlt.', bezahlt: 'Der Rechnungsbetrag wurde vollständig bezahlt.' }[inv.zahlart || 'ueberweisung'],
    { ueberweisung: { fr: 'Conditions de paiement : paiement immédiat à réception de la facture, sans déduction, sur le compte indiqué ci-dessous.', en: 'Payment terms: payable immediately upon receipt of invoice without deduction to the account below.' }, bar: { fr: 'Le montant de la facture a été reçu en espèces.', en: 'The invoice amount has been received in cash.' }, karte: { fr: 'Le montant de la facture a été réglé par carte bancaire.', en: 'The invoice amount has been paid by card.' }, bezahlt: { fr: 'Le montant de la facture a été intégralement payé.', en: 'The invoice amount has been paid in full.' } }[inv.zahlart || 'ueberweisung']);
  add('gruss', 'Bei Rückfragen stehen wir selbstverständlich jederzeit gerne zur Verfügung.\nMit freundlichen Grüßen', { fr: 'Nous restons à votre disposition pour toute question.\nVeuillez agréer nos salutations distinguées.', en: 'Please do not hesitate to contact us if you have any questions.\nKind regards' });
  const get = k => items.find(i => i.k === k) || { t: '', x: null };
  const texte = items.filter(i => !['anrede', 'intro', 'zahlung', 'gruss'].includes(i.k)).filter(i => i.t && i.t.trim());
  if (!inv.kunde.name && !inv.kunde.firma) warn.push('Kundenname fehlt.');
  if (art) { /* Storno: keine Pflichtfeld-Warnungen */ } else if (!vk.name) warn.push('Name des Verkäufers (Eigentümer) fehlt.');
  if (!inv.fz.fin) warn.push('Fahrgestellnummer fehlt.');
  if (!kp) warn.push('Kaufpreis des Fahrzeugs fehlt.');
  if (hasProv && provMode === 'rc' && !inv.kunde.ustid) warn.push('Reverse Charge: USt-IdNr. des Käufers fehlt.');
  if (T.region !== regionOf(land)) warn.push(`Verkaufsart „${T.kurz}“ passt nicht zum Land „${land}“.`);
  return { inv, T, F, G, land, art, title: art ? 'STORNORECHNUNG' : 'VERMITTLUNGSRECHNUNG', nrLabel: art ? 'Storno Nr.:' : 'Rechnung Nr.:', pos, sum: gesamt, netto: pn, ust: pu, brutto: pn + pu, fremdgeld: kp, gesamt, rate: provMode === 'ust' ? 19 : 0,
    showNetto: hasProv && provMode === 'ust', totals, texte, gesondert: false, anrede: get('anrede'), intro: get('intro'), zahlung: get('zahlung'), gruss: get('gruss'),
    kautionAn: false, kautionBetrag: 0, kautionNr: inv.nr + '-K', warn, items, frist: null, provMode: hasProv ? provMode : 'none' };
}

/* ---------- Provisionsrechnung an den Eigentümer (Vermittlungsprovision) ---------- */
function calcProvision(inv, S) {
  const F = S.firma, T = TYPES.inland19;
  const land = inv.kunde.land || 'Deutschland';
  const G = mkLang(inv.sprache || 'de'), X = G.X;
  const warn = [];
  const art = inv.storno && inv.storno.art === 'storno' ? 'storno' : null, sg = art ? -1 : 1;
  const fzTxt = [inv.fz.marke, inv.fz.modell].filter(Boolean).join(' ');
  const rows = [['Leistung:', G.on ? `Provisionspauschale / ${X({ fr: 'Commission forfaitaire', en: 'Flat-rate commission' })}` : 'Provisionspauschale für die Vermittlung des Fahrzeugverkaufs'],
    ['Marke:', inv.fz.marke], ['Modell:', inv.fz.modell], ['Kilometerstand:', inv.fz.km ? inv.fz.km + ' km' : '']].filter(r => r[1]);
  const pos = [{ rows, betrag: sg * cents(inv.fz.preis) }];
  (inv.extras || []).forEach(e => { if (e.bez || e.betrag) pos.push({ rows: [[e.bez || '', '']], betrag: sg * cents(e.betrag), single: true }); });
  const sum = pos.reduce((a, p) => a + p.betrag, 0);
  let netto, ust, brutto;
  if (inv.preisModus === 'netto') { pos.forEach(p => { p.netto = p.betrag; }); netto = sum; ust = Math.round(netto * 0.19); brutto = netto + ust; }
  else { pos.forEach(p => { p.netto = Math.round(p.betrag / 1.19); }); brutto = sum; netto = Math.round(brutto / 1.19); ust = brutto - netto; }
  const totals = [[G.L('Netto'), eur(netto)], [G.L('zzgl. 19 % USt'), eur(ust)], [G.L('Brutto'), eur(brutto), true]];
  const anz = art ? 0 : cents(inv.anzahlung);
  if (anz) totals.push([G.L('abzgl. Anzahlung'), '− ' + eur(anz)], [G.L('Restbetrag'), eur(brutto - anz), true]);

  const items = [], ov = inv.texte || {};
  const LABELS = { storno: 'Bezug', anrede: 'Anrede', intro: 'Einleitung', bemerkung: 'Eigene Bemerkung', zahlung: 'Zahlungsbedingung', gruss: 'Schlusssatz' };
  const add = (k, t, xo, fixed) => { const has = !fixed && typeof ov[k] === 'string'; const changed = has && ov[k] !== t; items.push({ k, label: LABELS[k], std: t, t: has ? ov[k] : t, x: changed ? null : X(xo || {}), changed, fixed: !!fixed }); };
  add('anrede', inv.kunde.anrede || 'Sehr geehrte Damen und Herren,', { fr: 'Madame, Monsieur,', en: 'Dear Sir or Madam,' });
  if (art) {
    add('storno', `Stornorechnung zu Rechnung Nr. ${inv.storno.zuNr} vom ${dateShort(inv.storno.zuDatum)}. Die ursprüngliche Rechnung wird hiermit vollständig storniert.`,
      { fr: `Annulation de la facture n° ${inv.storno.zuNr} du ${dateShort(inv.storno.zuDatum)}. La facture initiale est annulée dans son intégralité.`, en: `Cancellation of invoice no. ${inv.storno.zuNr} dated ${dateShort(inv.storno.zuDatum)}. The original invoice is hereby cancelled in full.` });
    add('intro', 'hiermit stornieren wir folgende Rechnung:', { fr: 'nous annulons par la présente la facture suivante :', en: 'we hereby cancel the following invoice:' });
  } else add('intro', `für die Vermittlung des Verkaufs Ihres Fahrzeugs${fzTxt ? ' ' + fzTxt : ''} berechnen wir Ihnen vereinbarungsgemäß folgende Provisionspauschale:`,
    { fr: `pour l’intermédiation de la vente de votre véhicule${fzTxt ? ' ' + fzTxt : ''}, nous vous facturons comme convenu la commission forfaitaire suivante :`, en: `for brokering the sale of your vehicle${fzTxt ? ' ' + fzTxt : ''} we invoice you the agreed flat-rate commission as follows:` });
  if (inv.bemerkung) add('bemerkung', inv.bemerkung, null, true);
  const za = inv.zahlart || 'ueberweisung';
  add('zahlung', { ueberweisung: 'Zahlungsbedingungen: Zahlung sofort nach Rechnungseingang ohne Abzüge auf das unten genannte Konto.', verrechnet: 'Der Rechnungsbetrag wird mit dem an Sie weitergeleiteten Kaufpreis verrechnet.', bar: 'Der Rechnungsbetrag wurde in bar erhalten.', karte: 'Der Rechnungsbetrag wurde per Karte (EC- bzw. Kreditkarte) bezahlt.', bezahlt: 'Der Rechnungsbetrag wurde vollständig bezahlt.' }[za],
    { ueberweisung: { fr: 'Conditions de paiement : paiement immédiat à réception de la facture, sans déduction, sur le compte indiqué ci-dessous.', en: 'Payment terms: payable immediately upon receipt of invoice without deduction to the account below.' }, verrechnet: { fr: 'Le montant de la facture est déduit du prix de vente qui vous est reversé.', en: 'The invoice amount is offset against the purchase price passed on to you.' }, bar: { fr: 'Le montant de la facture a été reçu en espèces.', en: 'The invoice amount has been received in cash.' }, karte: { fr: 'Le montant de la facture a été réglé par carte bancaire.', en: 'The invoice amount has been paid by card.' }, bezahlt: { fr: 'Le montant de la facture a été intégralement payé.', en: 'The invoice amount has been paid in full.' } }[za]);
  add('gruss', 'Vielen Dank für Ihr Vertrauen. Bei Rückfragen stehen wir selbstverständlich jederzeit gerne zur Verfügung.\nMit freundlichen Grüßen', { fr: 'Merci de votre confiance. Nous restons à votre disposition pour toute question.\nVeuillez agréer nos salutations distinguées.', en: 'Thank you for your trust. Please do not hesitate to contact us if you have any questions.\nKind regards' });
  const get = k => items.find(i => i.k === k) || { t: '', x: null };
  const texte = items.filter(i => !['anrede', 'intro', 'zahlung', 'gruss'].includes(i.k)).filter(i => i.t && i.t.trim());
  if (!inv.kunde.name && !inv.kunde.firma) warn.push('Name des Eigentümers fehlt.');
  if (!art && !inv.kunde.strasse) warn.push('Anschrift des Eigentümers fehlt.');
  if (!inv.fz.marke) warn.push('Marke des Fahrzeugs fehlt.');
  if (!cents(inv.fz.preis)) warn.push('Provisionspauschale fehlt.');
  return { inv, T, F, G, land, art, provision: true, title: art ? 'STORNORECHNUNG' : 'VERMITTLUNGSRECHNUNG', nrLabel: art ? 'Storno Nr.:' : 'Rechnung Nr.:', pos, sum: brutto, netto, ust, brutto, rate: 19,
    showNetto: true, totals, texte, gesondert: false, anrede: get('anrede'), intro: get('intro'), zahlung: get('zahlung'), gruss: get('gruss'),
    kautionAn: false, kautionBetrag: 0, kautionNr: inv.nr + '-K', warn, items, frist: null };
}

/* ---------- Privatkaufvertrag (Privat an Privat) ---------- */
function calcPkv(inv) {
  const vk = inv.verkaeufer || {}, warn = [];
  if (!vk.name) warn.push('Name des Verkäufers fehlt.');
  if (!inv.kunde.name) warn.push('Name des Käufers fehlt.');
  if (!inv.fz.fin) warn.push('Fahrgestellnummer fehlt.');
  if (!cents(inv.fz.preis)) warn.push('Kaufpreis fehlt.');
  const p = cents(inv.fz.preis);
  return { inv, pkv: true, T: TYPES[inv.typ] || TYPES.inland19, G: mkLang('de'), title: 'KAUFVERTRAG', items: [], texte: [], warn, netto: 0, ust: 0, brutto: p, sum: p, kautionAn: false, kautionBetrag: 0, frist: null };
}
function pkvInhalt(inv) {
  const vk = inv.verkaeufer || {}, k = inv.kunde, fz = inv.fz, pk = inv.pkv || {};
  const adr = o => [o.strasse, o.plzort, o.land && o.land !== 'Deutschland' ? o.land : ''].filter(Boolean).join(', ');
  const unfall = (pk.unfall || '').trim()
    ? `Dem Verkäufer sind folgende Unfallschäden bzw. sonstige Schäden bekannt: ${pk.unfall.trim()}`
    : 'Dem Verkäufer sind während seiner Besitzzeit keine Unfallschäden bekannt geworden. Für die Zeit davor kann er keine Angaben machen.';
  return {
    partner: [['Verkäufer', [vk.name, adr(vk), vk.ausweis ? 'Ausweis-Nr.: ' + vk.ausweis : '', vk.tel ? 'Tel.: ' + vk.tel : ''].filter(Boolean)],
      ['Käufer', [k.name, adr(k), k.ausweis ? 'Ausweis-Nr.: ' + k.ausweis : '', k.tel ? 'Tel.: ' + k.tel : ''].filter(Boolean)]],
    fahrzeug: [['Marke / Modell', `${fz.marke || ''} ${fz.modell || ''}`.trim()], ['Fahrgestellnummer', fz.fin], ['Amtl. Kennzeichen', pk.kennzeichen], ['Erstzulassung', fz.ez],
      ['Kilometerstand laut Tacho', fz.km ? fz.km + ' km' : ''], ['Nächste Hauptuntersuchung', pk.hu], ['Zulassungsbescheinigung Teil II Nr.', pk.zb2], ['Anzahl Schlüssel', pk.schluessel], ['Farbe', fz.farbe]].filter(r => r[1] || ['Marke / Modell', 'Fahrgestellnummer', 'Amtl. Kennzeichen', 'Erstzulassung', 'Kilometerstand laut Tacho'].includes(r[0])).map(r => [r[0], r[1] || ' ']),
    preis: `${eur(cents(fz.preis))}`,
    zahlung: { bar: 'Der Kaufpreis wird bei Übergabe in bar bezahlt.', ueberweisung: 'Der Kaufpreis wird vor Übergabe auf das Konto des Verkäufers überwiesen. Die Übergabe erfolgt nach Zahlungseingang.', karte: 'Der Kaufpreis wird bei Übergabe bezahlt.', bezahlt: 'Der Kaufpreis wurde vollständig bezahlt.' }[inv.zahlart || 'bar'] + (cents(inv.anzahlung) ? ` Eine Anzahlung von ${eur(cents(inv.anzahlung))} wurde geleistet und wird angerechnet.` : ''),
    uebergabe: `Übergabe des Fahrzeugs am ${dateShort(inv.lieferdatum || inv.datum)}${pk.uebergabe ? '. Mit übergeben werden: ' + pk.uebergabe : ''}.`,
    klauseln: [
      ['Eigentum', 'Der Verkäufer versichert, dass er Eigentümer des Fahrzeugs ist, dass es frei von Rechten Dritter ist und nicht gestohlen gemeldet ist. Das Fahrzeug bleibt bis zur vollständigen Bezahlung des Kaufpreises Eigentum des Verkäufers.'],
      ['Angaben zum Fahrzeug', unfall + ' Die Gesamtlaufleistung entspricht nach Kenntnis des Verkäufers dem Stand des Kilometerzählers.'],
      ['Sachmängelhaftung', 'Das Fahrzeug wird wie besichtigt und Probe gefahren unter Ausschluss jeglicher Gewährleistung verkauft: keine Sachmängelhaftung, keine Rücknahme, keine mündlichen Vereinbarungen. Der Ausschluss gilt nicht für Schadensersatzansprüche aus grob fahrlässiger oder vorsätzlicher Verletzung von Pflichten des Verkäufers, für die Verletzung von Leben, Körper oder Gesundheit, für arglistig verschwiegene Mängel sowie für ausdrücklich zugesicherte Eigenschaften.'],
      ['Ummeldung und Versicherung', 'Der Käufer verpflichtet sich, das Fahrzeug innerhalb von 7 Tagen nach Übergabe auf sich umzumelden oder außer Betrieb setzen zu lassen. Der Verkäufer teilt den Verkauf unverzüglich seiner Kfz-Versicherung und der Zulassungsstelle mit (Name und Anschrift des Käufers). Ab Übergabe trägt der Käufer alle Kosten, Gebühren und Bußgelder im Zusammenhang mit dem Fahrzeug.'],
      ...(inv.bemerkung ? [['Sonstige Vereinbarungen', inv.bemerkung]] : [])
    ],
    ort: `${pk.ort || 'Nauheim'}, den ${dateShort(inv.datum)}`
  };
}
function buildPkvPdf(inv) {
  const P = pkvInhalt(inv);
  const c = [];
  c.push({ text: 'Kaufvertrag', fontSize: 22, bold: true, color: '#333' }, { text: 'über ein gebrauchtes Kraftfahrzeug (Privatverkauf)', fontSize: 11, color: '#666', margin: [0, 0, 0, 4] });
  c.push({ canvas: [{ type: 'line', x1: 0, y1: 0, x2: 515, y2: 0, lineWidth: 1.2, lineColor: BLUE }], margin: [0, 0, 0, 12] });
  c.push({ columns: P.partner.map(([h, l]) => ({ stack: [{ text: h, bold: true, color: BLUE, fontSize: 10, margin: [0, 0, 0, 3] }, ...l.map(t => ({ text: t, fontSize: 9.5 }))] })), columnGap: 20, margin: [0, 0, 0, 14] });
  c.push({ text: 'Fahrzeug', bold: true, color: BLUE, fontSize: 10, margin: [0, 0, 0, 4] });
  c.push({ table: { widths: [170, '*'], body: P.fahrzeug.map(r => [{ text: r[0], fontSize: 9, color: '#555' }, { text: r[1], fontSize: 9.5 }]) }, layout: { hLineColor: () => '#ddd', vLineWidth: () => 0, paddingTop: () => 3, paddingBottom: () => 3 }, margin: [0, 0, 0, 12] });
  c.push({ columns: [{ text: 'Kaufpreis', bold: true, fontSize: 11 }, { text: P.preis, bold: true, fontSize: 13, alignment: 'right' }], margin: [0, 0, 0, 4] });
  c.push({ text: P.zahlung, fontSize: 9, margin: [0, 0, 0, 3] }, { text: P.uebergabe, fontSize: 9, margin: [0, 0, 0, 10] });
  P.klauseln.forEach(([h, t], i) => c.push({ text: [{ text: `${i + 1}. ${h}: `, bold: true }, t], fontSize: 8.8, margin: [0, 0, 0, 5], alignment: 'justify' }));
  c.push({ text: P.ort, fontSize: 9.5, margin: [0, 16, 0, 0] });
  const line = l => ({ stack: [{ canvas: [{ type: 'line', x1: 0, y1: 0, x2: 230, y2: 0, lineWidth: 0.6 }], margin: [0, 34, 0, 2] }, { text: l, fontSize: 8, color: '#555' }] });
  c.push({ columns: [line('Unterschrift Verkäufer\n(Kaufpreis erhalten)'), line('Unterschrift Käufer\n(Fahrzeug, Schlüssel und Papiere erhalten)')], columnGap: 30, unbreakable: true });
  return { pageSize: 'A4', pageMargins: [40, 36, 40, 40], info: { title: 'Kaufvertrag ' + (inv.fz.marke || '') }, defaultStyle: { font: 'Roboto', fontSize: 9.5, lineHeight: 1.15 }, content: c };
}
function buildPkvDocx(D, inv) {
  const { Document, Paragraph, TextRun, Table, TableRow, TableCell, WidthType, BorderStyle, AlignmentType } = D;
  const P = pkvInhalt(inv);
  const run = (t, o = {}) => new TextRun({ text: t, font: 'Arial', size: o.size || 19, bold: o.bold, color: o.color });
  const para = (children, o = {}) => new Paragraph({ children: Array.isArray(children) ? children : [children], spacing: { after: o.after ?? 80, before: o.before ?? 0 }, alignment: o.align });
  const lines = (arr, o) => arr.map((t, i) => new TextRun({ text: t, break: i ? 1 : 0, font: 'Arial', size: o.size || 19, bold: o.bold, color: o.color }));
  const NB = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' }, NBS = { top: NB, bottom: NB, left: NB, right: NB };
  const ch = [];
  ch.push(para(run('Kaufvertrag', { size: 44, bold: true, color: '333333' }), { after: 0 }));
  ch.push(new Paragraph({ children: [run('über ein gebrauchtes Kraftfahrzeug (Privatverkauf)', { size: 22, color: '666666' })], border: { bottom: { style: BorderStyle.SINGLE, size: 10, color: '1F7BC0', space: 4 } }, spacing: { after: 240 } }));
  ch.push(new Table({ width: { size: 9600, type: WidthType.DXA }, borders: { ...NBS, insideHorizontal: NB, insideVertical: NB }, rows: [new TableRow({ children: P.partner.map(([h, l]) => new TableCell({ width: { size: 4800, type: WidthType.DXA }, borders: NBS, children: [para(run(h, { bold: true, color: '1F7BC0', size: 20 }), { after: 40 }), new Paragraph({ children: lines(l, {}) })] })) })] }));
  ch.push(para(run('Fahrzeug', { bold: true, color: '1F7BC0', size: 20 }), { before: 240, after: 60 }));
  const bd = { style: BorderStyle.SINGLE, size: 2, color: 'DDDDDD' };
  ch.push(new Table({ width: { size: 9600, type: WidthType.DXA }, borders: { top: bd, bottom: bd, left: NB, right: NB, insideHorizontal: bd, insideVertical: NB }, rows: P.fahrzeug.map(r => new TableRow({ children: [new TableCell({ width: { size: 3400, type: WidthType.DXA }, children: [para(run(r[0], { color: '555555', size: 18 }), { after: 30 })] }), new TableCell({ width: { size: 6200, type: WidthType.DXA }, children: [para(run(r[1]), { after: 30 })] })] })) }));
  ch.push(para([run('Kaufpreis: ', { bold: true, size: 22 }), run(P.preis, { bold: true, size: 24 })], { before: 240 }));
  ch.push(para(run(P.zahlung)), para(run(P.uebergabe), { after: 200 }));
  P.klauseln.forEach(([h, t], i) => ch.push(new Paragraph({ alignment: AlignmentType.JUSTIFIED, spacing: { after: 100 }, children: [run(`${i + 1}. ${h}: `, { bold: true, size: 18 }), run(t, { size: 18 })] })));
  ch.push(para(run(P.ort), { before: 300, after: 700 }));
  const sig = t => new TableCell({ width: { size: 4800, type: WidthType.DXA }, borders: { top: { style: BorderStyle.SINGLE, size: 4, color: '000000' }, bottom: NB, left: NB, right: NB }, children: [new Paragraph({ children: lines(t.split('\n'), { size: 16, color: '555555' }) })] });
  ch.push(new Table({ width: { size: 9600, type: WidthType.DXA }, borders: { ...NBS, insideHorizontal: NB, insideVertical: NB }, rows: [new TableRow({ children: [sig('Unterschrift Verkäufer\n(Kaufpreis erhalten)'), sig('Unterschrift Käufer\n(Fahrzeug, Schlüssel und Papiere erhalten)')] })] }));
  return new Document({ title: 'Kaufvertrag', styles: { default: { document: { run: { font: 'Arial', size: 19 } } } }, sections: [{ properties: { page: { size: { width: 11906, height: 16838 }, margin: { top: 800, bottom: 800, left: 1150, right: 1150 } } }, children: ch }] });
}

/* ---------- gemeinsame Bausteine ---------- */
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
function metaRows(m, title, nrLabel, nr, datum) {
  const G = m.G, inv = m.inv;
  const meta = [...(m.bestellung ? [] : [[G.L(nrLabel), nr]]), [G.L(['RECHNUNG', 'STORNORECHNUNG', 'GUTSCHRIFT', 'VERMITTLUNGSRECHNUNG'].includes(title) ? 'Rechnungsdatum:' : 'Datum:'), dateShort(datum || inv.datum)]];
  if (title === 'RECHNUNG' || title === 'VERMITTLUNGSRECHNUNG') meta.push([G.L(m.provision ? 'Leistungsdatum:' : 'Lieferdatum:'), dateShort(inv.lieferdatum || inv.datum)]);
  return meta;
}

function kautionTexte(m) {
  const inv = m.inv, F = m.F, G = m.G, lx = G.land(m.land);
  const igl = m.T.mode === 'igl';
  const T2 = (de, fr, en) => ({ t: de, x: G.X({ fr, en }) });
  const fz = `${inv.fz.marke || ''} ${inv.fz.modell || ''}`.trim();
  return {
    intro: [
      T2(`Bezug: Rechnung Nr. ${inv.nr} vom ${dateShort(inv.datum)} · ${fz} · FIN ${inv.fz.fin || '—'}`, `Référence : facture n° ${inv.nr} du ${dateShort(inv.datum)} · ${fz} · VIN ${inv.fz.fin || '—'}`, `Reference: invoice no. ${inv.nr} dated ${dateShort(inv.datum)} · ${fz} · VIN ${inv.fz.fin || '—'}`),
      T2('Die Kaution ist eine Sicherheitsleistung und unterliegt nicht der Umsatzsteuer. Sie sichert die Umsatzsteuer, die anfällt, wenn die steuerfreie Lieferung nicht nachgewiesen wird.',
        'La caution est une garantie et n’est pas soumise à la TVA. Elle couvre la TVA due si la livraison exonérée n’est pas justifiée.', 'The deposit is a security and is not subject to VAT. It secures the VAT that becomes due if the tax-exempt supply is not proven.')
    ],
    pos: T2(`Kaution (Sicherheitsleistung) zu Rechnung Nr. ${inv.nr}, nicht umsatzsteuerbar`, `Caution (garantie) pour la facture n° ${inv.nr}, hors champ de la TVA`, `Security deposit for invoice no. ${inv.nr}, not subject to VAT`),
    nachHead: T2('Die Kaution wird zurückerstattet, sobald uns folgende Nachweise vorliegen:', 'La caution sera remboursée dès réception des justificatifs suivants :', 'The deposit will be refunded as soon as we have received the following proof:'),
    nachweise: igl
      ? [T2(`Foto oder Kopie der neuen Zulassungsbescheinigung aus ${m.land} (mit Fahrgestellnummer ${inv.fz.fin || ''})`, `photo ou copie du nouveau certificat d’immatriculation de/du ${lx} (avec le n° de châssis ${inv.fz.fin || ''})`, `photo or copy of the new registration certificate from ${lx} (showing VIN ${inv.fz.fin || ''})`),
        T2('die unterschriebene Gelangensbestätigung (Anlage)', 'l’attestation d’arrivée signée (annexe)', 'the signed entry certificate (attached)')]
      : [T2('den Ausfuhrnachweis (Ausgangsvermerk der Zollstelle / ATLAS)', 'la preuve d’exportation (visa de sortie de la douane / ATLAS)', 'proof of export (customs exit endorsement / ATLAS)'),
        T2(`Foto oder Kopie der Zulassung bzw. Verzollung in ${m.land} (falls vorhanden)`, `photo ou copie de l’immatriculation ou du dédouanement en/au ${lx} (si disponible)`, `photo or copy of registration or customs clearance in ${lx} (if available)`)],
    frist: T2(`Bitte senden Sie die Nachweise bis spätestens ${dateDE(m.frist)} an ${F.email} oder per WhatsApp an ${F.mobil}. Die Kaution wird nach Eingang der vollständigen Nachweise in voller Höhe auf das Konto des Käufers zurückerstattet.`,
      `Veuillez envoyer les justificatifs au plus tard le ${dateShort(m.frist)} à ${F.email} ou par WhatsApp au ${F.mobil}. La caution sera intégralement remboursée sur le compte de l’acheteur après réception de tous les justificatifs.`,
      `Please send the proof by ${dateShort(m.frist)} at the latest to ${F.email} or via WhatsApp to ${F.mobil}. The deposit will be refunded in full to the buyer’s account once all proof has been received.`),
    folge: T2('Liegen die Nachweise bis zu diesem Datum nicht vor, wird die Lieferung als steuerpflichtig behandelt. Die Kaution wird dann mit der geschuldeten Umsatzsteuer verrechnet und die Rechnung entsprechend berichtigt.',
      'À défaut de justificatifs à cette date, la livraison sera traitée comme imposable. La caution sera alors imputée sur la TVA due et la facture rectifiée en conséquence.',
      'If the proof is not received by this date, the supply will be treated as taxable. The deposit will then be offset against the VAT due and the invoice corrected accordingly.'),
    konto: { t: `Erstattung auf IBAN: ${inv.kunde.iban || '______________________________________'}   Kontoinhaber: ${inv.kunde.kontoinhaber || inv.kunde.name || inv.kunde.firma || '____________________'}`, x: G.on ? (G.lang === 'fr' ? 'Remboursement sur IBAN / titulaire du compte' : 'Refund to IBAN / account holder') : null }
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

function erstattungTexte(m, am) {
  const inv = m.inv, G = m.G, lx = G.land(m.land);
  const T2 = (de, fr, en) => ({ t: de, x: G.X({ fr, en }) });
  const kd = inv.kaution || {};
  return {
    nr: m.kautionNr + '-E',
    head: `KAUTIONSERSTATTUNG NR. ${m.kautionNr}-E`,
    intro: [
      T2(`Bezug: Kautionsrechnung Nr. ${m.kautionNr} und Rechnung Nr. ${inv.nr} vom ${dateShort(inv.datum)} · ${inv.fz.marke || ''} ${inv.fz.modell || ''} · FIN ${inv.fz.fin || '—'}`,
        `Référence : facture de caution n° ${m.kautionNr} et facture n° ${inv.nr} du ${dateShort(inv.datum)} · VIN ${inv.fz.fin || '—'}`,
        `Reference: deposit invoice no. ${m.kautionNr} and invoice no. ${inv.nr} dated ${dateShort(inv.datum)} · VIN ${inv.fz.fin || '—'}`),
      m.T.mode === 'igl'
        ? T2(`Die Nachweise über das Verbringen des Fahrzeugs nach ${m.land} (neue Zulassung bzw. Gelangensbestätigung) liegen uns vor. Die Kaution wird hiermit in voller Höhe erstattet.`,
          `Nous avons reçu les justificatifs du transfert du véhicule en/au ${lx}. La caution est intégralement remboursée.`, `We have received proof that the vehicle was transported to ${lx}. The deposit is hereby refunded in full.`)
        : T2(`Der Ausfuhrnachweis für das Fahrzeug liegt uns vor. Die Kaution wird hiermit in voller Höhe erstattet.`,
          `Nous avons reçu la preuve d’exportation du véhicule. La caution est intégralement remboursée.`, `We have received proof of export for the vehicle. The deposit is hereby refunded in full.`)
    ],
    pos: T2(`Erstattung der Kaution gemäß Kautionsrechnung Nr. ${m.kautionNr}`, `Remboursement de la caution selon la facture n° ${m.kautionNr}`, `Refund of deposit as per deposit invoice no. ${m.kautionNr}`),
    zahl: T2(`Die Erstattung erfolgt am ${dateShort(am)} auf das Konto IBAN ${inv.kunde.iban || '____________________________'} (${inv.kunde.kontoinhaber || inv.kunde.name || inv.kunde.firma || ''}).`,
      `Le remboursement est effectué le ${dateShort(am)} sur le compte IBAN ${inv.kunde.iban || '…'}.`, `The refund is made on ${dateShort(am)} to IBAN ${inv.kunde.iban || '…'}.`)
  };
}

/* ---------- PDF (pdfmake) ---------- */
const BLUE = '#1F7BC0', HEAD = '#5B8FD6', GREY = '#9a9a9a';
// Text mit optionaler Übersetzung darunter (kursiv, grau)
const pt = (it, size, margin) => it.x
  ? { stack: [{ text: it.t, fontSize: size }, { text: it.x, fontSize: size - 0.6, italics: true, color: '#555', lineHeight: 1.0 }], margin: margin || [0, 0, 0, 2] }
  : { text: it.t, fontSize: size, margin: margin || [0, 0, 0, 2] };

function pdfFooter(F, icons) {
  const cell = (i, lines) => ({ stack: [{ image: icons[i], width: 22, alignment: 'center', margin: [0, 0, 0, 3] }, { text: lines.join('\n'), alignment: 'center', fontSize: 7 }] });
  return {
    margin: [40, 0, 40, 0],
    stack: [
      { canvas: [{ type: 'line', x1: 0, y1: 11, x2: 515, y2: 11, lineWidth: 1.2, lineColor: BLUE }], margin: [0, 0, 0, -11] },
      { columns: [cell(0, [F.name, F.strasse, F.plzort]), cell(1, [F.tel, F.mobil, F.email]), cell(2, [F.bank, F.iban, 'BIC: ' + F.bic]), cell(3, ['USt-IdNr.: ' + F.ustid, 'Geschäftsführer:', F.gf])] }
    ]
  };
}

function pdfHead(m, title, nrLabel, nr, datum) {
  const inv = m.inv, F = m.F, G = m.G;
  const meta = metaRows(m, title, nrLabel, nr, datum);
  return [
    { text: G.L(title), fontSize: G.L(title).length > 30 ? 17 : G.on ? 22 : 26, color: GREY, margin: [0, 0, 0, 2] },
    { canvas: [{ type: 'line', x1: 0, y1: 0, x2: 515, y2: 0, lineWidth: 1.5, lineColor: BLUE }], margin: [0, 0, 0, 12] },
    { text: `${F.name} – ${F.strasse} - ${F.plzort}`, fontSize: 6.5, bold: true, color: BLUE, margin: [0, 0, 0, 6] },
    { columns: [
      { width: '*', stack: kundeLines(inv).map(t => ({ text: t, fontSize: 9.5, margin: [0, 0, 0, 2] })) },
      { width: 'auto', table: { body: meta.map(r => [{ text: r[0], bold: true, alignment: 'right', fontSize: 9 }, { text: r[1], fontSize: 9 }]) }, layout: 'noBorders' }
    ] },
    { text: dateDE(datum || inv.datum), alignment: 'right', fontSize: 9, margin: [0, 6, 0, 6] }
  ];
}

function pdfTotals(m, totals) {
  const lastB = totals.map(t => !!t[2]).lastIndexOf(true);
  return { columns: [{ width: '*', text: '' }, { width: m.G.on ? 300 : 230, table: { widths: ['*', 72], body: totals.map((t, i) => [
    { text: t[0], fontSize: 9, bold: !!t[2], color: i === lastB ? 'white' : '#000', fillColor: i === lastB ? HEAD : null },
    { text: t[1], fontSize: 9, bold: !!t[2], alignment: 'right', color: i === lastB ? 'white' : '#000', fillColor: i === lastB ? HEAD : null }]) }, layout: { defaultBorder: false, paddingTop: () => 2, paddingBottom: () => 2 } }], margin: [0, 6, 0, 6] };
}

function pdfPosTabelle(m) {
  const G = m.G;
  const showNetto = m.showNetto !== undefined ? m.showNetto : m.T.mode === 'regel';
  const hdr = ['Pos.', 'Bezeichnung', 'Menge', showNetto ? 'E-Preis netto' : 'E-Preis', 'Gesamt'].map((t, i) => ({ text: G.L2(t), bold: true, color: i >= 3 ? '#000' : 'white', fillColor: i >= 3 ? '#d9d9d9' : HEAD, alignment: i === 1 ? 'center' : (i >= 2 ? 'right' : 'left'), fontSize: G.on ? 8 : 9 }));
  const body = [hdr];
  m.pos.forEach((p, i) => {
    const desc = p.single ? { text: p.rows[0][0], fontSize: 9 } : { table: { widths: [G.on ? 120 : 72, '*'], body: p.rows.map(r => [{ text: G.L(r[0]), fontSize: G.on ? 8.3 : 9 }, { text: r[1], fontSize: 9 }]) }, layout: { defaultBorder: false, paddingTop: () => 1, paddingBottom: () => 1, paddingLeft: () => 0 } };
    const v = eur(showNetto ? p.netto : p.betrag);
    body.push([{ text: String(i + 1), fontSize: 9, alignment: 'center' }, desc, { text: '1', fontSize: 9, alignment: 'right' }, { text: v, fontSize: 9, alignment: 'right' }, { text: v, fontSize: 9, alignment: 'right' }]);
  });
  return { table: { headerRows: 1, widths: [28, '*', 40, 75, 75], body }, layout: { hLineWidth: (i, n) => (i === 1 || i === n.table.body.length) ? 1 : 0, vLineWidth: () => 0, paddingTop: () => 3, paddingBottom: () => 3 } };
}

function pdfInvoiceContent(m) {
  const inv = m.inv, G = m.G;
  const c = [];
  const fs = G.on ? 7.2 : 8;
  c.push(...pdfHead(m, m.title, m.nrLabel, inv.nr));
  c.push({ text: G.L(m.title) + ' NR. ' + inv.nr, bold: true, color: BLUE, fontSize: 11.5, margin: [0, 0, 0, 6] });
  if (m.art) { const s = m.items.find(i => i.k === 'storno'); if (s && s.t.trim()) c.push(pt(s, 9, [0, 0, 0, 5])); }
  if (m.anrede.t.trim()) c.push(pt(m.anrede, 9.5, [0, 0, 0, 3]));
  if (m.intro.t.trim()) c.push(pt(m.intro, 9.5, [0, 0, 0, 6]));

  c.push(pdfPosTabelle(m));
  c.push(pdfTotals(m, m.totals));

  m.texte.filter(t => t.k !== 'storno').forEach(t => c.push(pt(t, fs)));
  if (m.zahlung.t.trim()) c.push(pt(m.zahlung, fs));
  if (m.gruss.t.trim()) c.push(pt(m.gruss, fs, [0, 1, 0, 0]));
  c.push({ text: m.F.name + '\n' + m.F.unterzeichner, fontSize: 8.5, margin: [0, G.on ? 4 : 8, 0, 0] });
  return c;
}

function pdfSign(m) {
  const G = m.G;
  const line = (label) => ({ stack: [{ canvas: [{ type: 'line', x1: 0, y1: 0, x2: 200, y2: 0, lineWidth: 0.6 }], margin: [0, 18, 0, 2] }, { text: label, fontSize: 7.5, color: '#555' }] });
  return { columns: [
    { width: '*', stack: [{ text: m.F.name + '\n' + m.F.unterzeichner, fontSize: 8.5, margin: [0, 4, 0, 0] }, line(G.L('Verkäufer'))] },
    { width: '*', stack: [{ text: ' \n ', fontSize: 8.5, margin: [0, 4, 0, 0] }, line(G.L('Käufer'))] }
  ], unbreakable: true };
}

function pdfAgb(agb) {
  const items = agb.map(p => ({ text: p.t, fontSize: p.h ? 6 : 5.4, bold: p.h, margin: [0, p.h ? 2 : 0, 0, 0.8], alignment: 'justify', lineHeight: 1.0 }));
  return [{ text: 'Allgemeine Geschäftsbedingungen für den Verkauf von Kraftfahrzeugen', bold: true, fontSize: 8.5, margin: [0, 0, 0, 5], pageBreak: 'before' },
    { columns: [{ stack: items.slice(0, SPLIT(agb)) }, { stack: items.slice(SPLIT(agb)) }], columnGap: 14 }];
}
function SPLIT(agb) {
  const total = agb.reduce((a, p) => a + p.t.length + 60, 0); let acc = 0;
  for (let i = 0; i < agb.length; i++) { acc += agb[i].t.length + 60; if (acc > total / 2) return i + 1; }
  return agb.length;
}

function pdfDoc(content, m, icons, title) {
  return {
    pageSize: 'A4', pageMargins: [40, 30, 40, 72],
    info: { title: title || ('Rechnung ' + m.inv.nr), author: m.F.name },
    defaultStyle: { font: 'Roboto', fontSize: 9, lineHeight: 1.1 },
    footer: () => pdfFooter(m.F, icons),
    content
  };
}

function buildInvoicePdf(m, S, icons, agb) {
  if (m.pkv) return buildPkvPdf(m.inv);
  if (m.bestellung) return buildBestellungPdf(m, S, icons, agb);
  const content = pdfInvoiceContent(m);
  if (S.agbAnhaengen && agb && !m.art && m.title === 'RECHNUNG') content.push(...pdfAgb(agb));
  return pdfDoc(content, m, icons);
}

function pdfSimpleTable(m, posItem, betrag, totalLabel) {
  const G = m.G;
  return { table: { widths: [G.on ? 40 : 28, '*', 90], body: [
    ['Pos.', 'Bezeichnung', 'Betrag'].map((t, i) => ({ text: G.L(t), bold: true, color: 'white', fillColor: HEAD, fontSize: 9, alignment: i === 2 ? 'right' : 'left' })),
    [{ text: '1', fontSize: 9 }, pt(posItem, 9, [0, 0, 0, 0]), { text: eur(betrag), fontSize: 9, alignment: 'right' }],
    [{ text: '', fillColor: HEAD }, { text: G.L(totalLabel), bold: true, color: 'white', fillColor: HEAD, fontSize: 9 }, { text: eur(betrag), bold: true, color: 'white', fillColor: HEAD, fontSize: 9, alignment: 'right' }]
  ] }, layout: { defaultBorder: false, paddingTop: () => 4, paddingBottom: () => 4 }, margin: [0, 6, 0, 12] };
}

function buildKautionPdf(m, S, icons) {
  const G = m.G, k = kautionTexte(m);
  const c = pdfHead(m, 'KAUTION', 'Kaution Nr.:', m.kautionNr);
  c.push({ text: G.L('KAUTION') + ' NR. ' + m.kautionNr, bold: true, color: BLUE, fontSize: 11.5, margin: [0, 0, 0, 10] });
  k.intro.forEach(t => c.push(pt(t, 9, [0, 0, 0, 5])));
  c.push(pdfSimpleTable(m, k.pos, m.kautionBetrag, 'Kaution gesamt'));
  c.push({ ...pt(k.nachHead, 9, [0, 0, 0, 4]), bold: true });
  c.push({ ol: k.nachweise.map(t => pt(t, 9, [0, 0, 0, 1])), margin: [0, 0, 0, 6] });
  [k.frist, k.folge, k.konto].forEach(t => c.push(pt(t, 9, [0, 0, 0, 6])));
  c.push(pdfSign(m));
  if (m.T.mode === 'igl') {
    const g = gbTexte(m);
    c.push({ text: g.titel, bold: true, fontSize: 13, color: BLUE, pageBreak: 'before', margin: [0, 0, 0, 4] });
    c.push({ text: g.sub, fontSize: 8, color: '#444', margin: [0, 0, 0, 12] });
    c.push({ table: { widths: [200, '*'], body: g.rows.map(r => [{ text: r[0], fontSize: 8.5, bold: true }, { text: r[1], fontSize: 9 }]) }, layout: { hLineColor: () => '#bbb', vLineColor: () => '#bbb', paddingTop: () => 6, paddingBottom: () => 6 } });
  }
  return pdfDoc(c, m, icons, 'Kaution ' + m.kautionNr);
}

function buildErstattungPdf(m, S, icons, am) {
  const G = m.G, e = erstattungTexte(m, am);
  const c = pdfHead(m, 'ERSTATTUNG', 'Kaution Nr.:', e.nr, am);
  c.push({ text: e.head, bold: true, color: BLUE, fontSize: 11.5, margin: [0, 0, 0, 10] });
  e.intro.forEach(t => c.push(pt(t, 9, [0, 0, 0, 5])));
  c.push(pdfSimpleTable(m, e.pos, m.kautionBetrag, 'Erstattungsbetrag'));
  c.push(pt(e.zahl, 9, [0, 0, 0, 10]));
  c.push({ text: 'Mit freundlichen Grüßen\n' + m.F.name + '\n' + m.F.unterzeichner, fontSize: 9 });
  return pdfDoc(c, m, icons, 'Kautionserstattung ' + e.nr);
}

/* ---------- Word (docx) ---------- */
function buildDocxCommon(D, m, icons) {
  const { Paragraph, TextRun, Table, TableRow, TableCell, WidthType, AlignmentType, BorderStyle, ShadingType, ImageRun, Footer } = D;
  const F = m.F, G = m.G;
  const NB = { top: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' }, bottom: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' }, left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' }, right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' } };
  const noBorders = { ...NB, insideHorizontal: NB.top, insideVertical: NB.top };
  const runs = (text, o) => String(text).split('\n').map((t, i) => new TextRun({ text: t, break: i ? 1 : 0, bold: o.bold, italics: o.italics, color: o.color, size: o.size ?? 18, font: 'Arial' }));
  const P = (text, o = {}) => new Paragraph({ alignment: o.align, spacing: { after: o.after ?? 60, before: o.before ?? 0 }, keepNext: o.keepNext, children: runs(text, o) });
  // Absatz mit Übersetzung (kursiv) darunter
  const PX = (it, o = {}) => it.x
    ? new Paragraph({ alignment: o.align, spacing: { after: o.after ?? 60, before: o.before ?? 0 }, children: [...runs(it.t, o), new TextRun({ text: '', break: 1 }), ...runs(it.x, { ...o, italics: true, color: '555555', size: (o.size ?? 18) - 1 })] })
    : P(it.t, o);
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

  function head(title, nrLabel, nr, datum) {
    const inv = m.inv;
    const meta = metaRows(m, title, nrLabel, nr, datum);
    const kl = kundeLines(inv);
    const rows = Math.max(kl.length, meta.length);
    return [
      new Paragraph({ spacing: { after: 60 }, border: { bottom: { style: BorderStyle.SINGLE, size: 12, color: '1F7BC0', space: 4 } }, children: [new TextRun({ text: G.L(title), size: G.L(title).length > 30 ? 36 : G.on ? 48 : 60, color: '9A9A9A', font: 'Arial' })] }),
      P(`${F.name} – ${F.strasse} - ${F.plzort}`, { bold: true, color: '1F7BC0', size: 13, before: G.on ? 120 : 240, after: G.on ? 60 : 120 }),
      new Table({ width: { size: 9600, type: WidthType.DXA }, borders: noBorders, rows: Array.from({ length: rows }, (_, i) => new TableRow({ children: [
        cell(P(kl[i] || '', { size: 19, after: G.on ? 0 : 60 }), { w: 5200 }),
        cell(P(meta[i] ? meta[i][0] : '', { bold: true, align: AlignmentType.RIGHT }), { w: 2600 }),
        cell(P(meta[i] ? meta[i][1] : ''), { w: 1800 })
      ] })) }),
      P(dateDE(datum || inv.datum), { align: AlignmentType.RIGHT, before: G.on ? 120 : 240, after: G.on ? 120 : 200 })
    ];
  }
  function sign() {
    return new Table({ width: { size: 9600, type: WidthType.DXA }, borders: noBorders, rows: [
      new TableRow({ children: [cell(P(F.name + '\n' + F.unterzeichner, { size: 18 }), { w: 4800 }), cell(P(''), { w: 4800 })] }),
      new TableRow({ children: [cell(P('\n\n'), { w: 4800 }), cell(P('\n\n'), { w: 4800 })] }),
      new TableRow({ children: [
        cell(P(G.L('Verkäufer'), { size: 15, color: '555555' }), { w: 4800, borders: { ...NB, top: { style: BorderStyle.SINGLE, size: 4, color: '000000' } } }),
        cell(P(G.L('Käufer'), { size: 15, color: '555555' }), { w: 4800, borders: { ...NB, top: { style: BorderStyle.SINGLE, size: 4, color: '000000' } } })
      ] })
    ] });
  }
  function totalsTable(totals) {
    const last = totals.map(x => !!x[2]).lastIndexOf(true);
    return new Table({ width: { size: G.on ? 5600 : 4600, type: WidthType.DXA }, alignment: AlignmentType.RIGHT, borders: noBorders, rows: totals.map((t, i) => { const L = i === last; return new TableRow({ children: [
      cell(P(t[0], { bold: !!t[2], color: L ? 'FFFFFF' : '000000' }), { w: G.on ? 3800 : 2800, fill: L ? '5B8FD6' : undefined }),
      cell(P(t[1], { bold: !!t[2], color: L ? 'FFFFFF' : '000000', align: AlignmentType.RIGHT }), { w: 1800, fill: L ? '5B8FD6' : undefined })] }); }) });
  }
  function simpleTable(posItem, betrag, totalLabel) {
    const W = [600, 7200, 1800];
    return new Table({ width: { size: 9600, type: WidthType.DXA }, borders: noBorders, rows: [
      new TableRow({ children: ['Pos.', 'Bezeichnung', 'Betrag'].map((t, i) => cell(P(G.L(t), { bold: true, color: 'FFFFFF', align: i === 2 ? AlignmentType.RIGHT : AlignmentType.LEFT }), { w: W[i], fill: '5B8FD6' })) }),
      new TableRow({ children: [cell(P('1'), { w: W[0] }), cell(PX(posItem), { w: W[1] }), cell(P(eur(betrag), { align: AlignmentType.RIGHT }), { w: W[2] })] }),
      new TableRow({ children: [cell(P(''), { w: W[0], fill: '5B8FD6' }), cell(P(G.L(totalLabel), { bold: true, color: 'FFFFFF' }), { w: W[1], fill: '5B8FD6' }), cell(P(eur(betrag), { bold: true, color: 'FFFFFF', align: AlignmentType.RIGHT }), { w: W[2], fill: '5B8FD6' })] })
    ] });
  }
  return { P, PX, cell, NB, noBorders, footer, head, sign, totalsTable, simpleTable };
}

const DOCX_PAGE = { page: { size: { width: 11906, height: 16838 }, margin: { top: 720, bottom: 1500, left: 1150, right: 1150, footer: 300 } } };
const docOf = (D, m, title, sections) => new D.Document({ creator: m.F.name, title, styles: { default: { document: { run: { font: 'Arial', size: 18 } } } }, sections });

function buildInvoiceDocx(D, m, S, icons, agb) {
  if (m.pkv) return buildPkvDocx(D, m.inv);
  const { Table, TableRow, WidthType, AlignmentType, BorderStyle, Paragraph, TextRun } = D;
  const X = buildDocxCommon(D, m, icons);
  const { P, PX, cell, NB, noBorders } = X;
  const inv = m.inv, G = m.G;
  const fsz = G.on ? 15 : 17;
  const ch = [];
  ch.push(...X.head(m.title, m.nrLabel, inv.nr));
  ch.push(P(G.L(m.title) + ' NR. ' + inv.nr, { bold: true, color: '1F7BC0', size: 23, after: 160 }));
  if (m.art) { const s = m.items.find(i => i.k === 'storno'); if (s && s.t.trim()) ch.push(PX(s, { after: 120 })); }
  if (m.anrede.t.trim()) ch.push(PX(m.anrede, { size: G.on ? 18 : 20, after: G.on ? 60 : 100 }));
  if (m.intro.t.trim()) ch.push(PX(m.intro, { size: G.on ? 18 : 20, after: G.on ? 100 : 160 }));
  const showNetto = m.showNetto !== undefined ? m.showNetto : m.T.mode === 'regel';
  const W = [600, 5400, 800, 1400, 1400];
  const hdr = new TableRow({ tableHeader: true, children: ['Pos.', 'Bezeichnung', 'Menge', showNetto ? 'E-Preis netto' : 'E-Preis', 'Gesamt'].map((t, i) =>
    cell(P(G.L2(t), { bold: true, size: G.on ? 16 : 18, color: i >= 3 ? '000000' : 'FFFFFF', align: i >= 2 ? AlignmentType.RIGHT : (i === 1 ? AlignmentType.CENTER : AlignmentType.LEFT) }), { w: W[i], fill: i >= 3 ? 'D9D9D9' : '5B8FD6', borders: { ...NB, bottom: { style: BorderStyle.SINGLE, size: 8, color: '000000' } } })) });
  const rows = [hdr];
  m.pos.forEach((p, i) => {
    const v = eur(showNetto ? p.netto : p.betrag);
    const desc = p.single ? [P(p.rows[0][0])] : p.rows.map(r => new Paragraph({ spacing: { after: 40 }, tabStops: [{ type: 'left', position: G.on ? 2500 : 1600 }], children: [new TextRun({ text: G.L(r[0]), size: G.on ? 16 : 18, font: 'Arial' }), new TextRun({ text: '\t' + r[1], size: 18, font: 'Arial' })] }));
    rows.push(new TableRow({ children: [cell(P(String(i + 1), { align: AlignmentType.CENTER }), { w: W[0] }), cell(desc, { w: W[1] }), cell(P('1', { align: AlignmentType.RIGHT }), { w: W[2] }), cell(P(v, { align: AlignmentType.RIGHT }), { w: W[3] }), cell(P(v, { align: AlignmentType.RIGHT }), { w: W[4] })] }));
  });
  ch.push(new Table({ width: { size: 9600, type: WidthType.DXA }, borders: { ...noBorders, bottom: { style: BorderStyle.SINGLE, size: 8, color: '000000' } }, rows }));
  ch.push(P('', { after: G.on ? 0 : 120, size: G.on ? 10 : 18 }));
  ch.push(X.totalsTable(m.totals));
  ch.push(P('', { after: G.on ? 0 : 120, size: G.on ? 10 : 18 }));
  m.texte.filter(t => t.k !== 'storno').forEach(t => ch.push(PX(t, { size: fsz, after: 50 })));
  if (m.zahlung.t.trim()) ch.push(PX(m.zahlung, { size: fsz, after: 50 }));
  if (m.gruss.t.trim()) ch.push(PX(m.gruss, { size: fsz, after: 120 }));
  ch.push(P(m.F.name + '\n' + m.F.unterzeichner, { size: 18, before: 120 }));
  const sections = [{ properties: DOCX_PAGE, footers: { default: X.footer }, children: ch }];
  if (S.agbAnhaengen && agb && !m.art && m.title === 'RECHNUNG') {
    const a = [P('Allgemeine Geschäftsbedingungen für den Verkauf von Kraftfahrzeugen', { bold: true, size: 18, after: 100 })];
    agb.forEach(p => a.push(new Paragraph({ alignment: AlignmentType.JUSTIFIED, spacing: { after: 10, before: p.h ? 40 : 0, line: 128, lineRule: 'exact' }, children: [new TextRun({ text: p.t, size: p.h ? 11 : 10, bold: p.h, font: 'Arial' })] })));
    sections.push({ properties: { ...DOCX_PAGE, column: { space: 280, count: 2 } }, footers: { default: X.footer }, children: a });
  }
  return docOf(D, m, G.L(m.title) + ' ' + inv.nr, sections);
}

function buildKautionDocx(D, m, S, icons) {
  const { Table, TableRow, WidthType, BorderStyle } = D;
  const X = buildDocxCommon(D, m, icons);
  const { P, PX, cell } = X;
  const G = m.G, k = kautionTexte(m);
  const ch = [...X.head('KAUTION', 'Kaution Nr.:', m.kautionNr)];
  ch.push(P(G.L('KAUTION') + ' NR. ' + m.kautionNr, { bold: true, color: '1F7BC0', size: 23, after: 160 }));
  k.intro.forEach(t => ch.push(PX(t, { after: 80 })));
  ch.push(X.simpleTable(k.pos, m.kautionBetrag, 'Kaution gesamt'));
  ch.push(PX(k.nachHead, { bold: true, before: 200 }));
  k.nachweise.forEach((t, i) => ch.push(PX({ t: `${i + 1}. ${t.t}`, x: t.x ? `${i + 1}. ${t.x}` : null })));
  [k.frist, k.folge, k.konto].forEach(t => ch.push(PX(t, { before: 80 })));
  ch.push(X.sign());
  const sections = [{ properties: DOCX_PAGE, footers: { default: X.footer }, children: ch }];
  if (m.T.mode === 'igl') {
    const g = gbTexte(m);
    const gc = [P(g.titel, { bold: true, color: '1F7BC0', size: 26, after: 80 }), P(g.sub, { size: 15, color: '444444', after: 200 })];
    const bd = { style: BorderStyle.SINGLE, size: 4, color: 'BBBBBB' };
    const B = { top: bd, bottom: bd, left: bd, right: bd };
    gc.push(new Table({ width: { size: 9600, type: WidthType.DXA }, rows: g.rows.map(r => new TableRow({ children: [cell(P(r[0], { bold: true, size: 17 }), { w: 3800, borders: B }), cell(P(r[1]), { w: 5800, borders: B })] })) }));
    sections.push({ properties: DOCX_PAGE, footers: { default: X.footer }, children: gc });
  }
  return docOf(D, m, 'Kaution ' + m.kautionNr, sections);
}

function buildErstattungDocx(D, m, S, icons, am) {
  const X = buildDocxCommon(D, m, icons);
  const { P, PX } = X;
  const e = erstattungTexte(m, am);
  const ch = [...X.head('ERSTATTUNG', 'Kaution Nr.:', e.nr, am)];
  ch.push(P(e.head, { bold: true, color: '1F7BC0', size: 23, after: 160 }));
  e.intro.forEach(t => ch.push(PX(t, { after: 80 })));
  ch.push(X.simpleTable(e.pos, m.kautionBetrag, 'Erstattungsbetrag'));
  ch.push(PX(e.zahl, { before: 160, after: 200 }));
  ch.push(P('Mit freundlichen Grüßen\n' + m.F.name + '\n' + m.F.unterzeichner));
  return docOf(D, m, 'Kautionserstattung ' + e.nr, [{ properties: DOCX_PAGE, footers: { default: X.footer }, children: ch }]);
}

/* ---------- Liste für den Steuerberater (CSV für Excel) ---------- */
const STEUERART = { regel: 'steuerpflichtig 19 %', diff: 'Differenzbesteuerung § 25a', igl: 'innergem. Lieferung § 4 Nr. 1b / § 6a (steuerfrei)', ausfuhr: 'Ausfuhrlieferung § 4 Nr. 1a / § 6 (steuerfrei)' };
function steuerberaterCSV(list, S, von, bis) {
  const num = c => (c / 100).toFixed(2).replace('.', ',');
  const q = v => { const s = String(v ?? ''); return /[;"\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  const rows = list.filter(a => !a.demo && a.belegart !== 'pkv' && a.belegart !== 'bestellung' && a.datum >= von && a.datum <= bis).sort((a, b) => a.datum.localeCompare(b.datum) || (parseInt(a.nr, 10) - parseInt(b.nr, 10)));
  const out = [];
  out.push(['Rechnungs-Nr.', 'Datum', 'Belegart', 'Bezug', 'Käufer', 'Firma', 'Land', 'USt-IdNr. Käufer', 'Verkaufsart', 'Steuerart', 'Netto', 'USt', 'Brutto', 'Kaution', 'Kaution Status', 'Zahlart', 'Fremdgeld Kaufpreis (Vermittlung)', 'Marke', 'Modell', 'FIN', 'storniert durch'].join(';'));
  const zm = {};
  let sN = 0, sU = 0, sB = 0;
  for (const a of rows) {
    const m = calc(a, S);
    sN += m.netto; sU += m.ust; sB += m.brutto;
    if (m.T.mode === 'igl' && a.belegart !== 'vermittlung' && a.kunde.ustid) { const k = a.kunde.ustid.replace(/\s/g, '').toUpperCase(); zm[k] = zm[k] || { land: a.kunde.land, sum: 0 }; zm[k].sum += m.netto; }
    out.push([a.nr, dateShort(a.datum), a.belegart === 'vermittlung' ? (m.art ? 'Storno Vermittlung' : 'Vermittlung') : a.belegart === 'provision' ? (m.art ? 'Storno Provision Eigentümer' : 'Provision Eigentümer') : m.art === 'storno' ? 'Storno' : m.art === 'gutschrift' ? 'Gutschrift' : 'Rechnung', a.storno ? a.storno.zuNr : '', a.kunde.name, a.kunde.firma, a.kunde.land, a.kunde.ustid,
      a.belegart === 'provision' ? 'Vermittlungsleistung' : TYPES[a.typ].kurz, a.belegart === 'vermittlung' ? ({ ust: 'Provision 19 %', rc: 'Provision Reverse Charge § 3a Abs. 2', nst: 'Provision nicht steuerbar § 3a Abs. 2', none: 'Fremdgeld, keine USt (Privatverkauf)' })[m.provMode] : a.belegart === 'provision' ? 'Provision 19 %' : STEUERART[m.T.mode], num(m.netto), num(m.ust), num(m.brutto), m.kautionAn ? num(m.kautionBetrag) : '', m.kautionAn ? (a.kaution.status || 'offen') : '', ({ ueberweisung: 'Überweisung', bar: 'Bar', karte: 'Karte', bezahlt: 'bezahlt', verrechnet: 'mit Kaufpreis verrechnet' })[a.zahlart || 'ueberweisung'] || '', m.fremdgeld ? num(m.fremdgeld) : '',
      a.fz.marke, a.fz.modell, a.fz.fin, a.storniertDurch || ''].map(q).join(';'));
  }
  out.push(['', '', '', '', '', '', '', '', '', 'Summe', num(sN), num(sU), num(sB)].join(';'));
  out.push('');
  out.push('Zusammenfassende Meldung (innergemeinschaftliche Lieferungen, Summe netto je USt-IdNr.)');
  out.push(['Länderkennzeichen', 'USt-IdNr. (ohne Länderkennzeichen)', 'Land', 'Summe Bemessungsgrundlage', 'Art'].join(';'));
  for (const [id, z] of Object.entries(zm)) out.push([id.slice(0, 2), id.slice(2), z.land, num(z.sum), 'L (Lieferung)'].map(q).join(';'));
  if (!Object.keys(zm).length) out.push('keine innergemeinschaftlichen Lieferungen im Zeitraum');
  return '﻿' + out.join('\r\n');
}

const API = { DEFAULT_SETTINGS, EU, DRITTLAND, TYPES, SPRACHEN, regionOf, suggestType, cents, eur, dateDE, dateShort, addDays, todayISO, fileBase, calc,
  buildInvoicePdf, buildPkvPdf, buildPkvDocx, buildKautionPdf, buildErstattungPdf, buildInvoiceDocx, buildKautionDocx, buildErstattungDocx, erstattungTexte, steuerberaterCSV };
if (typeof module !== 'undefined' && module.exports) module.exports = API; else root.RS = API;
})(typeof window !== 'undefined' ? window : globalThis);
