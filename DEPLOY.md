# Guide de deploiement -- Climagile API (Next.js 15) sur o2switch mutualise

> Cible : hebergement mutualise o2switch (PHP en frontal, mais on heberge un Node.js standalone derriere Apache en reverse proxy).
> Build : `output: "standalone"` (deja configure dans `next.config.ts`).
> BDD : MySQL o2switch (existant).
> Email : Nodemailer (SMTP ou sendmail local).
> Signature : HMAC SHA-256, secret partage front + back.

---

## 0. Note importante

Le backend PHP (`/api/lead.php`, `/api/beta.php`) reste fonctionnel tant que la nouvelle API Next.js n'est pas totalement validee. Une fois `/api/health` vert et les formulaires de lead / beta confirmes en prod, vous pourrez supprimer les fichiers `.php` legacy et garder uniquement les routes Next.js.

---

## 1. Prerequis

| Ressource | Detail |
|---|---|
| Node.js | >= 20.x (idealement 20 LTS ou 22 LTS) installe sur o2switch via le panel |
| Acces SSH | o2switch fournit un acces SSH pour le compte cPanel |
| Acces phpMyAdmin | pour appliquer le schema Drizzle a la main si `drizzle-kit push` n'est pas dispo |
| SMTP | soit sendmail local (`/usr/sbin/sendmail`), soit un SMTP externe (Mailgun, Brevo, OVH...) |
| Sous-domaine API | `api.climagile.fr` (recommande) ou `climagile.fr/api` |
| Certificat SSL | Let's Encrypt gere par o2switch (par defaut, gratuit) |
| Outils locaux | Node.js 20+, npm, rsync, ssh, curl |

---

## 2. Activer Node.js sur o2switch

o2switch permet d'heberger une appli Node.js via deux mecanismes :

### Option A -- "Custom App" via le panel cPanel (recommande)

1. Connectez-vous a `https://panel.o2switch.net/`.
2. Allez dans **Hebergement mutualise** -> **Setup Node.js App** (ou "Select PHP version" -> onglet "Node.js" selon la version du panel).
3. Cliquez sur **Create Application**.
4. Configurez :
   - **Node.js version** : 20.x (ou 22.x)
   - **Application mode** : `Production`
   - **Application root** : `/home/<user>/climagile-api-nextjs`
   - **Application URL** : `api.climagile.fr` (ou laissez `climagile.fr/api`)
   - **Application startup file** : `.next/standalone/server.js`
   - **Application port** : `3000` (ou laissez le panel choisir)
5. Validez. Le panel cree un fichier `passenger_wsgi.py` (en realite un wrapper Phusion Passenger) et un vhost.
6. Notez le port assigne -- il sera utile pour l'etape reverse proxy si vous choisissez l'option manuelle.

### Option B -- Phusion Passenger en ligne de commande

o2switch utilise Phusion Passenger. Vous pouvez aussi demarrer l'app manuellement via PM2 (voir section 6) et laisser Apache proxifier vers `localhost:3000` (voir `.htaccess`).

---

## 3. Etapes de deploiement

### 3.1 Build local

Sur votre machine :

```bash
cd /home/me/project/climagile-api-nextjs
npm ci
npm run build
```

Le build genere `.next/standalone/` (le serveur Node.js minimal) et `.next/static/` (les assets statiques). Avec le mode `standalone`, le dossier `.next/standalone/` est **autonome** : il contient une copie de `node_modules` avec uniquement les deps requises.

Pour le rendre executable en prod, il faut ajouter `.next/static/` et `public/` a cote :

```
.next/standalone/
.next/standalone/.next/static/   <-- on copiera .next/static/ dedans
.next/standalone/public/         <-- on copiera public/ dedans
```

C'est exactement ce que fait `scripts/deploy.sh`.

### 3.2 Preparer `.env.local` (prod)

Ne JAMAIS commit `.env.local`. Sur le serveur :

```bash
cd /home/me/project/climagile-api-nextjs
cp .env.production.example .env.local
nano .env.local
# Editer les valeurs reelles : DB_PASS, SMTP, etc.
chmod 600 .env.local
```

> Sur o2switch, le panel ne permet pas (parfois) de definir des variables d'environnement pour une app Node.js. D'ou l'usage systematique de `.env.local`, charge par `dotenv` au demarrage de Next.js.

### 3.3 Upload via SFTP / rsync

