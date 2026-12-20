# Protocole BLE de la powerbase Scalextric ARC Pro

Ce document résume ce qu'on sait du protocole Bluetooth Low Energy de la powerbase ARC Pro (et des ARC ONE / AIR, qui
partagent le même protocole).

Sources :

- [hrabbit/scalextric-arcpro-api](https://github.com/hrabbit/scalextric-arcpro-api) : la **lib de référence**. Les noms
  en `code` des tableaux viennent de ses fichiers `constants.py`, `models.py`, `protocol.py` et `client.py`.
- [RazManager/ScalextricArcBleProtocolExplorer](https://github.com/RazManager/ScalextricArcBleProtocolExplorer), pour
  tester les paramètres en direct.
- La doc officielle Scalextric, envoyée sur demande par `customerservices.uk@scalextric.com`.
- Nos mesures sur une ARC Pro, avec la trace Bluetooth de la page (`?debug`, décembre 2026). Elles sont marquées
  **mesuré**.

Les points marqués **à vérifier** n'ont pas été confirmés sur une vraie powerbase.

## Vocabulaire

La lib de référence parle de « power » (courant) pour la **base**, pas pour la piste : une base « sans courant » est au
repos, elle ne pilote plus les voitures. **Aucun octet du protocole connu ne coupe le courant des rails** (mesuré pour
l'état 0, voir [Command](#command-3b0a-write--read-20-octets)). Dans ce document :

- **base active** / **base au repos** : la base transmet ou non les ordres des manettes aux voitures ;
- **horloge** : le compteur de la base en centièmes de seconde, qui date les passages (Slot) et les notifications
  Throttle ;
- **courant OFF** de la page : base active, puissance de chaque voiture à 0.

## Découverte

| Nom de référence | Valeur |
| --- | --- |
| `SCALEXTRIC_ARC_DEVICE_NAME` | Nom annoncé : `Scalextric ARC` |
| `SCALEXTRIC_ARC_SERVICE_UUID` | Service principal : `0x3B08` |

Les UUID courts s'écrivent au format standard : `0000xxxx-0000-1000-8000-00805f9b34fb`.

## Caractéristiques

| UUID | Nom de référence | Accès | Taille | Rôle |
| --- | --- | --- | --- | --- |
| `3B09` | `THROTTLE_UUID` | notify | 20 o | État des manettes et horloge |
| `3B0A` | `COMMAND_UUID` | write, read | 20 o | Mode de la base, puissance, frein, ghost, rumble, KERS |
| `3B0B` | `SLOT_UUID` | notify | 18 o (20 mesurés) | Passages des voitures (chrono) |
| `3B0C` | `TRACK_UUID` | notify, read | 7 o | Capteurs de piste |
| `3B0D` | `CAR_ID_UUID` | read, write | 1 o | Programmation de l'ID d'une voiture |
| `FF01`…`FF06` | `THROTTLE_PROFILE_1_UUID`…`THROTTLE_PROFILE_6_UUID` | write | 4 × 20 o | Courbe de gâchette de chaque manette |

Autres services présents :

| UUID | Nom de référence |
| --- | --- |
| `2A29` | `MANUFACTURER_NAME_UUID` (fabricant) |
| `2A24` | `MODEL_NUMBER_UUID` (modèle) |
| `2A27` | `HARDWARE_REVISION_UUID` (révision matérielle) |
| `2A26` | `FIRMWARE_REVISION_UUID` (firmware) |
| `2A28` | `SOFTWARE_REVISION_UUID` (logiciel) |
| `2A05` | `SERVICE_CHANGED_UUID` |
| `00001531-1212-efde-1523-785feabcd123` | `DFU_CONTROL_POINT_UUID` (mise à jour Nordic) |
| `00001532-1212-efde-1523-785feabcd123` | `DFU_PACKET_UUID` |
| `00001534-1212-efde-1523-785feabcd123` | `DFU_REVISION_UUID` |

**À vérifier** : le service qui contient `FF01`…`FF06`. La lib de référence parcourt tous les services, donc elle ne le
dit pas. En Web Bluetooth il faut déclarer le service dans `optionalServices` : l'app déclare `3B08`, `FF00` et `FFF0`
et logue les services trouvés si les profils manquent.

Toutes les valeurs multi-octets sont en **little-endian**. Les timestamps sont en **centièmes de seconde**
(`TIMESTAMP_TICKS_PER_SECOND = 100`), tous sur la même horloge de la base (mesuré : Throttle et Slot concordent).

## Throttle (`3B09`, notify, 20 octets)

Décodé par `decode_throttle`. Modèle de référence : `ThrottleState`, avec une `CarThrottle` par voiture.

| Octet | Nom de référence | Contenu |
| --- | --- | --- |
| 0 | `packet_sequence` | Numéro de séquence |
| 1…6 | `CarThrottle` | Une manette par octet (voitures 1 à 6), voir ci-dessous |
| 7…10 | `timestamp` | Horloge de la base, `uint32` |
| 11 | flags | bit 0 `is_digital` (mode digital), bits 2…7 `lane_change_double_tapped` des voitures 1…6 |
| 12 | `pic_version` | Version du PIC |
| 13 | `base_version` | Version de la powerbase |
| 14…19 | `controller_version` | Version de chaque manette ; 255 = pas de manette (`is_connected` : version < 255) |

Octet d'une manette :

| Bits | Nom de référence | Contenu |
| --- | --- | --- |
| 0-5 | `value` | Gâchette, 0…63 |
| 6 | `brake_button` | Bouton de frein |
| 7 | `lane_change_button` | Bouton de changement de voie |

Mesuré :

- Une notification environ toutes les **300 ms**.
- Le timestamp est à **0 quand la base est au repos** (état 0), et il tourne en état 3.
- La couleur de la manette n'est pas transmise. Sur le circuit de test, l'ordre est : 1 rouge, 2 vert, 3 bleu, 4 jaune,
  5 orange, 6 blanc.

## Command (`3B0A`, write / read, 20 octets)

Tout ce que la base applique aux voitures, pas seulement un état de course. Modèle de référence : `CommandState`
(`command`, plus une `CarCommand` par voiture), encodé par `encode_command`.

| Octet | Nom de référence | Contenu |
| --- | --- | --- |
| 0 | `command` (`CommandType`) | Mode de la base (voir ci-dessous) |
| 1…6 | `CarCommand` | Une voiture par octet, voir ci-dessous |
| 7…12 | `rumble` | Vibration de la manette, 0…255 par voiture |
| 13…18 | `brake` | Force du frein, 0…255 par voiture |
| 19 | `kers` | Masque KERS, bit `n` pour la voiture `n+1` |

Octet d'une voiture (1…6) :

| Bits | Nom de référence | Contenu |
| --- | --- | --- |
| 0-5 | `power_multiplier` | Puissance max, 0…63 (`MAX_POWER_MULTIPLIER`) |
| 6 | `power_bit_six` | Inconnu |
| 7 | `ghost` | Mode ghost : la voiture roule sans manette, à la puissance indiquée |

### Mode de la base (octet 0)

L'octet 0 règle deux choses : si la base transmet les ordres aux voitures, et ce que fait son horloge. Les noms de
référence (`CommandType`) disent « NO_POWER » pour la base au repos et « POWER_ON » pour la base active.

| Valeur | Nom de référence | Base | Horloge | Statut |
| --- | --- | --- | --- | --- |
| 0 | `NO_POWER_TIMER_STOPPED` | Au repos | Arrêtée, à 0 | **Mesuré** |
| 1 | `NO_POWER_TIMER_TICKING` | Au repos | Tourne | Pas testé |
| 2 | `POWER_ON_RACE_TRIGGER` | Active | Démarre au départ de la course ? | Pas testé |
| 3 | `POWER_ON_RACING` | Active | Tourne | **Mesuré** |
| 4 | `POWER_ON_TIMER_HALT` | Active | En pause | Pas testé |
| 5 | `NO_POWER_REBOOT_PIC18` | Au repos | ? (redémarre le PIC18) | Pas testé |

Pour les valeurs pas testées, les colonnes Base et Horloge ne sont que la lecture des noms de référence.

### La base au repos ne coupe pas le courant

Mesuré sur une ARC Pro, en passant de l'état 3 à l'état 0 et retour :

- **En état 0, la base arrête seulement de transmettre les ordres aux voitures.** Les rails restent alimentés, et
  chaque voiture garde **le dernier ordre reçu**. Une voiture qui roulait continue à la même vitesse, même gâchette
  relâchée. La gâchette et le frein de la manette n'ont plus aucun effet.
- La base continue d'envoyer les notifications Throttle avec la position des manettes, mais leur timestamp est à 0.
- Repasser en état 3 relance la transmission : la voiture prend l'ordre de sa manette (si la gâchette est relâchée,
  elle s'arrête), et l'horloge repart de 0.
- Une voiture **arrêtée** reste arrêtée en état 0. C'est pour ça que l'état 0 a l'air de couper le courant tant qu'on
  le teste voitures à l'arrêt.
- Envoyer deux fois de suite le même état 0 ne change rien : ce n'est pas un interrupteur à bascule.

Hypothèse : le décodeur de la voiture garde le dernier ordre pour ne pas freiner à chaque micro-coupure (rail sale,
tresse qui saute). Ce n'est pas vérifié.

### Arrêter les voitures

La page reste en **état 3** et met la **puissance de chaque voiture à 0** (sans ghost) : la puissance est un plafond,
et à 0 la voiture s'arrête même gâchette à fond (mesuré). C'est le « courant OFF » de la page, du drapeau jaune, des
feux de départ et de l'arrivée. L'horloge continue de tourner, ce qui garde les passages datés.

À la connexion, la page lit la Command : un état 3 sans aucune puissance (ni ghost) est un courant OFF.

### Notes

- La puissance est un **plafond appliqué après la courbe** de la manette. En pratique, il vaut mieux laisser la
  puissance à 100 % (63) et baisser le max du profil : on garde les 64 crans de la gâchette sur toute la course. À 0,
  la voiture ne roule pas (mesuré).
- **À vérifier** : le sens d'un frein à 0 (pas de frein, ou frein par défaut ?), l'effet réel du rumble, le rôle du
  bit 6.
- **À vérifier** : si la base change de mode quand elle ne reçoit plus de Command régulièrement.

## Profils de gâchette (`FF01`…`FF06`, write)

Modèle de référence : `ThrottleProfile`, encodé par `encode_throttle_profile`. Un profil associe chaque cran de
gâchette (0…63, `THROTTLE_PROFILE_LENGTH = 64`) à une sortie (0…255). On l'envoie en 4 écritures de 20 octets
(`THROTTLE_PROFILE_CHUNK_SIZE = 16`, `THROTTLE_PROFILE_PACKET_LENGTH = 20`) :

| Octet | Contenu |
| --- | --- |
| 0 | Index du morceau (0…3) |
| 1…16 | 16 valeurs du profil (crans `16 × index` à `16 × index + 15`) |
| 17…19 | Zéros |

Profil linéaire d'usine (`ThrottleProfile.linear`) : `valeur[i] = 256 × (i + 1) / 64 − 1`, soit 3, 7, 11, … 255.

## Slot (`3B0B`, notify, 18 octets)

Décodé par `decode_slot_packet`, format `<BBIIII`. Modèle de référence : `SlotState`.

| Octet | Nom de référence | Contenu |
| --- | --- | --- |
| 0 | `packet_sequence` | Numéro de séquence |
| 1 | `car_id` | ID de la voiture (1…6) |
| 2…5 | `timestamp_start_finish_1` | Dernier passage sur la ligne d'arrivée, voie 1 |
| 6…9 | `timestamp_start_finish_2` | Dernier passage sur la ligne d'arrivée, voie 2 |
| 10…13 | `timestamp_pitlane_1` | Dernier passage à l'entrée des stands, voie 1 |
| 14…17 | `timestamp_pitlane_2` | Dernier passage à l'entrée des stands, voie 2 |

Le temps au tour (`lap_time`) est la différence entre deux timestamps d'arrivée successifs de la même voiture, toutes
voies confondues. L'écart entre l'arrivée et l'entrée des stands sert de « speed trap » (`speed_trap`).

Mesuré :

- Les notifications font **20 octets** : les 18 de la référence, suivis de 2 zéros.
- **Une seule voiture par notification**, une notification toutes les **300 ms**, les 6 voitures à tour de rôle. Chaque
  voiture n'a donc de nouvelles que toutes les **1,8 s**, et un passage peut être signalé jusqu'à 1,8 s après avoir eu
  lieu. La page place chaque passage à son heure sur l'horloge de la base, pas à l'heure où il est signalé.
- Chaque notification répète les derniers timestamps de la voiture : un passage est nouveau quand son timestamp change.

## Track (`3B0C`, notify / read, 7 octets)

Décodé par `decode_track`, format `<BBBI`. Modèle de référence : `TrackState`.

| Octet | Nom de référence | Contenu |
| --- | --- | --- |
| 0 | `packet_sequence` | Numéro de séquence |
| 1 | `track_1` | Mal documenté (alimentation, court-circuit, état de la piste ?) |
| 2 | `track_2` | Mal documenté |
| 3…6 | `timestamp` | Horloge de la base |

Mesuré : la page s'abonne à Track, mais n'a reçu aucune notification pendant nos sessions.

## Car ID (`3B0D`, read / write, 1 octet)

Modèle de référence : `CarIdState` (`car_id`). On écrit l'ID (1…6) à programmer sur la voiture posée sur la piste.

## Séquence de connexion

Ce que fait la lib de référence (`ScalextricArcClient`) :

1. Se connecter et parcourir les services.
2. Lire les caractéristiques lisibles (Device Info, Command, Track, Car ID).
3. S'abonner à Slot, Throttle et Track.
4. Écrire la Command quand on veut changer l'état (`send_command`), avec accusé de réception.

Les écritures GATT doivent être faites une à la fois : l'app les met dans une file d'attente.
