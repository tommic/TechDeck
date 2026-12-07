FROM php:8.4-apache
RUN php -r 'exit(extension_loaded("curl") && in_array("sqlite", PDO::getAvailableDrivers(), true) ? 0 : 1);' \
 && install -d -o www-data -g www-data -m 0750 /var/lib/patchdeck \
 && a2enmod rewrite
COPY apache-patchdeck.conf /etc/apache2/conf-available/patchdeck.conf
RUN a2enconf patchdeck
COPY public/ /var/www/html/
COPY app/ /var/www/app/
EXPOSE 80
HEALTHCHECK --interval=30s --timeout=4s --start-period=5s --retries=3 \
  CMD ["php","-r","exit(@file_get_contents('http://127.0.0.1/healthz')==='ok' ? 0 : 1);"]