```bash
# Depuis votre machine
rsync -avz --delete \
  --exclude='.env' --exclude='.env.local' --exclude='node_modules' \
  --exclude='.git' --exclude='*.log' \
  .next/standalone/ user@climagile.fr:/home/user/climagile-api-nextjs/

rsync -avz .next/static/ user@climagile.fr:/home/user/climagile-api-nextjs/.next/static/
rsync -avz public/ user@climagile.fr:/home/user/climagile-api-nextjs/public/
rsync -avz package.json user@climagile.fr:/home/user/climagile-api-nextjs/
rsync -avz .env.local user@climagile.fr:/home/user/climagile-api-nextjs/
rsync -avz ecosystem.config.js user@climagile.fr:/home/user/climagile-api-nextjs/
```

Ou simplement : `bash scripts/deploy.sh` (voir plus bas).

### 3.4 Migrations BDD

Deux methodes :

#### A) Via `drizzle-kit push` (recommande, idempotent)

Sur le serveur :

```bash
cd /home/user/climagile-api-nextjs
npm install drizzle-kit --no-save
npx drizzle-kit push
```

Cela pousse le schema declare dans `src/db/schema.ts` vers la BDD MySQL existante.

#### B) A la main via phpMyAdmin

Si `drizzle-kit push` n'est pas dispo (permissions, etc.), recuperez le SQL :

```bash
# En local
npx drizzle-kit generate
cat drizzle/0001_init.sql
```

Puis copiez-collez le contenu dans l'onglet SQL de phpMyAdmin sur la base `climagile`.

### 3.5 Demarrer le serveur

#### Avec PM2 (recommande)

```bash
cd /home/user/climagile-api-nextjs
# Une seule fois, pour initialiser le process
pm2 start ecosystem.config.js
pm2 save
pm2 startup   # suivre la commande affichee pour le hook systemd
```

Apres chaque redemarrage du serveur, `pm2 startup` + `pm2 save` relanceront l'app automatiquement.

#### Avec Passenger (o2switch Custom App)

Si vous avez utilise l'option A de la section 2, Passenger gere le demarrage tout seul. Sinon, dans le panel :
- **Restart** pour redemarrer apres un push.
- **Run npm install** si vous avez change les deps.

#### Sans PM2 ni Passenger (test rapide)

```bash
cd /home/user/climagile-api-nextjs
node .next/standalone/server.js
```

> Le serveur ecoute sur `PORT` (defaut 3000). Sans reverse proxy, l'app n'est pas accessible depuis l'exterieur.

### 3.6 Reverse proxy Apache (`.htaccess`)

Sur o2switch, le virtual host pointe deja vers un dossier. Deux cas :

**Cas 1 : sous-domaine dedie `api.climagile.fr`**

Dans `/home/user/api.climagile.fr/.htaccess` (ou `public_html/.htaccess` du sous-domaine) :

```apache
RewriteEngine On
RewriteRule ^(.*)$ http://localhost:3000/$1 [P,L]
```

**Cas 2 : sous-chemin `climagile.fr/api/*`**

Dans `/home/user/climagile.fr/.htaccess`, ajouter :

```apache
RewriteEngine On
RewriteRule ^api/(.*)$ http://localhost:3000/api/$1 [P,L]
```

