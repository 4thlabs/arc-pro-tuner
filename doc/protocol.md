# Protocole BLE de la powerbase Scalextric ARC Pro

Ce document résume ce qu'on sait du protocole Bluetooth Low Energy de la powerbase ARC Pro (et des ARC ONE / AIR, qui partagent le même protocole).

Sources :

- [hrabbit/scalextric-arcpro-api](https://github.com/hrabbit/scalextric-arcpro-api) (`src/scalextric_arcpro_api/constants.py`, `protocol.py`, `client.py`), la référence utilisée ici.
- [RazManager/ScalextricArcBleProtocolExplorer](https://github.com/RazManager/ScalextricArcBleProtocolExplorer), pour tester les paramètres en direct.
- La doc officielle Scalextric, envoyée sur demande par `customerservices.uk@scalextric.com`.

Les points marqués **à vérifier** n'ont pas été confirmés sur une vraie powerbase.

## Découverte

- Nom annoncé : `Scalextric ARC`
- Service principal : `0x3B08`
- Les UUID courts s'écrivent au format standard : `0000xxxx-0000-1000-8000-00805f9b34fb`.

## Caractéristiques

| UUID | Nom | Accès | Taille | Rôle |
| --- | --- | --- | --- | --- |
| `3B09` | Throttle | notify | 20 o | État des manettes |
| `3B0A` | Command | write, read | 20 o | Courant, puissance, frein, ghost, KERS |
| `3B0B` | Slot | notify | 18 o | Passages des voitures (chrono) |
| `3B0C` | Track | notify, read | 7 o | Capteurs de piste |
| `3B0D` | Car ID | read, write | 1 o | Programmation de l'ID d'une voiture |
| `FF01`…`FF06` | Throttle profile 1…6 | write | 4 × 20 o | Courbe de gâchette de chaque manette |

Autres services présents :

- Device Information : `2A29` fabricant, `2A24` modèle, `2A27` révision matérielle, `2A26` firmware, `2A28` logiciel.
- DFU Nordic : `00001531-1212-efde-1523-785feabcd123` (control point), `…1532…` (packet), `…1534…` (revision).

**À vérifier** : le service qui contient `FF01`…`FF06`. La lib Python parcourt tous les services, donc elle ne le dit pas. En Web Bluetooth il faut déclarer le service dans `optionalServices` : l'app déclare `3B08`, `FF00` et `FFF0` et logue les services trouvés si les profils manquent.

Toutes les valeurs multi-octets sont en **little-endian**. Les timestamps sont en **centièmes de seconde**.

## Throttle (`3B09`, notify, 20 octets)

| Octet | Contenu |
| --- | --- |
| 0 | Numéro de séquence |
| 1…6 | Une manette par octet (voitures 1 à 6) : bits 0-5 gâchette (0…63), bit 6 bouton de frein, bit 7 bouton de changement de voie |
| 7…10 | Timestamp `uint32` |
| 11 | Flags : bit 0 mode digital, bits 2…7 double appui sur le changement de voie des voitures 1…6 |
| 12 | Version du PIC |
| 13 | Version de la powerbase |
| 14…19 | Version de chaque manette (255 = absente) |

La couleur de la manette n'est pas transmise. Sur le circuit de test, l'ordre est : 1 rouge, 2 vert, 3 bleu, 4 jaune, 5 orange, 6 blanc.

## Command (`3B0A`, write, 20 octets)

| Octet | Contenu |
| --- | --- |
| 0 | État de la course (voir ci-dessous) |
| 1…6 | Une voiture par octet : bits 0-5 puissance max (0…63), bit 6 inconnu, bit 7 mode ghost |
| 7…12 | Rumble (vibration), 0…255 par voiture |
| 13…18 | Force du frein, 0…255 par voiture |
| 19 | Masque KERS, bit `n` pour la voiture `n+1` |

États (octet 0), avec les noms de la lib de référence :

| Valeur | Nom de référence | Ce que fait la powerbase |
| --- | --- | --- |
| 0 | « Pas de courant », chrono arrêté | **Ne coupe pas le courant** : n'envoie plus d'ordre aux voitures (voir ci-dessous). Chrono à 0. |
| 1 | « Pas de courant », chrono qui tourne | Pas testé |
| 2 | Courant, départ de course | Pas testé |
| 3 | Courant, course en cours | Transmet les manettes aux voitures, avec la puissance et le frein de chaque voiture |
| 4 | Courant, chrono en pause | Pas testé |
| 5 | Pas de courant, reboot du PIC18 | Pas testé |

### L'état 0 ne coupe pas le courant

Mesuré sur une ARC Pro (trace Bluetooth en mode debug, décembre 2026) :

- **En état 0, la powerbase arrête seulement de transmettre les ordres aux voitures.** Les rails restent alimentés, et
  chaque voiture garde **le dernier ordre reçu**. Une voiture qui roulait continue à la même vitesse, même gâchette
  relâchée. La gâchette et le frein de la manette n'ont plus aucun effet.
- La powerbase continue d'envoyer les notifications Throttle avec la position des manettes, mais leur timestamp est à 0.
- Repasser en état 3 relance la transmission : la voiture prend l'ordre de sa manette (si la gâchette est relâchée, elle
  s'arrête), et le chrono repart de 0.
- Une voiture **arrêtée** reste arrêtée en état 0. C'est pour ça que l'état 0 a l'air de couper le courant tant qu'on le
  teste voitures à l'arrêt.
- Envoyer deux fois de suite le même état 0 ne change rien : ce n'est pas un interrupteur à bascule.

Pour arrêter les voitures, la page reste en **état 3** et met la **puissance de chaque voiture à 0** (sans ghost) : la
puissance est un plafond, et à 0 la voiture s'arrête même gâchette à fond (mesuré aussi). C'est le « courant OFF » de la
page, du drapeau jaune, des feux de départ et de l'arrivée. À la connexion, la page lit la Command : un état 3 sans aucune
puissance (ni ghost) est un courant OFF.

Notes :

- La puissance est un **plafond appliqué après la courbe** de la manette. En pratique, il vaut mieux laisser la puissance à 100 % (63) et baisser le max du profil : on garde les 64 crans de la gâchette sur toute la course. À 0, la voiture ne roule pas.
- Le mode ghost fait rouler la voiture sans manette, à la puissance indiquée.
- **À vérifier** : le sens d'un frein à 0 (pas de frein, ou frein par défaut ?), l'effet réel du rumble, le rôle du bit 6.
- **À vérifier** : si la powerbase coupe le courant quand elle ne reçoit plus de Command régulièrement.

## Profils de gâchette (`FF01`…`FF06`, write)

Un profil associe chaque cran de gâchette (0…63) à une sortie (0…255). On l'envoie en 4 écritures de 20 octets :

| Octet | Contenu |
| --- | --- |
| 0 | Index du morceau (0…3) |
| 1…16 | 16 valeurs du profil (crans `16 × index` à `16 × index + 15`) |
| 17…19 | Zéros |

Profil linéaire d'usine (implémentation de référence) : `valeur[i] = 256 × (i + 1) / 64 − 1`, soit 3, 7, 11, … 255.

## Slot (`3B0B`, notify, 18 octets)

Format `<BBIIII` :

| Octet | Contenu |
| --- | --- |
| 0 | Numéro de séquence |
| 1 | ID de la voiture (1…6) |
| 2…5 | Timestamp ligne d'arrivée, voie 1 |
| 6…9 | Timestamp ligne d'arrivée, voie 2 |
| 10…13 | Timestamp voie des stands, voie 1 |
| 14…17 | Timestamp voie des stands, voie 2 |

Le temps au tour est la différence entre deux timestamps d'arrivée successifs de la même voiture, toutes voies confondues. L'écart entre l'arrivée et l'entrée des stands sert de « speed trap ».

## Track (`3B0C`, notify / read, 7 octets)

Format `<BBBI` : séquence, `track_1`, `track_2`, timestamp. Les valeurs de `track_1` et `track_2` sont mal documentées (alimentation, court-circuit, état de la piste).

## Car ID (`3B0D`, read / write, 1 octet)

On écrit l'ID (1…6) à programmer sur la voiture posée sur la piste.

## Séquence de connexion

Ce que fait la lib de référence :

1. Se connecter et parcourir les services.
2. Lire les caractéristiques lisibles (Device Info, Command, Track, Car ID).
3. S'abonner à Slot, Throttle et Track.
4. Écrire la Command quand on veut changer l'état.

Les écritures GATT doivent être faites une à la fois : l'app les met dans une file d'attente.
