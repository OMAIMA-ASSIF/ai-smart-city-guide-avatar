# Démonstration de soutenance (kit M5)

Ce document décrit uniquement ce qui existe dans le dépôt et peut être montré devant un jury.
Il sert de script minuté pour la démonstration, avec les photos validées et un plan B pour
chaque étape à risque.

## 1. Ce que la démonstration prouve

| Moment | Ce qui est montré | Ce qui tourne réellement | Preuve ou référence |
|---|---|---|---|
| Connexion | Compte démo et itinéraires sauvegardés | FastAPI + SQLite, mots de passe hachés, JWT | `travel-avatar-backend/src/api/auth.py`, `scripts/seed_db.py` |
| Avatar vocal | Accueil, langue, « Parler », conversation | WebRTC Pipecat : VAD Silero, STT/TTS Cartesia, LLM Groq `openai/gpt-oss-120b` | `src/pipeline/`, `src/routers/webrtc.py` |
| Avatar vidéo | Vidéo Tavus si activée, sinon avatar 3D local | Tavus si `AVATAR_VIDEO_ENABLED=true`, sinon flux audio + `GuideAvatar` | `src/pipeline/service_factory.py`, `travel-avatar-frontend/src/components/WebRTCAvatarView.tsx` |
| Photo | Photo de la Koutoubia reconnue, photo hors liste rejetée | M1 : CLIP ViT-B-32, 37 lieux, 148 photos de référence, 3 statuts | [m1-vision.md](m1-vision.md) |
| Réponse sourcée | Réponse orale et panneau « Sources » | M2 : 110 documents, 2 635 passages, embeddings `multilingual-e5-small`, seuil 0,869 | [evaluation/rag.md](evaluation/rag.md) |
| Itinéraire | Préférences, itinéraire Marrakech 1 jour, étapes sur la carte | M3 : catalogue de 60 lieux dans 6 villes, calcul déterministe | [evaluation/planner.md](evaluation/planner.md) |
| Visite guidée | Étape active sur la carte, narration, boutons précédent/suivant | Narrateur M3 : `step_focus`, `step_done`, `step_control` | `src/pipeline/itinerary_narrator.py` |
| Itinéraires sauvegardés | Deux itinéraires semés, ouverture sur la carte, sauvegarde | API `/itineraries` + SQLite | `travel-avatar-frontend/app/(protected)/saved.tsx` |
| Multilingue | Réponse en anglais et en arabe | Interface fr/en/ar, RTL, prompts et voix arabes | `src/knowledge/lang.py`, `travel-avatar-frontend/src/i18n/` |

Les limites sont données en section 8 : elles doivent être annoncées si le jury pose la question.

## 2. Prérequis et mise en route

### 2.1 Fichier `.env`

À la racine du dépôt, copier `.env.example` vers `.env` si ce n'est pas déjà fait, puis vérifier :

- les clés réelles sont renseignées : `GROQ_API_KEY`, `CARTESIA_API_KEY`, `SERPER_API_KEY`,
  `GOOGLE_MAPS_API_KEY`, et `TAVUS_API_KEY` si l'avatar vidéo est utilisé ;
- `MOCK_MODULES=` est **vide** (sans valeur après le `=`). Sans cette ligne, les modules sont
  simulés par défaut ; avec une valeur non vide (`landmark,knowledge,itinerary`), les réponses
  des modules M1/M2/M3 sont des fixtures ;
- `AVATAR_VIDEO_ENABLED=true` avec `TAVUS_API_KEY`, ou `AVATAR_VIDEO_ENABLED=false` pour une
  démonstration sans vidéo Tavus (WebRTC audio + avatar 3D local) ;
- `JWT_SECRET` est remplacé par une valeur propre ;
- le fichier `.env` n'est jamais commité ni affiché à l'écran.

Le fichier compose utilise `${MOCK_MODULES-landmark,knowledge,itinerary}` : une ligne
`MOCK_MODULES=` vide dans `.env` désactive bien les trois fixtures dans Docker.

### 2.2 Démarrer la plateforme

Depuis la racine du dépôt :

```powershell
docker compose up -d --build
docker compose ps
docker compose logs -f backend
```

