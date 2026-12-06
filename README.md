# GDRT — Geometry Dash Road To

Die Website liegt vollständig in `dist/index.html` und funktioniert auch als lokal gespeicherte HTML-Datei. Der Katalog ist fest eingebettet; Besucher müssen keine Leveldaten importieren.

## Daten

- 11.465 eindeutige Geometry-Dash-Level, zusammengeführt über ihre Level-ID.
- GDDL: `gddl (2).json` und `gddl (3).json`; bei Überschneidungen wird Version 3 verwendet.
- Demonlist: 1.844 Datensätze aus `demonlist.json`.
- GDDP: 1.054 Datensätze aus `main-list.json`, davon 385 mit Skill-XP und 542 mit gültiger Startpos-ID.
- GDDP-XP bleiben unverändert 0, 1, 2 oder 3. Skillsets ohne XP sind ausschließlich Tags. Es werden keine Werte geschätzt.
- `dist/catalog.json` ist derselbe zusammengeführte Katalog in maschinenlesbarer Form. Die Anwendung legt automatisch eine Kopie in IndexedDB an.

## Progression und Training

Jeder erstmalige Levelabschluss vergibt die dokumentierten Skill-XP einmal. Der Aufstieg von Skilllevel n kostet 5 × n XP. Entfernen und erneutes Eintragen eines Abschlusses erzeugt keine weiteren XP. Road und Quests berücksichtigen die daraus entstehenden Skilllevel. Der Vergleichsgraph zeigt gesammelte XP, keine geschätzte Fähigkeit.

Quests schalten sich ab einem eingetragenen Hardest mit GDDL-Tier 10 frei. Daily-Tier = floor(Hardest-Tier / 10), Weekly-Tier = floor(Hardest-Tier / 5). Bei fehlenden Kandidaten wird niemals ein schwierigeres Level eingesetzt. Zusatzbedingungen erscheinen zufällig bei einem Teil der Quests.

Learning: Ziele maximal 25 %, standardmäßig 20 %-Abschnitte. Consistency: zehn Ziele über 40–100 %, jeweils fünf bis sechs Erfolge. Startpos-Kopien sind direkt im Trainer und über Quests verfügbar, sofern die Quelle eine gültige ID enthält.

## Speicherung

Profile und Trainingsfortschritte bleiben im Browser des Besuchers. Die Einstellungen enthalten Profil-Export, Import und Backup. Es gibt keine geräteübergreifende Synchronisierung. Der integrierte Levelkatalog ist für alle Besucher identisch.

## Prüfumfang

Funktionstests: native XP, ungültige XP, doppelte Abschlüsse, Levelschwellen, Profil-Backup, Trainingslängen, Questformeln und Freischaltung. Integrationstests mit den echten Quelldaten: eindeutige IDs, Original-XP und Startpos, Quest-Grenzen, Road-Generierung und Ansichten. Browserprüfung: Levelsuche, Road, Trainer mit Startpos, Quest-Sperre, Profilgraph sowie Layout bei 390 px Breite.

## GDRT Connect – Vorschau im Entwicklungsbranch

Im Training-Tab zeigt GDRT Connect den laufenden Level-Fortschritt und den Status des letzten Runs. **Live-Ansicht öffnen** zeigt die Verbindungs- und Buchungseinstellungen. Beim Einklappen bleiben Verbindung und Live-Anzeige aktiv. Während der automatischen Buchung für das aktive Browserprofil hält dieser Tab den Schreibzugriff auf die Profildaten. Weitere offene GDRT-Editoren müssen vor der Aktivierung geschlossen werden.

Die Buchung braucht Connect v0.1.4, eine gespeicherte Historie und einen durch Eclipse 1.10.2 und die lokalen Prüfungen freigegebenen Run. Passende gepufferte und neue Runs zählen für aktive Trainingsprojekte anhand der Level-ID. Erkannte Cheats, unbekannter Status und ältere Telemetrie bleiben Diagnose. Die Buchung nutzt die vorhandenen Regeln für Trainingsziele, Phasen und Achievements. Run, Trainings-XP und profilübergreifende Run-ID werden zusammen gespeichert. Gespeicherte IDs verhindern Wiederholungen auch nach einem Reload oder der Wiederherstellung eines älteren Browser-Backups.

