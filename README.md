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

Das Dashboard ist die Startseite. Es zeigt Profilstufe, geschaffte Demons, Skill-XP, das aktuelle Training, den nächsten Road-Schritt und den Connect-Status. Der Trainingsverlauf nutzt beobachtete Bestwerte ab 0 % pro Tag. Jeder Datenpunkt lässt sich per Tastatur oder Zeiger auswählen. Auf kleinen Bildschirmen sind Quests, Profil, Demons und Einstellungen über **Mehr** erreichbar.

Jeder erstmalige Levelabschluss vergibt die dokumentierten Skill-XP einmal. Der Aufstieg von Skilllevel n kostet 5 × n XP. Entfernen und erneutes Eintragen eines Abschlusses erzeugt keine weiteren XP. Road und Quests berücksichtigen die daraus entstehenden Skilllevel. Der Vergleichsgraph zeigt gesammelte XP, keine geschätzte Fähigkeit.

Quests schalten sich ab einem eingetragenen Hardest mit GDDL-Tier 10 frei. Daily-Tier = floor(Hardest-Tier / 10), Weekly-Tier = floor(Hardest-Tier / 5). Bei fehlenden Kandidaten wird niemals ein schwierigeres Level eingesetzt. Zusatzbedingungen erscheinen zufällig bei einem Teil der Quests.

Die Learning Phase plant Runs über 10–25 %. Manuelle Marker, schwierige Passagen, von Connect beobachtete Gamemode-Wechsel und ausreichend belegte Schwachstellen beeinflussen die Abschnittsgrenzen. Ein als „Drop“ beschrifteter Marker bekommt einen Lernrun mit längerem Anlauf. Bei bekannter Leveldauer fließt diese in die Wahl der Abschnittslänge ein. Ohne Positionsdaten verwendet der Plan Prozentabschnitte. Musik-Drops werden manuell markiert.

Für bestehende Projekte gibt es in der Abschnittsanalyse eine Vorschau und **Lernplan übernehmen**. Eigene, erledigte und bereits begonnene Ziele bleiben erhalten. Vergleichbare Normal- und Startpos-Fehlversuche werden getrennt ausgewertet. Der Consistency Builder hat fünf vorbereitende Teilrun-Ziele mit je zwei Erfolgen und genau einen finalen 0–100-%-Clear. Nach einem vollständigen Run endet die Trainingspflicht; die bisherigen Runs und XP bleiben erhalten. Startpos-Kopien sind direkt im Trainer und über Quests verfügbar, sofern die Quelle eine gültige ID enthält.

Der **Smart Training Coach** empfiehlt ein offenes Ziel der aktuellen Phase und priorisiert auswertbare Schwachstellen. Im **Performance Center** gibt es Level-, Modus- und Zeitraumfilter, einen Vergleich der zuletzt beobachteten Sessions an unterschiedlichen Tagen, getrennte Normal- und Startpos-Rekorde und persönliche Gamemode-Statistiken. Die Gamemode-Auswertung braucht neue Versuche mit Connect v0.1.8 sowie für eine Quote ausreichend Beobachtungen auf zwei verschiedenen Levels. Aus Practice-Versuchen werden keine zusammenhängenden Rekorde berechnet.

Bei ausreichend vielen erfolgreichen Versuchen kann die Website die Wiederholungszahl eines offenen automatischen Ziels senken. Für belegte Schwachstellen lassen sich optionale Zusatzruns übernehmen, die eine Phase nicht blockieren. Unter **Training → Abschnittsanalyse** zeigt **Abschlussbereitschaft** die beobachtete Sicherheit pro Abschnitt, Übergang und Schluss. Der Index nutzt vergleichbare Connect-Versuche und zeigt Datenlücken.

Die **automatische Session-Auswertung** zeigt beobachtete Attempts, neue Bestmarken, erreichte Ziele, die besten Runs und Veränderungen zur vorherigen Session. Connect v0.1.9 misst aktive Spielzeit in gewerteten Versuchen. Ältere oder nur teilweise gemessene Sessions zeigen die verfügbare Abdeckung.

Connect kann gültige 0–100-%-Abschlüsse katalogisierter Online-Level auch ohne aktives Trainingsprojekt übernehmen. Das Performance Center enthält den Schalter für die automatische Übernahme und die Sperre für das aktuelle Hardest. Die automatische Einstufung vergleicht belegte Demonlist-Ränge oder GDDL-Tiers. **Verbleibende Road anpassen** nutzt Fortschritt und vorhandene Skillmessungen und behält bisherige Abschlüsse, angeheftete Level, Ausschlüsse und das Ziellevel.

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