Au premier démarrage, l'entrypoint attend Qdrant, télécharge CLIP (~600 Mo) et les embeddings,
puis construit les index `landmarks` et `knowledge`. Attendre les messages
`Index des lieux deja present` et `Index du corpus deja present` dans les logs, et vérifier
`http://localhost:3001/health` puis `http://localhost:8080`. Le healthcheck du backend laisse
un délai de démarrage de 180 secondes ; une première construction peut être plus longue.

### 2.3 Créer le compte et les itinéraires de démonstration

Dans le conteneur backend (la base SQLite est dans le volume Docker) :

```powershell
docker compose exec backend python scripts/seed_db.py
```

Sortie attendue au premier lancement :

```text
Utilisateur de demonstration : demo@morocco.travel [cree]
  + itineraire ajoute    : Marrakech historique et palais (1 jour)
  + itineraire ajoute    : Fes, medina et savoirs (2 jours)
OK : 2 itineraire(s) de demonstration disponibles.
```

Le script est idempotent : une deuxième exécution ne crée pas de doublon. Une relance avec
`--password` réinitialise le mot de passe du compte de démonstration.

Identifiants : `demo@morocco.travel` / `demo1234`.

### 2.4 Contrôle GO / NO-GO

Depuis `travel-avatar-backend/` sur la machine hôte (le script lit `../.env` et interroge les
ports publiés) :

```powershell
.\.venv\Scripts\python.exe scripts\demo_check.py
```

Sortie attendue : `Verdict : GO` et code de sortie 0. Le script vérifie :

1. les clés API présentes et non factices, `MOCK_MODULES` vide ;
2. Qdrant joignable avec les collections `landmarks` et `knowledge` non vides ;
3. `GET /health` du backend et la page du frontend ;
4. `POST /api/landmark/identify` sur `koutoubia/08.jpg` (reconnu `koutoubia`) et sur une photo
   hors domaine (rejetée) ;
5. un itinéraire réel à Rabat et une recherche réelle dans le corpus ;
6. la connexion du compte démo, `/me` et au moins 2 itinéraires sauvegardés ;
7. une poignée de main WebRTC `POST /offer` avec une offre SDP locale (`aiortc`).

Options utiles : `--skip-webrtc`, `--env-file`, `--backend-url`, `--frontend-url`,
`--qdrant-url`, `--email`, `--password`, `--recognized-photo`, `--unknown-photo`,
`--itinerary-city`, `--timeout`.

Sans `.venv` local, le même contrôle peut tourner dans le conteneur backend :

```powershell
docker compose exec backend python scripts/demo_check.py --frontend-url http://frontend --qdrant-url http://qdrant:6333
```

### 2.5 Si `demo_check.py` échoue

| Message | Cause probable | Correction |
|---|---|---|
| `Mode reel : modules simules actifs` | `MOCK_MODULES` non vide ou absent | mettre `MOCK_MODULES=` dans `.env`, puis `docker compose up -d --force-recreate backend` |
| `Cles API : ... manquantes ou factices` | clé absente ou valeur de développement | compléter `.env` ; ou `AVATAR_VIDEO_ENABLED=false` si seule `TAVUS_API_KEY` manque |
| `Qdrant ... injoignable` ou collection vide | Qdrant pas prêt ou indexation en cours | attendre la fin de l'indexation, `docker compose logs -f backend` |
| `Backend /health` ou `Frontend` injoignable | conteneurs non démarrés | `docker compose ps`, puis `docker compose up -d` |
| `Compte de demonstration ... 401` | base non semée | `docker compose exec backend python scripts/seed_db.py` |
| `fixture detectee` | ancien backend encore en mode fixtures | recréer le conteneur backend après modification du `.env` |
| `/offer en erreur` | Tavus/Cartesia/Groq indisponible ou clé invalide | tester avec `AVATAR_VIDEO_ENABLED=false`, vérifier les logs backend |

## 3. Photos de démonstration fiables

