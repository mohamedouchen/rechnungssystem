# Rechnungen mit einem Klick per Mail (Absender GMX)

1. GMX: Einstellungen → POP3 & IMAP → „Senden und Empfangen via externem Programm“ einschalten.
2. Gmail: Einstellungen → Konten und Import → „Senden als“ → Azm-rm@gmx.de hinzufügen,
   SMTP-Server mail.gmx.net, Port 587, TLS, Benutzer Azm-rm@gmx.de + GMX-Passwort, Bestätigungscode aus GMX eingeben.
3. Google Cloud Console: Projekt anlegen, Gmail API aktivieren, OAuth-Zustimmungsbildschirm (Extern, Testnutzer = eigene Gmail),
   OAuth-Client „Webanwendung“ mit JavaScript-Quelle https://mohamedouchen.github.io → Client-ID kopieren.
4. Rechnungssystem → Einstellungen → E-Mail-Versand: Client-ID einfügen, Absender/BCC Azm-rm@gmx.de, „Verbindung testen“.
5. Einmalig in der Google Cloud Console → Google Auth Platform → „Zielgruppe“ → „App veröffentlichen“.
   Im Testmodus läuft die Freigabe alle 7 Tage ab, dann fragt Google beim Senden erneut.
   Das benutzte Google-Konto merkt sich das Rechnungssystem beim ersten Senden, danach entfällt die Kontoauswahl.
