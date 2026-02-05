DogyTag Websitepaket v0.0.1 (Versuch 001)

ZIEL-URL (Finder):
  https://DogyTag.ch/dogytag/DT-0001

INHALT:
  /index.html                      (Landing)
  /dogytag/DT-0001/index.html      (Finder-Seite, noindex)
  /dogytag/DT-0001/owner/index.html(Owner-Dashboard Mock, noindex)
  /assets/css/styles.css
  /assets/js/app.js
  /assets/img/*                    (eigene, generierte Bilder)

DEPLOY (einfach):
  - Alles so hochladen wie die Ordnerstruktur ist (Root der Domain = hier 'base').
  - Wichtig: Pfade sind ABSOLUT (/assets/...), daher muss das Paket auf Domain-Root liegen.

NGINX (Beispiel):
  location / {
    try_files $uri $uri/ =404;
  }

APACHE (Beispiel):
  Options -Indexes
  DirectoryIndex index.html

HINWEIS:
  - Ich kann nicht direkt auf DogyTag.ch hochladen. Du lädst die ZIP auf deinen Webspace / Server / Cloudflare Pages.
  - Die Finder- und Owner-Seiten haben meta robots noindex,nofollow (Demo/Privacy).
