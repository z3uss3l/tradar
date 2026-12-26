FROM php:8.3-apache

RUN apt-get update \
    && apt-get install -y --no-install-recommends libcurl4-openssl-dev \
    && docker-php-ext-install curl \
    && rm -rf /var/lib/apt/lists/*

# Render routes public HTTP traffic to the configured container port.
RUN sed -i 's/^Listen 80$/Listen 10000/' /etc/apache2/ports.conf \
    && sed -i 's/<VirtualHost \*:80>/<VirtualHost *:10000>/' /etc/apache2/sites-available/000-default.conf \
    && a2enmod headers \
    && printf '%s\n' \
       'ServerTokens Prod' \
       'ServerSignature Off' \
       'TraceEnable Off' \
       '<IfModule mod_headers.c>' \
       '  Header always set X-Content-Type-Options "nosniff"' \
       '  Header always set X-Frame-Options "DENY"' \
       '  Header always set Referrer-Policy "strict-origin-when-cross-origin"' \
       '  Header always set Permissions-Policy "camera=(), microphone=(), geolocation=()"' \
       '</IfModule>' \
       > /etc/apache2/conf-available/quanttrend-security.conf \
    && a2enconf quanttrend-security

WORKDIR /var/www/html

# Application and same-origin browser backup utility.
COPY --chown=www-data:www-data index.html tactical-core.js tactical-ui.js research-lab.js research-lab-worker.js events.php event_catalog.json relay.php relay-validation.php state-sync.php VERSION backup.html ./

ENV PORT=10000
EXPOSE 10000

CMD ["apache2-foreground"]
