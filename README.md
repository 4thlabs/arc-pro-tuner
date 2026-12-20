# ARC Pro Tuner

Petite app web pour régler la powerbase **Scalextric ARC Pro** en Bluetooth et y faire des courses, directement depuis le navigateur.

Elle est en ligne sur **https://4thlabs.github.io/arc-pro-tuner/** : une page statique, sans serveur, dont les données restent dans le navigateur.

**Profils** :

- profil de gâchette de chaque manette (préréglages, réglage zone morte / départ / max / courbe, ou courbe dessinée au doigt) ;
- puissance max et force du frein par voiture ;
- courant de la piste ON / OFF ;
- gâchette, frein et changement de voie en direct ;
- chrono au tour de chaque voiture (dernier, meilleur, 5 derniers) ;
- pace car : la powerbase fait rouler une voiture seule, à la vitesse réglée ;
- profils perso : enregistre un profil sous un nom pour le réutiliser sur n'importe quelle voiture. Ils sont gardés dans le navigateur ;
- export / import en JSON de tes profils et des réglages des 6 voitures, pour les sauvegarder ou les passer d'un appareil à l'autre.

**Course** :

- au tour (N tours) ou au temps (X minutes), avec les voitures choisies (celles dont la manette est branchée par défaut) ;
- feux de départ, sans courant tant qu'ils sont rouges : pas de faux départ. La grille est derrière la ligne : le premier passage lance le tour 1 ;
- classement en direct : tours, dernier et meilleur tour, écart au premier ;
- drapeau jaune (bouton ou barre d'espace) : courant coupé, chrono de course arrêté, reprise après 3 feux. Couper le courant d'ailleurs lève aussi le drapeau jaune ;
- arrivée : quand le premier a fini (ou que le temps est écoulé), chaque voiture finit son tour, et son courant est coupé quand elle passe la ligne.

**Application** :

- s'installe depuis Chrome ou Edge (ordi et Android) et s'ouvre dans sa propre fenêtre, sans la barre du navigateur ;
- se charge même hors ligne : la page est gardée en cache ;
- garde l'écran allumé tant que la powerbase est connectée, en course comme en roulage libre (Chrome, Edge, Android, Safari iOS 16.4+) : une icône ☀ dans l'en-tête le montre.

Les profils, les réglages des voitures et ceux de la course sont gardés dans le navigateur : pense à exporter tes profils pour les sauvegarder. Le protocole est décrit dans [doc/protocol.md](doc/protocol.md).

## Structure

```
web/                    la page : React, TanStack Router, Vite
  src/libs/powerbase/   le protocole BLE, les courbes, le chrono et la connexion Web Bluetooth (TS pur, testé)
  src/modules/          common, track (connexion, courant, pace car, tours), tuning (réglages et profils), race (course), debug (trace), screen (écran allumé)
  src/routes/           une page par fichier ; _app/route.tsx est le cadre
  src/service-worker/   le service worker qui garde la page en cache, et le plugin Vite qui y écrit les fichiers du build
  public/               le manifest et les icônes de l'app installée
  server/               le serveur de debug, en Node : la page et la trace Bluetooth
doc/protocol.md         le protocole BLE de la powerbase
Dockerfile              image du serveur de debug
.github/workflows/      tests à chaque PR ; l'image sur GHCR depuis main ; la page sur GitHub Pages à chaque version
```

La connexion Bluetooth est créée une fois, au-dessus du routeur : changer de page ne la coupe pas.

La version précédente, avec les profils gardés par un serveur Rust, est sur la branche `server-version`.

## Lancer en local

Le Web Bluetooth ne marche qu'en **https** ou sur **localhost**, avec Chrome ou Edge (ordi ou Android). Sur iPhone, il faut le navigateur Bluefy.

Il faut Node 22.18+ :

```bash
cd web
npm ci
npm run dev      # Vite, sur http://localhost:5173/
npm test
```

`npm run build` construit la page dans `web/dist`, pour la racine d'un site. Pour un sous-dossier, comme sur GitHub Pages, `ARC_BASE=/arc-pro-tuner/ npm run build`.

### Mode debug : la trace Bluetooth

Pour comprendre ce que la powerbase reçoit et envoie, la page peut tracer tout le trafic Bluetooth : chaque Command et
profil écrits, chaque notification reçue (Throttle, Slot, Track et les autres), ce que la connexion a trouvé, le
journal et les phases de la course.

La trace part au **serveur de debug**, qui l'ajoute à un fichier. La page doit donc être servie par lui (ou par Vite, qui
fait la même chose), pas par GitHub Pages.