Les photos sont déjà présentes dans le dépôt (elles sont aussi utilisées par l'évaluation M1).
Chemins depuis la racine :

| Usage | Photo | Résultat observé |
|---|---|---|
| Photo principale | `travel-avatar-backend/data/landmarks/eval/in_domain/koutoubia/08.jpg` | `recognized`, `koutoubia` (score 0,5455 lors de l'évaluation du 21 décembre 2026) |
| Remplacements Koutoubia | `.../in_domain/koutoubia/05.jpg`, `07.jpg`, `09.jpg` | reconnues lors de la même évaluation |
| Autres lieux | `.../in_domain/jemaa-el-fnaa/01.jpg`, `03.jpg`, `04.jpg` | reconnues |
| Autres lieux | `.../in_domain/majorelle-garden/01.jpg`, `02.jpg`, `04.jpg` | reconnues |
| Autres lieux | `.../in_domain/bab-agnaou/03.jpg`, `07.jpg` | reconnues |
| Photo hors domaine (rejet) | `.../out_of_domain/01_rissani_1.jpg` | `unknown`, aucun lieu affirmé |

Pour éviter de chercher dans l'arborescence le jour J, copier ces fichiers dans un dossier
`demo-photos/` sur le Bureau de la machine de démonstration (ne pas les committer). Ouvrir la
galerie du navigateur et sélectionner la photo.

Rappels honnêtes à connaître :

- le score affiché par l'API n'est pas un pourcentage ; un bon score tourne autour de 0,45 à
  0,55 et les seuils sont `hi` 0,4503, `lo` 0,3985, écart 0,03 dans
  `data/landmarks/thresholds.json` ; l'interface n'affiche pas de pourcentage ;
- une photo prise au téléphone peut donner `uncertain` : c'est le comportement prévu, choisir
  alors le bon candidat parmi les trois propositions, ou passer à une photo de secours ;
- les photos de secours `koutoubia/05`, `07`, `09` et les autres lieux cités sont dans le même
  dossier `eval/in_domain/` ;
- ne pas utiliser une photo de référence (`data/landmarks/refs/`) comme photo inconnue.

## 4. Script minuté (7 minutes)

Préparer à l'avance : navigateur sur `http://localhost:8080`, dossier `demo-photos/` ouvert,
`demo_check.py` déjà lancé et GO, volume sonore vérifié, micro autorisé pour le navigateur.
Ne jamais montrer d'onglet contenant `.env`, des clés ou un terminal avec secrets.

### 0:00 – 0:25 — Ouverture

Phrase : « Notre projet ajoute au prototype existant un corpus sourcé avec RAG, un moteur
d'itinéraire déterministe, une reconnaissance de lieux évaluée avec abstention, une carte
synchronisée avec la voix et une plateforme testée et déployable. »

### 0:25 – 0:55 — Connexion au compte démo

1. Page « Bienvenue » : saisir `demo@morocco.travel` puis `demo1234`, cliquer **Se connecter**.
2. L'application arrive sur l'accueil. (Le profil permet de montrer les statistiques réelles
   alimentées par la base.)

Phrase : « Authentification JWT réelle, base SQLite, compte de démonstration créé par
`scripts/seed_db.py` avec deux itinéraires sauvegardés. »

### 0:55 – 1:35 — Démarrer l'avatar

1. Sur l'accueil, vérifier que la langue est **Français** (bouton de langue).
2. Cliquer **Parler**. L'état passe de « Prêt à démarrer » à « Connexion... » puis
   « Conversation active ».
3. Si `AVATAR_VIDEO_ENABLED=true`, la vidéo Tavus s'affiche ; sinon l'avatar 3D local s'anime
   avec la voix. Le bouton permet de basculer entre les modes 3D et vidéo lorsque le flux vidéo
   est disponible.
4. Dire : « Bonjour ! »

Phrase : « Le flux passe par WebRTC et le pipeline vocal Pipecat : VAD Silero, transcription
Cartesia, agent LangGraph sur Groq, synthèse vocale Cartesia. »

### 1:35 – 3:05 — Photo de la Koutoubia et réponse sourcée

1. Cliquer **Ajouter une image** (ou le bouton d'image dans la conversation) puis **Galerie**.
2. Choisir `koutoubia/08.jpg`.
3. Attendre : la photo est envoyée au backend par morceaux sur le data channel (`image_chunk`),
   l'avatar annonce la Koutoubia, et la carte de résultat **Monument reconnu** s'affiche avec
   les autres candidats.
4. Demander : « Peux-tu me parler de la mosquée Koutoubia ? » puis
   « Quelle est la hauteur de son minaret ? »
5. L'avatar répond et le panneau **Sources** affiche les documents utilisés avec leur titre et
   leur URL.

Phrase : « La reconnaissance combine CLIP sur 148 photos de référence et des descriptions
textuelles, avec trois statuts : reconnu, incertain, inconnu. Ici le lieu est reconnu. La
réponse est cherchée dans un corpus de 110 documents sourcés et cite ses sources ; si le
meilleur passage est sous le seuil de 0,869, l'agent dit qu'il ne sait pas. »

Option si le temps le permet : envoyer `out_of_domain/01_rissani_1.jpg` et montrer
**Monument inconnu** : « le système préfère ne rien affirmer plutôt que d'inventer un lieu. »

### 3:05 – 4:40 — Itinéraire à Marrakech sur la carte

1. Ouvrir l'onglet **Explorer** (icône carte).
2. Cliquer **Planifier** : la fenêtre **Préférences de voyage** s'ouvre.
3. Régler : destination **Marrakech**, 1 jour, 6 heures par jour, début 09:00, centres
   d'intérêt histoire et architecture, rythme normal, transport à pied. Cliquer
   **Générer l'itinéraire**.
4. La carte affiche le tracé et les étapes numérotées ; l'onglet **Itinéraire** liste les
   étapes avec horaires et durées. La fenêtre indiquait « Génère l'itinéraire via l'API REST »
   ou « Synchronisé avec la session vocale active » selon l'état WebRTC.

Phrase : « Le calcul est déterministe : 60 lieux dans 6 villes, contraintes d'horaires,
d'accessibilité, de rythme et de temps de trajet. L'évaluation sur 10 scénarios donne 43
visites et 783 minutes de trajet contre 937 pour l'ordre alphabétique et 925 pour l'ordre
proposé par un LLM. »

Variante synchronisée avec la voix (si la session WebRTC est active) : après avoir envoyé les
préférences par la fenêtre, demander à l'avatar « Prépare mon itinéraire ». L'agent appelle
l'outil `plan_itinerary`, le message `itinerary_data` met à jour la carte et le narrateur
commence la visite guidée.

### 4:40 – 5:20 — Visite guidée et contrôle des étapes

1. Pendant la narration, l'étape active est mise en évidence sur la carte ; les étapes passent
   de « À venir » à « Étape active » puis « Terminé ».
2. Utiliser les boutons de la barre de contrôle (étape suivante, précédente, répéter) ou
   cliquer une étape dans le panneau. En session vocale active, ces actions envoient
   `step_control` au narrateur et la carte suit `step_focus` / `step_done`.
3. Si la démonstration est faite en mode REST uniquement, cliquer une étape l'affiche sur la
   carte en aperçu local (l'interface l'indique), sans simuler une narration.

Phrase : « La carte n'est pas décorative : elle suit l'étape que l'avatar commente, et les
boutons pilotent le narrateur. »

### 5:20 – 6:00 — Itinéraires sauvegardés

1. Ouvrir l'onglet **Sauvegardés** : les deux itinéraires semés sont listés, avec le nombre de
   jours et d'arrêts : « Marrakech historique et palais (1 jour) » et
   « Fes, medina et savoirs (2 jours) ».
2. Cliquer **Ouvrir** sur l'un d'eux : il s'affiche sur la carte.
3. Revenir sur **Sauvegardés**, saisir un titre et cliquer **Enregistrer l'itinéraire actuel**
   pour sauvegarder l'itinéraire généré pendant la démo ; il apparaît dans la liste et le
   profil est actualisé.

Phrase : « Les itinéraires sont stockés en SQLite, rattachés à l'utilisateur, et rechargés
réellement par l'API. »

### 6:00 – 6:40 — Multilingue

1. Retour sur l'accueil. Changer la langue en **English** dans le sélecteur : si la session
   WebRTC est connectée, le client se reconnecte dans la nouvelle langue. Demander :
   « What is the height of the Koutoubia minaret? » (ou une question sur un lieu).
2. Choisir **العربية** : l'interface passe en arabe et en sens droite-à-gauche (RTL). Démarrer
   une nouvelle session ou vérifier que la connexion a été refaite en arabe, puis demander :
   « ما ارتفاع منارة الكتبية؟ » (« Quelle est la hauteur du minaret de la Koutoubia ? »).

Phrase : « L'interface, les prompts et les voix existent en français, anglais et arabe ; la
détection automatique de langue met à jour le prompt et la réponse en cours de session. »

Limite à connaître : les services STT/TTS sont créés à la connexion ; pour une voix arabe
propre, sélectionner l'arabe avant de cliquer **Parler** (ou laisser le client se reconnecter
au changement de langue). La voix arabe a été vérifiée par un appel direct à l'API Cartesia,
sans écoute humaine complète : le signaler si le jury demande.

### 6:40 – 7:00 – Conclusion

Phrase : « Le prototype couvrait le pipeline vocal et une reconnaissance sans évaluation.
Nous avons mesuré et documenté chaque module, corrigé la plateforme et obtenu un parcours
démo reproductible vérifié par `scripts/demo_check.py`. Les limites sont dans
`docs/ARCHITECTURE.md`, `docs/evaluation/` et `docs/CONTRIBUTIONS.md`. »

## 5. Plan B

| Risque | Solution de repli |
|---|---|
| Pas de réseau vers Groq, Cartesia ou Tavus | Basculer `AVATAR_VIDEO_ENABLED=false` et redémarrer le backend ; si le LLM/TTS reste indisponible, montrer le parcours REST : Explorer → Planifier → carte et itinéraire, puis Sauvegardés et le panneau Sources via Swagger `http://localhost:3001/docs` |
| Vidéo Tavus absente ou lente | Laisser le mode 3D local (par défaut si aucune vidéo distante) ; montrer la carte et les itinéraires |
| Photo Koutoubia classée « incertaine » | Réessayer avec `koutoubia/05.jpg`, `07.jpg` ou `09.jpg` ; sinon montrer la carte incertaine et choisir le candidat, ou passer à `jemaa-el-fnaa/01.jpg` |
| Photo rejetée à tort | Vérifier qu'elle est bien dans la liste de la section 3 ; sinon expliquer qu'une photo de téléphone diffère des photos de test et montrer `out_of_domain/01_rissani_1.jpg` pour illustrer le rejet |
| Micro ou WebRTC bloqué par le navigateur | Autoriser le micro, recharger la page, tester dans Chrome/Edge ; en dernier recours utiliser le mode REST (itinéraire, carte, sauvegardés) qui ne dépend pas de WebRTC |
| Génération vocale d'itinéraire imprévisible | Toujours générer l'itinéraire par la fenêtre **Planifier** (REST, déterministe) ; la narration vocale n'est qu'une variante |
| Qdrant ou backend encore en indexation | Attendre la fin des logs ; ne pas lancer la démo avant `Verdict : GO` |
| Salle sans confiance réseau | Séquence vidéo enregistrée à l'avance sur la même machine **lors d'une démonstration réelle** (le dire honnêtement), plus `demo_check.py` et les tests à l'appui |

## 6. Checklist du jour J

- [ ] `.env` avec vraies clés, `MOCK_MODULES=` vide, `AVATAR_VIDEO_ENABLED` choisi
- [ ] `docker compose up -d` fait, `docker compose ps` : conteneurs sains
- [ ] `docker compose exec backend python scripts/seed_db.py` exécuté
- [ ] `.\.venv\Scripts\python.exe scripts\demo_check.py` → `Verdict : GO`
- [ ] navigateur ouvert sur `http://localhost:8080`, micro autorisé
- [ ] dossier `demo-photos/` prêt avec `koutoubia/08.jpg`, les photos de secours et `01_rissani_1.jpg`
- [ ] volume sonore et mode avion des notifications réglés
- [ ] vidéo de secours enregistrée (si prévue)