> Le module `mod_proxy` doit etre actif (c'est le cas par defaut sur o2switch). Si la regle echoue avec 500/404, verifiez que `ProxyPass` n'est pas desactive.

---

## 4. PM2 (process manager)

PM2 est recommande pour :
- Relance automatique en cas de crash
- Logs structures (stdout/stderr)
- Relance apres redemarrage serveur
- Monitoring CPU/RAM

```bash
# Installation une fois pour toutes
npm install -g pm2

# Demarrer
pm2 start ecosystem.config.js

# Commandes utiles
pm2 list
pm2 logs climagile-api
pm2 restart climagile-api
pm2 stop climagile-api
pm2 delete climagile-api
pm2 monit                  # dashboard live CPU/RAM
pm2 save                   # sauvegarde la liste des process
pm2 startup                # genere le hook systemd/init

# Logs structures (pino) envoyes vers fichiers
tail -f /home/user/climagile-api-nextjs/logs/access.log
tail -f /home/user/climagile-api-nextjs/logs/error.log
```

Le `ecosystem.config.js` fourni :
- Limite la memoire a 512M (PM2 redemarre si depasse)
- Ecrit stdout dans `logs/access.log`, stderr dans `logs/error.log`
- Mode `fork` (1 seule instance -- pas de cluster, le serveur Next.js est single-threaded sauf si vous lancez plusieurs instances derriere un LB)

---

## 5. Configuration SMTP

### Option A : sendmail local (le plus simple sur o2switch)

```env
SMTP_HOST=localhost
SMTP_PORT=25
SMTP_SECURE=false
SMTP_USER=
SMTP_PASS=
```

Dans le code Nodemailer, fallback `sendmail: true` si SMTP echoue. Sur o2switch, `/usr/sbin/sendmail` est disponible.

### Option B : SMTP externe (Mailgun, Brevo, OVH, Gmail...)

```env
SMTP_HOST=smtp.mailgun.org
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=postmaster@mg.climagile.fr
SMTP_PASS=<api_key_mailgun>
```

> Test rapide apres deploy : `bash scripts/healthcheck.sh` (ping l'endpoint health), puis faire un vrai lead via le formulaire pour verifier la reception email.

---

## 6. Tester le deploiement

```bash
# 1. Health check
curl -i https://api.climagile.fr/api/health
# Attendu : 200 OK + {"status":"ok","env":"prod",...}

# 2. Preflight CORS
curl -X OPTIONS https://api.climagile.fr/api/lead \
  -H "Origin: https://climagile.fr" \
  -H "Access-Control-Request-Method: POST" \
  -i
# Attendu : 204 No Content + headers Access-Control-Allow-* corrects

# 3. POST sans HMAC (doit etre rejete)
curl -X POST https://api.climagile.fr/api/lead \
  -H "Content-Type: application/json" \
  -H "Origin: https://climagile.fr" \
  -d '{"nom":"Test"}' \
  -i
# Attendu : 401 invalid_signature ou hmac_missing_signature

# 4. Depuis le navigateur, soumettre le vrai formulaire de lead
#    -> PDF genere cote serveur
#    -> Email recu par contact@climagile.fr

# 5. Script automatise
bash scripts/healthcheck.sh
```

---

## 7. Troubleshooting

### 7.1 "Port already in use" (EADDRINUSE)

```bash
# Trouver le processus qui occupe le port 3000
lsof -i :3000
# ou
fuser 3000/tcp

# Tuer le processus
pm2 delete climagile-api
# ou
kill -9 <PID>
```

Si o2switch a change le port (Custom App panel), ajustez `PORT` dans `ecosystem.config.js` et le `.htaccess`.

### 7.2 "MySQL connection failed"

Erreurs typiques :
- `ECONNREFUSED 127.0.0.1:3306` -> MySQL n'ecoute pas en TCP, il faut **utiliser le socket Unix**
- `ER_ACCESS_DENIED_ERROR` -> mauvais `CLIMAGILE_DB_USER` / `CLIMAGILE_DB_PASS`
- `ER_BAD_DB_ERROR` -> `CLIMAGILE_DB_NAME` inexistant

Solutions :
1. Verifiez le socket exact : `ls -la /tmp/mysql.sock` (souvent `/var/run/mysqld/mysqld.sock` ou `/home/user/.climagile.fr/tmp/mysql.sock`).
2. Testez la connexion manuellement :
   ```bash
   mysql -u clim_climagile -p -S /tmp/mysql.sock climagile
   ```
3. Mettez a jour `CLIMAGILE_DB_SOCKET` dans `.env.local` puis `pm2 restart climagile-api`.

### 7.3 "Module not found" au demarrage

Cause classique : vous avez oublie de copier `.next/static/` ou `public/` dans `.next/standalone/`. Le mode standalone ne les inclut pas automatiquement.

Solution :
```bash
# Apres avoir deploye :
ssh user@climagile.fr 'cd climagile-api-nextjs && \
  cp -r .next/static .next/standalone/.next/ && \
  cp -r public .next/standalone/ && \
  pm2 restart climagile-api'
```

Ou laissez `scripts/deploy.sh` le faire (c'est ce qu'il fait via `rsync`).

### 7.4 "401 invalid_signature" ou "hmac_clock_skew"

- **Clock skew** : le front et le back ne sont pas synchronises. Tolerance par defaut : 300s. Si le serveur o2switch a une heure tres decalee du navigateur de l'utilisateur :
  ```bash
  date  # cote serveur
  ```
  Le cas echeant, contactez le support o2switch ou ajustez `CLIMAGILE_HMAC_TOLERANCE` (defaut 300s, max recommande 600s).
- **Secret mismatch** : verifiez que `CLIMAGILE_HMAC_SECRET` (cote Next.js) est strictement egal a `PUBLIC_HMAC_SECRET` (cote front Astro). Toute difference d'un seul caractere provoque le 401.
- **Methode de signature** : le front doit signer `${timestamp}.${body}` avec HMAC-SHA256 puis envoyer `X-Signature: t=<ts>,v1=<hex>`. Le body envoye doit etre identique a celui signe (pas de reformattage JSON).

### 7.5 "Cold start issues"

Le premier hit apres redemarrage peut prendre 2-5s (compilation SSR lazy). Solutions :
- Activer un cron qui ping `/api/health` toutes les 5 min :
  ```bash
  crontab -e
  */5 * * * * curl -s https://api.climagile.fr/api/health > /dev/null
  ```
- Ou utiliser un service type UptimeRobot (gratuit) qui simule un hit toutes les 5 min.

### 7.6 Logs introuvables

Par defaut, `pino` ecrit sur stdout. Avec PM2, les logs sont dans `./logs/access.log` et `./logs/error.log`. Sans PM2, redirigez :

```bash
node .next/standalone/server.js > logs/access.log 2> logs/error.log &
```

Pour des logs plus lisibles en dev local, installez `pino-pretty` : `npm install -g pino-pretty`.

### 7.7 `eacces` ou `permission denied` sur les fichiers deployes

```bash
chmod +x .next/standalone/server.js
chmod -R 755 .next/standalone/
chmod 600 .env.local
```

---

## 8. Mise a jour du deploiement

```bash
# 1. En local : pull, modifier, commit
git pull
# ... modifications ...
git commit -m "feat: ..."
git push

# 2. Re-build
npm ci
npm run build

# 3. Re-deploy
bash scripts/deploy.sh
```

Le script :
1. Build localement
2. Rsync le `.next/standalone/` vers o2switch
3. Rsync `.next/static/`, `public/`, `package.json`
4. Redemarre via `pm2 restart climagile-api`

> Duree typique : 30-60 secondes. Le serveur peut etre indisponible 1-2s pendant le redemarrage PM2 (zero-downtime via `pm2 reload` est possible si vous lancez plusieurs instances).

---

## 9. Monitoring et logs

### Logs applicatifs

```bash
# En temps reel
pm2 logs climagile-api

# Avec pretty-print (pino-pretty doit etre installe)
pm2 logs climagile-api | pino-pretty

# Fichiers bruts
tail -f /home/user/climagile-api-nextjs/logs/access.log
tail -f /home/user/climagile-api-nextjs/logs/error.log
```

### Monitoring PM2

- `pm2 monit` : dashboard live (CPU, RAM, event loop lag)
- `pm2 list` : etat des process

### Alertes externes (recommande)

- **UptimeRobot** (gratuit) : ping `/api/health` toutes les 5 min, alerte email/SMS si down
- **Better Stack** ou **Oh Dear** : alternatives plus completes (payantes)

---

## 10. Strategie de backup

### BDD MySQL

Cron de dump quotidien :

```bash
# /home/user/scripts/backup-db.sh (a creer)
#!/bin/bash
set -euo pipefail
DATE=$(date +%Y%m%d_%H%M)
mysqldump -u clim_climagile -p"$CLIMAGILE_DB_PASS" \
  -S /tmp/mysql.sock \
  --single-transaction --quick --routines \
  climagile | gzip > /home/user/backups/climagile_${DATE}.sql.gz
# Garder 30 jours
find /home/user/backups -name "climagile_*.sql.gz" -mtime +30 -delete
```

Crontab :
```cron
# Tous les jours a 3h du matin
0 3 * * * /home/user/scripts/backup-db.sh >> /home/user/logs/backup.log 2>&1
```

> Stocker aussi les dumps hors-site (rsync vers un autre serveur, S3, Backblaze B2).

### Fichiers applicatifs

Les fichiers `.next/standalone/` peuvent etre re-generes a tout moment depuis le code source. Pas besoin de les backuper, **backupez le code** (git) et le `.env.local` (coffre-fort 1Password / Bitwarden).

---

## 11. Checklist finale

- [ ] Node.js 20+ active dans le panel o2switch
- [ ] Code source build localement (`npm run build` OK, `.next/standalone/` existe)
- [ ] `.env.local` cree sur le serveur avec les vraies valeurs de prod
- [ ] Migrations BDD appliquees (via `drizzle-kit push` ou SQL manuel)
- [ ] PM2 installe et `pm2 save` execute
- [ ] `pm2 startup` suivi de la commande affichee
- [ ] Apache reverse proxy configure (`.htaccess`)
- [ ] Health check repond 200 : `curl https://api.climagile.fr/api/health`
- [ ] Preflight CORS repond 204
- [ ] POST sans HMAC renvoie 401
- [ ] Vrai lead via navigateur : PDF genere + email recu
- [ ] Cron de backup BDD en place
- [ ] Monitoring externe (UptimeRobot) configure

---

## 12. Liens utiles

- Repo front : `/home/me/project/my-bot/climagile.fr/`
- Ancien guide PHP : `climagile.fr/DEPLOIEMENT.md` (legacy)
- Drizzle ORM : https://orm.drizzle.team/
- Next.js standalone : https://nextjs.org/docs/app/api-reference/config/next-config-js/output
- PM2 : https://pm2.keymetrics.io/
- Phusion Passenger : https://www.phusionpassenger.com/
