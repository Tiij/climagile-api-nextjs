# DNS Setup — api.climagile.fr

> **Action requise côté Nitral** : ajouter un enregistrement DNS chez ton registrar (o2switch a son propre panel DNS, ou tu utilises Cloudflare/OVH/etc.)

## 🎯 Objectif

Faire pointer `api.climagile.fr` vers l'IP du serveur o2switch où tourne le Next.js.

## 📋 Configuration DNS

### Option A : Sous-domaine sur o2switch (recommandé)

Chez le **registrar de `climagile.fr`** (là où tu gères les DNS du domaine) :

```
Type: A
Nom: api
Valeur: <IP_DU_SERVEUR_O2SWITCH>
TTL: 3600 (ou Auto)
```

**Trouver l'IP du serveur o2switch** :
- Panel o2switch → **Hébergement** → **Informations serveur**
- Ou: `ping climagile.fr` depuis ton PC

### Option B : Sous-domaine sur un sous-dossier (alternative)

Si tu ne veux pas créer de sous-domaine, tu peux pointer un sous-chemin :

```
Type: CNAME
Nom: api
Valeur: climagile.fr
TTL: 3600
```

Puis configurer Apache pour que `climagile.fr/api/*` soit proxifié vers `localhost:3000/api/*`. C'est moins propre (URL = `climagile.fr/api/...`) mais ça marche sans sous-domaine.

## 🔧 Configuration Apache (reverse proxy)

Une fois le DNS propagé, créer/modifier un vhost Apache sur o2switch.

### Si tu as un Custom App (Passenger/Node)

Le panel o2switch permet généralement de déclarer une app Node sur un sous-domaine. Suivre leur doc.

### Sinon : reverse proxy via `.htaccess`

À placer dans le dossier `api/` (ou le sous-domaine) :

```apache
# /api/.htaccess — reverse proxy vers Next.js
<IfModule mod_rewrite.c>
    RewriteEngine On

    # Toutes les requêtes vers /api/* sont proxifiées vers le serveur Node
    RewriteCond %{REQUEST_URI} ^/api/ [NC]
    RewriteRule ^api/(.*)$ http://localhost:3000/api/$1 [P,L]
</IfModule>

# ProxyPreserveHost pour transmettre le Host header
ProxyPreserveHost On

# Désactiver le cache pour les POST
<IfModule mod_headers.c>
    Header set Cache-Control "no-store, no-cache, must-revalidate"
</IfModule>
```

## 🔒 HTTPS (Let's Encrypt)

o2switch fournit Let's Encrypt gratuitement via le panel :
1. Panel → **SSL/TLS** → **Let's Encrypt**
2. Activer pour `api.climagile.fr`
3. Auto-renouvellement activé par défaut

## ✅ Vérification

Une fois configuré (DNS + Apache + SSL) :

```bash
# Test 1 : résolution DNS
nslookup api.climagile.fr
# Doit retourner l'IP o2switch

# Test 2 : HTTPS
curl -i https://api.climagile.fr/api/health
# Doit retourner 200 OK avec JSON { status: 'ok', ... }

# Test 3 : CORS preflight
curl -X OPTIONS https://api.climagile.fr/api/lead \
  -H "Origin: https://climagile.fr" \
  -H "Access-Control-Request-Method: POST" \
  -i
# Doit retourner 204 + headers CORS

# Test 4 : lead réel (depuis le navigateur)
# Aller sur https://climagile.fr/outil
# Soumettre un lead → vérifier PDF + email
```

## ⏱️ Délai de propagation DNS

- Modifications DNS : **5 min à 48h** selon le registrar
- Test rapide : `dig api.climagile.fr +short` (retourne l'IP si propagé)

## 📝 Checklist

- [ ] Trouver l'IP du serveur o2switch (panel ou `ping climagile.fr`)
- [ ] Ajouter l'enregistrement A `api` → IP chez le registrar
- [ ] Attendre la propagation DNS (vérifier avec `dig` ou `nslookup`)
- [ ] Activer Let's Encrypt pour `api.climagile.fr`
- [ ] Configurer le reverse proxy Apache
- [ ] Tester `/api/health` (doit retourner 200)
- [ ] Configurer le `PUBLIC_NEXTJS_API_URL=https://api.climagile.fr` dans le `.env` du front
- [ ] Rebuild le front
- [ ] Tester un lead réel de bout en bout
