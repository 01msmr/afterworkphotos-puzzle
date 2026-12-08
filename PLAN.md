# afterworkphotos-puzzle — Plan

Ein Tabletop-Puzzle aus AWP-Fotos. Primär für die **Meta Quest in Mixed Reality, nur Handtracking**; 2D am Desktop/Handy nur als Fallback.
Läuft unter **`https://afterworkphotos.com/puzzle/`** — same origin wie AWP, kein CORS.

Arbeitsweise: **erst Funktion, dann Design. KISS / YAGNI** — keine Optionen, keine Abstraktionen auf Vorrat.

---

## 1. Rahmen (aus dem AWP-Repo übernommen)

- **Kein Build-Step, kein Framework, kein CDN.** ES-Module + Import-Map, wie `gallery/index.html` in AWP.
- **three.js kommt von AWP**: `/res/vendor/three.module.js` + `/res/vendor/three.core.js` (r180). Nicht ins Puzzle-Repo kopieren.
- **Fotos kommen von AWP**: `/photos.json` (`n`, `id`, `taken`, `place`, `desc`, `file`, `video`), Bilder in `/img/2000/<id>.jpg` (Fallback `/img/<id>.jpg`, 1200 px). Fotos sind **quadratisch**. `video != null` → Foto nicht anbieten.
- **Versionierung wie AWP**: Module importieren nackte Namen (`from 'puzzle/cut'`), die Import-Map in `index.html` hängt `?v=` aus einer Konstante `V` an. Pre-commit-Hook zählt den Patch hoch (Hook aus AWP `scripts/hooks/pre-commit` übernehmen und anpassen). Der Server schickt keine Cache-Header.
- **Texturen wie in AWP laden**: `fetch` → `createImageBitmap(blob, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' })`, `flipY` aus, `repeat.y = -1, offset.y = 1` (siehe AWP `docs/details.md`, Abschnitt über `flipY`). Bitmap beim Freigeben `close()`.

## 2. Deployment

AWP liegt auf netcup/Plesk; der Server zieht `main` von AWP. `/puzzle/` muss dort als Unterordner landen.

- **Variante A (gewählt, Uli 2026-12-06):** In Plesk ein zweites Git-Repo `afterworkphotos-puzzle` mit Deploy-Pfad `httpdocs/puzzle`.
  In AWP `.gitignore` → `puzzle/` eintragen, damit das AWP-Deployment den Ordner nicht anfasst.
- **Variante B (Fallback):** GitHub Action im Puzzle-Repo schreibt bei Push auf `main` den Inhalt nach `afterworkphotos/puzzle/` (Commit per Deploy-Key). Dann zieht der Server ihn mit AWP.

**Schritt 0: mit Uli klären, wie der AWP-Server zieht (Plesk Git oder eigener Cronjob), dann A oder B festlegen.** Vorher nichts deployen.

**Lokal** dasselbe Layout wie in Produktion:
```sh
cd ../afterworkphotos && ln -s ../afterworkphotos-puzzle puzzle   # puzzle/ steht in AWPs .gitignore
python3 -m http.server 8765 --bind 0.0.0.0                        # → http://127.0.0.1:8765/puzzle/
```
Quest im LAN: WebXR braucht HTTPS → Tunnel oder `adb reverse tcp:8765 tcp:8765` und `http://localhost:8765/puzzle/` (localhost gilt als sicherer Kontext).

## 3. Repo-Struktur

```
afterworkphotos-puzzle/
  index.html            Import-Map (V), Canvas, 2D-Overlay (Auflösungswahl, „Enter XR“)
  CLAUDE.md             Regeln (kurz, verweist auf docs/details.md)
  PLAN.md               dieses Dokument
  docs/details.md       wie alles funktioniert — nach jeder Verhaltensänderung pflegen
  res/puzzle/
    main.js             Boot, Loop, Modus 2D/XR
    data.js             photos.json laden, Foto wählen (?id= oder Tagesfoto)
    analyze.js          Auflösungsvorschlag aus dem Bild
    cut.js              Zuschnitt: Raster + zufällige Nasen/Löcher → Konturen
    piece.js            Geometrie (Extrude, Fase oben), ein Material, drei Flächen
    board.js            Teile, Gruppen, Einrasten, Gewonnen-Erkennung
    box.js              Schachtel, Deckel (Vorlage), Ausschütten
    table.js            Tischebene: Kalibrierung, Schatten-Ebene
    hands.js            Pinch, Doppeltipp, One-Euro-Filter, Greifen/Ablegen
    (menu.js entfernt: alles über den Deckel der Schachtel)
    input2d.js          Maus/Touch-Fallback
    win.js              Gewinner-Animation
    save.js             IndexedDB-Spielstand
    sound.js            Klick, Einrasten, Gewonnen
  res/puzzle/textures/  Karton-Normalmap, Rückseiten-Icon
  tests/puzzle.html     Prüfstand (wie AWP tests/*.html)
  scripts/hooks/pre-commit
```

