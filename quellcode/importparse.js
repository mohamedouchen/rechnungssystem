/* Alte Rechnungen (PDF aus der Word-Vorlage) auslesen. Eingabe: Textzeilen je Seite [{y, x, text, links}] */
(function (root) {
  const MON = { januar: 1, februar: 2, 'märz': 3, maerz: 3, april: 4, mai: 5, juni: 6, juli: 7, august: 8, september: 9, oktober: 10, november: 11, dezember: 12 };
  const pad = n => String(n).padStart(2, '0');
  const betrag = s => { const m = String(s).match(/-?\d{1,3}(?:\.\d{3})*,\d{2}|-?\d+,\d{2}/); return m ? Math.round(Number(m[0].replace(/\./g, '').replace(',', '.')) * 100) : null; };
  const LAENDER_X = { 'belgique': 'Belgien', 'belgium': 'Belgien', 'france': 'Frankreich', 'nederland': 'Niederlande', 'netherlands': 'Niederlande', 'maroc': 'Marokko', 'morocco': 'Marokko', 'polska': 'Polen', 'italia': 'Italien', 'españa': 'Spanien', 'espana': 'Spanien', 'österreich': 'Österreich', 'luxembourg': 'Luxemburg', 'germany': 'Deutschland', 'algérie': 'Algerien', 'tunisie': 'Tunesien', 'türkiye': 'Türkei', 'turkey': 'Türkei' };

  // Zeilen aus pdf.js-Textelementen bilden
  function zeilen(items, breite) {
    const rows = [];
    for (const it of items) {
      const t = it.str; if (!t) continue;
      const x = it.transform[4], y = it.transform[5], fs = Math.abs(it.transform[0]) || 10;
      let r = rows.find(r => Math.abs(r.y - y) < 3);
      if (!r) { r = { y, parts: [] }; rows.push(r); }
      r.parts.push({ x, w: it.width || 0, fs, t });
    }
    rows.sort((a, b) => b.y - a.y);
    const join = ps => { let out = '', end = null; for (const p of ps) { if (end !== null && p.x - end > p.fs * 0.2 && !/\s$/.test(out)) out += ' '; out += p.t; end = p.x + p.w; } return out.replace(/\s+/g, ' ').trim(); };
    return rows.map(r => {
      r.parts.sort((a, b) => a.x - b.x);
      return { y: r.y, x: r.parts[0].x, text: join(r.parts), links: join(r.parts.filter(p => p.x < breite * 0.5)) };
    }).filter(r => r.text);
  }

  function datumAus(t) {
    let m = t.match(/(\d{1,2})\.\s*(Januar|Februar|März|Maerz|April|Mai|Juni|Juli|August|September|Oktober|November|Dezember)\s*(\d{4})/i);
    if (m) return `${m[3]}-${pad(MON[m[2].toLowerCase()])}-${pad(m[1])}`;
    m = t.match(/\b(\d{1,2})\.(\d{1,2})\.(\d{4})\b/);
    if (m) return `${m[3]}-${pad(m[2])}-${pad(m[1])}`;
    return '';
  }

  function parse(lines, EU, DRITTLAND, name) {
    const all = lines.map(l => l.text).join('\n');
    const flat = all.replace(/\s+/g, ' ');
    const r = { quelle: name || '', warn: [] };
    const kopf = flat.slice(0, 300);
    if (/KAUTIONSRECHNUNG|GELANGENSBESTÄTIGUNG|ERSTATTUNGSBELEG|über ein gebrauchtes Kraftfahrzeug \(Privatverkauf\)/i.test(kopf) || /\bKaution\b|Gelangens/i.test(name || '')) return { skip: true, quelle: name || '', grund: 'kein Rechnungsbeleg (Kaution, Gelangensbestätigung o. Ä.)' };
    // Nummer
    let m = flat.match(/RECHNUNG\s+NR\.?\s*:?\s*([0-9]{1,5}\s*-\s*[0-9]{2,4})/i) || flat.match(/Rechnung(?:s)?\s*-?\s*Nr\.?\s*:?\s*([0-9]{1,5}\s*-\s*[0-9]{2,4})/i)
      || (name || '').match(/^([0-9]{1,5}-[0-9]{2,4})\b/);
    r.nr = m ? m[1].replace(/\s+/g, '') : '';
    r.storno = /STORNO/i.test(flat.slice(0, 400)) ? 'storno' : /GUTSCHRIFT/i.test(flat.slice(0, 400)) ? 'gutschrift' : null;
    // Datum: zuerst "Rechnungsdatum", sonst erstes Datum
    const iRd = flat.search(/Rechnungsdatum/i);
    r.datum = (iRd >= 0 && datumAus(flat.slice(iRd, iRd + 60))) || datumAus(flat);
    if (!r.datum) r.warn.push('Datum nicht erkannt');
    // Käufer: linke Spalte zwischen Firmenzeile und der Überschrift "RECHNUNG NR."
    const iFirma = lines.findIndex(l => /Schleifweg|Automobilzentrum Rhein-Main\s*[–-]/i.test(l.text));
    const iKopf = lines.findIndex((l, i) => i > iFirma && /^(RECHNUNG|STORNORECHNUNG|GUTSCHRIFT)\s+NR/.test(l.text) || /Sehr geehrte|^Pos\.?\s/i.test(l.text));
    const adr = [];
    for (let i = iFirma + 1; i < (iKopf > 0 ? iKopf : lines.length) && adr.length < 6; i++) {
      const t = (lines[i].links || '').replace(/(Rechnung(s)?\s*Nr\.?|Rechnungsdatum|Lieferdatum|Datum)\s*:?.*$/i, '').trim();
      if (t && !/^\d{1,2}\.\s*\w+\s*\d{4}$/.test(t) && !/^\d{4}$/.test(t) && !/^(Januar|Februar|März|April|Mai|Juni|Juli|August|September|Oktober|November|Dezember)$/i.test(t)) adr.push(t);
    }
    const k = { name: '', firma: '', strasse: '', plzort: '', land: 'Deutschland', ustid: '' };
    let land = null;
    if (adr.length) {
      const ust = adr.findIndex(a => /\b(USt|UST|VAT|TVA|BTW|NIP|P\.?\s?IVA|IVA)\b/.test(a));
      if (ust >= 0) { const u = adr.splice(ust, 1)[0].replace(/^.*?:\s*/, ''); const um = u.match(/[A-Z]{2}\s?[0-9A-Z.\s]{6,16}/); k.ustid = (um ? um[0] : u).replace(/\s|\./g, ''); }
      const ll = (adr[adr.length - 1] || '').toLowerCase();
      land = [...EU, ...DRITTLAND, 'Deutschland'].find(x => x.toLowerCase() === ll) || LAENDER_X[ll];
      if (land) { k.land = land; adr.pop(); }
      const firmaRe = /\b(GmbH|UG|AG|KG|OHG|e\.K\.|BV|B\.V\.|BVBA|NV|SA|S\.A\.|SARL|SRL|S\.R\.L\.|SL|Ltd|LLC|Sp\.? ?z ?o\.? ?o\.?|SAS|SPRL|Autohandel|Automobile|Cars|Motors|Trading)\b/i;
      if (adr[0] && firmaRe.test(adr[0])) k.firma = adr.shift();
      else if (adr[1] && firmaRe.test(adr[1])) { k.name = adr.shift(); k.firma = adr.shift(); }
      if (!k.name && adr.length >= 3) k.name = adr.shift();
      else if (!k.name && !k.firma && adr.length) k.name = adr.shift();
      if (adr.length >= 2) { k.plzort = adr.pop(); k.strasse = adr.join(', '); }
      else if (adr.length === 1) k.plzort = adr[0];
    }
    if (!land && !/Deutschland/i.test(adr.join(' ')) && /^[A-Z]-?\d|^\d{4}\b(?!\d)/.test(k.plzort || '')) r.warn.push('Land nicht erkannt');
    r.kunde = k;
    // Fahrzeug
    const feld = re => { const mm = all.match(re); return mm ? mm[1].trim() : ''; };
    r.fz = {
      marke: feld(/Marke\s*:?\s*([^\n]+?)(?:\s+\d+\s+[−–-]?\s?[\d.,]+\s*€.*|\n|$)/i),
      modell: feld(/Modell\s*:?\s*([^\n]+)/i),
      km: feld(/Kilometerstand\s*:?\s*([\d.\s]+)\s*km/i).replace(/\s/g, ''),
      fin: feld(/Fahrgestell(?:nr\.?|nummer)\s*:?\s*([A-HJ-NPR-Z0-9]{11,17})/i).toUpperCase(),
      ez: feld(/Erstzulassung\s*:?\s*(\d{1,2}\s*\/\s*\d{4}|\d{2}\.\d{2}\.\d{4})/i).replace(/\s/g, ''),
      farbe: feld(/Farbe\s*:?\s*([A-Za-zÄÖÜäöüß\- ]+)/i), ausstattung: '', preis: ''
    };
    r.fz.marke = r.fz.marke.replace(/\s+1\s*$/, '').trim();
    r.fz.modell = r.fz.modell.replace(/\s+\d+(?:[.,]\d+)*\s*€.*$/, '').trim();
    // Beträge
    const zeileMit = re => lines.find(l => re.test(l.text));
    const bL = zeileMit(/^\s*(Brutto|Gesamtbetrag|Rechnungsbetrag|Endbetrag)\b/i) || zeileMit(/\b(Brutto|Gesamtbetrag)\b/i);
    const nL = zeileMit(/^\s*Netto\b/i);
    const uL = zeileMit(/zzgl\.?\s*19\s*%|19\s*%\s*(USt|MwSt)/i);
    const brutto = bL ? betrag(bL.text.replace(/^.*?(Brutto|Gesamtbetrag|Rechnungsbetrag|Endbetrag)/i, '')) : null;
    const netto = nL ? betrag(nL.text) : null;
    const ust = uL ? betrag(uL.text) : null;
    r.brutto = brutto ?? netto ?? betrag((zeileMit(/Gesamt/i) || {}).text || '');
    if (!r.brutto) r.warn.push('Betrag nicht erkannt');
    r.ust = ust || 0; r.netto = netto || r.brutto;
    // Steuerart
    const region = (k.land === 'Deutschland') ? 'inland' : EU.includes(k.land) ? 'eu' : DRITTLAND.includes(k.land) ? 'drittland' : 'inland';
    let mode;
    if (r.ust > 0) mode = 'regel';
    else if (region === 'drittland' || /Ausfuhrlieferung|§\s*6\s+UStG|Nr\.?\s*1\s*a/i.test(flat)) mode = 'ausfuhr';
    else if (region === 'eu' && (k.ustid || /innergemeinschaftlich|§\s*6a|Nr\.?\s*1\s*b|Reverse/i.test(flat))) mode = 'igl';
    else mode = 'diff';
    r.typ = mode === 'regel' ? (region === 'eu' ? 'eu_privat' : 'inland19') : mode === 'diff' ? (region === 'eu' ? 'eu_25a' : 'inland25a') : mode === 'igl' ? 'eu_netto' : 'export';
    r.kundentyp = (k.firma || k.ustid || mode === 'igl') ? 'gewerbe' : 'privat';
    r.zahlart = /in bar|bar (erhalten|bezahlt)|Barzahlung/i.test(flat) ? 'bar' : /EC-?Karte|Kreditkarte|per Karte/i.test(flat) ? 'karte' : 'ueberweisung';
    if (!r.nr) r.warn.push('Rechnungsnummer nicht erkannt');
    if (!r.fz.fin) r.warn.push('FIN nicht erkannt');
    return r;
  }

  const API = { zeilen, parse, betrag, datumAus };
  if (typeof module !== 'undefined') module.exports = API; else root.IMPP = API;
})(typeof window !== 'undefined' ? window : globalThis);
