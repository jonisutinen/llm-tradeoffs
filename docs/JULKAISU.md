# Julkaisu Verceliin

Sivu ei ole julkaistu. Se on pelkkiä staattisia tiedostoja: ei funktioita, ympäristömuuttujia, salaisuuksia eikä tietokantaa.

## Ennen julkaisua

1. `npm ci && npm run verify`
2. `npm run prices:check`. Jos hinta on muuttunut, korjaa `src/data/prices.json` ja päivitä sekä tiedoston `checkedOn` että lähteiden `checkedOn`.
3. Päätä, saako osoitteen avata kuka tahansa. Repo voi pysyä yksityisenä, mutta tuotanto-osoite on oletuksena julkinen (Vercelin Standard Protection ei suojaa tuotantodomainia).

## Julkaisu, noin kolme komentoa

```bash
npx vercel login     # avaa selaimen
npx vercel link      # luo projektin, hyväksy oletukset (Next.js tunnistetaan)
npx vercel --prod
```

Jakokuvan osoite tulee Vercelin omasta muuttujasta (`VERCEL_PROJECT_PRODUCTION_URL`). Muualla kuin Vercelissä aseta `NEXT_PUBLIC_SITE_URL` ennen koontia.

**Jos sivu halutaan ensin vain itselle:** Settings, Deployment Protection, All Deployments ja Vercel Authentication. Kuuluu kaikkiin tasoihin, myös Hobbyyn (Vercelin dokumentti luettu 23.12.2026).

## Hobby-tason rajat

- Tiedonsiirto 100 Gt/kk (Vercelin ohje luettu 23.12.2026). Koko vienti on noin megatavun, joten raja riittää kymmeniintuhansiin latauksiin.
- Funktiokutsuja ei synny.
- Tarkista Vercelin käyttöehdoista kaupallisen käytön raja, jos sivua joskus käytetään muuhun kuin omaan portfolioon.

## Julkaisun jälkeen

Avaa puhelimella ja tarkista: kartta piirtyy, Play growth toimii, luku avautuu laskuksi, kopioitu linkki avaa saman tilanteen toisella laitteella.

## Hintavahti

`npm run prices:check` lukee kolmen toimittajan julkiset hintasivut ja palauttaa virheen, jos yksikin luku eroaa, malli katoaa sivulta, tarkistus on yli 30 päivää vanha tai ennalta ilmoitettu muutos on tullut voimaan. Sivu itse varoittaa vanhoista hinnoista samalla 30 päivän rajalla.

Ajastusta ei ole: GitHub Actions on nyt estetty. Sopiva paikka on oma viikoittainen ajo.

Tiedossa oleva muutos: 12.1.2027 Gemini 4 -mallien välimuistiin kirjoitus alkaa maksaa 1,25 kertaa syötteen hinnan. Se on jo tiedostossa ja tulee voimaan itsestään oikeana päivänä, minkä jälkeen vahti pyytää siivoamaan sen perushintoihin.
