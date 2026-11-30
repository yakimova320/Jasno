# 15 synthetische Testbriefe

Alle Namen, Stellen, Adressen, Aktenzeichen und Vorgänge sind erfunden. Keine echten Bescheide und keine Rechtsberatung.

## Inhalt
- pdf/: 15 einseitige A4-PDFs mit Textschicht.
- jpg/: dieselben 15 Briefe als saubere Rasterbilder für den OCR-Pfad, keine echten Fotos.
- txt/: 15 reine Brieftexte ohne Test-Wasserzeichen und Fußzeile.
- json/: je Brief ein TEXT_LAYER- und ein OCR-Fixture (30 JSON-Dateien).
- testfaelle.json: Übersicht der Prüfziele.

## Verwendung
Nur PDF oder JPG an den Dokument-Upload geben. JSON ist die Soll-Auswertung, nicht der Upload-Brief. Jede Formatvariante desselben Briefs ist derselbe fachliche Testfall. Die file-Felder entsprechen wie in der Vorlage dem Basisdateinamen; Dateien bei Bedarf gemeinsam in den Fixture-Ordner kopieren.

## Schema und Fristen
Die JSON-Kernstruktur entspricht den gelieferten Vorlagen. expected.deadlines enthält nur aktive, explizite Kalenderdaten für Antwort-, Einreichungs- oder Zahlungsfristen; reine Termine, vergangene Angaben und aufgehobene Fristen stehen dort nicht. Bei relativer Frist ohne Zugangsdatum bleibt das Array leer; die App muss die relative Frist dennoch erklären und nach dem Zugang fragen. Bei Schreiben ohne Aktenzeichen ist caseNumber null. Anforderungen sind wörtliche Textauszüge; Bedingungen und Freiwilligkeit müssen erhalten bleiben.

userMessage ist eine zusätzliche russischsprachige Testeingabe. USER / UNCONFIRMED bezieht sich ausschließlich auf diese Nutzeraussage, nicht auf den Status des Briefes oder des gesamten Vorgangs. Die Sollwerte bilden die synthetischen Texte ab, keine externen Rechtsregeln.

Die Briefe sind auf November 2026 datiert, Fristen überwiegend auf Dezember 2026. Für reproduzierbare Tests der Dringlichkeit eine feste Test-Uhr verwenden.

## Fälle

- 01_jobcenter_nachweise: Drei Nachweise; Kontoauszüge ausdrücklich nicht erneut verlangen.

- 02_wohngeld_zwei_fristen: Jede Frist der richtigen Anforderung zuordnen.

- 03_termin_einladung: Termin 08.12. von Bestätigungsfrist 01.12. unterscheiden.

- 04_familienkasse_relative_frist: Relative Frist ohne Zugangsdatum: kein konkretes Enddatum erfinden.

- 05_krankenkasse_offene_frage: Zwei widersprüchliche Sachverhaltsdaten nicht als Fristen behandeln.

- 06_stadtwerke_zahlung: Bedingte Alternative, keine doppelte Zahlung empfehlen; Nutzerangabe ist kein Zahlungsbeleg.

- 07_finanzamt_information: Keine Aufgabe, keine Frist; Eingang ist keine Bewilligung.

- 08_auslaenderstelle_terminaenderung: Alten Termin als aufgehoben markieren; neuen Termin nicht als Antwortfrist behandeln.

- 09_schule_einverstaendnis: Unterschrieben ist nicht abgegeben; Ausflugsdatum ist keine Rückgabefrist.

- 10_vermieter_zutritt: Rückmeldung nur bei Verhinderung; Zeitfenster als Termin speichern.

- 11_wohngeld_verlaengerung: Nur neue Frist aktiv; alte Frist nicht weiter anmahnen.

- 12_antrag_abgelehnt: Optionale Handlung; keine gesetzlichen Widerspruchsfristen ergänzen.

- 13_nachweis_ohne_frist: Handlungsbedarf ohne Frist; keine Standardfrist erfinden.

- 14_aktenzeichen_fehlt: Fehlendes Aktenzeichen als null; nicht aus Betreff oder Datum erfinden.

- 15_vorgang_abgeschlossen: Nachreichung erledigt, Gesamtantrag offen; aufgehobene Frist nicht aktivieren.
