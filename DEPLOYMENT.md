# DROPi — Deployment

## 1. Model de deployment

Deployment-ul curent este cloud-first:
- backend în cloud
- build/update mobil prin EAS
- orchestrare prin GitHub Actions

## 2. Principii

1. Fără dependență de localhost pentru runtime mobil real.
2. Configurarea mediului prin variabile de mediu/secrete.
3. Build-urile mobile sunt versionate automat în CI.

## 3. Componente de deployment

- `eas.json` (profile build + env forwarding)
- `app.config.ts` (config Expo/EAS)
- `.github/workflows/eas-build-android.yml`
- `.github/workflows/eas-update.yml`
- Setările serviciului Railway `dropi-mobile` din mediul `production` (backend)

### Configurația serviciului Railway (#274)

Serviciul existent `dropi-mobile` primește commiturile de pe `main` după verificările GitHub. Setările de mai jos se aplică numai acestui serviciu, în mediul `production`. Railway încetează să citească vechile fișiere `railway.toml` și `railway.json` la 1 ianuarie 2027. Referințe oficiale: [migrarea configurației](https://docs.railway.com/infrastructure-as-code#migrating-from-config-as-code) și [verificările HTTP de sănătate](https://docs.railway.com/deployments/healthchecks).

| Setare | Valoare |
|---|---|
| Builder | Nixpacks |
| Build command | `pnpm install --frozen-lockfile && pnpm build` |
| Start command | `node dist/migrate.mjs && node dist/validate-db.mjs && pnpm start` |
| Healthcheck path | `/api/health` |
| Healthcheck timeout | 30 secunde |
| Restart policy | On Failure, maximum 5 încercări |

La trecerea de pe fișierul vechi, confirmă înainte de merge că serviciul are setările din tabel, câmpul Config File este gol, legătura GitHub este `caliofmarian-ai/dropi-mobile:main` și setările din mediul de producție nu au modificări staged. Citește configurația fără a încărca valorile secretelor. După merge, confirmă că deploy-ul exact a trecut verificarea de sănătate și că logurile lui arată migrarea, validarea schemei și pornirea API-ului în această ordine. Endpointul de sănătate este o citire HTTP.

Pentru un deploy eșuat, păstrează revizia sănătoasă precedentă și inspectează rezultatul verificării de sănătate și logurile înaintea oricărei relansări. Aplică procedura de recuperare din secțiunea 5 dacă e necesară o revenire.

## 4. Referințe operative

- `docs/MOBILE_FIRST_SETUP.md`
- `docs/BLUEPRINT_INDEPENDENT_DEPLOYMENT.md`
- `canonical/SESSION_HANDOVER.md`
- `04.zip` → `04/DROPI_CANONICAL/09_DEPLOYMENT/DEPLOYMENT_GUIDE.md`

## 5. Protecția promovării în `main` (#476)

Din 4 decembrie 2026, GitHub aplică regula [DROPi main promotion #28746677](https://github.com/caliofmarian-ai/dropi-mobile/rules/28746677) pe `refs/heads/main`. Regula cere pull request, o ramură la zi cu `main` și verificarea obligatorie `Run DROPi test suites` de la GitHub Actions (ID `15368`). Se aplică inclusiv PR-urilor de documentație. Blochează ștergerea și force push-ul. Lista de excepții este goală. Configurația urmărită în repository este [main-promotion-ruleset.json](docs/security/main-promotion-ruleset.json).

### Revizie și dovadă înainte de merge

1. Agentul verifică diferențele față de baza curentă și consemnează în PR SHA-ul complet al reviziei, rezultatul analizei, constatările rămase și dovezile testelor aplicabile. Pentru proiectul cu un singur cont, GitHub cere zero aprobări de la alte conturi. Revizia tehnică documentată rămâne parte din procesul de livrare.
2. Verifică rezultatele controalelor pe același SHA. Pe lângă suita obligatorie, verifică fluxurile specifice modificării, inclusiv C1, Operational Safety, audit sau securitate, când se aplică. Cele două verificări Privacy rulează la fiecare PR. Identifică-le după workflow și run pe reviziile mai vechi unde ambele poartă numele `validate`.
3. Recitește SHA-ul înainte de merge. Dacă ramura sau baza s-a schimbat, reia verificările și actualizează concluzia în PR pentru revizia rezultată. Promovarea așteaptă remedierea constatărilor care împiedică livrarea și încheierea cu succes a verificărilor aplicabile.

Pentru starea efectivă a protecției, citește `gh api repos/caliofmarian-ai/dropi-mobile/rules/branches/main` și `gh api repos/caliofmarian-ai/dropi-mobile/rulesets/28746677`. Verifică domeniul, modul `active`, regulile și lista de excepții. Păstrează dovezile de activare și exemplele CI în [#476](https://github.com/caliofmarian-ai/dropi-mobile/issues/476).

Pentru rezultatele CI, citește din GitHub SHA-ul curent al PR-ului și verifică
starea, concluzia și sursa fiecărui control pe acel SHA.

```bash
pr_number=520
pr_head=$(gh pr view "$pr_number" --repo caliofmarian-ai/dropi-mobile --json headRefOid --jq .headRefOid)
gh api "repos/caliofmarian-ai/dropi-mobile/commits/$pr_head/check-runs?filter=latest&per_page=100" \
  --paginate --jq '.check_runs[] | [.head_sha, .name, .status, .conclusion, .app.id, .details_url] | @tsv'
```

### PR-uri care se suprapun

Pentru grupul de PR-uri P2P, începe cu #510 după revizie și verificări. La actualizarea
#517 și #519 pe noul `main`, rezolvă explicit suprapunerea din `app/p2p.tsx`.
Păstrează selectorul de expirare și blocarea trimiterilor repetate din #510,
validarea sumei și monedei din #517 și istoricul per cont din #519. Dacă #513
a intrat între timp, păstrează și revalidarea ofertelor publice când integrezi
afișarea prețului din #517. Rulează suita completă și verificările C1/P2P pe
head-ul rezultat înainte de următoarea promovare.

Simulează local reconcilierea cu SHA-urile curente înainte de actualizarea
ramurii PR. Comanda `git merge-tree --write-tree --name-only <bază> <head>`
listează fișierele în conflict fără să mute o ramură. Folosește SHA-ul noului
`main` drept bază după fiecare merge. Notează SHA-urile și rezultatul simulării
în PR. Un merge curat se verifică în continuare la nivel de comportament.

| PR-uri cu suprapunere | Ce se păstrează la reconciliere |
|---|---|
| #510 cu #517 sau #519 | În `app/p2p.tsx`, păstrează calendarul, prețul validat în moneda aleasă și izolarea istoricului și a anulării coletului pe cont. |
| #513 cu #517 | În Marketplace, păstrează revalidarea ofertei selectate și a listei publice, plus afișarea localizată a prețului salvat. |
| #516 cu #517 | În Moderation, păstrează prețul original lângă poze, declarații și expirare, împreună cu blocarea aprobării și recuperarea după erori de încărcare sau de decizie. |
| #514 cu #518 | În supervizarea misiunii B2B, păstrează verificarea vehiculului atribuit, starea înregistrată a misiunii și reconectarea la telemetrie pentru ținta validă. |
| #514 cu #515 | În testele de tracking, păstrează atât regresiile abonatului la telemetrie, cât și pe cele ale transmiterii poziției cu vehiculul atribuit. |

La conflictele din fișierele canonice, păstrează dovezile istorice și actualizează
checkpointul cu ordinea și starea verificate. După actualizarea unui PR, verifică
revizia tehnică și rezultatele CI pe noul SHA înainte de a continua.

### Repetiția P2P din 3 decembrie 2026

Pe baza comună `5921203b7d1475bb088b01ca57f34a4bef73d573`, testele au
trecut după reconcilierea locală a acestor revizii:

| PR | SHA verificat | Verificări CI trecute pe SHA |
|---|---|---:|
| #510 | `22e62249c0730e5b74a5ca2400661438f4a5fd62` | 7 |
| #513 | `331730b79c5769fed60061c11d5c59e2635ecd27` | 6 |
| #517 | `1dc95f4dfc31d52108b01562a0db8655d763ccd5` | 6 |
| #519 | `d4218bbf5b26d146aa53bc67d832ad9da0c0155d` | 8 |

Repetiția a pornit de la #519 și a integrat #510, #513 și #517 în ordinea
aceasta pentru a testa comportamentul combinat. La promovare, începe cu #510
după trecerea porților, apoi folosește noul `main` ca bază pentru fiecare PR.
Verifică îndeosebi aceste puncte:

- În `app/p2p.tsx`, combină cheile de cache per cont pentru istoric, confirmările
  de închidere și anulare, și limita de greutate din politica comună a coletelor.
  La trimiterea unei oferte, păstrează validarea sumei și monedei, blocarea
  imediată a trimiterii repetate, reverificarea datei după pregătirea pozelor
  și confirmarea cu suma și moneda returnate de server.
- În Marketplace, păstrează revalidarea listei și a declarațiilor alimentare
  în fluxul `FlatList`. Formatează prețul din suma și moneda salvate.
- În `server/p2p-policy.ts`, păstrează ambele surse comune de validare
  folosite pentru monedă și greutatea coletelor. În testul
  `c1-checkout-p2p-contract.test.ts`, păstrează testele de vizibilitate
  și de reutilizare a adreselor.

Commitul local `159b27f6ab6cc589adec0d72d0c4d8009bcc400d` a trecut comanda
din `pnpm test` (579 teste trecute, unul omis), verificarea TypeScript,
bundling-ul serverului și exportul JavaScript offline pentru Android. Pentru
promovare, reconfirmă revizia tehnică documentată și verificările pe fiecare SHA. Pentru
acceptare, verifică apoi publicarea potrivită APK-ului instalat și rezultatul
pe telefon.

### Repetiția P2P din 4 decembrie 2026

Pe baza comună `5921203b7d1475bb088b01ca57f34a4bef73d573`, repetiția a
pornit de la #519 și a integrat #510, #513, #517 și #516, în această ordine.

| PR | SHA verificat | Verificări CI trecute pe SHA |
|---|---|---:|
| #510 | `8d8d3dc0c5122a2ebddba3cae48bd8ba630a4fd4` | 7 |
| #513 | `62214e4f30fa6316c86a429c60de762bbb47226b` | 6 |
| #516 | `6c36d964f9548bae8a829661c35f543e8ccafaab` | 7 |
| #517 | `acb2fec21f3bae8f6c3d6f636c42c8f9036b2651` | 6 |
| #519 | `ef03a419042dbab33d994416a7d67f0f3330117c` | 8 |

- În `app/p2p.tsx`, păstrează verificarea expirării după pregătirea pozelor
  și invalidarea istoricului pe cheia exactă a contului. Verifică dacă ecranul
  contului mai este activ imediat înainte de confirmarea care afișează prețul
  salvat.
- În Marketplace, păstrează revalidarea ofertei și a declarațiilor selectate,
  precum și prețul formatat din suma și moneda stocate.
- În `app/admin/p2p-moderation.tsx`, îmbină afișarea prețului original cu
  expirarea, condițiile de aprobare, redeschiderea cozii după o eroare și
  motivul respingerii asociat ofertei. În workflow-ul C1/P2P păstrează ambele
  căi pentru media de moderare și adresele private, plus testele celor două
  fluxuri.

Commitul local `ea12cfcddf6a6abe50daffd46819949f97c708ae` a trecut comanda
din `pnpm test` (598 teste trecute, unul omis), TypeScript, bundling-ul
serverului, exportul JavaScript offline pentru Android și `git diff --check`.
Rezultatele atestă reconcilierea locală. Publicarea și acceptarea pe telefon
se verifică după promovare. La momentul acestei repetiții, protecția pentru
`main` era încă în pregătire. Regula activată ulterior în aceeași zi este
descrisă la începutul secțiunii 5.

### Recuperare după incident

Ownerul consemnează incidentul și decide revizia de revenire sau remedierea înainte. O revenire de cod folosește un PR de revert cu revizie tehnică documentată pe SHA și CI. Dacă platforma de CI nu este disponibilă, păstrează promovarea în așteptare și reia la revenirea acesteia. Pentru recuperarea runtime-ului, folosește numai procedura aprobată pentru serviciul afectat. Înregistrează motivul, ownerul, commiturile și reviziile live, verificările de după recuperare și PR-ul care reconciliază `main`. Protecția ramurii rămâne activă pe durata incidentului.

Referințe GitHub pentru [reguli disponibile](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/available-rules-for-rulesets) și [API-ul de reguli](https://docs.github.com/en/rest/repos/rules).

