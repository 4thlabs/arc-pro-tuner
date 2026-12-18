# ARC Pro Tuner

Petite app web pour régler la powerbase **Scalextric ARC Pro** en Bluetooth, directement depuis le navigateur :

- profil de gâchette de chaque manette (préréglages, réglage zone morte / départ / max / courbe, ou courbe dessinée au doigt) ;
- puissance max et force du frein par voiture ;
- courant de la piste ON / OFF ;
- gâchette, frein et changement de voie en direct.
- profils perso : enregistre un profil sous un nom pour le réutiliser sur n'importe quelle voiture ;
- export / import en JSON de tes profils et des réglages des 6 voitures, pour les sauvegarder ou les passer d'un appareil à l'autre.

Les réglages sont gardés dans le navigateur. Le protocole est décrit dans [doc/protocol.md](doc/protocol.md).

## Structure

```
src/index.html      la page (HTML + CSS)
src/app.js          toute la logique (protocole, Bluetooth, interface)
doc/protocol.md     le protocole BLE de la powerbase
Dockerfile          image nginx qui sert la page
.github/workflows/  vérif du JS, build et publication de l'image sur GHCR (main)
```

Pas de dépendance, pas de build.

## Lancer en local

Le Web Bluetooth ne marche qu'en **https** ou sur **localhost**, avec Chrome ou Edge (ordi ou Android). Sur iPhone, il faut le navigateur Bluefy.

```bash
npx http-server src -p 8000
```

Puis ouvrir http://localhost:8000.

## Docker

```bash
docker build -t arc-pro-tunner .
docker run --rm -p 8000:80 arc-pro-tunner
```

La CI vérifie le JS à chaque PR. L'image n'est construite que sur `main`, puis publiée sur `ghcr.io/4thlabs/arc-pro-tunner` (tags `latest` et `sha-…`).

Exemple de stack Swarm derrière Traefik (à adapter à ta config) :

```yaml
services:
  arc-tuner:
    image: ghcr.io/4thlabs/arc-pro-tunner:latest
    networks: [traefik]
    deploy:
      labels:
        - traefik.enable=true
        - traefik.http.routers.arc-tuner.rule=Host(`arc.example.com`)
        - traefik.http.routers.arc-tuner.entrypoints=websecure
        - traefik.http.routers.arc-tuner.tls.certresolver=letsencrypt
        - traefik.http.services.arc-tuner.loadbalancer.server.port=80

networks:
  traefik:
    external: true
```

## Conseil de réglage

Laisse la puissance à 100 % et baisse plutôt le **max** du profil. La puissance coupe la courbe par le haut et la fin de course de la gâchette ne sert plus à rien, alors que le max resserre la courbe : on garde les 64 crans sur toute la course.
