#!/bin/bash
# Installiert "Rechnung kopieren.app" (nur für diesen Benutzer, ohne Admin-Rechte).
# Die App reagiert auf azm-rechnung://copy?f=<Dateiname.pdf> und legt die PDF-Datei aus dem
# Rechnungsordner in die Zwischenablage. Andere Ordner und andere Dateitypen fasst sie nicht an.
# Entfernen: ~/Applications/Rechnung kopieren.app in den Papierkorb legen.
set -euo pipefail
ORDNER="${1:-$HOME/Library/Mobile Documents/com~apple~CloudDocs/01 Fahrzeughandel/Rechnungen}"
APP="$HOME/Applications/Rechnung kopieren.app"
[ -d "$ORDNER" ] || { echo "Rechnungsordner fehlt: $ORDNER"; exit 1; }
case "$ORDNER" in *'"'*|*'\'*) echo "Ordnername mit Sonderzeichen wird nicht unterstützt"; exit 1;; esac
if [ -e "$APP" ] && [ "$(/usr/libexec/PlistBuddy -c 'Print :CFBundleIdentifier' "$APP/Contents/Info.plist" 2>/dev/null)" != "de.azm-rm.rechnung-kopieren" ]; then
  echo "Es gibt schon eine andere App mit diesem Namen: $APP"; exit 1
fi
mkdir -p "$HOME/Applications"; T="$(mktemp -d)"; trap 'rm -rf "$T"' EXIT
cat > "$T/app.applescript" <<'AS'
use AppleScript version "2.5"
use framework "Foundation"
use framework "AppKit"
use scripting additions
property ordner : "@@ORDNER@@"

on open location adresse
	try
		set teile to current application's NSURLComponents's componentsWithString:adresse
		set dateien to current application's NSMutableArray's array()
		set fehlt to {}
		repeat with q in (teile's queryItems() as list)
			if (q's |name|() as text) is "f" then
				set n to q's value() as text
				set u to my finde(n)
				if u is missing value then
					set end of fehlt to n
				else
					dateien's addObject:u
				end if
			end if
		end repeat
		if (count of fehlt) > 0 or (dateien's |count|() as integer) = 0 then
			set AppleScript's text item delimiters to return
			error "Diese PDF liegt nicht im Rechnungsordner auf diesem Mac:" & return & (fehlt as text) & return & return & "Bitte die Rechnung zuerst speichern."
		end if
		set zw to current application's NSPasteboard's generalPasteboard()
		zw's clearContents()
		if not ((zw's writeObjects:dateien) as boolean) then error "Die Zwischenablage hat die Datei nicht angenommen."
	on error m
		activate
		display dialog m with title "Rechnung kopieren" buttons {"OK"} default button 1 with icon caution
	end try
end open location

-- Nur einfache Dateinamen mit .pdf, nur innerhalb des Rechnungsordners
on finde(n)
	set gesucht to (current application's NSString's stringWithString:n)'s precomposedStringWithCanonicalMapping()
	if (gesucht's containsString:"/") as boolean then return missing value
	if not ((gesucht's lowercaseString()'s hasSuffix:".pdf") as boolean) then return missing value
	set fm to current application's NSFileManager's defaultManager()
	set wurzel to current application's NSURL's fileURLWithPath:ordner
	repeat with u in ((fm's enumeratorAtURL:wurzel includingPropertiesForKeys:(missing value) options:4 errorHandler:(missing value))'s allObjects() as list)
		set e to (current application's NSURL's fileURLWithPath:(POSIX path of u))
		if ((e's lastPathComponent()'s precomposedStringWithCanonicalMapping())'s isEqualToString:gesucht) as boolean then
			-- einmal lesen, damit iCloud die Datei lädt, falls sie nur in der Cloud liegt
			do shell script "/bin/cat " & quoted form of (e's |path|() as text) & " > /dev/null"
			return e
		end if
	end repeat
	return missing value
end finde

on run
	display dialog "Dieses Hilfsprogramm kopiert Rechnungen als PDF. Es startet von selbst, wenn du im Rechnungssystem auf „Für WhatsApp kopieren“ drückst." with title "Rechnung kopieren" buttons {"OK"} default button 1
end run
AS
python3 - "$T/app.applescript" "$ORDNER" 2>/dev/null <<'PY' || sed -i '' "s|@@ORDNER@@|$ORDNER|" "$T/app.applescript"
import sys
p,o=sys.argv[1:];s=open(p,encoding='utf8').read().replace('@@ORDNER@@',o);open(p,'w',encoding='utf8').write(s)
PY
osacompile -o "$T/neu.app" "$T/app.applescript"
P="$T/neu.app/Contents/Info.plist"; B=/usr/libexec/PlistBuddy
setze() { $B -c "Set :$1 $3" "$P" 2>/dev/null || $B -c "Add :$1 $2 $3" "$P"; }
setze CFBundleIdentifier string de.azm-rm.rechnung-kopieren
setze CFBundleName string "Rechnung kopieren"
setze LSUIElement bool true
$B -c 'Delete :CFBundleURLTypes' "$P" 2>/dev/null || true
$B -c 'Add :CFBundleURLTypes array' -c 'Add :CFBundleURLTypes:0 dict' -c 'Add :CFBundleURLTypes:0:CFBundleURLName string Rechnung kopieren' \
   -c 'Add :CFBundleURLTypes:0:CFBundleURLSchemes array' -c 'Add :CFBundleURLTypes:0:CFBundleURLSchemes:0 string azm-rechnung' "$P"
codesign --force --sign - "$T/neu.app"
rm -rf "$APP"; ditto "$T/neu.app" "$APP"
/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister -f "$APP"
echo "Installiert: $APP"