## 4. Festgelegte Entscheidungen

| Thema | Entscheidung |
|---|---|
| Pfad | `/puzzle/`, Einstieg `/puzzle/?id=<awp-id>`; ohne `id` → **Tagesfoto** (neuestes Foto in `photos.json`) |
| Auflösungen | **7×7 / 10×10 / 14×14 = 49 / 100 / 196** (nach dem ersten Quest-Test; vorher 8/12/16). Quadratische Teile. |
| Größe | Teile immer **3 cm** → 21 / 30 / **42 cm** Kantenlänge (vorher 2,5 cm; nach dem ersten Quest-Test) |
| Vorschlag | eine der drei Stufen wird vorgewählt, aus Bildanalyse (s. Phase 2) |
| Zuschnitt | **bei jedem Spiel neu zufällig** (Seed nur im Spielstand, nicht teilbar) |
| Teil | Dicke 2,2 mm, **Fase oben 1,2 mm Radius**, Unterseite flach |
| Vorderseite | Foto (img/2000), leichte Karton-Normalmap |
| Rückseite | AWP-Icon (`/apple-touch-icon.png`), gekachelt, **45° gedreht**, auf grau-blauem Karton |
| Kante | Karton-Grau mit Fasern |
| Bedienung XR | **nur Handtracking**, keine Controller |
| Pinch | Greifen bei **< 0,3 cm**, Loslassen ab **> 1,5 cm** (Oberflächenabstand, s. Phase 5) |
| Bewegung | Teile/Gruppen **frei in 3D** (Position + Rotation folgen der Hand) |
| Ablegen | Unter 3 cm über dem Tisch: sinkt flach auf den Tisch (Gierwinkel bleibt, Ober-/Unterseite je nach Lage). Darüber: fällt langsam auf den Tisch. |
| Umdrehen | natürlich in der Hand **oder Doppeltipp** mit dem Zeigefinger. **Kein „alle umdrehen“.** |
| Schachtel | **klein, quadratisch** (≈ 18 × 18 × 6 cm), Deckel mit Foto = Vorlage zum In-die-Hand-Nehmen |
| Sortieren | **keine Schalen**, sortiert wird von Hand auf dem Tisch |
| Hinweise | 3 pro Puzzle: ein Teil und sein Zielort leuchten auf |
| Titel | Ort/Beschreibung/Datum erst **nach dem Lösen** sichtbar |
| Spielstand | automatisch in IndexedDB, pro Foto |
| Menü | Handfläche nach oben → Menü am Handgelenk (Hinweis, neu mischen, Auflösung, beenden) |
| Spielfläche verschieben | beide Hände pinchen ins Leere → alle Teile wie ein Tischtuch verschieben/drehen |
| 2D | nur Fallback: Draufsicht, Maus/Touch, Teile flach, Rechtsklick/Langdruck = umdrehen |

## 5. Phasen

Jede Phase endet mit grünem Prüfstand (`tests/puzzle.html`) und einem Eintrag in `docs/details.md`. Commits klein, einer pro Schritt.

### Phase 0 — Gerüst
- Repo anlegen, `index.html` mit Import-Map (three von `/res/vendor/`), Hook, `CLAUDE.md`, leerer Prüfstand.
- `data.js`: `photos.json` laden, `?id=` auflösen, Tagesfoto, Videos ausschließen.
- AWP: `puzzle/` in `.gitignore` (eigener kleiner Commit im AWP-Repo, `vr-view` → cherry-pick `main` wie dort üblich).
- Deployment-Variante mit Uli klären (Abschnitt 2).
- **Fertig, wenn:** `/puzzle/?id=…` lokal das Foto als flache Ebene zeigt.

### Phase 1 — Zuschnitt + Teile (2D-Draufsicht)
- `cut.js`: Raster N×N; jede innere Kante zufällig Nase/Loch (Seed via `mulberry32`), Nasenform als kubische Bézierkurven mit leichter Zufallsvariation (Halsbreite, Kopfgröße, Versatz ±10 %). Randkanten gerade. Ausgabe: eine `THREE.Shape` pro Teil im Teil-Koordinatensystem.
- `piece.js`: `ExtrudeGeometry` (depth 2,2 mm, bevel 1,2 mm, `bevelSegments` 3). Danach alle Vertices mit z < 0 auf z = 0 klemmen → Fase nur oben.
  UVs der Deckfläche aus der Rasterposition berechnen.
  **Ein Material, eine Draw-Call pro Teil:** Vertex-Attribut `face` (0 = vorne, 1 = hinten, 2 = Kante) aus der Normale ableiten; `onBeforeCompile` wählt Foto / Rückseiten-Kachel (UV × Wiederholung, 45° rotiert) / Kartonfarbe. 196 Teile = 196 Draw-Calls, das hält die Quest.
