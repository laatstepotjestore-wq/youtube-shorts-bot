# Automatisch YouTube Shorts-kanaal: "5 GitHub repos for …"

Elke dag om 16:17 (Amsterdamse tijd) doet GitHub Actions dit, gratis en zonder dat Claude meedraait:

1. **Onderwerp** – kiest het volgende thema uit `config.json` (trading, AI agents, crypto bots, …).
2. **Repos** – zoekt via de GitHub API de 5 populairste repos die nog actief zijn en die je nog niet hebt behandeld.
3. **Script** – schrijft de tekst met een vast sjabloon (gratis). Optioneel: als je een `ANTHROPIC_API_KEY` als secret toevoegt, polijst Claude Haiku de tekst (ongeveer 1 cent per video).
4. **Stem** – Kokoro: een lokale neurale TTS-stem, gratis en zonder API.
5. **Video** – 1080×1920, 30 fps, met geanimeerde kaarten en ondertiteling per woord (±45 s).
6. **Upload** – naar je YouTube-kanaal, met titel, beschrijving en links naar de repos.
7. **Geheugen** – slaat in `state/posted.json` op welke repos al geweest zijn, zodat er nooit dubbele repos voorkomen.

## Eenmalige setup (±20 minuten)

### 1. GitHub-repo
Maak op github.com een nieuwe repo (privé mag) en upload de inhoud van deze map.
Gebruik je een publieke repo? Dan zijn de Actions-minuten onbeperkt. Bij een privé-repo gaat elke run ±5 minuten af van de 2.000 gratis minuten per maand.

### 2. Google Cloud (voor uploaden)
1. Ga naar console.cloud.google.com → **Nieuw project**.
2. Ga naar **APIs & Services → Library** → zoek **YouTube Data API v3** → **Enable**.
3. Open **OAuth consent screen**: kies **External**, vul je app-naam en e-mail in en voeg jezelf toe als testgebruiker.
   Klik daarna op **Publish app** ("In production"). Doe je dat niet, dan verloopt je token na 7 dagen.
4. Ga naar **Credentials → Create credentials → OAuth client ID** → kies **Desktop app** → download de JSON als `client_secret.json`.

### 3. Token ophalen (op je eigen computer)
```bash
pip install google-auth-oauthlib
python get_token.py client_secret.json
```
Log in met het Google-account van je YouTube-kanaal. Je krijgt een waarschuwing dat de app niet geverifieerd is: klik op **Advanced → Go to …**. Daarna verschijnen er drie waarden.

### 4. Secrets in GitHub
Ga in je repo naar **Settings → Secrets and variables → Actions → New repository secret** en voeg toe:
- `YT_CLIENT_ID`
- `YT_CLIENT_SECRET`
- `YT_REFRESH_TOKEN`
- (optioneel) `ANTHROPIC_API_KEY`

### 5. Testen
Ga naar **Actions → Daily YouTube Short → Run workflow**, vink **dry run** aan en start.
Download na ±5 minuten de video onder **Artifacts** en bekijk hem. Is hij goed? Draai de workflow dan nog eens zonder vinkje: dan wordt hij echt geüpload.

## ⚠️ Belangrijk: YouTube-audit
YouTube zet video's die via de API worden geüpload door een **niet-geverifieerd** Google Cloud-project automatisch op **privé**.
Wil je dat ze publiek worden? Vraag dan een audit aan via het formulier *YouTube API Services – Audit and Quota Extension* (zoek die naam op Google). De audit is gratis, maar kan enkele weken duren.
Tot die tijd draait alles gewoon, alleen zijn de video's privé.

## Aanpassen
In `config.json` kun je het volgende aanpassen:
- `themes`: onderwerpen toevoegen of weghalen (een GitHub-zoekopdracht, bv. `topic:machine-learning`)
- `voice`: de stem, bv. `am_michael`, `am_adam`, `af_heart` of `bm_george`
- `speed`: het spreektempo
- `repos_per_video`: het aantal repos per video
- `min_stars`: het minimum aantal sterren voor een repo
- `privacy`: `public`, `unlisted` of `private`

Het tijdstip stel je in met de `cron` in `.github/workflows/daily-short.yml` (in UTC).

Lokaal testen zonder upload:
```bash
python main.py --dry-run --fixture tests/fixture_trading.json --theme 0
```
(De modelbestanden moeten dan in `models/` staan; zie de downloadstap in de workflow.)