Mit Connect v0.1.5 kannst du beim Verbinden **Auf diesem Browser merken** auswählen. Danach verbindet sich die geöffnete Live-Ansicht wieder, sobald Geometry Dash nach einem Neustart ein Level lädt. Die Kopplung wird in diesem Browser gespeichert und kann über **Kopplung vergessen** entfernt werden. Die automatische Trainingsbuchung wird pro Live-Ansicht für das aktive Profil eingeschaltet. Bei Verbindungsfehlern versucht der Browser den Abruf erneut. Gepufferte Run-IDs bleiben über den Neustart erhalten. Der native Puffer hält bis zu 500 Runs.

Die GitHub-CI prüft die Buchungsregeln und den Training-Tab in Chromium mit simulierter Loopback-Telemetrie. Die Vorschau erfordert vor einer Veröffentlichung weiterhin einen Laufzeittest mit Geometry Dash, Eclipse und dem echten Connect-Mod.

### Cheat-Diagnostik ab Connect v0.1.6
Die Live-Ansicht und die Run-Historie zeigen die gemeldeten Auslöser getrennt an: Eclipse-Status, GD-interne Schutz-/Replay-Signale, Scheduler sowie fehlende oder inkompatible APIs. Die kompakte Anzeige übernimmt den Grund des letzten nicht gewerteten Runs. Alte Runs ohne Detaildaten bleiben gekennzeichnet. Die Buchungsregeln wurden nicht gelockert. Die eigentliche Ursache eines Fehlalarms ist erst nach einem erneuten Laufzeittest mit der neuen Mod feststellbar.

Die automatische Trainingsbuchung ist standardmäßig aktiviert, sobald eine kompatible Verbindung mit dem aktiven Profil besteht. Ein manuelles Ausschalten bleibt in diesem Browser gespeichert; die Profil-Sperre und die bestehenden Buchungsbedingungen gelten weiterhin. Die Einstellung ändert nicht die Behandlung gepufferter Runs beim erneuten Aktivieren.

## Website-Upgrade: Dashboard und Trainingsanalyse
Neuer Dashboard-Startbereich mit Profilwerten, aktueller Trainingsphase, realem Bestleistungsverlauf und Road-Meilenstein. Trainingsanalyse mit erreichungsbereinigter Heatmap, konservativer Readiness, Abschnitts-/Übergangsbeherrschung, optionalem Coach und Session-Auswertung. Neue gebuchte Connect-Runs behalten Endstatus und ungerundete Prozentgrenzen. Nur diese Runs werden statistisch ausgewertet; alte und manuelle Runs bleiben unverändert für Trainingsziele erhalten. Kurze nicht buchbare Runs, tatsächliche Spielzeit, Gamemode-Abfolgen und Audio-Drops sind noch nicht verfügbar. Heatmap nimmt zusammenhängende Run-Bereiche an. Lernabschnitte nutzen vorhandene Marker, ohne Marker Prozent-Fallback. Keine Geode-Mod-Änderung.

Fünf Road-Strategien im Website-Generator, feste Sprunggrenzen inklusive Ziel und Gameplay-Präferenz. GDDP-XP bleiben Erfahrung, die manuelle Fähigkeitseinschätzung ist getrennt; direkte Gamemode-Messwerte fehlen. Performance Center zeigt erfasste Versuche, Sessions und Rekorde pro Level. Automatische Consistency-Ziele können bei ausreichend belegtem vollständigen Run einmalig um eine Wiederholung reduziert werden; eigene Ziele bleiben unverändert.

Gültige, gebuchte Normal-Mode-Abschlüsse eines katalogisierten aktiven Trainingslevels werden automatisch im Profil registriert. Bestehende Einträge werden nur um die Connect-Bestätigung ergänzt. XP, Training und Buchungsnachweis werden zusammen gespeichert; Quests und eine gegebenenfalls aktive Road werden danach aktualisiert. Nicht zu einem aktiven Trainingsprojekt gehörende Runs bleiben bewusst ungebucht. Bestehende automatische Hardest-Bewertung verwendet die interne Katalog-Schwierigkeit.