## Abschluss-Effekt und Medal-Hotkey (Website)

Beim ersten bestätigten Abschluss eines Levels erscheint ein animiertes 5-Sekunden-Overlay mit Levelbild, Name, XP und Konfetti. Ein nach der vorhandenen Hardest-Regel erkannter neuer Rekord erhält 10 Sekunden, goldene Strahlen und drei Konfettiwellen. Die Animation wartet bei einem Hintergrund-Tab, kann mit Weiter geschlossen werden und respektiert reduzierte Bewegung. Alte automatische Importe (älter als 5 Minuten) erzeugen kein Overlay.

Eine Website kann keine systemweiten Tastendrücke erzeugen. Unter Einstellungen → Abschluss & Medal lässt sich ein Shortcut (Standard F8, deaktiviert) konfigurieren. Lade den Windows-Helfer und die Konfiguration in denselben Ordner, aktiviere den Hotkey und starte in PowerShell aus diesem Ordner ` .\completion-hotkey.ps1 ` (ohne Leerzeichen um den Befehl). Er benötigt die laufende vorhandene Connect-Anbindung mit gespeichertem Token am dokumentierten Standardpfad. Der Helfer liest die Konfigurationsdatei bei jedem Abruf; Änderungen auf der Website müssen als aktualisierte JSON-Datei daneben gespeichert werden. Mit Strg+C beendest du ihn. Es werden ausschließlich neue, bestätigte, unassistierte 0–100-%-Runs in Online-Leveln verarbeitet, solange GD im Vordergrund ist. Alte Pufferdaten, Duplikate, Practice, Startpos und andere Apps werden ausgeschlossen. Keine Änderungen an der Geode-Mod. Die Tastenauslösung in Medal muss auf Windows praktisch getestet werden.

**Privater Hotkey-Test:** Beende den normalen Helfer mit Strg+C und starte die aktuelle Datei mit ` .\completion-hotkey.ps1 -EnableTestButton ` (ohne Leerzeichen um den Befehl). Der lokale Testbutton erscheint nur mit diesem expliziten Startparameter. Aktiviere den Hotkey in der exportierten JSON-Konfiguration, klicke auf den Testbutton und wechsle innerhalb von fünf Sekunden zu Geometry Dash. Der Test verwendet dieselbe Tastenauslösung und Vordergrundprüfung wie echte Abschlüsse, liest aber keine Run-Historie und erzeugt weder einen Run noch einen Levelabschluss. Das Fenster meldet den Versand oder den Abbruchgrund; ob Medal tatsächlich einen Clip speichert, ist separat zu prüfen. Schließe danach das Fenster und starte den normalen Helfer wieder ohne Parameter. Der Testmodus ist keine Online-Admin-Funktion und steht nur Personen zur Verfügung, die ihn bewusst lokal starten.

## Road-Strategien und Level entdecken
Fünf Road-Strategien ändern die Schrittweite und Gewichtung von Schwierigkeit, dokumentierten Skill-XP und Katalog-Enjoyment. Bestehende Roads werden nur durch eine ausdrücklich ausgelöste Neugenerierung oder Anpassung geändert. Die Dashboard-Empfehlungen berücksichtigen Hardest, Zielskills und gemessene Leistung bei ausreichenden Daten; ohne Hardest werden Easy Demons vorgeschlagen. Die profilbezogene Wunschliste ist unabhängig von der Road, auf 200 IDs begrenzt und Teil von Profil-Export/Import. Fehlende Skill- und Enjoyment-Daten werden nicht erfunden.


### Connect: StartPos-Kopien

Connect ordnet die bekannten GDDP-StartPos-IDs dem jeweiligen Originallevel zu. Die Trainingsliste enthält Original und eindeutige Kopien; Buchung, Attempt-Historie und Live-Anzeige verwenden das Original. Kopien gelten stets als StartPos-Runs, niemals als reguläre Levelabschlüsse. Mehrdeutige IDs werden nicht automatisch gebucht. Eigene, nicht im Katalog hinterlegte Kopien benötigen weiterhin eine explizite Zuordnung; Namen werden nicht geraten. Der abgeleitete ID-Index in `connect-startpos.mjs` muss bei Katalogänderungen aktualisiert werden (Regressionstest).
