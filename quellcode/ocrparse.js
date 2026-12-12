/* Auslesen von Ausweis/Pass (MRZ + Adresse) und Fahrzeugschein (Zulassungsbescheinigung Teil I) aus OCR-Text */
(function (root) {
  const W = [7, 3, 1];
  const val = c => c === '<' ? 0 : /\d/.test(c) ? Number(c) : c.charCodeAt(0) - 55;
  const check = s => [...s].reduce((a, c, i) => a + val(c) * W[i % 3], 0) % 10;
  const toDigit = s => s.replace(/O|Q|D/g, '0').replace(/I|L/g, '1').replace(/Z/g, '2').replace(/S/g, '5').replace(/B/g, '8').replace(/G/g, '6');
  const toAlpha = s => s.replace(/0/g, 'O').replace(/1/g, 'I').replace(/5/g, 'S').replace(/8/g, 'B').replace(/2/g, 'Z').replace(/6/g, 'G');
  const tc = s => s.toLowerCase().replace(/(^|[\s\-])(\p{L})/gu, (m, a, b) => a + b.toUpperCase());

  function mrzLines(text) {
    return text.split(/\n/).map(l => l.toUpperCase().replace(/[«‹(\[{]/g, '<').replace(/\s+/g, '').replace(/[^A-Z0-9<]/g, ''))
      .filter(l => l.length >= 28 && (l.match(/</g) || []).length >= 2);
  }
  // Dokumentnummer mit Prüfziffer; probiert gängige Verwechslungen (O/0, I/1 …)
  function docNr(raw, cd) {
    const cands = [raw, toDigit(raw), raw.replace(/O/g, '0'), raw.replace(/0/g, 'O')];
    for (const c of cands) if (/\d/.test(cd) && check(c) === Number(cd)) return { nr: c.replace(/<+$/, ''), ok: true };
    return { nr: raw.replace(/<+$/, ''), ok: false };
  }
  function names(s) {
    const [sur, giv = ''] = s.replace(/<+$/, '').split('<<');
    const f = x => tc(toAlpha(x).replace(/</g, ' ').trim());
    return { nach: f(sur), vor: f(giv) };
  }
  const LAND = { D: 'Deutschland', DEU: 'Deutschland', FRA: 'Frankreich', BEL: 'Belgien', NLD: 'Niederlande', POL: 'Polen', MAR: 'Marokko', TUR: 'Türkei', ITA: 'Italien', ESP: 'Spanien', AUT: 'Österreich', LUX: 'Luxemburg', DZA: 'Algerien', TUN: 'Tunesien', ROU: 'Rumänien', BGR: 'Bulgarien', CZE: 'Tschechien', NOR: 'Norwegen', CHE: 'Schweiz', GBR: 'Großbritannien', UKR: 'Ukraine', LBN: 'Libanon', SYR: 'Syrien', IRQ: 'Irak' };

  function parseMRZ(text) {
    const L = mrzLines(text);
    // TD3 (Pass): 2 x 44
    for (let i = 0; i < L.length - 1; i++) {
      const a = L[i], b = L[i + 1];
      if (/^P/.test(a) && a.length >= 40 && b.length >= 40) {
        const n = names(a.slice(5, 44)); const d = docNr(b.slice(0, 9), b[9]);
        return { art: 'Pass', ...n, ausweis: d.nr, nrOk: d.ok, staat: (b.slice(10, 13).replace(/<+/g, '')) };
      }
    }
    // TD1 (Personalausweis): 3 x 30
    for (let i = 0; i < L.length - 2; i++) {
      const a = L[i], c = L[i + 2];
      if (/^[IAC]/.test(a) && a.length >= 28) {
        let d = docNr(a.slice(5, 14), a[14]);
        if (!d.ok) for (let k = 14; k >= 5 && !d.ok; k--) { const x = a.slice(0, k) + a.slice(k + 1); const t = docNr(x.slice(5, 14), x[14]); if (t.ok) d = t; }   // ein Zeichen zu viel erkannt
        if (!d.ok) for (let k = 5; k < 15 && !d.ok; k++) for (const ch of '0123456789') { const x = a.slice(0, k) + ch + a.slice(k + 1); const t = docNr(x.slice(5, 14), x[14]); if (t.ok && /^[A-Z0-9]{9}$/.test(t.nr)) { d = { nr: t.nr, ok: false }; break; } }
        if (a[14] === '<' && a.length >= 30) d = { nr: (a.slice(5, 14) + a.slice(15, 29)).replace(/<.*$/, ''), ok: true }; // lange Nr. (z. B. Frankreich alt)
        const n = names(c);
        return { art: 'Ausweis', ...n, ausweis: d.nr, nrOk: d.ok, staat: L[i + 1].slice(15, 18).replace(/<+/g, '') || a.slice(2, 5).replace(/<+/g, '') };
      }
    }
    return null;
  }

  function parseAdresse(text) {
    const lines = text.split('\n').map(l => l.trim()).filter(Boolean);
    let plzort = '', strasse = '';
    for (let i = 0; i < lines.length; i++) {
      const m = lines[i].match(/\b(\d{5})\s+([A-ZÄÖÜ][A-ZÄÖÜa-zäöüß.\- ]{2,40})/);
      if (m && !/<</.test(lines[i])) {
        plzort = m[1] + ' ' + tc(m[2].trim());
        // Straße steht beim Personalausweis in der Zeile darunter, sonst darüber
        for (const j of [i + 1, i - 1, i + 2]) {
          const s = lines[j] && lines[j].match(/([A-ZÄÖÜ][A-ZÄÖÜa-zäöüß.\- ]{2,40}?\.?\s*\d{1,4}\s?[a-zA-Z]?)\s*$/);
          if (s && !/\d{5}/.test(lines[j]) && !/<</.test(lines[j])) { strasse = tc(s[1].replace(/STR\b\.?/i, 'str.').trim()).replace(/strasse\b/gi, 'straße').replace(/ Str\./g, ' Str.'); break; }
        }
        break;
      }
    }
    if (!strasse) for (const l of lines) { const s = l.match(/^\W*([A-ZÄÖÜ][A-ZÄÖÜa-zäöüß.\- ]{3,40}(?:STR(?:ASSE|\.)|WEG|PLATZ|ALLEE|RING|GASSE|DAMM|STRAẞE|STRAßE)\s*\d{1,4}\s?[a-zA-Z]?)\s*$/i); if (s && !/<</.test(l)) { strasse = tc(s[1].replace(/(\D)(\d)/, '$1 $2')).replace(/strasse\b/gi, 'straße'); break; } }
    return { plzort, strasse };
  }

  function parseAusweis(text, mrzText) {
    const r = parseMRZ(mrzText || text) || parseMRZ(text) || {};
    const out = {};
    if (r.nach) out.name = [r.vor, r.nach].filter(Boolean).join(' ');
    if (r.ausweis) out.ausweis = r.ausweis;
    if (r.staat && LAND[r.staat]) out.land = LAND[r.staat];
    const a = parseAdresse(text);
    if (a.plzort) out.plzort = a.plzort;
    if (a.strasse) out.strasse = a.strasse;
    // Personalausweis-Vorderseite ohne MRZ: Nummer oben rechts (9 Zeichen, Buchstaben+Ziffern)
    if (!out.ausweis) { const m = text.match(/\b([CFGHJKLMNPRTVWXYZ][CFGHJKLMNPRTVWXYZ0-9]{8})\b/); if (m && /\d/.test(m[1])) out.ausweis = m[1]; }
    out._mrzOk = !!r.nrOk;
    return out;
  }

  const MARKEN = ['ALFA ROMEO', 'AUDI', 'BMW', 'CITROEN', 'CUPRA', 'DACIA', 'DS', 'FIAT', 'FORD', 'HONDA', 'HYUNDAI', 'JAGUAR', 'JEEP', 'KIA', 'LAND ROVER', 'LEXUS', 'MAZDA', 'MERCEDES-BENZ', 'MINI', 'MITSUBISHI', 'NISSAN', 'OPEL', 'PEUGEOT', 'PORSCHE', 'RENAULT', 'SEAT', 'SKODA', 'SMART', 'SUBARU', 'SUZUKI', 'TESLA', 'TOYOTA', 'VOLKSWAGEN', 'VW', 'VOLVO', 'IVECO', 'MAN', 'CHEVROLET', 'CHRYSLER', 'DODGE', 'INFINITI', 'MASERATI', 'FERRARI', 'LAMBORGHINI', 'BENTLEY', 'ROLLS-ROYCE', 'POLESTAR', 'BYD', 'MG'];
  const SCHOEN = { 'VOLKSWAGEN': 'VW', 'MERCEDES-BENZ': 'Mercedes-Benz', 'ALFA ROMEO': 'Alfa Romeo', 'LAND ROVER': 'Land Rover', 'ROLLS-ROYCE': 'Rolls-Royce', 'SKODA': 'Škoda', 'CITROEN': 'Citroën' };
  const FARBEN = { SCHWARZ: 'Schwarz', WEISS: 'Weiß', 'WEIß': 'Weiß', GRAU: 'Grau', SILBER: 'Silber', BLAU: 'Blau', ROT: 'Rot', 'GRÜN': 'Grün', GRUEN: 'Grün', BEIGE: 'Beige', BRAUN: 'Braun', GELB: 'Gelb', ORANGE: 'Orange', VIOLETT: 'Violett', GOLD: 'Gold' };

  function fin(text) {
    const ok = x => /^[A-HJ-NPR-Z0-9]{17}$/.test(x) && /[A-Z]/.test(x) && /\d{4}$/.test(x);
    const fix = x => x.replace(/[OQ]/g, '0').replace(/I/g, '1');
    const lines = text.toUpperCase().split('\n').map(l => l.split(/[^A-Z0-9]+/).filter(Boolean));
    for (const tk of lines) for (const t of tk) if (t.length === 17 && ok(fix(t))) return fix(t);
    for (const tk of lines) for (let i = 0; i < tk.length; i++) {
      let s = '';
      for (let j = i; j < tk.length && s.length < 17 && tk[j].length >= 3; j++) { s += tk[j]; if (s.length === 17 && j > i && ok(fix(s))) return fix(s); }
    }
    return '';
  }

  function parseFahrzeugschein(text) {
    const T = text.toUpperCase(), out = {};
    const f = fin(text); if (f) out.fin = f;
    // Marke: bekannteste zuerst (Feld D.1)
    const d1 = T.match(/D\.?\s?1[^A-Z0-9]{0,6}([A-Z][A-Z\- ]{1,20})/);
    let marke = '';
    for (const m of MARKEN) if (new RegExp('(^|[^A-Z])' + m.replace('-', '[- ]?') + '([^A-Z]|$)').test(d1 ? d1[1] : '')) { marke = m; break; }
    if (!marke) for (const m of MARKEN) if (m.length > 2 && new RegExp('(^|[^A-Z])' + m.replace('-', '[- ]?') + '([^A-Z]|$)').test(T)) { marke = m; break; }
    if (!marke && /(^|[^A-Z])(BMW|VW|MG|DS)([^A-Z]|$)/.test(T)) marke = T.match(/(^|[^A-Z])(BMW|VW|MG|DS)([^A-Z]|$)/)[2];
    if (marke) out.marke = SCHOEN[marke] || (marke.length <= 3 ? marke : tc(marke));
    // Handelsbezeichnung (D.3)
    const d3 = text.match(/D\.?\s?3[^A-Za-z0-9]{0,6}([A-Za-z0-9][A-Za-z0-9 .\-\/]{1,30})/);
    if (d3) out.modell = d3[1].replace(/\s+[A-Z]?$/, '').trim();
    else if (marke) {   // Feldnummer nicht erkannt: D.3 steht zwei Zeilen unter der Marke (D.1, D.2, D.3)
      const ls = text.split('\n').map(l => l.trim()).filter(Boolean);
      const i = ls.findIndex(l => l.toUpperCase().includes(marke.split(' ')[0]));
      const z = i >= 0 && ls[i + 2] ? ls[i + 2].replace(/^\S{1,3}\s+/, '').trim() : '';
      if (z && z.length <= 30 && !/\d{2}\.\d{2}\.\d{4}|[A-HJ-NPR-Z0-9]{17}/.test(z)) out.modell = z;
    }
    // Erstzulassung (B): früheste Datumsangabe
    const ds = [...text.matchAll(/\b(\d{2})\.(\d{2})\.((?:19|20)\d{2})\b/g)].map(m => ({ d: m[3] + m[2] + m[1], m: Number(m[2]), y: m[3] }))
      .filter(x => x.m >= 1 && x.m <= 12).sort((a, b) => a.d.localeCompare(b.d));
    if (ds.length) out.ez = ds[0].m + '/' + ds[0].y;
    // Kennzeichen (A)
    const kz = T.match(/(?:^|\n|\bA\b[^A-Z0-9]{0,4})([A-ZÄÖÜ]{1,3})[ \-]([A-Z]{1,2})[ \-]?(\d{1,4})(E|H)?(?=\s|$)/m);
    if (kz) out.kennzeichen = `${kz[1]}-${kz[2]} ${kz[3]}${kz[4] || ''}`;
    // Farbe (R)
    for (const [k, v] of Object.entries(FARBEN)) if (new RegExp('(^|[^A-ZÄÖÜ])' + k + '([^A-ZÄÖÜ]|$)').test(T)) { out.farbe = v; break; }
    return out;
  }

  const API = { parseMRZ, parseAusweis, parseAdresse, parseFahrzeugschein, check };
  if (typeof module !== 'undefined') module.exports = API; else root.OCRP = API;
})(typeof window !== 'undefined' ? window : globalThis);
