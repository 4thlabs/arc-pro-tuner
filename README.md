# ARC Pro Tuner

Petite app web pour régler la powerbase **Scalextric ARC Pro** en Bluetooth et y faire des courses, directement depuis le navigateur.

**Profils** :

- profil de gâchette de chaque manette (préréglages, réglage zone morte / départ / max / courbe, ou courbe dessinée au doigt) ;
- puissance max et force du frein par voiture ;
- courant de la piste ON / OFF ;
- gâchette, frein et changement de voie en direct ;
- chrono au tour de chaque voiture (dernier, meilleur, 5 derniers) ;
- pace car : la powerbase fait rouler une voiture seule, à la vitesse réglée ;
- profils perso : enregistre un profil sous un nom pour le réutiliser sur n'importe quelle voiture. Ils sont gardés sur le serveur (`profiles.json`), donc partagés entre tes appareils ;
- export / import en JSON de tes profils et des réglages des 6 voitures, pour les sauvegarder ou les passer d'un appareil à l'autre.

**Course** :

- au tour (N tours) ou au temps (X minutes), avec les voitures choisies (celles dont la manette est branchée par défaut) ;
- feux de départ, sans courant tant qu'ils sont rouges : pas de faux départ. La grille est derrière la ligne : le premier passage lance le tour 1 ;
- classement en direct : tours, dernier et meilleur tour, écart au premier ;
- drapeau jaune (bouton ou barre d'espace) : courant coupé, chrono de course arrêté, reprise après 3 feux. Couper le courant d'ailleurs lève aussi le drapeau jaune ;
- arrivée : quand le premier a fini (ou que le temps est écoulé), chaque voiture finit son tour, et son courant est coupé quand elle passe la ligne.

**Application** :

- s'installe depuis Chrome ou Edge (ordi et Android) et s'ouvre dans sa propre fenêtre, sans la barre du navigateur ;
- se charge même quand le serveur est lent ou injoignable : la page est gardée en cache (les profils restent servis par l'API) ;
- garde l'écran allumé tant que la powerbase est connectée, en course comme en roulage libre (Chrome, Edge, Android, Safari iOS 16.4+) : une icône ☀ dans l'en-tête le montre.

Les réglages des voitures et de la course sont gardés dans le navigateur. Le protocole est décrit dans [doc/protocol.md](doc/protocol.md).

## Structure

```
Cargo.toml              workspace Rust + config de `cargo quoll`
crates/api              le contrat de l'API (Quoll), d'où sort openapi.json
crates/server           le serveur : l'API et la page construite
web/                    la page : React, TanStack Router et Query, Vite
  src/libs/powerbase/   le protocole BLE, les courbes, le chrono et la connexion Web Bluetooth (TS pur, testé)
  src/modules/          common, track (connexion, courant, pace car, tours), tuning (réglages et profils), race (course), debug (trace), screen (écran allumé)
  src/routes/           une page par fichier ; _app/route.tsx est le cadre
  src/service-worker/   le service worker qui garde la page en cache, et le plugin Vite qui y écrit les fichiers du build
  public/               le manifest et les icônes de l'app installée
doc/protocol.md         le protocole BLE de la powerbase
Dockerfile              image : le serveur Rust qui sert la page
.github/workflows/      tests Rust et web à chaque PR, image publiée sur GHCR depuis main
```

La connexion Bluetooth est créée une fois, au-dessus du routeur : changer de page ne la coupe pas.

## Lancer en local

Le Web Bluetooth ne marche qu'en **https** ou sur **localhost**, avec Chrome ou Edge (ordi ou Android). Sur iPhone, il faut le navigateur Bluefy.

Il faut Node 22+, Rust et `cargo quoll` :

```bash
cargo install --git https://github.com/4thlabs/quoll --tag v0.18.0 quoll-cli --locked
npm ci --prefix web
cargo quoll dev
```

`cargo quoll dev` écrit openapi.json et le client TypeScript, lance le serveur sur le port 3021 et Vite, qui sert la page et redirige `/api` vers le serveur. Les tests de la page : `npm test --prefix web` ; ceux du serveur : `cargo test`.

### Mode debug : la trace Bluetooth

Pour comprendre ce que la powerbase reçoit et envoie, la page peut tracer tout le trafic Bluetooth : chaque Command et
profil écrits, chaque notification reçue (Throttle, Slot, Track et les autres), ce que la connexion a trouvé, le
journal et les phases de la course.

1. Lancer le serveur avec `ARC_TRACE_FILE=data/trace.log` : il ajoute la trace à ce fichier. Sans cette variable, il
   ne garde aucune trace.
2. Ouvrir la page avec `?debug` (par exemple `http://localhost:3021/?debug`). Le mode reste actif d'une visite à
   l'autre ; `?debug=0` l'arrête.
3. Un badge « Trace » apparaît dans l'en-tête. Quand quelque chose cloche sur la piste, appuyer sur **M** (ou sur le
   badge) : un marqueur est posé dans la trace à ce moment-là.

La route de trace n'a pas d'authentification : n'active `ARC_TRACE_FILE` que pour déboguer, sur un réseau de confiance.
Le serveur arrête d'écrire quand le fichier atteint 64 Mo.

Chaque ligne commence par le temps en secondes depuis le chargement de la page, puis `tx` (envoyé) ou `rx` (reçu), la
caractéristique et les octets en hexadécimal.

## Installer l'app

Ouvrir la page en **https** (ou sur localhost), puis :

- Chrome ou Edge sur ordi : l'icône d'installation au bout de la barre d'adresse ;
- Chrome sur Android : menu ⋮ → « Installer l'application » (ou « Ajouter à l'écran d'accueil ») ;
- Safari sur iPhone : partager → « Sur l'écran d'accueil ». Le Web Bluetooth n'y marche pas : pour se connecter, il faut
  toujours Bluefy.

Le service worker n'est enregistré que dans un build (`cargo quoll build`, l'image Docker), pas sous `cargo quoll dev`.
Il garde tous les fichiers de la page. Chaque page est demandée au serveur d'abord, et servie depuis le cache s'il ne
répond pas en 3 s, s'il est injoignable ou s'il répond une erreur 5xx. Quand il répond, la page est donc toujours la
dernière version. Le cache d'un nouveau build est prêt en arrière-plan, et pris une fois toutes les fenêtres de
l'app fermées.

## Docker

```bash
docker build -t arc-pro-tuner .
docker run --rm -p 8000:80 -v arc-data:/data arc-pro-tuner
```

La CI lance les tests Rust et web à chaque PR. L'image écoute sur le port 80 (variable `PORT`), comme l'ancienne image nginx. Les profils enregistrés sont dans `/data/profiles.json` : monte un volume sur `/data` pour les garder (en local, `cargo quoll dev` les met dans `data/`). Elle n'est construite que sur `main`, puis publiée sur `ghcr.io/4thlabs/arc-pro-tunner` (tags `latest` et `sha-…`).

Exemple de stack Swarm derrière Traefik (à adapter à ta config) :

```yaml
services:
  arc-tuner:
    image: ghcr.io/4thlabs/arc-pro-tunner:latest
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