- `board.js`: Teile zufällig verteilt, alle mit Bildseite oben.
- `input2d.js`: Ziehen, Drehen (Mausrad / zwei Finger), Rechtsklick = umdrehen.
- **Fertig, wenn:** 49/100/196 Teile korrekt zusammenpassen, wenn man sie per Debug-Taste an ihre Zielposition setzt (keine Lücken, keine Überlappung, Bild durchgehend).

### Phase 2 — Einrasten, Gruppen, Gewinnen, Speichern
- Jedes Teil kennt seine Zielposition im Puzzle-Koordinatensystem. Gruppe = Menge von Teilen mit gemeinsamer Transformation.
- Beim Loslassen von Gruppe G: für jedes Nachbarpaar (a ∈ G, b ∉ G) prüfen — beide Bildseite oben, Winkelabweichung < 5°, Lage von a in b's Koordinaten weicht < 5 mm vom Soll ab → G auf b's Gruppe ausrichten und verschmelzen. Klick-Sound + kurzes Aufleuchten der Naht.
- Gewonnen: genau eine Gruppe.
- `analyze.js`: Foto auf 128 px Canvas; Kantendichte (Sobel-Mittelwert) und Anteil „ruhiger“ Kacheln (Farbvarianz pro Kachel unter Schwelle). Viel Detail + wenig ruhige Flächen → 196, mittel → 100, sonst → 49. Schwellen am Bestand kalibrieren (Skript über alle Fotos, Verteilung ansehen, etwa Drittel-Aufteilung).
- 2D-Overlay: drei Knöpfe, Vorschlag vorgewählt, Timer.
- `save.js`: Seed, Auflösung, Transformationen aller Gruppen, Umdrehstatus, Hinweise, Zeit → IndexedDB, entprellt bei jeder Ablage.
- **Fertig, wenn:** ein 49er-Puzzle in 2D komplett lösbar ist, Neuladen den Stand wiederherstellt.

### Phase 3 — XR-Grundlage
- `immersive-ar` mit Passthrough, `requiredFeatures: ['hand-tracking']`, Fallback `immersive-vr` mit neutralem Raum.
- AWP-Erfahrungen übernehmen: Framebuffer-Skalierung 1,3, Foveation 0,3 (siehe AWP `docs/details.md`).
- `table.js`: **Kalibrierung „Hand flach auflegen“** — Handfläche zeigt nach unten, alle Fingergelenke innerhalb 1 cm Höhe, 1 s ruhig → Tischhöhe = Mittel der Gelenkhöhen minus Gelenkradius; Ausrichtung aus Handrichtung. Fortschrittsring um die Hand.
- Unsichtbare Schattenebene (`ShadowMaterial`) auf Tischhöhe, ein gerichtetes Licht mit Schatten → Teile wirken auf dem echten Tisch aufliegend. Wichtig für die Tiefenwahrnehmung.
- Test ohne Headset: **IWER** (Meta Immersive Web Emulation Runtime) im Prüfstand.
- **Fertig, wenn:** im Headset die Teile auf dem echten Tisch liegen und sich beim Umhergehen nicht verschieben.

### Phase 4 — Hände
- `hands.js`:
  - **Pinch-Abstand als Oberflächenabstand:** `|tip_daumen − tip_zeige| − r_daumen − r_zeige` (WebXR liefert Gelenk*mittelpunkte* mit Radius; berührende Fingerkuppen sind sonst ≈ 1,5 cm auseinander). Greifen < 0,3 cm, Loslassen > 1,5 cm. ⚠ Im Headset verifizieren, ob 0,3 cm zuverlässig erreicht wird; sonst Wert mit Uli anpassen.
  - **One-Euro-Filter** auf Position und Rotation der Greifpose (Startwerte: `minCutoff 1.0`, `beta 0.5` für Meter, `dCutoff 1.0`; im Headset nachjustieren).
  - Greifen: nächstes Teil (bzw. dessen Gruppe) innerhalb 1 cm um den Pinch-Punkt. Greif-Versatz merken, damit das Teil nicht springt.
  - Ablegen nach den Regeln aus Abschnitt 4.
  - **Doppeltipp:** Zeigefingerspitze berührt dieselbe Teil-Oberseite zweimal innerhalb 400 ms, ohne Pinch → Teil hüpft 3 cm, dreht sich um, landet.
  - **Spielfläche verschieben:** beide Hände pinchen ohne Teil in Reichweite → alle Teile folgen Verschiebung + Drehung um die Hochachse.