1. Lancer le serveur avec `ARC_TRACE_FILE`, au choix :
   - `ARC_TRACE_FILE=data/trace.log npm run dev` : Vite, la page à jour à chaque modification ;
   - `npm run build && ARC_TRACE_FILE=data/trace.log npm run serve` : le serveur de debug, sur le port 8000 (variables
     `HOST`, `PORT`, et `ARC_PAGE_DIR` pour le dossier de la page, `dist` par défaut) ;
   - l'image Docker (plus bas), qui garde la trace dans `/data/trace.log`.

   Sans cette variable, aucune trace n'est gardée.
2. Ouvrir la page avec `?debug` (par exemple `http://localhost:8000/?debug`). Le mode reste actif d'une visite à
   l'autre ; `?debug=0` l'arrête.
3. Un badge « Trace » apparaît dans l'en-tête. Quand quelque chose cloche sur la piste, appuyer sur **M** (ou sur le
   badge) : un marqueur est posé dans la trace à ce moment-là.

La route de trace n'a pas d'authentification : ne lance le serveur de debug que sur un réseau de confiance. Il arrête
d'écrire quand le fichier atteint 64 Mo.

Chaque ligne commence par le temps en secondes depuis le chargement de la page, puis `tx` (envoyé) ou `rx` (reçu), la
caractéristique et les octets en hexadécimal.

## Installer l'app

Ouvrir la page en **https** (ou sur localhost), puis :

- Chrome ou Edge sur ordi : l'icône d'installation au bout de la barre d'adresse ;
- Chrome sur Android : menu ⋮ → « Installer l'application » (ou « Ajouter à l'écran d'accueil ») ;
- Safari sur iPhone : partager → « Sur l'écran d'accueil ». Le Web Bluetooth n'y marche pas : pour se connecter, il faut
  toujours Bluefy.

Le service worker n'est enregistré que dans un build (GitHub Pages, `npm run serve`, l'image Docker), pas sous
`npm run dev`. Il garde tous les fichiers de la page. Chaque page est demandée au serveur d'abord, et servie depuis le
cache s'il ne répond pas en 3 s, s'il est injoignable ou s'il répond une erreur. Quand il répond, la page est donc toujours la
dernière version. Le cache d'un nouveau build est prêt en arrière-plan, et pris une fois toutes les fenêtres de
l'app fermées.

## Publier une version

La page de GitHub Pages n'est publiée qu'à une version : un tag `v<version>`, qui doit être la `version` de
`web/package.json` (la CI le vérifie, et ne publie ni la page ni l'image sinon). Le numéro s'affiche en bas de la page.

Une fois pour toutes, l'environnement `github-pages` doit accepter les tags `v*` (Settings → Environments →
github-pages → Deployment branches and tags), sans quoi GitHub refuse le déploiement d'un tag :

```bash
gh api -X POST repos/4thlabs/arc-pro-tuner/environments/github-pages/deployment-branch-policies -f name='v*' -f type=tag
```

1. Changer la version dans une PR : `npm version 0.6.0 --no-git-tag-version` dans `web/`, puis merger.
2. Sur `main` à jour, créer la release :

   ```bash
   gh release create v0.6.0 --generate-notes
   ```

   Le tag lance la CI : tests, puis la page sur GitHub Pages et l'image taguée `0.6.0`.

## Docker : le serveur de debug

```bash
docker build -t arc-pro-tuner .
docker run --rm -p 8000:80 -v arc-data:/data arc-pro-tuner
```

L'image sert la page à la racine et garde la trace Bluetooth dans `/data/trace.log` : monte un volume sur `/data` pour
la garder. Elle écoute sur le port 80 (variable `PORT`). La CI la construit à chaque PR, et la publie sur
`ghcr.io/4thlabs/arc-pro-tuner`, pour amd64 et arm64 : depuis `main` (tags `latest` et `sha-…`), et à chaque version
(tags `0.5.0` et `0.5`).

Pour s'en servir depuis un téléphone, il faut la servir en **https** (le Web Bluetooth l'exige hors de localhost), par
exemple derrière Traefik :

```yaml
services:
  arc-tuner:
    image: ghcr.io/4thlabs/arc-pro-tuner:latest
    networks: [traefik]
    volumes:
      - arc-data:/data
    deploy:
      labels:
        - traefik.enable=true
        - traefik.http.routers.arc-tuner.rule=Host(`arc.example.com`)
        - traefik.http.routers.arc-tuner.entrypoints=websecure
        - traefik.http.routers.arc-tuner.tls.certresolver=letsencrypt
        - traefik.http.services.arc-tuner.loadbalancer.server.port=80

volumes:
  arc-data:

networks:
  traefik:
    external: true
```

## Conseil de réglage

Laisse la puissance à 100 % et baisse plutôt le **max** du profil. La puissance coupe la courbe par le haut et la fin de course de la gâchette ne sert plus à rien, alors que le max resserre la courbe : on garde les 64 crans sur toute la course.
