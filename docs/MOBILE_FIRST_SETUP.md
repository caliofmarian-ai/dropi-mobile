# DROPi — Ghid de livrare și verificare pe Android

Pentru testarea internă pe telefon, folosește APK-ul autonom indicat în PR-ul de livrare sau în [checkpointul proiectului](../canonical/CURRENT_STATE.md). APK-ul conține aplicația și se conectează la API-ul public DROPi. Îl poți instala și deschide fără Expo Dev Client sau Metro.

## Proiectele existente

- **GitHub.** Lucrează în `caliofmarian-ai/dropi-mobile`, pe o ramură dedicată. Deschide PR către `main`, parcurge revizia pe commitul curent și așteaptă verificările obligatorii și pe cele aplicabile schimbării. [Regula de promovare](https://github.com/caliofmarian-ai/dropi-mobile/rules/28746677)
- **Railway.** Verifică serviciul `dropi-mobile` din mediul `production`, legat la `main`. Compară revizia deploymentului reușit cu revizia așteptată pentru backend. Un răspuns HTTP 200 cu `ok: true` confirmă sănătatea API-ului. [Endpoint de sănătate](https://dropi-mobile-production.up.railway.app/api/health)
- **Expo.** Verifică proiectul `caliofm/dropiexpodev` și ID-ul EAS din configurația efectivă a workflow-ului. Verifică prezența secretului `EXPO_TOKEN` în GitHub fără a-l copia în documente sau loguri. [Configurație Expo](../app.config.ts) · [Profiluri EAS](../eas.json)

`EXPO_PUBLIC_API_BASE_URL` trebuie să indice API-ul HTTPS al serviciului DROPi pentru build-ul respectiv. Ghidul folosește proiectele deja legate și cotele deja aprobate.

## Alege canalul potrivit

| Ce verifici | Canal sau artefact | Dovadă înainte de predare |
|---|---|---|
| APK intern pentru telefon | **GitHub Build — Android APK (standalone owner test)**, artefactul `dropi-standalone-owner-apk` | Run reușit pe revizia aleasă din `main`, APK cu bundle încorporat, amprentă SHA-256 și semnătură verificate. |
| Actualizare JavaScript pentru un build Expo compatibil | **EAS Update (OTA)** publică pe ramura EAS `development` | Confirmă proiectul, canalul legat de ramură, platforma Android și runtime-ul instalat. Notează grupul EAS și ID-ul update-ului Android. |
| Bundle semnat pentru Play | **Build signed DROPi Android App Bundle**, profilul EAS `production` | Confirmă cota disponibilă, commitul, semnarea, amprentele și verificările tehnice din raportul build-ului. |

APK-ul autonom predat în #555 citește bundle-ul încorporat. Pentru a aduce o schimbare ulterioară pe acest tip de APK, grupează modificările validate într-un nou build intern și livrează acel APK. Un OTA pe `development` ajunge la un build EAS compatibil cu canalul și runtime-ul publicat. Pentru schimbări native, folosește o nouă versiune a aplicației și un binar compatibil. [Cum descarcă Expo actualizările](https://docs.expo.dev/eas-update/download-updates/)

## Verificarea APK-ului intern

1. În GitHub Actions, verifică dacă există deja un APK al reviziei pe care o urmărești. Când este necesar un build nou, folosește [workflow-ul APK autonom](../.github/workflows/build-android-apk-github.yml) pe `main`, în limitele aprobate.
2. Descarcă artefactul `dropi-standalone-owner-apk` din run-ul reușit. Calculează SHA-256 pentru fișierul `.apk` extras și verifică semnătura APK înainte de predare.
3. Urmărește [testul automat pentru APK-ul autonom](../.github/workflows/test-android-owner-apk.yml). Acesta pornește după build și instalează APK-ul pe Android 11 x86-64. În arhiva `android-owner-apk-emulator-evidence`, `build.json` identifică run-ul și commitul, `apk.sha256` identifică APK-ul instalat, iar `installation-abi.txt` arată ABI-ul folosit. Compară amprenta cu cea a APK-ului pe care îl livrezi.
4. Pentru acceptarea pe telefon fizic, înregistrează APK-ul instalat, modelul telefonului, versiunea Android, rolul de test, pașii și rezultatul. Folosește contul autorizat din registrul existent. Pornirea, navigarea fără autentificare și restaurarea sesiunii demo pe emulator au propriile dovezi. Confirmarea prin e-mail, autentificarea reală și fluxurile operaționale se verifică fiecare în mediul potrivit.

Exemplul verificat la 11 decembrie 2026 este `c9fd99ee0fda320e03685b63120eb6e65ed8f500`. Cuprinde istoricul moderării și alegerea fotografiei principale. [Run APK](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/48722436003) · [Run emulator](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/48724367470) · [Amprente și rezultate](https://github.com/caliofmarian-ai/dropi-mobile/pull/555#issuecomment-7611633410)

## Livrarea AAB semnat

Workflow-ul manual `Build signed DROPi Android App Bundle` verifică întâi planul Expo Free, cota Android rămasă și amprenta certificatului existent. GitHub pornește un job Expo `build` pe commitul solicitat. EAS compilează și semnează profilul `production` cu cheia păstrată în EAS. Dacă Play Console are deja o cheie de încărcare înregistrată, configurează amprenta publică SHA-256 în variabila GitHub `ANDROID_UPLOAD_CERT_SHA256` pentru comparare automată. Workflow-ul validează pachetul și semnătura și livrează AAB-ul criptat. Publicarea în Google Play se face separat.

Pentru verificarea cotei și a certificatului fără compilare, alege **Run workflow → preflight_only** pe `main`. Lasă câmpul certificatului de transfer gol. GitHub rulează aceeași verificare și când fluxul sau scriptul său de verificare se schimbă în `main`. Rezultatul descrie cota din momentul verificării. La construirea bundle-ului, workflow-ul verifică din nou cota și cere certificatul public de transfer.

Pentru o livrare privată, generează un certificat temporar de transfer într-un director privat, în afara repository-ului. Păstrează fișierul `recipient.key` până la verificarea descărcării. Trimite workflow-ului numai certificatul public afișat de ultima comandă.

```sh
umask 077
openssl req -new -x509 -newkey rsa:3072 -nodes -days 14 -subj '/CN=DROPi bundle recipient' -keyout recipient.key -out recipient.pem
openssl x509 -in recipient.pem -outform DER | openssl base64 -A
```

La terminarea build-ului, extrage `dropi-encrypted-play-bundle` și decriptează pachetul. Compară amprenta rezultată cu `bundle_sha256` din `verification.txt`. Raportul include și `version_code`, commitul și amprenta certificatului de semnare.

```sh
openssl cms -decrypt -binary -inform DER -in DROPi-release.aab.cms -recip recipient.pem -inkey recipient.key -out DROPi-release.aab
sha256sum DROPi-release.aab
```


## Dacă o verificare eșuează

- **APK sau emulator.** Verifică rezultatul build-ului, SHA-ul din `build.json`, amprentele celor două fișiere și pasul eșuat. Păstrează dovada eșecului și retestul pe revizia corectată.
- **OTA.** Verifică logul GitHub Actions și în Expo confirmă proiectul, canalul, runtime-ul și actualizarea Android. Compară-le cu configurația build-ului de pe dispozitiv. [Diagnosticare Expo](https://docs.expo.dev/eas-update/debug/)
- **Backend.** Compară branch-ul, commitul și starea deploymentului în Railway. Verifică sănătatea API-ului public și, dacă este cazul, logurile release-ului înainte de retest.

Document creat la 7 iulie 2026. Actualizat la 11 decembrie 2026. [Ghidul inițial arhivat](../DROPi_Canonical_Reference/09_Reference/Mobile_Setup/MOBILE_FIRST_SETUP.md)