- Ohne Haptik: Hover-Rand auf dem greifbaren Teil, Klick beim Greifen, anderer Klick beim Einrasten.
- **Fertig, wenn:** ein 49er-Puzzle im Headset nur mit Händen lösbar ist, ohne dass Teile ungewollt aus der Hand fallen.

### Phase 5 — Schachtel, Menü, Hinweise  _(gebaut 2026-12-06, nur am Prüfstand getestet, nicht im Headset)_
- `box.js`: kleine quadratische Schachtel auf dem Tisch, Deckel mit Foto. Deckel abnehmen (greifen), Schachtel greifen und kippen (> 100°) → Teile fallen heraus: einfache Ballistik + Tischkollision, kein Physik-Engine. Etwa die Hälfte landet mit der Rückseite oben, Überlappungen per kleinem Höhenversatz. Deckel bleibt als greifbare Vorlage liegen.
- 2D-Fallback: kein Ausschütten, Teile werden direkt verteilt.
- `menu.js`: Handfläche nach oben, 0,5 s → Menü schwebt über dem Handgelenk; Bedienung mit dem Zeigefinger der anderen Hand.
- Hinweise (3): ein loses Teil, das an die größte Gruppe passt, und sein Zielort pulsieren 3 s.
- **Fertig, wenn:** kompletter Ablauf Schachtel → Lösen im Headset ohne 2D-Overlay geht.

### Phase 6 — Gewinner-Animation (gebaut bis auf Stufe 3: Parallaxe wartet auf Tiefen-Maps aus AWP)
1. **Nähte schließen (≈ 1 s):** Nähte leuchten, von der letzten Einraststelle ausgehend, und verschwinden. Umsetzung: alle Teile in eine Mesh zusammenführen, Fugen als Distanzfeld im Shader ausblenden.
2. **Aufrichten (≈ 1,5 s):** Bild hebt sich, richtet sich auf, bekommt einen schlichten Rahmen, schwebt 1 m vor den Spieler auf Augenhöhe.
3. **Tiefe:** Bild wird zum Fenster mit Parallaxe (unterteilte Ebene, Vertex-Verschiebung aus Tiefen-Map). Darunter: Ort, Beschreibung, Datum, Zeit.
- **Tiefen-Map:** im AWP-Ingest vorberechnen (`img/depth/<id>.png`, z. B. Depth Anything), Backfill-Skript für den Bestand. Das ist eine Änderung **im AWP-Repo** — separat planen und mit Uli abstimmen. Ohne Tiefen-Map: Stufe 3 ohne Parallaxe.
- **Fertig, wenn:** die Animation im Headset ohne Ruckler läuft (Texturen vorher hochladen, wie in AWP).

### Phase 7 — Design-Feinschliff (gebaut: Karton-Normalmap, Kantenfarbe, Mini-Abweichung, Landeklänge gedrosselt, Fülllicht; Rest: auf der Quest abstimmen)
Karton-Normalmap, Kantenfarbe, Mini-Zufallsabweichung pro Teil (±0,1 mm Höhe, kleine Rotation), Sounds, Licht. Erst wenn alles funktioniert.

## 6. Prüfstand `tests/puzzle.html`

Wie AWPs `tests/*.html`: eine Liste von Zeilen, alle „ok“ vor jedem Push; bei jeder Verhaltensänderung eine Zeile ergänzen. Mindestens:
- Boot ohne Fehler, alle Module mit `?v=` ausgeliefert
- Zuschnitt 49/100/196: Teile an Zielposition → lückenlos (Flächensumme = Puzzlefläche, keine Überschneidung)
- Einrasten: Toleranzgrenzen (3 mm rastet, 5 mm nicht; 2° rastet, 4° nicht), Rückseite oben rastet nie
- Gewonnen-Erkennung, Spielstand speichern/laden
- Analyse: Vorschlag für drei Referenzfotos stabil
- Hände (IWER, synthetische Gelenke): Pinch-Hysterese, Doppeltipp, Greifversatz, Tischkalibrierung

## 7. Backlog (nicht jetzt)

- AWP-Integration: Puzzle-Knopf an jeder Karte im Deck → `/puzzle/?id=…`
- Eigenes Manifest für ein Quest-App-Icon (`/puzzle/` als eigene PWA)
- „Als Puzzle teilen“ in `afterworkphotos-snap`
- Wochen-Mosaik (Fotos einer Woche als ein Puzzle)
- Laser-Export: Schnittlinien als SVG für die Toolbox
